'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const atlas = JSON.parse(read('data/atlas-v3.json'));
const travel = JSON.parse(read('data/journey.json'));
const timing = JSON.parse(read('data/timing.json'));

function bootNext(initialStorage = {}) {
  const mem = new Map(Object.entries(initialStorage));
  const ctx = vm.createContext({
    window: {},
    atob,
    requestAnimationFrame: fn => { fn(); return 1; },
    localStorage: {
      getItem: k => mem.get(k) ?? null,
      setItem: (k, v) => mem.set(k, v),
    },
  });
  ctx.window = ctx;
  for (const f of ['app/rail.js', 'app/bus.js', 'app/map-camera.js', 'app/store.js', 'app/engine.js', 'app/next/themes.js', 'app/next/next-map.js']) {
    vm.runInContext(read(f), ctx);
  }
  const store = ctx.createV3Store(() => {});
  const engine = ctx.createV3Engine(atlas, structuredClone(travel), timing);
  return { store, engine, ctx };
}

function makeFakeSvg(width = 1440, height = 900) {
  return {
    attrs: {}, innerHTML: '', classList: { toggle() {} },
    setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {},
    getBoundingClientRect() { return { width, height, left: 0, top: 0 }; },
    querySelector() { return null; },
  };
}

test('Hyrule map + Apple UI renders clean onboarding, layer overlays, temporary plate noise closure, mobile named pills & affordable track', () => {
  const { store, engine, ctx } = bootNext();
  const theme = ctx.NEXT_THEME;
  assert.equal(theme.id, 'hyrule-apple');
  assert.equal(theme.map.bg, '#ebe0c5');
  assert.ok(ctx.NextEventIcons?.EVENT_TYPES?.works, '6-type vector risk icons should be exposed');

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fakeSvg = makeFakeSvg(1440, 900);
  const map = ctx.createNextMap(fakeSvg, atlas, engine, timing, esc);

  // 0. Empty workplace onboarding: MUST NOT rank remote suburbs as #1–#3; map defaults to clean reference rent!
  const emptyEval = engine.evaluateAll(store.state, store);
  assert.equal(emptyEval.hasWork, false);
  assert.equal(emptyEval.topRankById.size, 0, 'Must not crown #1–#3 before user sets a workplace');
  assert.equal(emptyEval.topPlates.length, 0, 'topPlates must remain empty before user sets a workplace');
  assert.equal(map.effectiveFill(store.state, emptyEval), 'rent', 'Empty workplace overview should default to reference rent colors');
  const emptyLegend = map.render({ state: store.state, evalResult: emptyEval, store, theme, leftInset: 370 });
  assert.doesNotMatch(fakeSvg.innerHTML, /#1\s+大运/, 'Empty workplace map must never crown remote suburb 大运 as #1');
  assert.match(emptyLegend, /单价：/, 'Empty unit-price legend should include explicit subject prefix');
  assert.match(emptyLegend, /&lt;\d+\/㎡/, 'Empty workplace legend should show unit rent scale');
  assert.equal((emptyLegend.match(/class="nx-leg-sw" style/g) || []).length, 5, 'Rent legend should use 5 quantile-balanced sequential steps');
  assert.deepEqual([...map.UNIT_CUTS].sort((a, b) => a - b), [...map.UNIT_CUTS], 'Quantile rent cuts must be strictly ascending');
  assert.match(emptyLegend, /区均估算/, 'Rent legend should explain the district-average hatch');
  assert.match(fakeSvg.innerHTML, /url\(#nx-est\)/, 'District-average-only plates should carry the honesty hatch overlay');

  // 0b. Consumer renter-language default (38㎡ 1B1L monthly estimate) shows monthly estimate legend & pills
  store.state.sqm = 38;
  const estEval = engine.evaluateAll(store.state, store);
  const estLegend = map.render({ state: store.state, evalResult: estEval, store, theme, leftInset: 370 });
  assert.match(estLegend, /估月租：/, 'Area-based rent legend should include 估月租： subject prefix');
  assert.match(fakeSvg.innerHTML, /约¥[\d,]+/, 'Map pills should show estimated monthly rent when sqm > 0');

  // 1. After setting workplace: unlocks personalized score, alert badges, beacon & #1–#3 ranks
  store.state.work = '科兴科学园';
  store.state.limit = 75;
  store.state.sqm = 50;
  const evalResult = engine.evaluateAll(store.state, store);
  assert.equal(evalResult.hasWork, true);
  assert.equal(evalResult.topRankById.size, 3);
  const legend = map.render({ state: store.state, evalResult, store, theme, leftInset: 370 });
  assert.match(fakeSvg.innerHTML, /<rect width="100%" height="100%" fill="#ebe0c5" pointer-events="none"\/>/, 'Geo background rect must have pointer-events="none" so ocean clicks/double-taps hit #nx-svg');
  assert.match(fakeSvg.innerHTML, /class="nx-pill/);
  assert.doesNotMatch(fakeSvg.innerHTML, /class="nx-sig-dot"/, 'Map pills must not render cryptic bare red/green signal dots');
  assert.match(fakeSvg.innerHTML, /class="nx-alert-badge/, 'Default view should surface major surge/drop ! badges');
  assert.match(fakeSvg.innerHTML, /class="dest-beacon"/);
  assert.match(legend, /推荐分：/);
  assert.match(legend, /≥82/);

  // Macro view background rect must also have pointer-events="none"
  store.state.macroOpen = true;
  map.render({ state: store.state, evalResult, store, theme, leftInset: 370 });
  assert.match(fakeSvg.innerHTML, /<rect width="100%" height="100%" fill="#ebe0c5" pointer-events="none"\/>/, 'Macro background rect must have pointer-events="none"');
  store.state.macroOpen = false;

  // 1b. Exploration traces + line-focus exploration (transient, not persisted)
  const firstId = atlas.plates[0].id;
  store.state.seen.add(firstId);
  const line13 = atlas.plates.filter(p => (p.lines || []).includes('13')).map(p => p.id);
  assert.ok(line13.length >= 5, 'Line 13 should cross several plates');
  store.state.lineFocus = '13';
  store.state.lineFocusPlates = line13;
  const lineEval = engine.evaluateAll(store.state, store);
  // 西丽/南山沿线在默认镜头下位于侧栏背后，这里用无侧栏视口验证沿线标注
  map.render({ state: store.state, evalResult: lineEval, store, theme, leftInset: 0 });
  assert.match(fakeSvg.innerHTML, /class="line-focus"/, 'Focused metro line should be drawn in its line colour');
  assert.match(fakeSvg.innerHTML, /fill-opacity="0\.32"/, 'Plates off the focused line should fade back');
  assert.match(fakeSvg.innerHTML, /class="trace-seen"/, 'Opened plates should leave a dotted footprint trace');
  const pillIds = [...fakeSvg.innerHTML.matchAll(/class="nx-pill[^"]*" data-plate="([^"]+)"/g)].map(m => m[1]);
  assert.ok(pillIds.length > 0 && pillIds.every(id => line13.includes(id)), `Line focus should only label plates along the line (off-line: ${pillIds.filter(id => !line13.includes(id)).join(',')})`);
  store.state.lineFocus = '';
  store.state.lineFocusPlates = [];
  store.saveSession();
  assert.doesNotMatch(JSON.stringify(JSON.parse(ctx.localStorage.getItem('shenzhen-rent-atlas.v3.session'))), /lineFocus/, 'Line focus is a transient view and must not be persisted');
  assert.ok(JSON.parse(ctx.localStorage.getItem('shenzhen-rent-atlas.v3.session')).seen.includes(firstId), 'Explored plates persist locally');

  // 2. Enabling trend overlay in 图层 embeds YoY % into rent view pills without losing rent fill
  store.toggleLayer('trend');
  const trendLegend = map.render({ state: store.state, evalResult, store, theme, leftInset: 370 });
  assert.match(trendLegend, /年涨跌：/);
  assert.match(trendLegend, /&lt;-8%/);
  store.setFillLayer('rent');
  map.render({ state: store.state, evalResult, store, theme, leftInset: 370 });
  assert.match(fakeSvg.innerHTML, /[↑↓]\d+(\.\d)?%/, 'Rent view pills should embed trend delta when trend overlay is ON');

  // 3. Enabling premium & density & risks overlays renders migration arcs, density chips & 6-type risk icons
  store.toggleLayer('premium');
  const premLegend = map.render({ state: store.state, evalResult, store, theme, leftInset: 370 });
  assert.match(fakeSvg.innerHTML, /class="migration-arc"/);
  assert.match(premLegend, /性价比：/);
  assert.match(premLegend, /偏贵溢价/);

  store.toggleLayer('density');
  map.render({ state: store.state, evalResult, store, theme, leftInset: 370 });
  assert.match(fakeSvg.innerHTML, /人口 \d+\.\d+万\/km²/, 'Density overlay should add street population chips to plate pills');

  // Turning density OFF must truly hide population density chips even when zoomed in deeply
  store.toggleLayer('density');
  map.camera.control('in'); map.camera.control('in');
  map.render({ state: store.state, evalResult, store, theme, leftInset: 370 });
  assert.doesNotMatch(fakeSvg.innerHTML, /人口 \d+\.\d+万\/km²/, 'Turning off density layer must remove population chips even at close zoom');
  assert.match(fakeSvg.innerHTML, /data-tier="(?:full|compact|micro|muted)"/, 'Responsive pill placement should adapt footprint instead of hiding plates');
  map.camera.reset();

  store.toggleLayer('risks');
  map.render({ state: store.state, evalResult, store, theme, leftInset: 370 });
  assert.match(fakeSvg.innerHTML, /class="event-marker"/, 'Risks overlay should render 6-type vector risk markers');
  store.toggleLayer('risks');

  // 4. V1.0 decoupled noiseCorridors: selecting a plate MUST NOT silently draw/open global noiseCorridors; clicking a noise chip or toggling the layer renders cleanly!
  assert.equal(store.state.layers.noiseCorridors, false);
  store.state.selectedPlateId = 'p-pingzhou';
  map.render({ state: store.state, evalResult, store, theme, leftInset: 370 });
  assert.match(fakeSvg.innerHTML, /nx-pill is-active has-sub/, 'Selected plate should expand into 2-line rich banner');
  assert.doesNotMatch(fakeSvg.innerHTML, /class="noise-corridor/, 'Selecting a plate must NOT silently turn on or draw noise corridors when the layer is OFF');
  assert.equal(store.state.layers.noiseCorridors, false, 'Selecting a plate must never mutate noiseCorridors toggle');
  assert.doesNotMatch(fakeSvg.innerHTML, /class="micro-block"|class="micro-pin/, 'Sparse OSM micro-blocks and floating micro-community pins must be removed');
  assert.equal(typeof map.buildMiniSandbox, 'undefined', 'Redundant buildMiniSandbox must be removed');

  // Clicking a specific noise corridor chip highlights ONLY that corridor, and clears on exit
  store.state.selectedPlateId = '';
  store.state.selectedNoiseId = 'exp-baoan';
  map.render({ state: store.state, evalResult, store, theme, leftInset: 370 });
  assert.match(fakeSvg.innerHTML, /data-noise="exp-baoan"/, 'Explicitly selecting a noise corridor chip should highlight that corridor');
  assert.doesNotMatch(fakeSvg.innerHTML, /data-noise="rail-3-elevated"/, 'Explicitly selecting one noise corridor must not show unrelated corridors');
  store.state.selectedNoiseId = '';
  map.render({ state: store.state, evalResult, store, theme, leftInset: 370 });
  assert.doesNotMatch(fakeSvg.innerHTML, /class="noise-corridor/, 'Clearing selectedNoiseId must remove the temporary noise corridor');

  // Manual noiseCorridors layer toggle still works citywide and turns off cleanly
  store.toggleLayer('noiseCorridors');
  map.render({ state: store.state, evalResult, store, theme, leftInset: 370 });
  assert.match(fakeSvg.innerHTML, /data-noise="rail-4-elevated"/, 'Manual noiseCorridors toggle should render citywide elevated rail bands');
  store.toggleLayer('noiseCorridors');

  // 4b. Selecting p-hongshan at close zoom: blocked risk anchor dots MUST move into influenceLinesLayer (below green 红山6979 pill), never stamping over green label text!
  const hsPlate = engine.plateById.get('p-hongshan');
  assert.ok(hsPlate, 'p-hongshan plate should exist');
  map.camera.fit(hsPlate.bounds);
  store.state.selectedPlateId = 'p-hongshan';
  map.render({ state: store.state, evalResult, store, theme, leftInset: 370 });
  const hsGreenMatch = fakeSvg.innerHTML.match(/aria-label="红山6979[^"]*"[^>]*>[\s\S]*?<rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.-]+)" height="([\d.-]+)" rx="9" fill="#fffdf8"/);
  assert.ok(hsGreenMatch, 'Selecting p-hongshan should render 红山6979 green facility pill');
  const [, gx, gy, gw, gh] = hsGreenMatch.map(Number);
  const hsAfterGreen = fakeSvg.innerHTML.slice(hsGreenMatch.index + hsGreenMatch[0].length);
  for (const cm of hsAfterGreen.matchAll(/<g class="event-marker"[^>]*>([\s\S]*?)<\/g>/g)) {
    const cDot = cm[1].match(/<circle cx="([\d.-]+)" cy="([\d.-]+)" r="4\.2"/);
    if (cDot) {
      const cx = Number(cDot[1]), cy = Number(cDot[2]);
      const overlapsGreen = cx + 4.2 > gx && cx - 4.2 < gx + gw && cy + 4.2 > gy && cy - 4.2 < gy + gh;
      assert.equal(overlapsGreen, false, `Risk anchor dot (${cx},${cy}) in top influenceLayer must not overlap 红山6979 pill [${gx},${gy},${gx + gw},${gy + gh}]`);
    }
  }
  store.state.selectedPlateId = '';
  map.camera.reset();

  // 4c. Over-limit plate explicitly selected MUST still show estimated monthly rent, commute minutes & 超上限 badge (never bare 2-char name)
  const prevLimit = store.state.limit;
  store.state.peak = true;
  store.state.limit = 40;
  const tightEval = engine.evaluateAll(store.state, store);
  assert.equal(tightEval.plateRowById.get('p-pingzhou').eligible, false, 'Pingzhou should exceed 40-min morning peak limit to Kexing');
  store.state.selectedPlateId = 'p-pingzhou';
  map.render({ state: store.state, evalResult: tightEval, store, theme, leftInset: 370 });
  const pzActiveMatch = fakeSvg.innerHTML.match(/<g class="nx-pill is-active has-sub" data-plate="p-pingzhou"[\s\S]*?<\/g><\/g>/);
  assert.ok(pzActiveMatch, 'Selected over-limit Pingzhou should render 2-line active pill');
  assert.match(pzActiveMatch[0], /约¥[\d,]+\/月/, 'Selected over-limit plate must still display estimated monthly rent');
  assert.match(pzActiveMatch[0], /\d+分/, 'Selected over-limit plate must still display commute minutes');
  assert.match(pzActiveMatch[0], /超上限/, 'Selected over-limit plate sub-strip should indicate 超上限');
  store.state.selectedPlateId = '';

  // 4d. Selected metro station must render ABOVE plate pills (after all .nx-pill) so neighbor capsules never cover it
  const pzStPlate = engine.plateById.get('p-pingzhou');
  map.camera.fit(pzStPlate.bounds);
  map.render({ state: store.state, evalResult: tightEval, store, theme, leftInset: 370, selectedStation: '坪洲' });
  const lastPillIdx = fakeSvg.innerHTML.lastIndexOf('class="nx-pill');
  const selStationIdx = fakeSvg.innerHTML.indexOf('class="metro-st-pin is-sel"');
  assert.ok(selStationIdx > lastPillIdx && lastPillIdx > 0, 'Selected metro station marker must be layered above all plate pills');
  map.camera.reset();
  store.state.peak = false;
  store.state.limit = prevLimit;

  // 5. Mobile viewport: EVERY rendered plate pill must contain a real Chinese plate name (zero anonymous "69分" pills!), #1 留仙洞 stays visible with Top 1 badge, and real topInset/bottomInset prevent top/drawer clipping!
  const mobSvg = makeFakeSvg(390, 844);
  const mobMap = ctx.createNextMap(mobSvg, atlas, engine, timing, esc);
  store.setFillLayer('score');
  mobMap.render({ state: store.state, evalResult, store, theme, leftInset: 0, topInset: 236, bottomInset: 76 });
  assert.match(mobSvg.innerHTML, /is-top1[\s\S]*?#1[\s\S]*?留仙洞/, 'Mobile 390x844 overview with Kexing workplace must keep #1 留仙洞 visible with elevated Top 1 badge');
  const pillMatches = [...mobSvg.innerHTML.matchAll(/<g class="nx-pill[^"]*"[^>]*transform="translate\(([\d.-]+)\s+([\d.-]+)\)[^"]*"[^>]*>([\s\S]*?)<\/g>/g)];
  assert.ok(pillMatches.length >= 4, 'Mobile overview should render multiple visible plate pills');
  for (const m of pillMatches) {
    const py = Number(m[2]);
    assert.ok(py >= 230, `Mobile plate pill y=${py} must not clip behind top floating card (topInset=236)`);
    const texts = [...m[3].matchAll(/<text[^>]*>([^<]+)<\/text>/g)].map(t => t[1]).join(' ');
    assert.match(texts, /[\u4e00-\u9fff]{2,}/, `Mobile plate pill must retain a Chinese plate name instead of anonymous score: "${texts}"`);
    assert.doesNotMatch(texts.trim(), /^\d+分?$/, `Mobile plate pill must never be an anonymous score-only pill: "${texts}"`);
  }

  // 5b. Mobile drawer open (topInset=220, bottomInset=420): selected plate & every visible pill must stay cleanly between top card and drawer!
  store.state.selectedPlateId = 'p-liuxian';
  mobMap.render({ state: store.state, evalResult, store, theme, leftInset: 0, topInset: 220, bottomInset: 420 });
  const mobDrawerPills = [...mobSvg.innerHTML.matchAll(/<g class="nx-pill[^"]*"[^>]*transform="translate\(([\d.-]+)\s+([\d.-]+)\)[^"]*"/g)];
  assert.ok(mobDrawerPills.length >= 1, 'Selected plate should remain visible between mobile top card and bottom drawer');
  for (const m of mobDrawerPills) {
    const py = Number(m[2]);
    assert.ok(py >= 220 && py <= 424, `Mobile drawer-open pill y=${py} must stay inside safe clearance [220, 424]`);
  }
  store.state.selectedPlateId = '';

  // 6. Radial 10-min rings & affordable track isolation + multi-district honesty
  store.toggleLayer('commute');
  store.state.layout = 'radial';
  const radEval = engine.evaluateAll(store.state, store);
  map.render({ state: store.state, evalResult: radEval, store, theme, leftInset: 370 });
  assert.match(fakeSvg.innerHTML, /<rect width="100%" height="100%" fill="#ebe0c5" pointer-events="none"\/>/, 'Radial background rect must have pointer-events="none"');
  assert.match(fakeSvg.innerHTML, /10分/);

  store.state.layout = 'geo';
  store.setHousingTrack('affordable');
  const affEval = engine.evaluateAll(store.state, store);
  const city894 = affEval.affRowById.get('aff-city894');
  assert.equal(city894.project.multiDistrict, true);
  assert.equal(city894.route, null, 'Multi-district scattered affordable batch must not fabricate a single-point commute duration');
  const affLegend = map.render({ state: store.state, evalResult: affEval, store, theme, leftInset: 370 });
  assert.match(fakeSvg.innerHTML, /class="aff-pin"/);
  assert.match(fakeSvg.innerHTML, /多区分散/, 'Multi-district affordable batch pin must state 多区分散');
  assert.doesNotMatch(fakeSvg.innerHTML, /大鹏[^<]*\d+分|南澳[^<]*\d+分/, 'Affordable track must not render empty suburb commute spam');
  assert.match(affLegend, /申请中/);
});

test('Built index.html & dist/index.html obey subtraction, strict compliance (zero commercial URLs/single-listing quotes), offline CSP & zero missing DOM IDs', () => {
  const html = read('index.html');
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /height:\s*100dvh/);
  assert.match(html, /env\(safe-area-inset-bottom\)/);
  assert.match(html, /id="nx-sheet"/);
  assert.match(html, /id="nx-mobile-tabs"/);
  assert.match(html, /id="nx-work-anchor"/, 'V1.0 must separate fixed workplace anchor from plate search');
  assert.match(html, /id="nx-budget-chips"/, 'V1.0 must provide quick monthly budget chips');
  assert.match(html, /id="nx-adv-fold"/, 'V1.0 must tuck weights & secondary workplace inside 进阶设置');

  // V1.0 subtraction & anti-regression assertions
  assert.doesNotMatch(html, /id="nx-exit-focus"|renderExitFocus|focusSnapshot/, 'V1.0 must remove modal top exit-focus bar and camera snapshot locking');
  assert.doesNotMatch(html, /id="nx-radial-btn"/, 'V1.0 must remove top-right #nx-radial-btn and demote 时间靶图 into layer menu');
  assert.doesNotMatch(html, /id="nx-share-btn"/, 'Unrequested top-right share button must be removed');
  assert.doesNotMatch(html, /id="nx-cond-toggle-mob"/, 'Duplicate mobile filter button must be removed');
  assert.doesNotMatch(html, /nx-sandbox-card|buildMiniSandbox/, 'Redundant mini sandbox must be removed');

  // Bottom main view bar must have strictly 3 buttons: 推荐 / 租金 / 通勤
  const viewSegMatch = html.match(/id="nx-view-seg"[^>]*>([\s\S]*?)<\/div>/);
  assert.ok(viewSegMatch, 'Missing #nx-view-seg');
  const bottomBtns = [...viewSegMatch[1].matchAll(/data-fill-layer="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(bottomBtns, ['score', 'rent', 'commute'], 'Bottom bar must strictly keep only 3 views: score, rent, commute');

  const nextSources = ['themes.js', 'next-map.js', 'next-ui.js', 'template.html', 'next.css'].map(f => read('app/next/' + f)).join('\n');
  assert.doesNotMatch(nextSources, /zu\.ke\.com|ziroom\.com|leyoujia\.com|inboyu\.com|万科泊寓|龙湖冠寓|魔方公寓|微棠新青年|multiSourceRents/, 'Consumer UI must strictly exclude commercial platform links & brand-store quotes');
  assert.doesNotMatch(nextSources + '\n' + read('app/store.js'), /[\u{1F300}-\u{1FAFF}\u{2600}-\u{2604}\u{2607}-\u{260F}\u{2614}-\u{26FF}\u{2700}-\u{2712}\u{2714}-\u{27BF}\u{FE0F}]/u, 'Consumer UI & store must strictly avoid system color emojis');
  assert.doesNotMatch(nextSources, /右键可直接设为|右键直接设为|右键设为/, 'V1.0 must remove all right-click gatekeeping hints');
  assert.doesNotMatch(nextSources, /同程高溢价|邻园高溢价|平峰|data-toggle-ref|nx-ref-card|data-toggle-hub|nx-sig-dot/, 'V1.0 must eliminate jargon, parallel baseline comparison, hub-exemption button and bare signal dots');
  assert.match(nextSources, /按单价[\s\S]*25㎡[\s\S]*35㎡[\s\S]*50㎡[\s\S]*70㎡/, 'V1.0 area shortcuts must use honest pure-area presets without misleading room-count pricing');
  assert.match(nextSources, /早高峰[\s\S]*平时/, 'V1.0 peak switcher must use clean 早高峰 / 平时 segment');
  assert.match(html, /id="nx-cond-apply"/, 'Condition panel must include live recommendation CTA button');
  assert.match(nextSources, /nx-result-banner/, 'Recommendation list must feature high-priority Quest Result Banner');
  assert.match(nextSources, /is-hover-link/, 'Recommendation list must highlight hovered plates on the map');
  assert.doesNotMatch(nextSources, /data-pk-plate-select/, 'V1.5 must replace 117-item native plate <select> with quick search + chips');
  assert.match(nextSources, /nx-room-more/, 'V1.5 5-second room form must tuck secondary fields into collapsible details');
  assert.match(nextSources, /data-util-mode/, 'V1.5 5-second room form must use segmented utility mode buttons');
  assert.match(nextSources, /data-star-key/, 'V1.5 5-second room form must use interactive 1-5 star picker');
  assert.match(nextSources, /nx-trip-bar/, 'V1.5 watchlist must include weekend trip progress bar');
  assert.match(nextSources, /data-copy-pk/, 'V1.5 comparison board must include local summary copy action');
  assert.match(nextSources, /data-export-pk-img/, 'V1.5 comparison board must include local Canvas PNG export action');
  assert.match(nextSources, /nx-aff-intro/, 'V1.5 affordable track must include plain-language intro banner');
  assert.match(nextSources, /data-dismiss-aff-intro/, 'V1.5 affordable intro banner must be dismissible');
  assert.match(nextSources, /收藏与看房/, 'Desktop tab must be renamed to 收藏与看房');
  assert.match(nextSources, /收藏看房/, 'Mobile bottom tab must be renamed to 收藏看房');
  assert.match(nextSources, /data-adv-view="radial"[^>]*>时间靶图/, 'Radial view must be tucked into 图层 -> 进阶分析视角 as 时间靶图');
  assert.match(read('app/next/next.css'), /-webkit-line-clamp:\s*2/, '4-dim explanations should allow up to 2 lines instead of 1-line ellipsis');
  assert.match(read('app/next/next.css'), /\[data-active-mob-tab="pk"\]\s+#nx-work-anchor/, 'Mobile 收藏看房 tab must hide redundant workplace search header');
  assert.doesNotMatch(read('app/next/next-ui.js'), /data-map-filter|data-map-preset|地图底色/, 'Layer popover must drop 6 reference toggles and duplicate 地图底色 row');

  // Full-text compliance guard across BOTH index.html AND dist/index.html (zero commercial rental platform URLs or brand quotes)
  const commercialHostRe = /(?:58\.com|anjuke\.com|fang\.com|ke\.com|lianjia\.com|ziroom\.com|leyoujia\.com|inboyu\.com|5i5j\.com)/i;
  const commercialNameRe = /(?:安居客|58同城|房天下|万科泊寓|龙湖冠寓|魔方公寓|微棠新青年)/;
  const checkFiles = ['index.html'];
  if (fs.existsSync(path.join(root, 'dist', 'index.html'))) checkFiles.push('dist/index.html');
  for (const rel of checkFiles) {
    const body = read(rel);
    assert.doesNotMatch(body, commercialHostRe, `${rel} must contain ZERO commercial rental platform domains`);
    assert.doesNotMatch(body, commercialNameRe, `${rel} must contain ZERO commercial rental platform names`);
    const aMatch = body.match(/<script type="application\/json" id="atlas-v3-data">([\s\S]*?)<\/script>/);
    assert.ok(aMatch, `${rel} must embed atlas-v3-data`);
    const embeddedAtlas = JSON.parse(aMatch[1]);
    for (const pl of embeddedAtlas.plates) {
      assert.equal(pl.multiSourceRents, undefined, `${rel} must strip multiSourceRents from plates`);
      for (const t of Object.values(pl.trend || {})) {
        assert.equal(t?.url, undefined, `${rel} must strip commercial trend URLs`);
      }
    }
    for (const p of embeddedAtlas.places) {
      for (const r of p.rents || []) {
        assert.notEqual(r.grain, 'project', `${rel} must strip single-listing project quotes so they never masquerade as plate reference intervals`);
        assert.doesNotMatch(String(r.source || ''), commercialHostRe, `${rel} place rent source must not contain commercial platform URLs`);
      }
    }
  }

  // Brand lockup, reserved multi-city slot, inline offline SVG favicon & pure-vector icon.svg
  const iconSvg = read('icon.svg');
  assert.match(iconSvg, /^<svg[^>]+viewBox="0 0 512 512"/);
  assert.ok(Buffer.byteLength(iconSvg, 'utf8') <= 1536, 'icon.svg should remain lightweight pure vector (< 1.5 KB)');
  assert.doesNotMatch(iconSvg, /<image|xlink:href|data:image\/png/i, 'icon.svg must be 100% pure vector');
  assert.match(html, /<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,/, 'Offline HTML must embed inline data-URI SVG favicon');
  assert.match(html, /<title>租房地图 · 深圳<\/title>/);
  assert.match(html, /class="nx-brand-ico"/);
  assert.match(html, /<span class="nx-brand">租房地图<\/span>/);
  assert.match(html, /id="nx-city-slot"[^>]*>深圳<\/span>/);

  const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
  const ui = read('app/next/next-ui.js');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.equal(scripts.length, 1);
  new vm.Script(scripts[0], { filename: 'flagship-inline.js' });
  assert.match(ui, /ensureModeReady/, 'next-ui.js must lazily trigger bus/drive decompression when switching modes');
  assert.match(ui, /contextmenu/, 'next-ui.js must silently preserve right-click shortcut for power users');
  assert.match(ui, /selectStation/, 'next-ui.js must open a lightweight card on left-click/tap of metro stations');
  assert.match(ui, /function hideHover\(\)/, 'next-ui.js must provide hideHover() to dismiss stuck hover cards on click/selection/Esc');
  assert.match(ui, /年暴涨\$\{rawNum\}/, 'next-ui.js must merge surge/drop alert with trend delta to avoid duplicate percentages');
  assert.match(ui, /cleanCopy/, 'next-ui.js must replace legacy 本板块 copy with 本片区 at render time');
  assert.match(ui, /currentMapInsets/, 'next-ui.js must measure real mobile topInset/bottomInset for map collision avoidance');
  assert.match(ui, /state\.sqm = 35[\s\S]*state\.peak = true/, 'next-ui.js must default first-time consumer sessions to 35㎡ & morning peak');
  assert.match(ui, /housingTrack === 'affordable'/, 'next-ui.js renderTopView must switch list to affordable projects in affordable track');
  const clearSelMatch = ui.match(/function clearSelection\(\)\s*\{([\s\S]*?)\n    \}/);
  assert.ok(clearSelMatch, 'next-ui.js must define clearSelection()');
  assert.doesNotMatch(clearSelMatch[1], /camera\.restore|fitIntoSafeArea/, 'clearSelection() must never snap or restore the map camera back to citywide');
  assert.doesNotMatch(html, /<feMorphology|<feDropShadow/, 'index.html must eliminate CPU SVG filters feMorphology & feDropShadow for 60fps pan/zoom');
  assert.doesNotMatch(read('app/next/next.css'), /vector-effect:\s*none/, 'Panning CSS must never strip non-scaling-stroke or borders explode when zoomed in');
  assert.match(read('app/next/next-map.js'), /reuseGeo/, 'next-map.js should keep static .v3-geo DOM persistent across pan/zoom settles');
  assert.match(read('app/next/next-map.js'), /labelScaleFor/, 'next-map.js should smoothly enlarge map typography as user zooms into neighborhoods');
  assert.match(html, /id="nx-viewport-plate"/, 'V2.0 Plan C: non-modal top viewport plate pill must exist');
  assert.match(read('app/next/next-map.js'), /class="plate-rim"/, 'V2.0 Plan A: close-zoom watercolor inner rim must render without CPU SVG filters');
  assert.match(read('app/next/next-map.js'), /viewportCenterPlate/, 'V2.0 Plan C: map must expose exact ray-casting viewportCenterPlate lookup');

  assert.match(ui, /captureRoomFormDraft/, 'Task B: next-ui.js must capture and preserve room-form drafts across refreshes and resize');
  assert.match(ui, /data-confirm-delete-room/, 'Task B: room deletion must require explicit two-step inline confirmation');
  assert.match(ui, /closest\?\.\('\[role="button"\]'\)/, 'Task B: keyboard Enter/Space must activate [role="button"] rows and map elements');
  assert.match(ui, /evalResult\.modeError/, 'Task B: next-ui.js must surface explicit modeError guidance instead of silent empty results');
  assert.match(read('app/next/next-map.js'), /无公交/, 'Task B: map pill must distinguish unreachable bus routes instead of mislabeling 超上限');

  const dynamicIds = new Set(['nx-btn-export', 'nx-input-import']);
  for (const m of ui.matchAll(/\$\('#([\w-]+)'\)|getElementById\('([\w-]+)'\)/g)) {
    const id = m[1] || m[2];
    if (!dynamicIds.has(id)) assert.ok(htmlIds.has(id), `Missing DOM id #${id} in app/next/template.html`);
  }
});

test('Task B store resilience: storage write-failure honesty, corrupt cache warning, bad JSON import guard & multi-tab sync preserving seen', () => {
  // 1. Storage write failure (e.g., iOS private browsing / QuotaExceededError) must surface explicit failure status
  const failCtx = vm.createContext({
    window: {},
    localStorage: {
      getItem: () => null,
      setItem: () => { throw new Error('QuotaExceededError'); },
    },
  });
  failCtx.window = failCtx;
  vm.runInContext(read('app/store.js'), failCtx);
  const failStore = failCtx.createV3Store(() => {});
  failStore.saveRoom({ plateId: 'p-liuxian', plateName: '留仙洞', title: '测试房源 101', rent: 3000 });
  assert.equal(failStore.isStorageOk(), false, 'Store must report storageOk=false when localStorage.setItem throws');
  assert.match(failStore.state.status, /写入失败/, 'saveRoom must warn explicitly when storage write fails');
  assert.doesNotMatch(failStore.state.status, /^已记录看房卡片/, 'saveRoom must never falsely claim persistence on write error');
  failStore.toggleSave('p-liuxian', '留仙洞片区');
  assert.match(failStore.state.status, /写入失败/, 'toggleSave must warn explicitly when storage write fails');

  // 2. Corrupt cache on boot & invalid JSON import must not crash or erase existing data
  const corruptStore = bootNext({
    'shenzhen-rent-atlas.rooms.v1': '{broken json',
  }).store;
  assert.ok(corruptStore.getLoadWarnings().length >= 1, 'Corrupt localStorage JSON must be recorded in loadWarnings');
  assert.match(corruptStore.state.status, /损坏/, 'Corrupt localStorage JSON must surface a warning status on boot');
  corruptStore.toggleSave('p-liuxian', '留仙洞片区');
  assert.throws(() => corruptStore.importBackup('{not-valid-json'), /有效的 JSON/, 'Corrupt import file must throw clear Chinese error');
  assert.equal(corruptStore.isSaved('p-liuxian'), true, 'Failed import must never corrupt existing saved entries');

  // 3. Multi-tab storage sync must merge rooms, journal AND union seen traces without overwriting either tab
  const shared = new Map();
  const listenersA = [];
  const makeTabCtx = (listeners) => {
    const c = vm.createContext({
      window: {},
      addEventListener: (ev, fn) => { if (ev === 'storage') listeners.push(fn); },
      localStorage: {
        getItem: k => shared.get(k) ?? null,
        setItem: (k, v) => shared.set(k, String(v)),
      },
    });
    c.window = c;
    vm.runInContext(read('app/store.js'), c);
    return c;
  };
  let tabAChanges = 0;
  const tabA = makeTabCtx(listenersA).createV3Store(() => { tabAChanges++; });
  const tabB = makeTabCtx([]).createV3Store(() => {});

  // Tab A explores p-liuxian; Tab B explores p-pingzhou, stars p-pingzhou & saves a room
  tabA.state.seen.add('p-liuxian');
  tabA.saveSession();
  tabB.state.seen.add('p-pingzhou');
  tabB.saveSession();
  tabB.toggleSave('p-pingzhou', '坪洲片区');
  tabB.saveRoom({ plateId: 'p-pingzhou', plateName: '坪洲', title: '跨标签实测房 602', rent: 2600 });

  // Fire storage events on Tab A
  for (const fn of listenersA) {
    fn({ key: 'shenzhen-rent-atlas.journal.v1' });
    fn({ key: 'shenzhen-rent-atlas.rooms.v1' });
    fn({ key: 'shenzhen-rent-atlas.v3.session' });
  }
  assert.ok(tabAChanges >= 3, 'Tab A should react to cross-tab storage events');
  assert.equal(tabA.isSaved('p-pingzhou'), true, 'Tab A should receive bookmark saved in Tab B');
  assert.equal(tabA.listRooms().some(r => r.title === '跨标签实测房 602'), true, 'Tab A should receive room saved in Tab B');
  assert.equal(tabA.state.seen.has('p-liuxian'), true, 'Tab A must keep its own explored seen trace');
  assert.equal(tabA.state.seen.has('p-pingzhou'), true, 'Tab A must merge Tab B explored seen trace');
});

test('V2.0 Plan A+C runtime: semantic zoom watercolor inner rim at close zoom and exact ray-casting viewportCenterPlate', () => {
  const { store, engine, ctx } = bootNext();
  const theme = ctx.NEXT_THEME;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fakeSvg = makeFakeSvg(1440, 900);
  const map = ctx.createNextMap(fakeSvg, atlas, engine, timing, esc);
  store.state.work = '科兴科学园';
  store.state.sqm = 35;
  const ev = engine.evaluateAll(store.state, store);

  // 1. Overview (k < 2.8): full Hyrule blocks, zero plate-rim, viewportCenterPlate returns null
  map.camera.reset();
  let lastVpHit = 'unset';
  map.setViewportHook(hit => { lastVpHit = hit; });
  map.render({ state: store.state, evalResult: ev, store, theme, leftInset: 370 });
  assert.match(fakeSvg.innerHTML, /data-rim-tier="0"/, 'Citywide overview must use rim tier 0 (full Hyrule blocks)');
  assert.doesNotMatch(fakeSvg.innerHTML, /class="plate-rim"/, 'Overview must not render close-zoom plate rims');
  assert.equal(lastVpHit, null, 'Overview must hide non-modal top viewport plate pill');

  // 2. Deep close-up on 留仙洞 (camZoom >= 3.2): clears interior fill opacity & renders clipped watercolor inner rim + exact center hit!
  const lx = engine.plateById.get('p-liuxian');
  map.camera.fit(lx.bounds);
  map.camera.control('in');
  map.camera.control('in');
  map.render({ state: store.state, evalResult: ev, store, theme, leftInset: 0 });
  assert.match(fakeSvg.innerHTML, /data-rim-tier="2"/, 'Deep neighborhood zoom must switch to rim tier 2');
  assert.match(fakeSvg.innerHTML, /class="plate-rim" clip-path="url\(#pc-p-liuxian\)"/, 'Close zoom must render clipped colored-pencil inner rim for 留仙洞');
  assert.ok(lastVpHit?.row?.plate?.id, 'Close zoom must report a real viewport-center plate via ray-casting');
  assert.equal(lastVpHit.row.plate.id, 'p-liuxian', 'Centered close zoom on 留仙洞 bounds must resolve p-liuxian');

  // 3. Mobile 390x844 close zoom must also trigger rim tier 2 & viewportCenterPlate via resolution-independent camZoom!
  const mobSvg = makeFakeSvg(390, 844);
  const mobMap = ctx.createNextMap(mobSvg, atlas, engine, timing, esc);
  let mobVpHit = 'unset';
  mobMap.setViewportHook(hit => { mobVpHit = hit; });
  mobMap.camera.fit(lx.bounds);
  mobMap.render({ state: store.state, evalResult: ev, store, theme, leftInset: 0, topInset: 62, bottomInset: 76 });
  assert.match(mobSvg.innerHTML, /data-rim-tier="2"/, 'Mobile 390x844 close zoom on 留仙洞 must switch to rim tier 2 via camZoom');
  assert.match(mobSvg.innerHTML, /class="plate-rim" clip-path="url\(#pc-p-liuxian\)"/, 'Mobile close zoom must render clipped inner watercolor rim');
  assert.equal(mobVpHit?.row?.plate?.id, 'p-liuxian', 'Mobile close zoom centered on 留仙洞 must resolve p-liuxian in viewportCenterPlate');

  // 4. Optional launcher Style D liveTiles mode: makes SVG backdrop transparent at close zoom, stays opaque offline
  map.render({ state: store.state, evalResult: ev, store, theme, leftInset: 0, liveTiles: false });
  assert.match(fakeSvg.innerHTML, /data-live-tiles="0"/, 'Offline render must keep liveTiles disabled');
  map.render({ state: store.state, evalResult: ev, store, theme, leftInset: 0, liveTiles: true });
  assert.match(fakeSvg.innerHTML, /data-live-tiles="1"/, 'Launcher Style D close zoom must enable liveTiles transparency');
  assert.match(fakeSvg.innerHTML, /<rect width="100%" height="100%" fill="#ebe0c5" fill-opacity="0"/, 'Style D close zoom must let warm-parchment tiles shine through SVG backdrop');
});

test('Feature 2A+2B: honest community-vs-village housingGap across all 117 plates and strict offline CSP for Style D', () => {
  const html = read('index.html');
  assert.match(html, /img-src data:;/, 'Standalone index.html must preserve strict offline CSP img-src data:;');
  assert.match(html, /id="nx-tile-layer"/, 'Template must contain Style D tile layer container behind SVG');
  assert.match(html, /nx-gap-card/, 'UI must include community-vs-village rent contrast card');
  assert.match(html, /data-gap-room/, 'Corridor housingGap card must support room-scale toggle');

  const corridorPlates = atlas.plates.filter(p => p.housingGap?.grain === 'corridor');
  const districtPlates = atlas.plates.filter(p => p.housingGap?.grain === 'district');
  assert.equal(corridorPlates.length + districtPlates.length, atlas.plates.length, 'Every plate must carry an honest housingGap entry');
  assert.ok(corridorPlates.length >= 25, `Expected >=25 hot corridor plates with community-vs-village bands, got ${corridorPlates.length}`);

  const lx = atlas.plates.find(p => p.id === 'p-liuxian');
  assert.equal(lx.housingGap.grain, 'corridor');
  assert.ok(lx.housingGap.rooms['1'].some(r => r.type === 'village') && lx.housingGap.rooms['1'].some(r => r.type === 'modernEstate'), '留仙洞 must compare 城中村 vs 电梯小区');
  const fanshen = atlas.plates.find(p => p.id === 'p-fanshen');
  assert.equal(fanshen.housingGap.grain, 'corridor', '翻身 must inherit 新安 corridor housingGap bands');
  const bj = atlas.plates.find(p => p.id === 'p-bujicenter');
  assert.equal(bj.housingGap.grain, 'district', '布吉中心 must fall back honestly to district grain');
  assert.equal(bj.housingGap.districtRef.villageRange, null, '龙岗区 missing current village range must remain null (never fabricated)');
  assert.ok(Array.isArray(bj.housingGap.districtRef.refs2022), '龙岗区 fallback must preserve 2022 official housing bureau baseline');

  // Verify built index.html sanitized housingGap JSON contains zero commercial platform names
  const m = html.match(/<script[^>]*\bid="atlas-v3-data"[^>]*>([\s\S]*?)<\/script>/);
  assert.ok(m, 'Missing embedded atlas-v3-data');
  const embedded = JSON.parse(m[1]);
  const gapBlob = JSON.stringify(embedded.plates.map(p => p.housingGap));
  assert.doesNotMatch(gapBlob, /安居客|58同城|房天下|贝壳|链家|自如|乐有家|58\.com|anjuke\.com/, 'Sanitized housingGap must never leak commercial platform names or URLs');

  // Verify embedded version badge, changelog modal & dist/meta.json appVersion
  assert.match(html, /id="nx-ver-btn"/, 'Brand bar must display clickable version badge');
  assert.match(html, /id="nx-changelog-modal"/, 'Page must embed changelog modal');
  const relMatch = html.match(/<script[^>]*\bid="release-data"[^>]*>([\s\S]*?)<\/script>/);
  assert.ok(relMatch, 'Missing embedded release-data changelog JSON');
  const rel = JSON.parse(relMatch[1]);
  assert.match(rel.current, /^v\d+\.\d+/, 'Current release version must follow vX.Y format');
  assert.ok(Array.isArray(rel.releases) && rel.releases.length >= 4, 'Changelog must include release history');
  const metaPath = path.join(root, 'dist', 'meta.json');
  if (fs.existsSync(metaPath)) {
    const meta = JSON.parse(read('dist/meta.json'));
    assert.equal(meta.appVersion, rel.current, 'dist/meta.json appVersion must stay in sync with sources/changelog.json');
  }
  assert.equal(rel.author, 'keemor01', 'Release metadata must credit author keemor01');
});

test('WCAG 2.1 AA contrast & accessibility regression guard (macro badges, metro inks, global tokens, focus & ARIA)', () => {
  const { store, engine, ctx } = bootNext();
  const theme = ctx.NEXT_THEME;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // WCAG 2.1 relative luminance & contrast helper
  const relLum = hex => {
    const h = hex.replace('#', '');
    const rgb = [0, 2, 4].map(i => {
      const c = parseInt(h.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  };
  const contrast = (a, b) => {
    const l1 = relLum(a), l2 = relLum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };

  // 1. All 5 core CSS tokens must pass WCAG AA (>= 4.5:1) on primary light surface #fbfbf9
  for (const key of ['--muted', '--accent', '--good', '--warm', '--gold']) {
    const r = contrast(theme.css[key], '#fbfbf9');
    assert.ok(r >= 4.5, `CSS token ${key}=${theme.css[key]} on #fbfbf9 must be >= 4.5:1, got ${r.toFixed(2)}:1`);
  }

  // 2. All 17 Shenzhen Metro line badges with metroInk() must pass WCAG AA (>= 4.5:1)
  const { METRO_COLORS, metroInk } = ctx.NextEventIcons;
  for (const [line, bg] of Object.entries(METRO_COLORS)) {
    const fg = metroInk(line);
    const r = contrast(fg, bg);
    assert.ok(r >= 4.5, `Metro line ${line} (${fg} on ${bg}) must pass WCAG AA >= 4.5:1, got ${r.toFixed(2)}:1`);
  }

  // 3. renderMacro must wrap every district label in high-contrast warm-white badge (solving dark burgundy Nanshan/Futian!)
  const fakeSvg = makeFakeSvg(1440, 900);
  const map = ctx.createNextMap(fakeSvg, atlas, engine, timing, esc);
  store.state.macroOpen = true;
  store.state.macroMetric = 'community';
  const ev = engine.evaluateAll(store.state, store);
  map.render({ state: store.state, evalResult: ev, store, theme, leftInset: 370 });
  assert.match(fakeSvg.innerHTML, /class="nx-macro-badge"/, 'Macro district labels must render inside high-contrast badge pills');
  assert.match(fakeSvg.innerHTML, /nx-macro-badge[\s\S]*?南山[\s\S]*?118元\/㎡/, 'Nanshan macro badge must display readable label & value');

  // 4. HTML semantics, keyboard order, focus visibility & About/Disclaimer colophon
  const html = read('index.html');
  const css = read('app/next/next.css');
  assert.match(html, /<h1 class="sr-only">租房地图 · 深圳<\/h1>/, 'Page must include top-level h1 heading');
  assert.match(html, /class="nx-skip-link"/, 'Page must provide Skip Link for keyboard users');
  assert.ok(html.indexOf('id="nx-sheet"') < html.indexOf('id="nx-svg"'), 'Side sheet must precede SVG in DOM order to prevent 187-Tab keyboard trap');
  assert.doesNotMatch(css, /#nx-svg\s+:focus\s*\{\s*outline:\s*none;\s*\}/, 'SVG focus outline must never be unconditionally suppressed');
  assert.match(css, /:focus-visible/, 'CSS must style explicit :focus-visible rings');
  assert.match(css, /prefers-reduced-motion:\s*reduce/, 'CSS must honor prefers-reduced-motion');
  assert.doesNotMatch(html, /role="tablist"/, 'Segmented toggle controls using aria-pressed must not misuse role="tablist"');
  assert.match(html, /在联系中介之前，先把这座城市看明白|零广告 · 零商业房源/, 'About modal must include geek manifesto and zero-ad/zero-listing disclaimer');
});

test('v2.3 performance regression guard: GPU overscan pan/zoom, viewport-culled close rims, zero zoomed dasharray & cached mobile insets', () => {
  const { store, engine, ctx } = bootNext();
  const theme = ctx.NEXT_THEME;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 1. Deep close zoom on 留仙洞 must cull off-screen clipPaths & .plate-rim (far fewer than all 117 plates)
  const fakeSvg = makeFakeSvg(1440, 900);
  const map = ctx.createNextMap(fakeSvg, atlas, engine, timing, esc);
  const ev = engine.evaluateAll(store.state, store);
  const lx = atlas.plates.find(p => p.id === 'p-liuxian');
  const padX = (lx.bounds[2] - lx.bounds[0]) * 0.2;
  const padY = (lx.bounds[3] - lx.bounds[1]) * 0.2;
  map.camera.fit([lx.bounds[0] - padX, lx.bounds[1] - padY, lx.bounds[2] + padX, lx.bounds[3] + padY]);
  map.render({ state: store.state, evalResult: ev, store, theme, leftInset: 370 });

  const clipCount = (fakeSvg.innerHTML.match(/<clipPath id="pc-/g) || []).length;
  const rimCount = (fakeSvg.innerHTML.match(/class="plate-rim"/g) || []).length;
  assert.ok(clipCount >= 1 && clipCount < 60, `Deep close zoom must viewport-cull plate clipPaths (<60 of 117), got ${clipCount}`);
  assert.ok(rimCount >= 1 && rimCount < 60, `Deep close zoom must viewport-cull .plate-rim (<60 of 117), got ${rimCount}`);
  assert.doesNotMatch(fakeSvg.innerHTML, /class="plate-shape"[^>]*stroke-dasharray=/, 'Close-zoom plate borders must not apply stroke-dasharray across zoomed polygons (prevents 40ms+ Skia GPU flush stall)');

  // 2. Source-level invariants for GPU compositor pan/zoom & zero forced layout thrashing
  const mapSrc = read('app/next/next-map.js');
  const camSrc = read('app/map-camera.js');
  const uiSrc = read('app/next/next-ui.js');
  const cssSrc = read('app/next/next.css');
  assert.match(mapSrc, /svg\.style\.transform\s*=\s*`matrix\(/, 'next-map.js must pan/zoom via GPU CSS transform on overscanned #nx-svg');
  assert.match(mapSrc, /lastHitPlateId/, 'viewportCenterPlate must use O(1) last-hit plate cache during drag');
  assert.match(camSrc, /if\(!dragged\)\{\s*settleTimer=setTimeout/, 'map-camera.js must not fire 150ms settle repaint mid-drag while pointer is held');
  assert.match(uiSrc, /lastMapInsets\.topInset/, 'updateViewportPlate must read cached mobile topInset instead of calling getBoundingClientRect per drag frame');
  assert.match(uiSrc, /hCard\.style\.transform\s*=\s*`translate3d\(/, 'Hover card must move via GPU translate3d instead of mutating left/top layout');
  assert.match(cssSrc, /#nx-svg\s*\{[\s\S]*?will-change:\s*transform;/, '#nx-svg must stay GPU-promoted via will-change: transform');
});

test('v2.4 UX & livability dimensions: multi-factor environment score, 更多 popover, distinct palettes, line focus highlight & desktop metro switcher', () => {
  const { store, engine, ctx } = bootNext();
  const theme = ctx.NEXT_THEME;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 1. Upgraded livability (environment) must account for positive (density/parks/mountains/water) & negative (noise corridors/pollution/risks) factors + combined livable score
  const ev = engine.evaluateAll(store.state, store);
  const byName = nm => ev.plateRows.find(r => r.plate.name === nm);
  const dh = byName('东湖');
  const xl = byName('西丽中心');
  const szn = byName('深圳北·民治');
  const ht = byName('后亭·步涌');
  assert.ok(dh?.fit?.dimensions?.environment?.score >= 82, `东湖 (梧桐山+绿道+优级空气) should score >=82 on livability, got ${dh?.fit?.dimensions?.environment?.score}`);
  assert.ok(dh.fit.dimensions.environment.pros.some(s => s.includes('梧桐山')), '东湖 environment pros should cite nearby 梧桐山');
  assert.ok(xl?.fit?.dimensions?.environment?.pros.some(s => s.includes('公园') || s.includes('生态长廊') || s.includes('塘朗山')), '西丽中心 environment pros should cite green/mountain assets');
  assert.ok(szn?.fit?.dimensions?.environment?.score <= 65, `深圳北·民治 (multi-elevated noise + rail hub + dense village) should stay <=65 on livability, got ${szn?.fit?.dimensions?.environment?.score}`);
  assert.ok(szn.fit.dimensions.environment.cons.some(s => s.includes('噪声')), '深圳北·民治 environment cons should explicitly cite elevated noise corridors');
  assert.ok(ht?.fit?.dimensions?.environment?.cons.some(s => s.includes('污染')), '后亭·步涌 environment cons should explicitly cite industrial pollution');
  assert.equal(xl.fit.livable.score, Math.round((xl.fit.dimensions.environment.score + xl.fit.dimensions.convenience.score) / 2), 'Combined livable (品质) score must average environment & convenience');

  // 2. Zero-workplace access to livable / environment / convenience map views with distinct palettes & legends
  const fakeSvg = makeFakeSvg(1440, 900);
  const map = ctx.createNextMap(fakeSvg, atlas, engine, timing, esc);
  for (const [layer, legRe, pillRe] of [
    ['livable', /品质\(宜居\+便利\)/, /品质\d+/],
    ['environment', /宜居\(噪\/污\/密\/绿\)/, /宜居\d+/],
    ['convenience', /便利\(轨交\/商圈\)/, /便利\d+/],
  ]) {
    store.state.fillLayer = layer;
    const leg = map.render({ state: store.state, evalResult: ev, store, theme, leftInset: 370 });
    assert.equal(map.effectiveFill(store.state, ev), layer, `${layer} must work without setting workplace`);
    assert.match(leg, legRe, `${layer} legend must display clear criteria`);
    assert.match(fakeSvg.innerHTML, pillRe, `${layer} map pills must display ${layer} score`);
  }

  // 3. Line focus must desaturate off-line plates to neutral parchment & add metro-colored perimeter highlight on on-line plates
  store.state.fillLayer = 'rent';
  store.state.lineFocus = '7';
  store.state.lineFocusPlates = atlas.plates.filter(p => (p.lines || []).includes('7')).map(p => p.id);
  map.render({ state: store.state, evalResult: ev, store, theme, leftInset: 370 });
  assert.match(fakeSvg.innerHTML, /class="line-focus-plates"/, 'Active line focus must render dedicated perimeter outlines for on-line plates');
  assert.match(fakeSvg.innerHTML, /fill="#e2d8c0"/, 'Off-line plates must desaturate to neutral parchment so focused corridor stands out');

  // 4. Desktop metro line switcher wraps cleanly (no hidden horizontal scrollbar) + bottom 更多 popover markup
  const html = read('index.html');
  const css = read('app/next/next.css');
  const ui = read('app/next/next-ui.js');
  assert.match(html, /id="nx-dim-more-btn"/, 'Bottom dimension switcher must provide 更多 button');
  assert.match(html, /id="nx-dim-pop"[\s\S]*?data-fill-layer="livable"[\s\S]*?data-fill-layer="environment"[\s\S]*?data-fill-layer="convenience"/, '更多 popover must include 品质(宜居+便利), 宜居环境 & 生活便利');
  assert.match(css, /\.nx-line-chips\.is-switcher\s*\{[^}]*flex-wrap:\s*wrap;/, 'Line panel metro switcher must wrap so desktop mouse users can click all 16 lines');
  assert.match(ui, /data-line-scroll/, 'Compact metro strip must provide clickable left/right scroll arrows');
  assert.match(ui, /strip\.scrollLeft\s*\+=\s*ev\.deltaY/, 'Compact metro strip must support desktop mouse-wheel horizontal scrolling');
});

test('v2.5 citywide data expansion: 100% rail-served plates have micro-communities, 880+ destinations, 20+ noise corridors & community search/quick-log', () => {
  const { engine } = bootNext();

  // 1. All rail-served plates (112/112 across all 10 districts) must carry representative micro-communities
  const railPlates = atlas.plates.filter(p => p.station);
  const coveredRail = railPlates.filter(p => (p.microIds || []).length > 0);
  assert.equal(coveredRail.length, railPlates.length, `All ${railPlates.length} rail-served plates must have representative micro-communities`);
  assert.ok(atlas.microCommunities.length >= 250, `Expected >=250 microCommunities, got ${atlas.microCommunities.length}`);
  assert.ok(atlas.destinations.length >= 880, `Expected >=880 destinations, got ${atlas.destinations.length}`);
  assert.ok(atlas.noiseCorridors.length >= 20, `Expected >=20 noise corridors, got ${atlas.noiseCorridors.length}`);

  // 2. Newly added iconic workplaces, universities, hospitals & estates resolve cleanly across all 10 districts
  for (const q of ['比亚迪全球总部', '香港中文大学（深圳）', '中山大学（深圳校区）', 'K11 ECOAST（太子湾）', '保利上城', '百仕达花园', '龙光玖龙台', '宏发世纪城', '大冲城市花园', '星河时代']) {
    const d = engine.resolveDestination(q);
    assert.ok(d && Array.isArray(d.coord) && d.coord.length === 2, `Should resolve v2.5 destination/community: ${q}`);
  }

  // 3. UI wires community-direct search & one-click 记这套 room form prefill
  const ui = read('app/next/next-ui.js');
  assert.match(ui, /小区 \/ 住区直达/, 'Omni search must include direct residential community results');
  assert.match(ui, /nx-micro-log-btn[\s\S]*?data-prefill-type/, 'Micro-community rows must expose one-click 记这套 prefill button');
});

test('v2.5.1 sweet-spot & diminishing-returns livability calibration: urban interface, built-up density, restricted reservoirs & official air quality', () => {
  const { store, engine } = bootNext();
  const ev = engine.evaluateAll(store.state, store);
  const envOf = id => ev.plateRowById.get(id)?.fit?.dimensions?.environment;

  // 1. Official air quality dataset & restricted drinking-water reservoir flags are present without fabricated decimals
  assert.equal(atlas.airQuality?.citywide?.aqiGoodRate2025, 97.5);
  assert.equal(atlas.airQuality?.districts?.['罗湖区']?.pm25Annual2025, 14.4);
  assert.equal(atlas.airQuality?.districts?.['宝安区']?.pm25Annual2025, null, 'Unpublished district exact decimals must stay null');
  for (const wId of ['wtr-xili', 'wtr-shiyan', 'wtr-tiegang', 'wtr-shenzhen']) {
    const w = atlas.terrain.water.find(x => x.id === wId);
    assert.equal(w?.restricted, true, `${wId} must be flagged as restricted Level-1 drinking-water protection reservoir`);
  }

  // 2. Benchmark gradient alignment across all 5 urban tiers (eliminating mountain/reservoir low-density distortion & restoring core garden plates)
  for (const id of ['p-xiangmihu', 'p-oct', 'st-440305005000', 'p-seaworld', 'p-houhai']) {
    const sc = envOf(id).score;
    assert.ok(sc >= 87 && sc <= 93, `Prime garden/waterfront plate ${id} should score 87..93, got ${sc}`);
  }
  assert.ok(envOf('p-baozhong').score >= 81 && envOf('p-baozhong').score <= 86, `宝安中心 should recover to 81..86, got ${envOf('p-baozhong').score}`);
  assert.ok(envOf('p-fenghuangcheng').score >= 79 && envOf('p-fenghuangcheng').score <= 85, `光明凤凰城 should sit in sweet-spot 79..85, got ${envOf('p-fenghuangcheng').score}`);
  assert.ok(envOf('st-440311003000').score >= 79 && envOf('st-440311003000').score <= 85, `光明新湖(科学城) should sit in sweet-spot 79..85, got ${envOf('st-440311003000').score}`);
  assert.ok(envOf('p-hongshan').score >= 77 && envOf('p-hongshan').score <= 82, `红山 should recover to 77..82 without duplicate viaduct penalty, got ${envOf('p-hongshan').score}`);
  assert.ok(envOf('p-xilicenter').score >= 74 && envOf('p-xilicenter').score <= 79, `西丽中心 should score 74..79, got ${envOf('p-xilicenter').score}`);
  assert.ok(envOf('p-lingzhi').score >= 73 && envOf('p-lingzhi').score <= 78, `灵芝·新安湖 should score 73..78, got ${envOf('p-lingzhi').score}`);
  assert.ok(envOf('p-pingzhou').score >= 62 && envOf('p-pingzhou').score <= 67, `坪洲 should score 62..67, got ${envOf('p-pingzhou').score}`);
  assert.ok(envOf('p-baishizhou').score >= 62 && envOf('p-baishizhou').score <= 67, `白石洲 should score 62..67, got ${envOf('p-baishizhou').score}`);
  assert.ok(envOf('p-baimang').score >= 58 && envOf('p-baimang').score <= 64, `白芒·西丽北 must not get closed-reservoir/fake-low-density inflation (expected 58..64, got ${envOf('p-baimang').score})`);
  for (const id of ['p-luozu', 'p-yingrenshi', 'p-guantian', 'p-shiyancenter']) {
    const sc = envOf(id).score;
    assert.ok(sc >= 51 && sc <= 58, `Industrial-village mixed plate ${id} should score 51..58 instead of 80+, got ${sc}`);
  }
  assert.ok(!envOf('p-baimang').pros.some(p => p.includes('西丽水库')), '白芒 must not cite restricted 西丽水库 as waterfront bonus');
  assert.ok(!envOf('p-luozu').pros.some(p => p.includes('石岩水库')), '罗租 must not cite restricted 石岩水库 as waterfront bonus');
});
