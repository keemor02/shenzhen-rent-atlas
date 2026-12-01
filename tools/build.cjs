#!/usr/bin/env node
'use strict';

// V6 单文件离线打包器：将 app/ 前端 + 简化预裁剪 atlas-v3.json + gzip 懒加载交通矩阵打包为极轻离线 index.html
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.resolve(__dirname, '..');
const TEMPLATE = path.join(ROOT, 'app', 'next', 'template.html');
const OUTPUT = path.join(ROOT, 'index.html');
const PLACEHOLDER = /\{\{([A-Za-z0-9_./-]+)\}\}/g;

function packMatrixBuf(matrix) {
  const bytes = [];
  for (const row of matrix) {
    let prev = 0;
    for (const val of row) {
      const delta = val - prev;
      prev = val;
      let z = delta < 0 ? ((-delta) << 1) - 1 : (delta << 1);
      while (z >= 128) { bytes.push((z & 127) | 128); z >>>= 7; }
      bytes.push(z);
    }
  }
  return Buffer.from(bytes);
}

function packMatrix(matrix) {
  return packMatrixBuf(matrix).toString('base64');
}

function deterministicGzip(buf) {
  const gz = zlib.gzipSync(buf, { level: 9 });
  if (gz.length >= 10) gz[9] = 3; // 固定 RFC 1952 OS 字节为 Unix(3)，保证 Windows / Linux 构建字节完全一致
  return gz;
}

function gzipBase64(buf) {
  return deterministicGzip(buf).toString('base64');
}

const COMMERCIAL_URL_RE = /(?:58\.com|anjuke\.com|fang\.com|ke\.com|lianjia\.com|ziroom\.com|leyoujia\.com|inboyu\.com|5i5j\.com)/i;
const COMMERCIAL_NAME_RE = /(?:安居客|58同城|房天下|贝壳|链家|自如|乐有家|泊寓|冠寓|魔方公寓|微棠)/g;

function sanitizeConsumerAtlas(parsed) {
  if (Array.isArray(parsed.plates)) {
    for (const pl of parsed.plates) {
      delete pl.multiSourceRents;
      if (pl.housingGap && typeof pl.housingGap === 'object') {
        if (typeof pl.housingGap.scope === 'string') {
          pl.housingGap.scope = pl.housingGap.scope.replace(COMMERCIAL_NAME_RE, '片区统计');
        }
        if (pl.housingGap.rooms && typeof pl.housingGap.rooms === 'object') {
          for (const rows of Object.values(pl.housingGap.rooms)) {
            if (!Array.isArray(rows)) continue;
            for (const r of rows) {
              if (typeof r.basis === 'string') r.basis = r.basis.replace(COMMERCIAL_NAME_RE, '片区统计');
            }
          }
        }
      }
      if (pl.trend && typeof pl.trend === 'object') {
        for (const t of Object.values(pl.trend)) {
          if (t && typeof t === 'object') delete t.url;
        }
      }
    }
  }
  if (Array.isArray(parsed.places)) {
    for (const p of parsed.places) {
      if (p.marketTrend && typeof p.marketTrend === 'object') {
        for (const t of Object.values(p.marketTrend)) {
          if (t && typeof t === 'object') delete t.url;
        }
      }
      if (Array.isArray(p.rents)) {
        // 消费版剥离单套精确挂牌（grain: "project"）及全部商业中介平台域名与名称，仅保留片区统计区间与官方保租数据
        p.rents = p.rents
          .filter(r => r && r.grain !== 'project')
          .map(r => {
            const copy = { ...r };
            if (typeof copy.source === 'string' && COMMERCIAL_URL_RE.test(copy.source)) copy.source = '';
            if (typeof copy.sourceName === 'string' && COMMERCIAL_NAME_RE.test(copy.sourceName)) {
              copy.sourceName = '片区行情统计参考';
            }
            if (typeof copy.basis === 'string' && COMMERCIAL_NAME_RE.test(copy.basis)) {
              copy.basis = copy.basis.replace(COMMERCIAL_NAME_RE, '片区统计');
            }
            return copy;
          });
      }
    }
  }
  if (Array.isArray(parsed.events)) {
    for (const ev of parsed.events) {
      if (typeof ev.source === 'string' && COMMERCIAL_URL_RE.test(ev.source)) ev.source = '';
      if (typeof ev.sourceName === 'string' && COMMERCIAL_NAME_RE.test(ev.sourceName)) ev.sourceName = '公开报道';
    }
  }
}

function inlinePayload(rel) {
  let content = fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
  if (rel.endsWith('.json')) {
    const parsed = JSON.parse(content);
    if (rel === 'data/atlas-v3.json') {
      sanitizeConsumerAtlas(parsed);
    }
    if (rel === 'data/journey.json') {
      if (parsed.driving?.durations && parsed.driving?.distances) {
        parsed.driving = {
          ...parsed.driving,
          packed: {
            n: parsed.driving.durations.length,
            gz: true,
            durations: gzipBase64(packMatrixBuf(parsed.driving.durations)),
            distances: gzipBase64(packMatrixBuf(parsed.driving.distances)),
          },
        };
        delete parsed.driving.durations;
        delete parsed.driving.distances;
      }
      if (parsed.bus && parsed.bus.stops) {
        parsed.bus = { gz: gzipBase64(Buffer.from(JSON.stringify(parsed.bus), 'utf8')) };
      }
    }
    content = JSON.stringify(parsed).replace(/</g, '\\u003c');
  } else {
    content = content.replace(/\n+$/, '');
  }
  return content;
}

function assemble() {
  const tpl = fs.readFileSync(TEMPLATE, 'utf8').replace(/\r\n/g, '\n');
  return tpl.replace(PLACEHOLDER, (_, rel) => inlinePayload(rel));
}

function buildSingle({ template, output, checkCmd, check = false }) {
  const tpl = fs.readFileSync(template, 'utf8').replace(/\r\n/g, '\n');
  const built = tpl.replace(PLACEHOLDER, (_, rel) => inlinePayload(rel));
  const outName = path.basename(output);
  if (check) {
    const current = fs.existsSync(output) ? fs.readFileSync(output, 'utf8').replace(/\r\n/g, '\n') : '';
    if (current !== built) {
      console.error(`${outName} 与源码或数据不一致，请运行 ${checkCmd}`);
      process.exit(1);
    }
    console.log(`OK ${outName}`);
    return;
  }
  fs.writeFileSync(output, built, 'utf8');
  console.log(`${outName} · ${Buffer.byteLength(built, 'utf8').toLocaleString('en-US')} bytes`);
}

function main() {
  const check = process.argv.includes('--check');
  buildSingle({ template: TEMPLATE, output: OUTPUT, checkCmd: 'node tools/build.cjs', check });
}

if (require.main === module) main();
module.exports = { packMatrix, deterministicGzip, gzipBase64, inlinePayload, assemble, buildSingle };
