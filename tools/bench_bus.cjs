'use strict';

// Run with an optional checkout path to measure an earlier revision using this same workload.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const { performance } = require('node:perf_hooks');

const args = process.argv.slice(2);
const root = path.resolve(args.find(arg => arg !== '--all-pairs') || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
for (const name of ['rail', 'bus', 'store', 'engine']) {
  const file = 'app/' + name + '.js';
  vm.runInThisContext(read(file), { filename: file });
}
const journeyJson = read('data/journey.json');
if (args.includes('--all-pairs')) {
  const journey = JSON.parse(journeyJson);
  const digest = createHash('sha256');
  for (let to = 0; to < journey.nodes.length; to++) {
    for (let from = 0; from < journey.nodes.length; from++) {
      const options = globalThis.busOptions(journey, from, to);
      digest.update(JSON.stringify(options) + '\n');
    }
  }
  console.log(journey.nodes.length ** 2 + ' ordered bus pairs SHA-256: ' + digest.digest('hex'));
  return;
}

const { inlinePayload } = require(path.join(root, 'tools/build.cjs'));
const atlas = JSON.parse(inlinePayload('data/atlas-v3.json'));
const timing = JSON.parse(read('data/timing.json'));
const store = globalThis.createV3Store(() => {});
const defaults = { ...store.state, mode: 'bus', peak: true, sqm: 35, budget: 3500, limit: 45 };
const scenarios = [
  ['First bus destination', { work: '留仙洞' }],
  ['Change destination', { work: '科兴科学园' }],
  ['Two new destinations', { work: '壹方城', work2: '深圳北站', limit2: 50 }],
  ['Change budget only', { work: '壹方城', work2: '深圳北站', limit2: 50, budget: 4000 }],
];
const samples = scenarios.map(() => []);
const digest = createHash('sha256');
const warmups = 3, measured = 11;

for (let run = 0; run < warmups + measured; run++) {
  // A fresh session starts on rail. Time evaluateAll with the bus timetable already loaded.
  const engine = globalThis.createV3Engine(atlas, JSON.parse(journeyJson), timing);
  engine.evaluateAll({ ...defaults, mode: 'rail', work: '留仙洞' }, store);
  for (const [i, [, changes]] of scenarios.entries()) {
    const state = { ...defaults, ...changes };
    const start = performance.now();
    const result = engine.evaluateAll(state, store);
    if (run >= warmups) samples[i].push(performance.now() - start);
    if (run === warmups + measured - 1) {
      const rows = [...result.plateRows, ...result.placeRowById.values(), ...result.affordableRows];
      digest.update(JSON.stringify(rows.map(row => [row.route, row.route2])));
      digest.update(JSON.stringify(result.eligiblePlates.map(row => [row.plate.id, row.fit.total])));
    }
  }
}

console.log(process.version + ', ' + measured + ' samples after ' + warmups + ' warm-ups (ms)');
for (const [i, [label]] of scenarios.entries()) {
  const sorted = samples[i].sort((a, b) => a - b);
  const percentile = p => sorted[Math.ceil(p * sorted.length) - 1].toFixed(1);
  console.log(label + ': p50=' + percentile(0.50) + ' p90=' + percentile(0.90));
}
console.log('Routes and ranking SHA-256: ' + digest.digest('hex'));
