/* 深圳租房新版交互控制器：Apple Maps 原生毛玻璃 UI × 塞尔达旷野色块地图 */
(function (global) {
  'use strict';

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => '¥' + Math.round(n).toLocaleString('zh-CN');
  const BLOCKED_RENTAL_HOST = /(?:^|\.)(?:58\.com|ke\.com|lianjia\.com|ziroom\.com|leyoujia\.com|inboyu\.com|anjuke\.com|fang\.com|5i5j\.com)$/i;
  const lnk = (url, label) => {
    if (!/^https?:\/\//i.test(url || '')) return '';
    try {
      const host = new URL(url).hostname;
      if (BLOCKED_RENTAL_HOST.test(host)) return '';
    } catch { return ''; }
    return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label || '来源')}↗</a>`;
  };
  const ROOM_LABEL = { 1: '一室', 2: '二室', 3: '三室', 4: '四室' };
  const FAC_CAT = { mall: '商场', school: '学校', park: '公园', market: '菜市', supermarket: '超市', health: '医疗', pharmacy: '药店' };
  const STAR_LABELS = { light: '采光通风', quiet: '隔音安静', appliance: '水压家电', walk: '步行到站', life: '买菜快递', landlord: '房东靠谱' };
  const HOUSING_TYPE_OPTS = ['电梯小区', '老小区', '品牌公寓', '城中村'];
  const MODE_LABEL = { rail: '地铁', bus: '公交', drive: '驾车' };
  const fmtDist = m => m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(1)}km`;

  const fmtTrendBadge = (val, kind = 'yoy', showFlat = false) => {
    if (val == null || !Number.isFinite(val)) return '';
    const prefix = kind === 'mom' ? '月' : '年';
    if (Math.abs(val) < 0.5) return showFlat ? `${prefix}基本持平` : '';
    const dir = val > 0 ? '涨' : '跌';
    const num = Math.abs(val) >= 10 ? Math.round(Math.abs(val)) : Number(Math.abs(val).toFixed(1));
    return `${prefix}${dir}${num}%`;
  };

  const STAR_SVG = filled => filled
    ? `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false"><path d="m8 1.6 1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.4l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/></svg>`
    : `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m8 1.9 1.8 3.7 4 .6-2.9 2.8.7 4L8 11.1l-3.6 1.9.7-4-2.9-2.8 4-.6z"/></svg>`;

  function bootNext() {
    const $ = sel => document.querySelector(sel);
    const $$ = sel => [...document.querySelectorAll(sel)];
    const readJson = id => JSON.parse(document.getElementById(id).textContent);

    const atlas = readJson('atlas-v3-data');
    const travel = readJson('journey-data');
    const timing = readJson('time-data');
    let releaseData = { current: 'v2.1', date: '', releases: [] };
    try { releaseData = readJson('release-data'); } catch {}
    const theme = global.NEXT_THEME;
    const verBtnEl = $('#nx-ver-btn');
    if (verBtnEl && releaseData?.current) verBtnEl.textContent = releaseData.current;

    // 注入主题 CSS 变量
    for (const [k, v] of Object.entries(theme.css)) {
      document.documentElement.style.setProperty(k, v);
    }

    const engine = global.createV3Engine(atlas, travel, timing);
    const store = global.createV3Store(() => refresh());
    const state = store.state;
    const map = global.createNextMap($('#nx-svg'), atlas, engine, timing, esc);
    const evIcons = global.NextEventIcons;

    // 租客母语默认值：首次打开（本地无历史会话且 URL 未显式指定时）默认按「35㎡」+「早高峰」
    let hasSavedSession = false;
    try { hasSavedSession = Boolean(global.localStorage?.getItem('shenzhen-rent-atlas.v3.session')); } catch {}
    const qs = new URLSearchParams(global.location?.search || '');
    if (!hasSavedSession) {
      if (!qs.has('sqm')) state.sqm = 35;
      if (!qs.has('peak')) state.peak = true;
    }

    if (qs.get('work')) { state.work = qs.get('work'); state.layers.commute = true; }
    if (['rail', 'bus', 'drive'].includes(qs.get('mode'))) state.mode = qs.get('mode');
    if (qs.get('peak') === '1') state.peak = true;
    else if (qs.get('peak') === '0') state.peak = false;
    if (Number(qs.get('limit')) >= 15 && Number(qs.get('limit')) <= 90) state.limit = Number(qs.get('limit'));
    if (qs.has('sqm')) state.sqm = Math.max(0, Number(qs.get('sqm')) || 0);
    if (Number(qs.get('budget')) > 0) state.budget = Number(qs.get('budget'));
    if (['balanced', 'commute', 'value', 'quality'].includes(qs.get('profile'))) store.setProfile(qs.get('profile'));
    if (qs.get('noise') === '1') state.layers.noiseCorridors = true;
    if (qs.get('plate')) state.selectedPlateId = qs.get('plate');
    if (qs.get('layout') === 'radial') { state.layout = 'radial'; state.layers.commute = true; state.fillLayer = 'commute'; }
    if (qs.get('fill')) { state.fillLayer = qs.get('fill'); state.layers[qs.get('fill')] = true; }
    if (qs.get('track') === 'affordable') { state.housingTrack = 'affordable'; state.fillLayer = 'affordable'; state.layers.affordable = true; }

    let sideTab = qs.get('tab') === 'pk' ? 'pk' : 'top';
    let mobTab = ['map', 'top', 'pk'].includes(qs.get('mobtab')) ? qs.get('mobtab') : 'map';
    let sideCollapsed = false;
    let condOpen = false;
    let browseSort = 'hot';
    let pkRoomMetric = 'dims';
    let gapRoomPref = '';
    let clTab = 'about';
    let modalReturnFocus = null;
    let launcherLive = false;
    let liveTilesOn = false;
    let roomFormPlateId = '';
    let roomFormPrefill = null;
    let roomFormDraft = null;
    let editingRoomId = '';
    let confirmDeleteRoomId = '';
    let selectedStation = '';
    let searchIntent = 'auto'; // 'auto' | 'work' | 'plate'
    let evalResult = null;
    let microCamera = null;
    let toastTimer = 0;
    let resultFreshPulse = false;
    let hoveredListPlateId = '';
    let userPickedWlTab = false;
    let affIntroDismissed = false;
    let lastWasMobile = (global.innerWidth || 1200) < 900;
    try { affIntroDismissed = global.localStorage?.getItem('shenzhen-rent-atlas.v15.affIntroDismissed') === '1'; } catch {}
    const deleteRoomBtnHtml = id => confirmDeleteRoomId === id
      ? `<span class="nx-del-confirm"><button type="button" class="nx-del-yes" data-confirm-delete-room="${esc(id)}">确认删除</button><button type="button" class="nx-link-quiet" data-cancel-delete-room>取消</button></span>`
      : `<button type="button" class="nx-link-quiet" style="color:var(--muted)" data-delete-room="${esc(id)}">删除</button>`;

    const PK_COLORS = ['#176c3d', '#005ec4', '#c96f00', '#8630d6', '#0e7490', '#be185d'];
    const HOT_PLATE_ORDER = [
      'p-pingzhou', 'p-xixiang', 'p-fanshen', 'p-lingzhi', 'p-baozhong', 'p-bihai', 'p-gushu',
      'p-liuxian', 'p-xilicenter', 'p-univtown', 'p-baishizhou', 'p-nantougucheng', 'p-taoyuan', 'p-nanyou', 'p-houhai', 'p-gaoxinyuan',
      'p-hongshan', 'p-minzhi', 'p-shangmeilin', 'p-xiameilin', 'p-shawei', 'p-jingtian', 'p-chegongmiao', 'p-bantian',
    ];
    const HOT_PLATE_RANK = new Map(HOT_PLATE_ORDER.map((id, idx) => [id, idx]));
    const amapMarkerUrl = (coord, name) => `https://uri.amap.com/marker?${new URLSearchParams({ position: `${coord[0]},${coord[1]}`, name: name || '深圳', coordinate: 'gaode', callnative: '0' })}`;
    const qqMarkerUrl = (coord, name, addr = '深圳') => `https://apis.map.qq.com/uri/v1/marker?marker=${encodeURIComponent(`coord:${coord[1]},${coord[0]};title:${name || '深圳'};addr:${addr}`)}&referer=sz-rent-atlas`;

    // 预建站点 -> 地铁线路列表与坐标索引（支持左键/触屏点击近景地铁站弹出轻量卡片）
    const stationLinesIndex = new Map();
    for (const m of atlas.metro || []) {
      const ln = String(m.id || '').replace(/号线$/, '');
      for (const st of m.s || []) {
        if (!stationLinesIndex.has(st)) stationLinesIndex.set(st, []);
        const arr = stationLinesIndex.get(st);
        if (!arr.includes(ln)) arr.push(ln);
      }
    }
    const stationCoordByName = new Map((atlas.stations || []).map(s => [s[0], s[3]]));

    function nearestPlateForStation(stName) {
      const exact = atlas.plates.find(pl => pl.station === stName);
      if (exact) return exact;
      const coord = stationCoordByName.get(stName) || engine.nodes?.get(stName)?.coord;
      if (!coord) return null;
      let best = null, bestD = Infinity;
      for (const pl of atlas.plates) {
        if (!pl.coord) continue;
        const d = Math.hypot((pl.coord[0] - coord[0]) * 102700, (pl.coord[1] - coord[1]) * 110850);
        if (d < bestD) { bestD = d; best = pl; }
      }
      return bestD <= 2500 ? best : null;
    }

    const isMobile = () => (global.innerWidth || 1200) < 900;
    const currentLeftInset = () => (isMobile() || sideCollapsed) ? 0 : 370;
    const shortDest = name => String(name || '').replace(/板块$/, '');
    const cleanCopy = s => String(s ?? '').replace(/本板块/g, '本片区').replace(/板块/g, '片区');
    const isCurDest = (...names) => !!evalResult?.dest1 && names.some(n => n && (evalResult.dest1.name === n || shortDest(evalResult.dest1.name) === shortDest(n)));
    const fmtPriceMain = row => (row?.estMonthly ? `约${money(row.estMonthly)}/月` : `${row.plate.unitPrice}元/㎡`);
    const fmtPlateHintPrice = pl => (state.sqm > 0 && pl.unitPrice ? `约${money(pl.unitPrice * state.sqm)}/月` : `${pl.unitPrice}元/㎡`);

    // —— 数据诚实度：价格粒度标签（街道参考价为默认不打标；区均估算 / 片区样本显式标注） ——
    const gradeOf = pl => (typeof map.priceGrade === 'function' ? map.priceGrade(pl) : 'street');
    const GRADE_META = {
      sample: { tag: '样本', cls: 'is-sample', tip: '由本片区挂牌/行情样本换算', long: '片区挂牌样本换算' },
      street: { tag: '', cls: 'is-street', tip: '政府街道参考价，同街道多片区共用', long: '街道参考价（同街道共用）' },
      district: { tag: '区均', cls: 'is-district', tip: '只有区级小区均价，未细到街道，精度较低', long: '区级均价估算（精度较低）' },
      none: { tag: '暂无', cls: 'is-none', tip: '暂无同口径价格', long: '暂无同口径价格' },
    };
    const gradeTag = pl => {
      const g = GRADE_META[gradeOf(pl)];
      return g && g.tag ? `<i class="nx-grade-tag ${g.cls}" title="${esc(g.tip)}">${g.tag}</i>` : '';
    };
    const seenMark = id => (!store.isSaved(id) && state.seen.has(id)) ? `<i class="nx-seen-tag" title="你点开看过这个片区">看过</i>` : '';
    const streetPriceCount = new Map();
    for (const p of atlas.plates) {
      const key = `${p.streetId}|${p.unitPrice}`;
      streetPriceCount.set(key, (streetPriceCount.get(key) || 0) + 1);
    }
    const sameStreetCount = pl => streetPriceCount.get(`${pl.streetId}|${pl.unitPrice}`) || 1;

    // —— 沿地铁线探索 ——
    const lineColor = id => evIcons?.METRO_COLORS?.[id] || '#2c7ea8';
    const lineInk = id => (typeof evIcons?.metroInk === 'function' ? evIcons.metroInk(id) : '#1d1d1f');
    const lineLabel = id => (/^\d+$/.test(id) ? `${id}号线` : (id === '2/8' ? '2/8号线' : id === '6支' ? '6号线支线' : `${id}号线`));
    const lineSeqCache = new Map();
    function lineSeq(lineId) {
      if (lineSeqCache.has(lineId)) return lineSeqCache.get(lineId);
      const ml = (atlas.metro || []).find(m => m.id === lineId);
      const seq = [];
      const byPlate = new Map();
      for (const st of ml?.s || []) {
        const pl = nearestPlateForStation(st);
        if (!pl) continue;
        if (byPlate.has(pl.id)) { byPlate.get(pl.id).stations.push(st); continue; }
        const item = { plate: pl, stations: [st] };
        byPlate.set(pl.id, item);
        seq.push(item);
      }
      lineSeqCache.set(lineId, seq);
      return seq;
    }
    function lineExploreEntryHtml(compact = false) {
      if (state.housingTrack === 'affordable') return '';
      const chips = (atlas.metro || []).map(m => {
        const n = lineSeq(m.id).length;
        if (!n) return '';
        return `<button type="button" class="nx-line-chip" data-line-focus="${esc(m.id)}" style="--lc:${lineColor(m.id)};--lc-ink:${lineInk(m.id)}" title="${esc(lineLabel(m.id))} · 沿线 ${n} 个片区"><i></i>${esc(m.id)}</button>`;
      }).join('');
      if (compact) {
        return `<section class="nx-line-entry is-compact"><span class="nx-line-entry-lbl">沿线逛</span><div class="nx-line-scroll-box"><button type="button" class="nx-line-scroll-btn" data-line-scroll="-180" aria-label="向左滚动地铁线路">‹</button><div class="nx-line-chips is-scroll">${chips}</div><button type="button" class="nx-line-scroll-btn" data-line-scroll="180" aria-label="向右滚动地铁线路">›</button></div></section>`;
      }
      return `<section class="nx-line-entry">
        <div class="nx-line-entry-head"><span>沿地铁线探索</span><small>挑一条线，从头逛到尾，发现没听过的住区</small></div>
        <div class="nx-line-chips">${chips}</div>
      </section>`;
    }
    function enterLineFocus(lineId) {
      const seq = lineSeq(lineId);
      if (!seq.length) return;
      if (hasAnySelection()) {
        hideHover(); selectedStation = '';
        Object.assign(state, { selectedPlateId: '', selectedPlaceId: '', selectedLandmarkId: '', selectedDistrict: '', selectedRiskId: '', selectedFacilityId: '', selectedAffId: '', selectedNoiseId: '' });
      }
      sideTab = 'top';
      if (isMobile()) mobTab = 'top';
      if (!isMobile() && sideCollapsed) sideCollapsed = false;
      const ids = seq.map(x => x.plate.id);
      const boxes = seq.map(x => x.plate.bounds).filter(Boolean);
      if (boxes.length && !isMobile()) {
        const [x0, y0, x1, y1] = global.atlasExtent(boxes);
        const pad = Math.max(10, Math.max(x1 - x0, y1 - y0) * 0.08);
        fitIntoSafeArea([x0 - pad, y0 - pad, x1 + pad, y1 + pad], false);
      }
      const body = $('#nx-sheet-body');
      if (body) body.scrollTop = 0;
      store.patch({ lineFocus: lineId, lineFocusPlates: ids, macroOpen: false, layout: 'geo', status: '' });
    }
    function exitLineFocus() {
      store.patch({ lineFocus: '', lineFocusPlates: [], status: '' });
    }
    function renderLinePanel() {
      const lid = state.lineFocus;
      const seq = lineSeq(lid);
      const col = lineColor(lid);
      const hasWork = Boolean(evalResult.dest1);
      const seenCnt = seq.filter(x => state.seen.has(x.plate.id)).length;
      const switcher = (atlas.metro || []).filter(m => lineSeq(m.id).length).map(m =>
        `<button type="button" class="nx-line-chip${m.id === lid ? ' is-on' : ''}" data-line-focus="${esc(m.id)}" style="--lc:${lineColor(m.id)};--lc-ink:${lineInk(m.id)}" aria-pressed="${m.id === lid}"><i></i>${esc(m.id)}</button>`
      ).join('');
      const rows = seq.map((x, idx) => {
        const row = evalResult.plateRowById.get(x.plate.id);
        const pl = x.plate;
        const saved = store.isSaved(pl.id);
        const seen = state.seen.has(pl.id);
        const visited = row?.mastery?.visited;
        const price = row ? fmtPriceMain(row) : fmtPlateHintPrice(pl);
        const right = [
          `<span class="nx-pr-price">${esc(price)}${gradeTag(pl)}</span>`,
          hasWork && row?.route ? `<span class="nx-ls-comm">${row.route.minutes}分</span>` : '',
        ].join('');
        const mark = visited ? '<b class="nx-ls-mark is-visited" title="实地看过房">✓</b>'
          : saved ? '<b class="nx-ls-mark is-saved" title="已收藏">★</b>'
          : seen ? '<b class="nx-ls-mark is-seen" title="点开看过"></b>'
          : '<b class="nx-ls-mark" title="还没探索"></b>';
        const isSel = state.selectedPlateId === pl.id;
        return `<li class="nx-ls-row${isSel ? ' is-sel' : ''}${seen || saved || visited ? ' is-explored' : ''}${idx === 0 ? ' is-first' : ''}${idx === seq.length - 1 ? ' is-last' : ''}" data-pick-plate="${esc(pl.id)}" role="button" tabindex="0">
          ${mark}
          <div class="nx-ls-main">
            <div class="nx-ls-name">${esc(pl.name)}<small>${esc(pl.district.replace(/区$/, ''))}</small></div>
            <div class="nx-ls-st">${esc(x.stations.slice(0, 3).join(' · '))}${x.stations.length > 3 ? ` 等${x.stations.length}站` : ''}</div>
          </div>
          <div class="nx-ls-right">${right}</div>
        </li>`;
      }).join('');
      $('#nx-top-view').innerHTML = `
        <section class="nx-line-panel" style="--lc:${col};--lc-ink:${lineInk(lid)}">
          <div class="nx-line-head">
            <span class="nx-line-badge">${esc(lid)}</span>
            <div class="nx-line-title">
              <strong>沿${esc(lineLabel(lid))}探索</strong>
              <small>沿线 ${seq.length} 个片区 · 已探索 ${seenCnt}${hasWork ? '' : ' · 设上班地可看每站通勤'}</small>
            </div>
            ${isMobile() ? `<button type="button" class="nx-link-quiet" data-mob-tab="map">看地图</button>` : ''}
            <button type="button" class="nx-icon-btn nx-line-close" data-line-close aria-label="退出沿线探索">×</button>
          </div>
          <div class="nx-line-chips is-switcher">${switcher}</div>
          <ol class="nx-ls-list">${rows}</ol>
        </section>`;
    }
    const premiumText = pr => {
      if (!pr || pr.status !== 'premium') return '';
      return pr.kind === 'peer'
        ? `比同通勤片区贵约 ${money(pr.extra)}/月`
        : `近热门商圈溢价约 ${money(pr.extra)}/月`;
    };

    const hCard = $('#nx-hover'), stageEl = $('#nx-stage'), svgEl = $('#nx-svg');
    let lastHover = '';
    function hideHover() {
      if (hCard) hCard.hidden = true;
      lastHover = '';
    }
    function setListHoverPlate(plateId) {
      const next = plateId || '';
      if (hoveredListPlateId === next) return;
      if (typeof svgEl?.querySelectorAll !== 'function') { hoveredListPlateId = next; return; }
      if (hoveredListPlateId) {
        svgEl.querySelectorAll(`.plate-shape[data-plate="${hoveredListPlateId}"], .nx-pill[data-plate="${hoveredListPlateId}"]`)
          .forEach(el => el.classList.remove('is-hover-link'));
      }
      hoveredListPlateId = next;
      if (next) {
        svgEl.querySelectorAll(`.plate-shape[data-plate="${next}"], .nx-pill[data-plate="${next}"]`)
          .forEach(el => el.classList.add('is-hover-link'));
      }
    }

    let lastMapInsets = { leftInset: 0, topInset: 184, bottomInset: 76 };
    function currentMapInsets() {
      const leftInset = currentLeftInset();
      if (!isMobile()) {
        lastMapInsets = { leftInset, topInset: 0, bottomInset: 0 };
        return lastMapInsets;
      }
      const stageRect = stageEl?.getBoundingClientRect();
      const stageTop = stageRect?.top || 0;
      const stageH = stageRect?.height || 640;
      const topSheet = $('#nx-sheet');
      let topInset = 184;
      if (topSheet && mobTab === 'map') {
        const sr = topSheet.getBoundingClientRect();
        if (sr.height > 0) topInset = Math.ceil(sr.bottom - stageTop) + 8;
      }
      let bottomInset = 76;
      const drawerEl = $('#nx-mobile-sheet');
      if (drawerEl && !drawerEl.hidden) {
        const dr = drawerEl.getBoundingClientRect();
        if (dr.height > 0) bottomInset = Math.ceil(stageTop + stageH - dr.top) + 8;
        else bottomInset = Math.round(stageH * 0.48) + 12;
      } else {
        const btmEl = $('#nx-map-bottom');
        const br = btmEl?.getBoundingClientRect();
        if (br && br.height > 0) bottomInset = Math.ceil(stageTop + stageH - br.top) + 8;
      }
      lastMapInsets = { leftInset, topInset, bottomInset };
      return lastMapInsets;
    }

    const vpEl = $('#nx-viewport-plate');
    let lastVpSig = '';
    function syncViewportSuppress() {
      if (!vpEl) return;
      const toastVisible = !$('#nx-toast')?.hidden;
      vpEl.classList.toggle('is-suppressed', toastVisible);
    }
    function updateViewportPlate(hit) {
      if (!vpEl) return;
      const mob = isMobile();
      const hideMob = mob && (mobTab !== 'map' || !$('#nx-mobile-sheet')?.hidden);
      if (!hit?.row || hideMob) {
        if (!vpEl.hidden || lastVpSig) {
          vpEl.hidden = true;
          vpEl.dataset.vpPlate = '';
          lastVpSig = '';
        }
        return;
      }
      const row = hit.row;
      const pl = row.plate;
      const isCur = state.selectedPlateId === pl.id;
      const meta = state.housingTrack === 'affordable'
        ? (row.affordable?.length ? `${row.affordable.length}个保租房` : '暂无保租房')
        : [
            fmtPriceMain(row),
            row.route ? `${row.route.minutes}分` : '',
            (evalResult?.dest1 && row.eligible) ? `${row.fit.total}分` : '',
          ].filter(Boolean).join(' · ');
      const topPx = mob ? `${Math.max(58, lastMapInsets.topInset || 184)}px` : '';
      const sig = `${pl.id}|${isCur}|${hit.color}|${meta}|${topPx}`;
      if (sig === lastVpSig && !vpEl.hidden) {
        syncViewportSuppress();
        return;
      }
      lastVpSig = sig;
      vpEl.dataset.vpPlate = pl.id;
      vpEl.style.top = topPx;
      vpEl.innerHTML = `<i class="nx-vp-dot" style="background:${esc(hit.color)}"></i>` +
        `<span class="nx-vp-name">${esc(pl.name)}</span>` +
        (meta ? `<span class="nx-vp-meta">${esc(meta)}</span>` : '') +
        `<span class="nx-vp-go${isCur ? ' is-open' : ''}">${isCur ? '已展开' : '详情 ›'}</span>`;
      vpEl.hidden = false;
      syncViewportSuppress();
    }
    if (vpEl) {
      vpEl.onclick = () => {
        const pid = vpEl.dataset.vpPlate;
        if (pid) selectPlate(pid, false);
      };
    }
    if (typeof map.setViewportHook === 'function') map.setViewportHook(updateViewportPlate);

    function renderMapNow() {
      if (!evalResult) return '';
      return map.render({ state, evalResult, store, theme, ...currentMapInsets(), selectedStation, liveTiles: launcherLive && liveTilesOn });
    }

    function showToast(msg) {
      const el = $('#nx-toast');
      if (!msg) { el.hidden = true; el.textContent = ''; syncViewportSuppress(); return; }
      el.textContent = msg;
      el.hidden = false;
      syncViewportSuppress();
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { el.hidden = true; state.status = ''; syncViewportSuppress(); }, 3200);
    }

    function closePopovers(except = '') {
      for (const [popId, btnId] of [['nx-omni-pop', ''], ['nx-more-pop', 'nx-more-btn'], ['nx-dim-pop', 'nx-dim-more-btn']]) {
        if (popId === except) continue;
        const pop = $('#' + popId);
        if (pop) pop.hidden = true;
        if (btnId) $('#' + btnId)?.setAttribute('aria-expanded', 'false');
      }
    }

    function updateSearchModeUi() {
      const hasWork = Boolean(evalResult?.dest1);
      const isWorkMode = !hasWork || searchIntent === 'work';
      const inp = $('#nx-omni-input');
      const box = $('#nx-search-box');
      if (inp) {
        const mob = isMobile();
        inp.placeholder = isWorkMode
          ? (hasWork ? (mob ? '搜新上班地' : '搜新上班地：公司、园区或地铁站') : (mob ? '你在哪上班？搜公司/园区' : '搜公司、园区或地铁站（设为上班地）'))
          : (mob ? '搜片区 / 换上班地' : '搜居住片区看详情（或输入地点换上班地）');
      }
      if (box) box.classList.toggle('is-work-mode', isWorkMode);
    }

    function promptWorkSelect() {
      if (!isMobile() && sideCollapsed) {
        sideCollapsed = false;
        renderSheets();
      }
      searchIntent = 'work';
      updateSearchModeUi();
      const emptyBox = $('#nx-work-empty');
      if (emptyBox && !emptyBox.hidden) {
        emptyBox.classList.remove('is-pulse');
        void emptyBox.offsetWidth;
        emptyBox.classList.add('is-pulse');
        setTimeout(() => emptyBox.classList.remove('is-pulse'), 900);
      }
      const inp = $('#nx-omni-input');
      if (inp) {
        inp.focus();
        closePopovers('nx-omni-pop');
        renderOmniPop(inp.value);
      }
    }

    $('#nx-dest-options').innerHTML = atlas.destinations.map(d => `<option value="${esc(d.name)}"></option>`).join('');
    $('#nx-quick-dests').innerHTML = engine.QUICK_DESTS.map(n => `<button type="button" data-set-work="${esc(n)}">${esc(n)}</button>`).join('');

    function renderOmniPop(query = '') {
      const q = query.trim();
      const pop = $('#nx-omni-pop');
      const hasWork = Boolean(evalResult?.dest1);
      const isWorkMode = !hasWork || searchIntent === 'work';

      if (!q) {
        const hotPlates = ['p-pingzhou', 'p-liuxian', 'p-lingzhi', 'p-baozhong', 'p-hongshan', 'p-shawei']
          .map(id => engine.plateById.get(id)).filter(Boolean);
        const workBlock = `<div class="nx-omni-sec">${hasWork ? '更换上班地（热门园区 / 枢纽）' : '热门上班地 / 园区（点击即设）'}</div>
          <div class="nx-omni-quick">${engine.QUICK_DESTS.map(n => `<button type="button" data-set-work="${esc(n)}">${esc(n)}</button>`).join('')}</div>`;
        const plateBlock = `<div class="nx-omni-sec">热门居住片区（点击看该片区）</div>
          <ul class="nx-omni-list">${hotPlates.map(pl => `<li>
            <button type="button" class="nx-omni-main" data-pick-plate="${esc(pl.id)}"><span>${esc(pl.name)}</span><small>${esc(pl.district + ' · ' + fmtPlateHintPrice(pl))}</small></button>
            <button type="button" class="nx-omni-go" data-set-work="${esc(pl.name + '板块')}">设为上班地</button>
          </li>`).join('')}</ul>`;
        pop.innerHTML = isWorkMode ? (workBlock + plateBlock) : (plateBlock + workBlock);
        pop.hidden = false;
        return;
      }

      const ql = q.toLowerCase();
      const destHits = engine.searchDestinations(q, 8);
      const plateHits = atlas.plates.filter(pl => pl.name.includes(q) || pl.streetName.includes(q)).slice(0, 6);
      const microHits = (atlas.microCommunities || [])
        .filter(mc => mc.name.toLowerCase().includes(ql))
        .slice(0, 6);
      const plateSec = plateHits.length
        ? `<div class="nx-omni-sec">看该片区（不改当前上班地）</div><ul class="nx-omni-list">${plateHits.map(pl => `<li>
            <button type="button" class="nx-omni-main" data-pick-plate="${esc(pl.id)}"><span>${esc(pl.name)}</span><small>${esc(pl.district + ' · ' + fmtPlateHintPrice(pl))}</small></button>
            <button type="button" class="nx-omni-go" data-set-work="${esc(pl.name + '板块')}">设为上班地</button>
          </li>`).join('')}</ul>`
        : '';
      const microSec = microHits.length
        ? `<div class="nx-omni-sec">小区 / 住区直达（看所属片区）</div><ul class="nx-omni-list">${microHits.map(mc => {
            const pl = engine.plateById.get(mc.plateId);
            const mt = evIcons?.MICRO_TYPES?.[mc.housingType]?.short || '住区';
            const meta = [mt, pl?.name, mc.station ? `近${mc.station}站` : ''].filter(Boolean).join(' · ');
            return `<li>
              <button type="button" class="nx-omni-main" data-pick-plate="${esc(mc.plateId)}"><span>${esc(mc.name)}</span><small>${esc(meta)}</small></button>
              <button type="button" class="nx-omni-go" data-set-work="${esc(mc.name)}">设为上班地</button>
            </li>`;
          }).join('')}</ul>`
        : '';
      const workSec = destHits.length
        ? `<div class="nx-omni-sec">设为上班地</div><ul class="nx-omni-list">${destHits.map(d => `<li>
            <button type="button" class="nx-omni-main" data-set-work="${esc(d.name)}"><span>${esc(d.name)}</span><small>${esc([d.district, d.kind].filter(Boolean).join(' · '))}</small></button>
            <button type="button" class="nx-omni-go" data-set-work="${esc(d.name)}">设为上班地</button>
          </li>`).join('')}</ul>`
        : '';

      const sections = isWorkMode ? [workSec, microSec, plateSec].filter(Boolean) : [plateSec, microSec, workSec].filter(Boolean);
      pop.innerHTML = sections.join('') || `<div class="nx-omni-sec">未匹配到「${esc(q)}」</div>`;
      pop.hidden = false;
    }

    function currentAdvView() {
      if (state.housingTrack === 'affordable') return '';
      if (state.macroOpen) return 'macro';
      if (evalResult?.dest1 && state.layout === 'radial' && state.layers?.commute) return 'radial';
      if (['trend', 'premium', 'density'].includes(state.fillLayer)) return state.fillLayer;
      return '';
    }

    function renderMorePopover() {
      const L = state.layers || {};
      const isAff = state.housingTrack === 'affordable';
      const hasWork = Boolean(evalResult?.dest1);
      const adv = currentAdvView();
      const overlayCount = (L.facilities ? 1 : 0) + (L.risks ? 1 : 0) + (L.noiseCorridors ? 1 : 0) + (!isAff && L.affordable ? 1 : 0) + (adv ? 1 : 0) + (launcherLive && liveTilesOn ? 1 : 0);
      $('#nx-more-dot').hidden = overlayCount === 0;

      const facSub = L.facilities
        ? `<div class="nx-chip-sub"><button type="button" data-fac-filter="" aria-pressed="${!state.facFilter}">全部配套</button>` +
          Object.entries(FAC_CAT).map(([k, l]) => `<button type="button" data-fac-filter="${k}" aria-pressed="${state.facFilter === k}">${l}</button>`).join('') + `</div>`
        : '';

      const riskSub = L.risks && evIcons
        ? `<div class="nx-chip-sub"><button type="button" data-risk-filter="" aria-pressed="${!state.riskFilter}">全部避坑</button>` +
          Object.entries(evIcons.EVENT_TYPES).map(([k, info]) => `<button type="button" data-risk-filter="${k}" aria-pressed="${state.riskFilter === k}">${evIcons.eventIconSvg(k)}${esc(info.label)}</button>`).join('') + `</div>`
        : '';

      $('#nx-more-pop').innerHTML = `
        <div class="nx-pop-title">
          <span>图层与视角</span>
          <button type="button" class="nx-link-quiet" data-reset-more>恢复默认</button>
        </div>
        <div class="nx-pop-sec">
          <div class="nx-pop-sec-head"><span>地图叠加标记</span><small>可多选</small></div>
          <div class="nx-chip-group">
            <button type="button" data-toggle-overlay="facilities" aria-pressed="${!!L.facilities}">周边配套</button>
            <button type="button" class="is-risk" data-toggle-overlay="risks" aria-pressed="${!!L.risks}">避坑点位</button>
            <button type="button" class="is-risk" data-toggle-overlay="noiseCorridors" aria-pressed="${!!L.noiseCorridors}">高架噪声带</button>
            ${!isAff ? `<button type="button" data-toggle-overlay="affordable" aria-pressed="${!!L.affordable}">叠看保租房</button>` : ''}
          </div>
          ${facSub}${riskSub}
        </div>
        ${!isAff ? `<div class="nx-pop-sec">
          <div class="nx-pop-sec-head"><span>进阶分析视角</span><small>单选 · 再点还原</small></div>
          <div class="nx-chip-group">
            <button type="button" data-adv-view="trend" aria-pressed="${adv === 'trend'}">租金涨跌</button>
            <button type="button" data-adv-view="premium" aria-pressed="${adv === 'premium'}">捡漏与溢价</button>
            <button type="button" data-adv-view="density" aria-pressed="${adv === 'density'}">街道人口密度</button>
            <button type="button" data-adv-view="macro" aria-pressed="${adv === 'macro'}">各区均价总览</button>
            ${hasWork ? `<button type="button" data-adv-view="radial" aria-pressed="${adv === 'radial'}">时间靶图</button>` : ''}
          </div>
        </div>` : ''}
        ${launcherLive ? `<div class="nx-pop-sec">
          <div class="nx-pop-sec-head"><span>本机联网底图</span><small>样式 D · 放大自动浮现</small></div>
          <div class="nx-chip-group">
            <button type="button" data-toggle-live-tiles aria-pressed="${liveTilesOn}">暖纸街景底图</button>
          </div>
        </div>` : ''}
        <div class="nx-pop-foot">
          <button type="button" class="nx-pop-ver-btn" data-open-changelog="about">
            <span>关于本图 · <strong>${esc(releaseData?.current || 'v2.2')}</strong>${atlas?.asOf ? ` · 数据 ${esc(atlas.asOf)}` : ''}</span>
            <span>说明与日志 ›</span>
          </button>
        </div>`;
    }

    function renderChangelogModalBody() {
      const modal = $('#nx-changelog-modal');
      if (!modal) return;
      const author = releaseData?.author || 'keemor01';
      const curVer = releaseData?.current || 'v2.2';
      const relDate = releaseData?.date || '';
      const envLabel = launcherLive
        ? '本机联网启动器'
        : (global.location?.protocol === 'file:' ? '离线单文件版' : '在线网页版');
      const titleEl = $('#nx-cl-title');
      if (titleEl) titleEl.textContent = clTab === 'about' ? '关于本图 · 租房地图 深圳' : '版本更新日志';
      const subEl = $('#nx-cl-sub');
      if (subEl) {
        subEl.textContent = `${curVer}（${relDate}） · ${envLabel}${atlas?.asOf ? ` · 数据核验 ${atlas.asOf}` : ''}`;
      }
      $$('[data-cl-tab]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.clTab === clTab));
      });
      const bodyEl = $('#nx-cl-body');
      if (!bodyEl) return;
      if (clTab === 'about') {
        const icoShield = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M8 1.8 13.2 4v3.8c0 3.2-2.2 5.4-5.2 6.4-3-1-5.2-3.2-5.2-6.4V4L8 1.8Z"/><path d="m5.8 8.2 1.5 1.5 3-3.2"/></svg>';
        const icoScale = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 12.5h10M4.5 9.5v-3M8 9.5v-6M11.5 9.5v-4.5"/></svg>';
        const icoLock = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3.2" y="7.2" width="9.6" height="6.8" rx="2"/><path d="M5.4 7.2V5.2a2.6 2.6 0 1 1 5.2 0v2"/></svg>';
        bodyEl.innerHTML = `
          <section class="nx-about-hero">
            <p class="nx-about-tagline">在联系中介之前，先把这座城市看明白。</p>
            <p class="nx-about-lead">一张单文件离线可跑的深圳居住片区探索地图——帮你从通勤、预算与体感出发，沿着地铁线发现陌生但顺路的住区，再自己去实地验证。</p>
            <div class="nx-about-specs">
              <div class="nx-about-spec"><span>AUTHOR</span><strong>${esc(author)}</strong></div>
              <div class="nx-about-spec"><span>VERSION</span><strong>${esc(curVer)}</strong></div>
              <div class="nx-about-spec"><span>UPDATED</span><strong>${esc(relDate)}</strong></div>
              <div class="nx-about-spec"><span>DATA</span><strong>${esc(atlas?.asOf || relDate)}</strong></div>
            </div>
          </section>
          <ul class="nx-about-rules">
            <li>
              <span class="nx-about-rule-ico">${icoShield}</span>
              <div class="nx-about-rule-txt">
                <strong>零广告 · 零商业房源</strong>
                <span>不卖房、不导流、不收中介返佣。本工具不含任何房源广告与单套挂牌链接，只提供中立的片区指南与客观参照。</span>
              </div>
            </li>
            <li>
              <span class="nx-about-rule-ico">${icoScale}</span>
              <div class="nx-about-rule-txt">
                <strong>只讲口径 · 不编数字</strong>
                <span>严格区分政府街道参考价、走廊分形态参考带、区级均价与个人实测；缺失口径宁可留空，也不拿单套报价冒充片区行情。</span>
              </div>
            </li>
            <li>
              <span class="nx-about-rule-ico">${icoLock}</span>
              <div class="nx-about-rule-txt">
                <strong>本地优先 · 隐私归你</strong>
                <span>单个 HTML 即可离线运行，零账号登录、零云端追踪；你的上班地、收藏与看房手记只保存在本机浏览器，随时可导出 JSON 带走。</span>
              </div>
            </li>
          </ul>
          <section class="nx-about-disclaimer">
            <strong>使用边界与免责声明</strong>
            <p>本工具仅作为租房前期的片区初筛、通勤估时与居住环境参照，所涉参考单价、涨跌趋势、人口密度与公开事件均来自公开统计及历史快照，不构成任何报价承诺、签约建议或实时房态保证。实际月租受楼龄、楼层、采光、装修与水电性质（民水民电 vs 商水商电）影响较大，请务必以实地看房、核验产权与合同条款为准。</p>
          </section>
          <p class="nx-about-colophon">Crafted for renters in Shenzhen · by ${esc(author)} · Zero trackers, zero ads.</p>
        `;
        return;
      }
      const list = Array.isArray(releaseData?.releases) ? releaseData.releases : [];
      bodyEl.innerHTML = list.map((rel, idx) => `
        <article class="nx-cl-item">
          <div class="nx-cl-item-head">
            <span class="nx-cl-ver${idx === 0 ? ' is-cur' : ''}">${esc(rel.version)}</span>
            <span class="nx-cl-title">${esc(rel.title)}</span>
            <span class="nx-cl-date">${esc(rel.date)}</span>
          </div>
          <ul class="nx-cl-list">${(rel.highlights || []).map(h => `<li>${esc(h)}</li>`).join('')}</ul>
        </article>
      `).join('');
    }
    function openChangelogModal(tab = 'about') {
      const modal = $('#nx-changelog-modal');
      if (!modal) return;
      modalReturnFocus = document.activeElement;
      clTab = tab === 'log' ? 'log' : 'about';
      closePopovers();
      renderChangelogModalBody();
      modal.hidden = false;
      const focusTarget = modal.querySelector('[data-close-changelog]') || modal.querySelector('button');
      if (focusTarget && typeof focusTarget.focus === 'function') focusTarget.focus();
    }
    function closeChangelogModal() {
      const modal = $('#nx-changelog-modal');
      if (!modal || modal.hidden) return;
      modal.hidden = true;
      if (modalReturnFocus && typeof modalReturnFocus.focus === 'function') {
        try { modalReturnFocus.focus(); } catch {}
      }
      modalReturnFocus = null;
    }

    function syncWeightsBox() {
      const box = $('#nx-weights-box');
      if (!box) return;
      const nw = engine.normalizedWeights(state.weights);
      const pct = k => Math.round(nw[k] * 100);
      if (!box.children.length) {
        box.innerHTML = store.WEIGHT_KEYS.map(k =>
          `<label class="nx-w-row"><span>${esc(engine.FIT_NAMES[k])}</span><input type="range" min="0" max="70" step="5" value="${state.weights[k] ?? 20}" data-weight="${k}"><strong data-weight-pct="${k}">${pct(k)}%</strong></label>`
        ).join('');
      } else {
        for (const k of store.WEIGHT_KEYS) {
          const inp = box.querySelector(`[data-weight="${k}"]`);
          const lbl = box.querySelector(`[data-weight-pct="${k}"]`);
          if (inp && document.activeElement !== inp) inp.value = String(state.weights[k] ?? 20);
          if (lbl) lbl.textContent = `${pct(k)}%`;
        }
      }
      const modeEl = $('#nx-weight-mode');
      if (modeEl) {
        const curProf = store.PROFILES.find(p => p.id === state.profile);
        modeEl.textContent = curProf ? curProf.name : '自定义权重';
      }
    }

    function syncControls() {
      const hasWork = Boolean(evalResult.dest1);
      // 大号「你在哪上班？」只在真正的首屏出现；沿线探索或查看片区详情时收成一个搜索框，把空间让给内容
      const heroCompact = !hasWork && (Boolean(state.lineFocus) || hasAnySelection());
      $('#nx-work-empty').hidden = hasWork || heroCompact;
      $('#nx-work-pinned').hidden = !hasWork;
      $('#nx-work-quick').hidden = hasWork || heroCompact;
      $('#nx-hero').classList.toggle('is-onboarding', !hasWork && !heroCompact);
      if (hasWork) $('#nx-work-pinned-name').textContent = shortDest(evalResult.dest1.name);
      updateSearchModeUi();
      syncExploreHud();

      $('#nx-cond-bar').hidden = false;
      $('#nx-cond-panel').hidden = !condOpen;
      $('#nx-cond-trigger').setAttribute('aria-expanded', String(condOpen));

      const sumChips = [];
      const modeLabel = MODE_LABEL[state.mode] || '地铁';
      sumChips.push(`<b class="nx-cs-mode">${esc(modeLabel + (state.peak ? '·早高峰' : '·平时'))}</b>`);
      sumChips.push(`<span>≤${state.limit}分</span>`);
      if (state.sqm > 0) sumChips.push(`<span>${state.sqm}㎡</span>`);
      else sumChips.push(`<span>按单价</span>`);
      if (state.budget > 0) sumChips.push(`<span>≤¥${state.budget}</span>`);
      if (state.work2) sumChips.push(`<span>+备选地</span>`);
      $('#nx-cond-summary').innerHTML = sumChips.join('<i class="nx-cs-dot">·</i>');

      $('#nx-limit-range').value = state.limit;
      $('#nx-limit-readout').textContent = `${state.limit}分`;
      $('#nx-sqm-input').value = state.sqm || '';
      $('#nx-budget-input').value = state.budget || '';
      $('#nx-work2-input').value = state.work2 || '';
      $('#nx-limit2-input').value = state.limit2 || '';

      $$('#nx-sqm-chips [data-sqm-quick]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.sqmQuick) === (state.sqm || 0))));
      $$('#nx-budget-chips [data-budget-quick]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.budgetQuick) === (state.budget || 0))));
      $$('#nx-mode-seg [data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === state.mode)));
      $$('#nx-peak-seg [data-peak]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.peak === '1') === !!state.peak)));
      $$('#nx-track-seg [data-track]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.track === state.housingTrack)));
      syncWeightsBox();

      const isAff = state.housingTrack === 'affordable';
      const applyBtn = $('#nx-cond-apply');
      if (applyBtn) {
        if (isAff) {
          const affCnt = (evalResult.affordableRows || []).length;
          applyBtn.textContent = `查看 ${affCnt} 个保租房项目`;
        } else if (hasWork) {
          const cnt = (evalResult.eligiblePlates || []).length;
          if (evalResult.modeError) {
            applyBtn.textContent = '查看模式兼容提示';
          } else {
            applyBtn.textContent = cnt > 0 ? `查看 ${cnt} 个推荐片区` : '查看筛选说明';
          }
        } else {
          applyBtn.textContent = '完成并看全城参考';
        }
      }
      const deskTopTab = $('#nx-side-tabs [data-side-tab="top"]');
      if (deskTopTab) deskTopTab.textContent = isAff ? '保租房项目' : '推荐片区';
      const mobTopSpan = $('#nx-mobile-tabs [data-mob-tab="top"] span');
      if (mobTopSpan) mobTopSpan.textContent = isAff ? '保租房' : '推荐';

      $('#nx-view-seg').hidden = isAff;
      $('#nx-aff-seg').hidden = !isAff;
      const effFill = typeof map.effectiveFill === 'function' ? map.effectiveFill(state, evalResult) : state.fillLayer;
      const isRadial = hasWork && !isAff && !state.macroOpen && state.layout === 'radial' && !!state.layers?.commute;
      if (!isAff) {
        $$('#nx-view-seg [data-fill-layer]').forEach(b => {
          const fl = b.dataset.fillLayer;
          const locked = !hasWork && (fl === 'score' || fl === 'commute');
          b.classList.toggle('is-locked', locked);
          b.title = locked ? '先选定上班地，即可解锁推荐分与早高峰通勤' : '';
          b.setAttribute('aria-pressed', String(!locked && !state.macroOpen && !isRadial && effFill === fl));
        });
        const moreDimLabels = {
          livable: '品质 ▾',
          environment: '宜居 ▾',
          convenience: '便利 ▾',
          trend: '涨跌 ▾',
          premium: '捡漏 ▾',
          density: '密度 ▾',
        };
        const moreBtn = $('#nx-dim-more-btn');
        if (moreBtn) {
          const isMoreActive = !state.macroOpen && !isRadial && Boolean(moreDimLabels[effFill]);
          moreBtn.textContent = isMoreActive ? moreDimLabels[effFill] : '更多 ▾';
          moreBtn.setAttribute('aria-pressed', String(isMoreActive));
        }
        $$('#nx-dim-pop [data-fill-layer]').forEach(b => {
          b.setAttribute('aria-pressed', String(!state.macroOpen && !isRadial && effFill === b.dataset.fillLayer));
        });
        $$('#nx-dim-pop [data-adv-view]').forEach(b => {
          b.setAttribute('aria-pressed', String(!state.macroOpen && !isRadial && effFill === b.dataset.advView));
        });
      } else {
        const dimPop = $('#nx-dim-pop');
        if (dimPop) dimPop.hidden = true;
        $('#nx-dim-more-btn')?.setAttribute('aria-expanded', 'false');
        const all = evalResult.affordableRows || [];
        const cAct = all.filter(r => r.project.phase === 'active').length;
        const cRec = all.filter(r => r.project.phase === 'recent').length;
        const cUp = all.filter(r => r.project.phase === 'upcoming').length;
        const mob = isMobile();
        $('#nx-aff-seg').innerHTML = [
          ['', mob ? `全${all.length}` : `全部 ${all.length}`],
          ['active', mob ? `申请${cAct}` : `申请中 ${cAct}`],
          ['recent', mob ? `往期${cRec}` : `往期 ${cRec}`],
          ['upcoming', mob ? `在建${cUp}` : `在建 ${cUp}`],
        ].map(([k, l]) => `<button type="button" data-aff-filter="${k}" aria-pressed="${state.affFilter === k}">${l}</button>`).join('') +
          `<button type="button" data-toggle-overlay="commute" aria-pressed="${!!state.layers?.commute}">${mob ? '通勤' : '叠看通勤'}</button>`;
      }

      const subRow = $('#nx-sub-row');
      if (state.macroOpen) {
        const items = [['community', '小区'], ['apartment', '公寓'], ['village', '城中村'], ['listing', '挂牌'], ['ref2022', '2022参考'], ['density', '人口密度']];
        subRow.innerHTML = items.map(([k, l]) => `<button type="button" data-macro="${k}" aria-pressed="${state.macroMetric === k}">${l}</button>`).join('') +
          `<button type="button" data-close-macro>返回片区</button>`;
        subRow.hidden = false;
      } else if (isRadial) {
        subRow.innerHTML = `<span class="nx-sub-hint">时间靶图（按通勤分钟排布）</span><button type="button" data-close-radial>切回地理地图</button>`;
        subRow.hidden = false;
      } else if (!isAff && effFill === 'trend') {
        subRow.innerHTML = `<button type="button" data-trend-kind="yoy" aria-pressed="${state.trendKind === 'yoy'}">近一年涨跌</button>` +
          `<button type="button" data-trend-kind="mom" aria-pressed="${state.trendKind === 'mom'}">近一月涨跌</button>` +
          `<button type="button" data-exit-adv>返回默认</button>`;
        subRow.hidden = false;
      } else if (!isAff && effFill === 'premium') {
        subRow.innerHTML = `<span class="nx-sub-hint">捡漏与溢价视角</span><button type="button" data-exit-adv>返回默认</button>`;
        subRow.hidden = false;
      } else if (!isAff && effFill === 'density') {
        subRow.innerHTML = `<span class="nx-sub-hint">街道人口密度视角</span><button type="button" data-exit-adv>返回默认</button>`;
        subRow.hidden = false;
      } else {
        subRow.hidden = true;
      }

      $('#nx-zoom-box').hidden = isRadial;

      const pkCount = (evalResult.scoredRooms?.length || 0) + store.savedEntries().filter(e => e.saved).length;
      $('#nx-pk-count').textContent = String(pkCount);
      const mobBadge = $('#nx-mob-pk-badge');
      mobBadge.textContent = String(pkCount);
      mobBadge.hidden = pkCount === 0;

      renderMorePopover();
    }

    function syncExploreHud() {
      const hud = $('#nx-explore-hud');
      if (!hud) return;
      const total = atlas.plates.length;
      const rows = evalResult.plateRows || [];
      const seenCnt = atlas.plates.filter(p => state.seen.has(p.id)).length;
      const savedCnt = rows.filter(r => r.mastery?.saved).length;
      const visitedCnt = rows.filter(r => r.mastery?.visited).length;
      const show = state.housingTrack !== 'affordable' && (seenCnt + savedCnt + visitedCnt) > 0;
      hud.hidden = !show;
      if (!show) return;
      const pct = Math.max(2, Math.round((seenCnt / total) * 100));
      hud.innerHTML = `<span class="nx-hud-ring" style="--p:${pct}"></span>` +
        `<span class="nx-hud-txt"><b>${seenCnt}</b><small>/${total}</small></span>` +
        (savedCnt ? `<span class="nx-hud-stat is-saved">★${savedCnt}</span>` : '') +
        (visitedCnt ? `<span class="nx-hud-stat is-visited">✓${visitedCnt}</span>` : '');
      hud.setAttribute('aria-label', `已探索 ${seenCnt}/${total} 个片区，收藏 ${savedCnt}，实地看过 ${visitedCnt}`);
    }

    function renderTopView() {
      // 保租房专场：左右完全同步，左侧列表直接展示政府保租房项目清单（绝不混排市场房片区）
      if (state.housingTrack === 'affordable') {
        const all = evalResult.affordableRows || [];
        const phaseOrd = { active: 0, recent: 1, upcoming: 2 };
        const filtered = all
          .filter(r => !state.affFilter || r.project.phase === state.affFilter)
          .sort((a, b) =>
            (phaseOrd[a.project.phase] ?? 9) - (phaseOrd[b.project.phase] ?? 9) ||
            ((a.route?.minutes ?? 999) - (b.route?.minutes ?? 999)) ||
            ((b.project.units ?? 0) - (a.project.units ?? 0))
          );
        const cAct = all.filter(r => r.project.phase === 'active').length;
        const cRec = all.filter(r => r.project.phase === 'recent').length;
        const cUp = all.filter(r => r.project.phase === 'upcoming').length;
        const filterBtns = [
          ['', `全部 ${all.length}`],
          ['active', `申请中 ${cAct}`],
          ['recent', `往期 ${cRec}`],
          ['upcoming', `在建 ${cUp}`],
        ].map(([k, l]) => `<button type="button" data-aff-filter="${k}" aria-pressed="${state.affFilter === k}">${l}</button>`).join('');

        const rowsHtml = filtered.length
          ? `<div class="nx-place-list">${filtered.map(r => {
              const p = r.project;
              const isSel = state.selectedAffId === p.id;
              const pCls = p.phase === 'active' ? 'is-active' : p.phase === 'upcoming' ? 'is-upcoming' : 'is-recent';
              const priceTxt = r.estMonthly ? `约${money(r.estMonthly)}/月` : (p.unitPrice ? `${p.unitPrice}元/㎡` : '按官方批次定价');
              const commTxt = p.multiDistrict ? '多区分散配租' : (r.route ? `${r.route.minutes}分` : `${p.station}站`);
              const metaBits = [
                `<span class="nx-pr-price">${esc(priceTxt)}</span>`,
                `<span class="nx-pr-dot">·</span><span>${esc(p.unitsText)}</span>`,
                `<span class="nx-pr-dot">·</span><span>${esc(commTxt)}</span>`,
                `<span class="nx-pr-dot">·</span><span class="nx-pr-why">${esc(p.audience)}</span>`,
              ];
              return `<article class="nx-place-row${isSel ? ' is-sel' : ''}" data-aff="${esc(p.id)}" role="button" tabindex="0">
                <div class="nx-pr-top">
                  <div class="nx-pr-left">
                    <span class="nx-pr-name">${esc(p.shortName)}</span>
                    <span class="nx-pr-sub">${esc(p.district.replace(/区$/, ''))}</span>
                  </div>
                  <span class="nx-aff-phase ${pCls}">${esc(p.phaseLabel)}</span>
                </div>
                <div class="nx-pr-bottom" style="padding-left:0">
                  <div class="nx-pr-meta">${metaBits.join('')}</div>
                </div>
              </article>`;
            }).join('')}</div>`
          : `<p class="nx-sub-note" style="padding:18px 14px">当前阶段暂无保租房项目。</p>`;

        const affIntroHtml = !affIntroDismissed
          ? `<div class="nx-aff-intro" role="note">
              <span>政府保障性租赁住房，租金约市场 6 折，需满足社保与无房条件</span>
              <button type="button" class="nx-aff-intro-close" data-dismiss-aff-intro>知道了</button>
            </div>`
          : '';

        $('#nx-top-view').innerHTML = `
          ${affIntroHtml}
          <div class="nx-prof-strip">
            <div class="nx-prof-tabs" role="group" aria-label="保租房阶段筛选">${filterBtns}</div>
          </div>
          <div class="nx-list-caption">
            <span>政府保租房共 ${filtered.length} 个项目（与市场房独立）</span>
            ${!evalResult.dest1 ? `<button type="button" class="nx-link-quiet" data-prompt-work>设上班地算通勤</button>` : ''}
          </div>
          ${rowsHtml}`;
        return;
      }

      const hasWork = Boolean(evalResult.dest1);
      const list = evalResult.eligiblePlates || [];

      if (state.lineFocus) { renderLinePanel(); return; }

      // 未设上班地态：回归「从上班地开始」，绝不把远郊低价区自动排成全城 #1–#3 推荐！
      if (!hasWork) {
        const sorted = [...list];
        if (browseSort === 'cheap') {
          sorted.sort((a, b) => (a.plate.unitPrice ?? 999) - (b.plate.unitPrice ?? 999));
        } else if (browseSort === 'drop') {
          sorted.sort((a, b) => (a.trend?.yoy ?? 999) - (b.trend?.yoy ?? 999));
        } else if (browseSort === 'livable') {
          sorted.sort((a, b) => (b.fit?.livable?.score ?? 0) - (a.fit?.livable?.score ?? 0) || (a.plate.unitPrice ?? 999) - (b.plate.unitPrice ?? 999));
        } else if (browseSort === 'env') {
          sorted.sort((a, b) => (b.fit?.dimensions?.environment?.score ?? 0) - (a.fit?.dimensions?.environment?.score ?? 0) || (a.plate.unitPrice ?? 999) - (b.plate.unitPrice ?? 999));
        } else {
          sorted.sort((a, b) =>
            (HOT_PLATE_RANK.has(a.plate.id) ? HOT_PLATE_RANK.get(a.plate.id) : 999) -
            (HOT_PLATE_RANK.has(b.plate.id) ? HOT_PLATE_RANK.get(b.plate.id) : 999) ||
            (b.plate.lines?.length || 0) - (a.plate.lines?.length || 0) ||
            (a.plate.unitPrice ?? 999) - (b.plate.unitPrice ?? 999)
          );
        }
        const sortTabs = [
          ['hot', '热门'],
          ['livable', '品质优先'],
          ['env', '宜居优先'],
          ['cheap', '低价'],
          ['drop', '降幅'],
        ].map(([k, l]) => `<button type="button" data-browse-sort="${k}" aria-pressed="${browseSort === k}">${l}</button>`).join('');

        // 同一街道多个片区共用一个「街道参考价」、或同区多个片区只有「区级均价」时，按租金浏览合并展示；
        // 按品质/宜居排序时每个片区的噪音、公园与山水因子各自独立，直接逐片区展示
        const groupKey = r => {
          if (browseSort === 'livable' || browseSort === 'env') return `pl|${r.plate.id}`;
          const g = gradeOf(r.plate);
          if (g === 'street') return `st|${r.plate.streetId}|${r.plate.unitPrice}`;
          if (g === 'district') return `ds|${r.plate.district}|${r.plate.unitPrice}`;
          return `pl|${r.plate.id}`;
        };
        const groups = [];
        const groupByKey = new Map();
        for (const r of sorted.slice(0, 80)) {
          const key = groupKey(r);
          if (!groupByKey.has(key)) { const gr = { key, rows: [] }; groupByKey.set(key, gr); groups.push(gr); }
          groupByKey.get(key).rows.push(r);
        }

        const renderBrowseRow = r => {
          const saved = store.isSaved(r.plate.id);
          const isSel = r.plate.id === state.selectedPlateId;
          const priceText = fmtPriceMain(r);
          const lineText = r.plate.lines?.length ? `${r.plate.lines.slice(0, 2).join('/')}号线` : '无地铁直达';
          const tv = state.trendKind === 'mom' ? r.trend?.mom : r.trend?.yoy;
          const tLabel = fmtTrendBadge(tv, state.trendKind);
          let deltaHtml = '';
          if (tLabel) {
            const cls = tv >= 5 ? 'up' : tv <= -2 ? 'down' : 'flat';
            deltaHtml = `<span class="nx-pr-delta ${cls}">${esc(tLabel)}</span>`;
          }
          const envDim = r.fit?.dimensions?.environment;
          const dimBit = browseSort === 'livable'
            ? `<span class="nx-pr-delta down">品质${r.fit?.livable?.score ?? '—'}分</span>`
            : browseSort === 'env'
              ? `<span class="nx-pr-delta ${(envDim?.score ?? 0) >= 70 ? 'down' : 'up'}">宜居${envDim?.score ?? '—'}分</span>`
              : '';
          const envHint = (browseSort === 'livable' || browseSort === 'env')
            ? `<span class="nx-pr-why">${esc([...(envDim?.pros || []).slice(0, 2), ...(envDim?.cons || []).slice(0, 1)].join(' · ') || lineText)}</span>`
            : `<span>${esc(lineText)}</span>`;
          const metaBits = [
            dimBit,
            r.estMonthly && !dimBit ? `<span class="nx-pr-why">${r.plate.unitPrice}元/㎡</span>` : '',
            envHint,
            !dimBit ? deltaHtml : '',
          ].filter(Boolean).join('<span class="nx-pr-dot">·</span>');
          return `<article class="nx-place-row${isSel ? ' is-sel' : ''}${state.seen.has(r.plate.id) ? ' is-seen' : ''}" data-pick-plate="${esc(r.plate.id)}" role="button" tabindex="0">
            <div class="nx-pr-top">
              <div class="nx-pr-left">
                <span class="nx-pr-name">${esc(r.plate.name)}</span>
                <span class="nx-pr-sub">${esc(r.plate.district.replace(/区$/, ''))}</span>
                ${seenMark(r.plate.id)}
              </div>
              <span class="nx-pr-price" style="font-size:14px">${esc(priceText)}${gradeTag(r.plate)}</span>
            </div>
            <div class="nx-pr-bottom" style="padding-left:0">
              <div class="nx-pr-meta">${metaBits}</div>
              <button type="button" class="nx-star-btn" data-toggle-save="${esc(r.plate.id)}" data-save-name="${esc(r.plate.name + '片区')}" aria-pressed="${saved}" aria-label="${saved ? '取消收藏' : '收藏片区'}">${STAR_SVG(saved)}</button>
            </div>
          </article>`;
        };

        const renderGroupRow = gr => {
          const first = gr.rows[0];
          const isDist = gr.key.startsWith('ds|');
          const title = isDist ? first.plate.district : (first.plate.streetName || first.plate.district);
          const anySel = gr.rows.some(r => r.plate.id === state.selectedPlateId);
          const chips = gr.rows.map(r => {
            const saved = store.isSaved(r.plate.id);
            return `<button type="button" class="nx-grp-chip${state.seen.has(r.plate.id) ? ' is-seen' : ''}${saved ? ' is-saved' : ''}" data-pick-plate="${esc(r.plate.id)}">${saved ? '★ ' : ''}${esc(String(r.plate.name).split('·')[0])}</button>`;
          }).join('');
          const why = isDist
            ? `${gr.rows.length} 个片区只有${esc(first.plate.district)}小区均价，未细到街道`
            : `${gr.rows.length} 个片区共用${esc(first.plate.streetName || '本街道')}的政府参考价`;
          return `<article class="nx-place-row nx-grp-row${anySel ? ' is-sel' : ''}">
            <div class="nx-pr-top">
              <div class="nx-pr-left">
                <span class="nx-pr-name">${esc(title)}</span>
                <span class="nx-pr-sub">${gr.rows.length} 个片区</span>
              </div>
              <span class="nx-pr-price" style="font-size:14px">${esc(fmtPriceMain(first))}${gradeTag(first.plate)}</span>
            </div>
            <div class="nx-grp-why">${why}</div>
            <div class="nx-grp-chips">${chips}</div>
          </article>`;
        };

        const shownGroups = groups.slice(0, 40);
        const rowsHtml = shownGroups.length
          ? `<div class="nx-place-list">${shownGroups.map(gr => gr.rows.length > 1 ? renderGroupRow(gr) : renderBrowseRow(gr.rows[0])).join('')}</div>`
          : `<p class="nx-sub-note" style="padding:18px 14px">当前预算条件下暂无符合片区，可适当放宽预算上限。</p>`;

        const captionText = state.sqm > 0
          ? `全深圳 ${state.sqm}㎡ 估月租（${sorted.length} 个片区）`
          : `全深圳参考单价（${sorted.length} 个片区）`;

        $('#nx-top-view').innerHTML = `
          ${lineExploreEntryHtml()}
          <div class="nx-browse-head">
            <span class="nx-browse-title">先随便逛逛</span>
            <span class="nx-browse-sub">${esc(captionText)}</span>
          </div>
          <div class="nx-prof-strip">
            <div class="nx-prof-tabs" role="group" aria-label="浏览排序">${sortTabs}</div>
          </div>
          <div class="nx-list-caption">
            <span class="nx-grade-key"><i class="is-street"></i>街道参考价 <i class="is-district"></i>区均估算 <i class="is-sample"></i>片区样本</span>
            <button type="button" class="nx-filter-toggle" data-toggle-opp aria-pressed="${!!state.oppOnly}">只看可捡漏</button>
          </div>
          ${rowsHtml}`;
        return;
      }

      const profTabs = store.PROFILES.map(p =>
        `<button type="button" data-profile="${esc(p.id)}" aria-pressed="${state.profile === p.id}">${esc(p.short)}</button>`
      ).join('');

      const modeTag = (MODE_LABEL[state.mode] || '地铁') + (state.peak ? '·早高峰' : '·平时') + ` ≤${state.limit}分`;
      const modeName = MODE_LABEL[state.mode] || '当前方式';
      const modeErr = evalResult.modeError || '';
      const unreachableCnt = (evalResult.plateRows || []).filter(r => r.routeIssue === 'unreachable').length;
      const mostlyUnreachable = !modeErr && list.length === 0 && unreachableCnt >= Math.max(10, Math.floor((atlas.plates.length || 1) * 0.65));

      const topTargetChips = list.slice(0, 3).map((r, idx) => {
        const shortN = String(r.plate.name || '').split('·')[0];
        return `<button type="button" class="nx-res-chip${idx === 0 ? ' is-top1' : ''}" data-pick-plate="${esc(r.plate.id)}" title="点击飞入查看 ${esc(r.plate.name)}"><i>#${idx + 1}</i><span>${esc(shortN)}</span><small>${r.fit.total}分</small></button>`;
      }).join('');
      let bannerHtml = '';
      if (modeErr) {
        const errCopy = modeErr === 'no-gzip-stream'
          ? `当前浏览器不支持离线解压「${modeName}」路网（常见于 iOS 16.3 及以下），请切回地铁查看，或使用在线网页版。`
          : `「${modeName}」路网数据加载失败，请检查网络或切回地铁查看。`;
        bannerHtml = `<section class="nx-mode-warn" role="alert">
          <div><strong>${esc(modeName)}模式暂不可用</strong></div>
          <div>${esc(errCopy)}</div>
          <div class="nx-mode-warn-acts"><button type="button" class="nx-mode-recover-btn" data-mode="rail">切回地铁</button></div>
        </section>`;
      } else if (mostlyUnreachable) {
        bannerHtml = `<section class="nx-mode-warn" role="status">
          <div><strong>「${esc(shortDest(evalResult.dest1.name))}」暂无覆盖全城的${esc(modeName)}路线</strong></div>
          <div>全城有 ${unreachableCnt} 个片区查不到${esc(modeName)}直达或换乘方案，建议换用地铁或驾车测算。</div>
          <div class="nx-mode-warn-acts">
            ${state.mode !== 'rail' ? `<button type="button" class="nx-mode-recover-btn" data-mode="rail">切回地铁</button>` : ''}
            ${state.mode !== 'drive' ? `<button type="button" class="nx-mode-recover-btn" data-mode="drive">改看驾车</button>` : ''}
          </div>
        </section>`;
      } else {
        bannerHtml = `<section class="nx-result-banner${resultFreshPulse ? ' is-fresh' : ''}" aria-live="polite">
          <div class="nx-res-head">
            <div>${list.length ? `为你找到 <strong>${list.length} 个</strong>可住片区` : `当前条件 <strong>0 个</strong>符合片区`}</div>
            <span>${esc(modeTag)}</span>
          </div>
          ${topTargetChips ? `<div class="nx-res-targets">${topTargetChips}</div>` : `<div class="nx-sub-note">可点上方条件栏放宽通勤上限或预算</div>`}
        </section>`;
      }
      resultFreshPulse = false;

      const rowsHtml = list.length
        ? `<div class="nx-place-list">${list.slice(0, 45).map((r, i) => {
            const sc = r.fit.total;
            const scCls = sc >= 75 ? '' : sc >= 60 ? ' mid' : ' low';
            const saved = store.isSaved(r.plate.id);
            const isSel = r.plate.id === state.selectedPlateId;
            const isTop3 = i < 3;
            const isTop1 = i === 0;
            const priceText = fmtPriceMain(r);
            const commText = r.route ? `${r.route.minutes}分` : (r.plate.lines?.length ? `${r.plate.lines.slice(0, 2).join('/')}号线` : '');

            // 近期租金涨跌与显著异动合并去重：暴涨/大跌时用单条「年暴涨25.4% / 年大跌X%」替代常规涨跌，杜绝重复与右侧截字
            const tv = state.trendKind === 'mom' ? r.trend?.mom : r.trend?.yoy;
            const tLabel = fmtTrendBadge(tv, state.trendKind);
            const topAlert = r.alerts?.find(a => a.priority >= 2) || null;
            const isAlertTrend = Boolean(topAlert && (topAlert.level === 'surge' || topAlert.level === 'drop'));
            let deltaHtml = '';
            let sigHtml = '';
            if (isAlertTrend) {
              const rawNum = String(topAlert.short || '').match(/(\d+(?:\.\d+)?%)/)?.[1] || '';
              const merged = topAlert.level === 'surge'
                ? (rawNum ? `年暴涨${rawNum}` : topAlert.short)
                : (rawNum ? `年大跌${rawNum}` : topAlert.short);
              sigHtml = `<span class="nx-pr-sig ${topAlert.level === 'surge' ? 'warm' : 'good'}">${esc(merged)}</span>`;
            } else {
              if (tLabel) {
                const cls = tv >= 5 ? 'up' : tv <= -2 ? 'down' : 'flat';
                deltaHtml = `<span class="nx-pr-delta ${cls}">${esc(tLabel)}</span>`;
              }
              if (r.premium?.status === 'premium') {
                sigHtml = `<span class="nx-pr-sig warm">偏贵约¥${Math.round(r.premium.extra)}</span>`;
              } else if (r.arbitrage?.status === 'opportunity') {
                sigHtml = `<span class="nx-pr-sig good">可捡漏</span>`;
              }
            }

            let whyClean = String(r.fit.topReason || '');
            if (commText) whyClean = whyClean.replace(/^通勤\d+分\s*·?\s*/, '');
            whyClean = whyClean.replace(/[↘◆✓]\s*/gu, '').replace(/可捡漏/g, '').replace(/^·\s*|\s*·$/g, '').trim();

            const metaBits = [`<span class="nx-pr-price">${esc(priceText)}${gradeTag(r.plate)}</span>`];
            if (commText) metaBits.push(`<span class="nx-pr-dot">·</span><span>${esc(commText)}</span>`);
            if (deltaHtml) metaBits.push(`<span class="nx-pr-dot">·</span>${deltaHtml}`);
            if (sigHtml) metaBits.push(`<span class="nx-pr-dot">·</span>${sigHtml}`);
            else if (r.estMonthly) metaBits.push(`<span class="nx-pr-dot">·</span><span class="nx-pr-why">${r.plate.unitPrice}元/㎡</span>`);
            else if (!deltaHtml && whyClean && whyClean !== commText) metaBits.push(`<span class="nx-pr-dot">·</span><span class="nx-pr-why">${esc(whyClean)}</span>`);

            return `<article class="nx-place-row${isTop3 ? ' is-top3' : ''}${isTop1 ? ' is-top1' : ''}${isSel ? ' is-sel' : ''}" data-pick-plate="${esc(r.plate.id)}" role="button" tabindex="0">
              <div class="nx-pr-top">
                <div class="nx-pr-left">
                  <span class="nx-pr-rank${isTop3 ? ' top3' : ''}${isTop1 ? ' top1' : ''}">${isTop3 ? '#' + (i + 1) : String(i + 1).padStart(2, '0')}</span>
                  <span class="nx-pr-name">${esc(r.plate.name)}</span>
                  <span class="nx-pr-sub">${esc(r.plate.district.replace(/区$/, ''))}</span>
                  ${seenMark(r.plate.id)}
                </div>
                <span class="nx-pr-score${scCls}${isTop3 ? ' is-top3' : ''}">${sc}<small>分</small></span>
              </div>
              <div class="nx-pr-bottom">
                <div class="nx-pr-meta">${metaBits.join('')}</div>
                <button type="button" class="nx-star-btn" data-toggle-save="${esc(r.plate.id)}" data-save-name="${esc(r.plate.name + '片区')}" aria-pressed="${saved}" aria-label="${saved ? '取消收藏' : '收藏片区'}">${STAR_SVG(saved)}</button>
              </div>
            </article>`;
          }).join('')}</div>`
        : (modeErr || mostlyUnreachable
            ? ''
            : `<p class="nx-sub-note" style="padding:18px 14px">当前筛选条件下暂无符合片区，可适当放宽预算或通勤上限。</p>`);

      $('#nx-top-view').innerHTML = `
        ${bannerHtml}
        ${lineExploreEntryHtml(true)}
        <div class="nx-prof-strip">
          <div class="nx-prof-tabs" role="group" aria-label="排序偏好">${profTabs}</div>
        </div>
        <div class="nx-list-caption">
          <span>${isMobile() ? '点击片区查看详情与路线' : '悬停定位地图 · 点击查看详情'}</span>
          <button type="button" class="nx-filter-toggle" data-toggle-opp aria-pressed="${!!state.oppOnly}">只看可捡漏</button>
        </div>
        ${rowsHtml}`;
    }

    function getPkComparePayload(kind) {
      const flagLabelById = new Map(store.RED_FLAGS.map(f => [f.id, f.label]));
      const shortLbl = s => String(s || '').replace(/片区$/, '').split('·')[0];
      const condBits = [];
      if (evalResult?.dest1) condBits.push(`上班地：${shortDest(evalResult.dest1.name)}`);
      condBits.push(`${MODE_LABEL[state.mode] || '地铁'}${state.peak ? '早高峰' : '平时'}`);
      if (state.sqm > 0) condBits.push(`${state.sqm}㎡`);
      const subtitle = condBits.join(' · ');

      if (kind === 'rooms') {
        const pkList = (evalResult?.scoredRooms || []).slice(0, 4);
        if (pkList.length < 2) return null;
        return {
          kind: 'rooms',
          title: `实地看房真实成本对比（${pkList.length} 套）`,
          subtitle,
          items: pkList.map((rm, idx) => {
            const firstTok = String(rm.title || '').trim().split(/\s+/)[0] || rm.title;
            const shortName = firstTok.length >= 2 ? firstTok.slice(0, 8) : String(rm.title || '').slice(0, 8);
            return {
              rank: idx + 1,
              fullName: rm.title,
              short: shortName,
              color: PK_COLORS[idx % PK_COLORS.length],
              summary: `综合 ${rm.total}分 · 月全成本 ${money(rm.trueMonthly)}（标价${money(rm.baseRent)}${rm.hiddenMonthly > 0 ? `+杂费${money(rm.hiddenMonthly)}` : '零杂费'}）${rm.commuteMin != null ? ` · 通勤${rm.commuteMin}分` : ''}`,
              sub: [
                rm.redFlags.length ? `硬伤：${rm.redFlags.map(id => flagLabelById.get(id) || id).join('、')}` : '零红灯硬伤',
                rm.starsAvg != null ? `现场均星 ${rm.starsAvg}★` : '',
                rm.note ? `备忘：${rm.note}` : '',
              ].filter(Boolean).join(' · '),
            };
          }),
          rows: [
            { label: '综合实测', higher: true, vals: pkList.map(r => r.total), texts: pkList.map(r => `${r.total}分`) },
            { label: '月全成本', higher: false, vals: pkList.map(r => r.trueMonthly), texts: pkList.map(r => money(r.trueMonthly)) },
            { label: '隐形杂费', higher: false, vals: pkList.map(r => r.hiddenMonthly), texts: pkList.map(r => r.hiddenMonthly > 0 ? `+¥${r.hiddenMonthly}` : '¥0'), warnFn: v => v >= 300 },
            { label: '通勤估时', higher: false, vals: pkList.map(r => r.commuteMin ?? NaN), texts: pkList.map(r => r.commuteMin != null ? `${r.commuteMin}分` : '—') },
            { label: '红灯硬伤', higher: false, vals: pkList.map(r => r.redFlags.length), texts: pkList.map(r => r.redFlags.length ? `${r.redFlags.length}项` : '0项'), warnFn: v => v > 0 },
            { label: '现场均星', higher: true, vals: pkList.map(r => r.starsAvg ?? NaN), texts: pkList.map(r => r.starsAvg != null ? `${r.starsAvg}★` : '未评') },
          ],
          cheapest: [...pkList].sort((a, b) => a.trueMonthly - b.trueMonthly)[0],
        };
      }

      const pkRows = store.savedEntries().map(e => evalResult?.plateRowById.get(e.id)).filter(Boolean).slice(0, 4);
      if (pkRows.length < 2) return null;
      return {
        kind: 'plates',
        title: `收藏片区横向对比（${pkRows.length} 个）`,
        subtitle,
        items: pkRows.map((r, idx) => ({
          rank: idx + 1,
          fullName: `${r.plate.name}（${r.plate.district.replace(/区$/, '')}）`,
          short: shortLbl(r.plate.name),
          color: PK_COLORS[idx % PK_COLORS.length],
          summary: [
            evalResult.dest1 ? `推荐 ${r.fit.total}分` : '',
            state.sqm > 0 && r.estMonthly ? `${state.sqm}㎡估租约${money(r.estMonthly)}/月` : `${r.plate.unitPrice}元/㎡`,
            r.route ? `通勤${r.route.minutes}分` : '',
          ].filter(Boolean).join(' · '),
          sub: [
            fmtTrendBadge(r.trend?.yoy, 'yoy', true) || '',
            r.density != null ? `人口密度${(r.density / 10000).toFixed(2)}万/km²` : '',
            r.risks?.length ? `公开提醒 ${r.risks.length}项` : '暂无公开风险提醒',
          ].filter(Boolean).join(' · '),
        })),
        rows: [
          { label: '综合推荐', higher: true, vals: pkRows.map(r => evalResult.dest1 ? r.fit.total : NaN), texts: pkRows.map(r => evalResult.dest1 ? `${r.fit.total}分` : '未设上班地') },
          {
            label: state.sqm > 0 ? `${state.sqm}㎡估租` : '参考单价',
            higher: false,
            vals: pkRows.map(r => (state.sqm > 0 && r.estMonthly) ? r.estMonthly : (r.plate.unitPrice ?? NaN)),
            texts: pkRows.map(r => (state.sqm > 0 && r.estMonthly) ? `约${money(r.estMonthly)}` : `${r.plate.unitPrice}/㎡`),
          },
          { label: '通勤时长', higher: false, vals: pkRows.map(r => r.route?.minutes ?? NaN), texts: pkRows.map(r => r.route ? `${r.route.minutes}分` : '未设上班地') },
          { label: '近一年涨跌', higher: false, vals: pkRows.map(r => r.trend?.yoy ?? NaN), texts: pkRows.map(r => fmtTrendBadge(r.trend?.yoy, 'yoy', true) || '—'), warnFn: v => v >= 8 },
          { label: '人口密度', higher: false, vals: pkRows.map(r => r.density ?? NaN), texts: pkRows.map(r => r.density != null ? `${(r.density / 10000).toFixed(2)}万` : '—') },
          { label: '避坑提醒', higher: false, vals: pkRows.map(r => r.risks?.length ?? 0), texts: pkRows.map(r => r.risks?.length ? `${r.risks.length}项` : '0项'), warnFn: v => v > 0 },
        ],
        cheapest: null,
      };
    }

    function buildPkSummaryText(kind) {
      const data = getPkComparePayload(kind);
      if (!data) return '';
      const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
      const lines = [
        `【租房地图 · 深圳】${data.title}（${today}）`,
        `筛选条件：${data.subtitle}`,
        '',
      ];
      for (const it of data.items) {
        lines.push(`#${it.rank} ${it.fullName}`);
        lines.push(`   ${it.summary}`);
        if (it.sub) lines.push(`   ${it.sub}`);
      }
      if (data.kind === 'rooms' && data.items[0]) {
        lines.push('');
        lines.push(`结论参考：综合领先 #1 ${data.items[0].fullName}${data.cheapest ? `；月全成本最低 ${data.cheapest.title}（${money(data.cheapest.trueMonthly)}/月）` : ''}`);
      }
      return lines.join('\n');
    }

    async function copyPkSummary(kind) {
      const text = buildPkSummaryText(kind);
      if (!text) return;
      let ok = false;
      try {
        if (global.navigator?.clipboard?.writeText) {
          await global.navigator.clipboard.writeText(text);
          ok = true;
        }
      } catch {}
      if (!ok) {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
          document.body.appendChild(ta);
          ta.select();
          ok = document.execCommand('copy');
          ta.remove();
        } catch {}
      }
      showToast(ok ? '已复制对比摘要，可直接发微信讨论' : '当前环境暂不支持自动复制');
    }

    function renderPkCompareCanvas(kind) {
      const data = getPkComparePayload(kind);
      if (!data) return null;
      const W = 720, P = 28, CW = W - P * 2;
      const rowH = 38, headH = 38;
      const tableH = headH + data.rows.length * rowH;
      const itemH = 66, itemGap = 10;
      const itemsH = data.items.length * itemH + Math.max(0, data.items.length - 1) * itemGap;
      const H = 152 + tableH + 22 + itemsH + 54;
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = W * scale;
      canvas.height = H * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.scale(scale, scale);

      const FONT = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      const roundRect = (x, y, w, h, r) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
      };
      const fitText = (str, maxW) => {
        const s = String(str || '');
        if (ctx.measureText(s).width <= maxW) return s;
        let out = s;
        while (out.length > 1 && ctx.measureText(out + '…').width > maxW) out = out.slice(0, -1);
        return out + '…';
      };

      // 暖羊皮纸画布 + 纸感主卡片
      ctx.fillStyle = '#ebe0c5';
      ctx.fillRect(0, 0, W, H);
      roundRect(P, P, CW, H - P * 2, 18);
      ctx.fillStyle = '#fffdf8';
      ctx.fill();
      ctx.strokeStyle = 'rgba(89, 72, 52, 0.16)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // 顶部品牌窗边徽标 + 标题 + 日期
      const ix = P + 22, iy = P + 22;
      roundRect(ix, iy, 30, 30, 8);
      ctx.fillStyle = '#357443';
      ctx.fill();
      ctx.fillStyle = '#f5e9cb';
      ctx.beginPath();
      ctx.arc(ix + 15, iy + 15, 9, Math.PI, 0);
      ctx.lineTo(ix + 24, iy + 23);
      ctx.lineTo(ix + 6, iy + 23);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e8b856';
      ctx.beginPath();
      ctx.arc(ix + 18, iy + 13, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fffdf8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ix + 5, iy + 23);
      ctx.lineTo(ix + 25, iy + 23);
      ctx.stroke();

      ctx.fillStyle = '#1d1b18';
      ctx.font = `700 18px ${FONT}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(data.title, ix + 40, iy + 15);

      const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
      ctx.fillStyle = '#5c5244';
      ctx.font = `500 12px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(`租房地图 · 深圳  ${today}`, P + CW - 22, iy + 15);
      ctx.textAlign = 'left';

      // 条件条胶囊
      const subY = iy + 42;
      roundRect(ix, subY, CW - 44, 30, 9);
      ctx.fillStyle = 'rgba(23, 108, 61, 0.09)';
      ctx.fill();
      ctx.fillStyle = '#176c3d';
      ctx.font = `600 12.5px ${FONT}`;
      ctx.fillText(fitText(data.subtitle, CW - 68), ix + 12, subY + 15.5);

      // 对比矩阵表
      const tx = ix, ty = subY + 42, tw = CW - 44;
      const lblW = 104;
      const colW = (tw - lblW) / data.items.length;
      roundRect(tx, ty, tw, tableH, 11);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = 'rgba(89, 72, 52, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // 表头底
      ctx.save();
      roundRect(tx, ty, tw, tableH, 11);
      ctx.clip();
      ctx.fillStyle = '#f6f1e4';
      ctx.fillRect(tx, ty, tw, headH);
      ctx.fillStyle = '#554c3f';
      ctx.font = `600 12px ${FONT}`;
      ctx.fillText('对比项', tx + 14, ty + headH / 2);

      data.items.forEach((it, idx) => {
        const cx = tx + lblW + idx * colW + colW / 2;
        ctx.font = `700 12.5px ${FONT}`;
        const label = fitText(it.short, colW - 24);
        const lw = ctx.measureText(label).width;
        ctx.fillStyle = it.color;
        ctx.beginPath();
        ctx.arc(cx - lw / 2 - 4, ty + headH / 2, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1d1b18';
        ctx.textAlign = 'center';
        ctx.fillText(label, cx + 6, ty + headH / 2);
      });
      ctx.textAlign = 'left';

      // 数据行
      data.rows.forEach((spec, rIdx) => {
        const ry = ty + headH + rIdx * rowH;
        if (rIdx % 2 === 1) {
          ctx.fillStyle = 'rgba(235, 224, 197, 0.24)';
          ctx.fillRect(tx, ry, tw, rowH);
        }
        ctx.strokeStyle = 'rgba(89, 72, 52, 0.09)';
        ctx.beginPath();
        ctx.moveTo(tx, ry);
        ctx.lineTo(tx + tw, ry);
        ctx.stroke();

        ctx.fillStyle = '#554c3f';
        ctx.font = `500 12px ${FONT}`;
        ctx.fillText(spec.label, tx + 14, ry + rowH / 2);

        const nums = spec.vals.filter(Number.isFinite);
        const best = nums.length >= 2 && spec.higher !== null
          ? (spec.higher ? Math.max(...nums) : Math.min(...nums))
          : null;
        const allSame = best != null && nums.every(v => v === best);

        spec.texts.forEach((txt, cIdx) => {
          const v = spec.vals[cIdx];
          const win = !allSame && best != null && Number.isFinite(v) && v === best;
          const warn = spec.warnFn ? spec.warnFn(v) : false;
          const cx = tx + lblW + cIdx * colW + colW / 2;
          if (win) {
            roundRect(cx - colW * 0.36, ry + 7, colW * 0.72, rowH - 14, 7);
            ctx.fillStyle = 'rgba(23, 108, 61, 0.11)';
            ctx.fill();
          }
          ctx.fillStyle = warn ? '#b8331e' : (win ? '#176c3d' : '#2e2a24');
          ctx.font = `${win || warn ? '700' : '500'} 13px ${FONT}`;
          ctx.textAlign = 'center';
          ctx.fillText(fitText(txt, colW - 14), cx, ry + rowH / 2);
        });
        ctx.textAlign = 'left';
      });
      ctx.restore();

      // 逐项明细卡
      let cy = ty + tableH + 18;
      data.items.forEach((it, idx) => {
        roundRect(tx, cy, tw, itemH, 10);
        ctx.fillStyle = idx === 0 ? 'rgba(204, 138, 20, 0.08)' : '#faf7f0';
        ctx.fill();
        ctx.strokeStyle = idx === 0 ? 'rgba(200, 138, 18, 0.28)' : 'rgba(89, 72, 52, 0.10)';
        ctx.stroke();

        // 徽章
        roundRect(tx + 12, cy + 12, 30, 20, 6);
        ctx.fillStyle = idx === 0 ? '#d99a1e' : '#176c3d';
        ctx.fill();
        ctx.fillStyle = idx === 0 ? '#1d160b' : '#ffffff';
        ctx.font = `700 11.5px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(`#${it.rank}`, tx + 27, cy + 22.5);
        ctx.textAlign = 'left';

        ctx.fillStyle = '#1d1b18';
        ctx.font = `700 13.5px ${FONT}`;
        ctx.fillText(fitText(it.fullName, tw - 66), tx + 50, cy + 22.5);

        ctx.fillStyle = '#3a342c';
        ctx.font = `500 12px ${FONT}`;
        ctx.fillText(fitText(it.summary, tw - 26), tx + 14, cy + 43);

        if (it.sub) {
          ctx.fillStyle = '#554c3f';
          ctx.font = `500 11px ${FONT}`;
          ctx.fillText(fitText(it.sub, tw - 26), tx + 14, cy + 57);
        }
        cy += itemH + itemGap;
      });

      // 底部水印落款
      ctx.fillStyle = '#5c5244';
      ctx.font = `500 11px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('由「租房地图 · 深圳」纯本地离线生成 · 中立参考，不含中介推广', W / 2, H - P - 14);
      return canvas;
    }

    function exportPkCompareImage(kind) {
      const canvas = renderPkCompareCanvas(kind);
      if (!canvas) { showToast('需满 2 项才可生成对比长图'); return; }
      const dateStr = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
      const filename = `深圳租房${kind === 'rooms' ? '看房实测' : '收藏片区'}对比-${dateStr}.png`;
      const triggerDl = href => {
        const a = document.createElement('a');
        a.href = href;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
      };
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob(blob => {
          if (!blob) { triggerDl(canvas.toDataURL('image/png')); return; }
          const url = URL.createObjectURL(blob);
          triggerDl(url);
          setTimeout(() => URL.revokeObjectURL(url), 1200);
        }, 'image/png');
      } else {
        triggerDl(canvas.toDataURL('image/png'));
      }
      showToast('已生成对比长图 PNG，可直接发微信讨论');
    }

    function renderPkView() {
      const scoredRooms = evalResult.scoredRooms || [];
      const entries = store.savedEntries();
      const savedEntriesOnly = entries.filter(e => e.saved);
      const activeTab = userPickedWlTab
        ? (state.wlTab === 'plates' ? 'plates' : 'rooms')
        : (scoredRooms.length === 0 && savedEntriesOnly.length > 0 ? 'plates' : (state.wlTab === 'plates' ? 'plates' : 'rooms'));
      const flagLabelById = new Map(store.RED_FLAGS.map(f => [f.id, f.label]));

      const shortLbl = s => String(s || '').replace(/片区$/, '').split('·')[0];
      const bestVal = (vals, higher = true) => {
        const nums = vals.filter(v => Number.isFinite(v));
        if (nums.length < 2) return null;
        return higher ? Math.max(...nums) : Math.min(...nums);
      };
      const buildSpecMatrix = (items, rowsSpec) => {
        const cols = items.length;
        const head = `<div class="nx-pk-m-row is-head" style="--cols:${cols}"><span>关键条件</span>${items.map((it, idx) =>
          `<button type="button" class="nx-pk-m-head"${it.plateId ? ` data-pick-plate="${esc(it.plateId)}"` : ''} title="${esc(it.fullName)}"><i style="background:${PK_COLORS[idx % PK_COLORS.length]}"></i><span>${esc(it.short)}</span></button>`
        ).join('')}</div>`;
        const lines = rowsSpec.map(spec => {
          const best = spec.higher === null ? null : bestVal(spec.vals, spec.higher);
          const allSame = best != null && spec.vals.filter(Number.isFinite).every(v => v === best);
          return `<div class="nx-pk-m-row" style="--cols:${cols}"><span class="nx-pk-m-lbl">${esc(spec.label)}</span>${spec.texts.map((t, i) => {
            const v = spec.vals[i];
            const win = !allSame && best != null && Number.isFinite(v) && v === best;
            const warn = spec.warnFn ? spec.warnFn(v) : false;
            return `<span class="nx-pk-m-val${win ? ' is-win' : ''}${warn ? ' is-warn' : ''}">${esc(t)}</span>`;
          }).join('')}</div>`;
        }).join('');
        return `<div class="nx-pk-matrix">${head}${lines}</div>`;
      };
      const buildBarGroups = (items, groups) => groups.map(g => {
        const best = bestVal(g.vals, true);
        const allSame = best != null && g.vals.filter(Number.isFinite).every(v => v === best);
        const winIdx = (!allSame && best != null) ? g.vals.findIndex(v => v === best) : -1;
        const winHint = winIdx >= 0 ? `<small class="nx-pk-win-hint">${esc(items[winIdx].short)}领先</small>` : '';
        return `<div class="nx-pk-bg-item">
          <div class="nx-pk-bg-head"><span>${esc(g.label)}</span>${winHint}</div>
          <div class="nx-pk-bg-rows">${items.map((it, i) => {
            const v = g.vals[i];
            const pct = Number.isFinite(v) ? Math.max(0, Math.min(100, (v / g.max) * 100)) : 0;
            const win = !allSame && best != null && v === best;
            const sub = g.subs?.[i] || '';
            return `<div class="nx-pk-bar-row${win ? ' is-win' : ''}">
              <span class="nx-pk-bar-name" title="${esc(it.fullName)}"><i style="background:${PK_COLORS[i % PK_COLORS.length]}"></i>${esc(it.short)}</span>
              <div class="nx-pk-bar-track"><div class="nx-pk-bar-fill" style="width:${pct.toFixed(1)}%;background:${PK_COLORS[i % PK_COLORS.length]}"></div></div>
              <strong class="nx-pk-bar-num">${Number.isFinite(v) ? esc(g.fmt ? g.fmt(v) : String(v)) : '—'}</strong>
              ${sub ? `<span class="nx-pk-bar-sub">${esc(sub)}</span>` : ''}
            </div>`;
          }).join('')}</div>
        </div>`;
      }).join('');

      // 优先展示「未跑盘收藏片区 -> 其他收藏片区 -> 当前推荐 Top 3 -> 热门片区」一键快记胶囊（彻底淘汰 117 项原生下拉框）
      const visitedPlateIds = new Set(scoredRooms.map(r => r.plateId).filter(Boolean));
      const quickIds = [];
      const pushQuick = id => {
        if (!id || quickIds.includes(id) || !engine.plateById.has(id) || quickIds.length >= 5) return;
        quickIds.push(id);
      };
      for (const e of savedEntriesOnly) { if (!visitedPlateIds.has(e.id)) pushQuick(e.id); }
      for (const e of savedEntriesOnly) pushQuick(e.id);
      if (state.selectedPlateId) pushQuick(state.selectedPlateId);
      for (const r of (evalResult.topPlates || []).slice(0, 3)) pushQuick(r.plate.id);
      for (const id of ['p-liuxian', 'p-pingzhou', 'p-baozhong', 'p-hongshan']) pushQuick(id);

      let body = '';
      if (activeTab === 'rooms') {
        const quickChipsHtml = quickIds.map(id => {
          const pl = engine.plateById.get(id);
          return `<button type="button" class="nx-pk-quick-chip" data-pk-add-room="${esc(pl.id)}">+ ${esc(shortLbl(pl.name))}</button>`;
        }).join('');
        const addBar = `<div class="nx-pk-quick-box">
          <div class="nx-pk-search-wrap">
            <input type="text" class="nx-pk-search-inp" data-pk-plate-search autocomplete="off" aria-label="搜片区快速记一套房" placeholder="搜片区快记一套房（如 留仙洞 / 坪洲）">
            <div class="nx-pk-search-pop" data-pk-search-pop hidden></div>
          </div>
          <div class="nx-pk-quick-chips"><span class="nx-pk-quick-lbl">快记：</span>${quickChipsHtml}</div>
        </div>`;

        let roomPkBoard = '';
        if (scoredRooms.length >= 2) {
          const pkList = scoredRooms.slice(0, 4);
          const pkItems = pkList.map(rm => ({
            fullName: rm.title,
            short: rm.title.length > 5 ? rm.title.slice(0, 5) : rm.title,
            plateId: rm.plateId || '',
          }));
          const matrixHtml = buildSpecMatrix(pkItems, [
            { label: '综合实测', higher: true, vals: pkList.map(r => r.total), texts: pkList.map(r => `${r.total}分`) },
            { label: '月全成本', higher: false, vals: pkList.map(r => r.trueMonthly), texts: pkList.map(r => money(r.trueMonthly)) },
            { label: '隐形杂费', higher: false, vals: pkList.map(r => r.hiddenMonthly), texts: pkList.map(r => r.hiddenMonthly > 0 ? `+¥${r.hiddenMonthly}` : '¥0'), warnFn: v => v >= 300 },
            { label: '通勤估时', higher: false, vals: pkList.map(r => r.commuteMin ?? NaN), texts: pkList.map(r => r.commuteMin != null ? `${r.commuteMin}分` : '—') },
            { label: '红灯硬伤', higher: false, vals: pkList.map(r => r.redFlags.length), texts: pkList.map(r => r.redFlags.length ? `${r.redFlags.length}项` : '0项'), warnFn: v => v > 0 },
            { label: '现场均星', higher: true, vals: pkList.map(r => r.starsAvg ?? NaN), texts: pkList.map(r => r.starsAvg != null ? `${r.starsAvg}★` : '未评') },
          ]);
          const groups = pkRoomMetric === 'stars'
            ? store.STAR_KEYS.map(sk => ({
                label: STAR_LABELS[sk],
                max: 5,
                vals: pkList.map(r => Number.isInteger(r.stars?.[sk]) ? r.stars[sk] : NaN),
                fmt: v => `${v}★`,
              }))
            : engine.FIT_KEYS.map(dk => ({
                label: engine.FIT_NAMES[dk],
                max: 100,
                vals: pkList.map(r => r.dims?.[dk] ?? NaN),
              }));
          roomPkBoard = `<section class="nx-pk-board">
            <div class="nx-pk-board-head">
              <strong>房源横向对比（前 ${pkList.length} 套）</strong>
              <div class="nx-seg nx-seg-sm" role="group" aria-label="房源对比维度">
                <button type="button" data-pk-room-metric="dims" aria-pressed="${pkRoomMetric === 'dims'}">四维分</button>
                <button type="button" data-pk-room-metric="stars" aria-pressed="${pkRoomMetric === 'stars'}">6项实测</button>
              </div>
            </div>
            ${matrixHtml}
            <div class="nx-pk-share-bar">
              <button type="button" class="nx-pk-share-btn" data-copy-pk="rooms">复制对比摘要</button>
              <button type="button" class="nx-pk-share-btn" data-export-pk-img="rooms">存对比长图 PNG</button>
            </div>
            <details class="nx-pk-bars-fold">
              <summary><span>展开${pkRoomMetric === 'stars' ? '6项实测星级' : '四维分'}指标条明细</span><small>按需展开</small></summary>
              <div class="nx-pk-bars">${buildBarGroups(pkItems, groups)}</div>
            </details>
          </section>`;
        }

        const listHtml = scoredRooms.length
          ? scoredRooms.map((rm, i) => {
              const flags = rm.redFlags.length
                ? rm.redFlags.map(id => `<span class="nx-meta-tag warm">${esc(flagLabelById.get(id) || id)}</span>`).join('')
                : `<span class="nx-meta-tag good">零红灯硬伤</span>`;
              const starChips = store.STAR_KEYS.filter(k => rm.stars?.[k]).map(k => {
                const sv = rm.stars[k];
                const cls = sv >= 4 ? 'good' : sv <= 2 ? 'warm' : '';
                return `<span class="nx-star-chip ${cls}">${esc(STAR_LABELS[k].slice(0, 2))} ${sv}★</span>`;
              }).join('');
              const miniDims = rm.dims
                ? `<div class="nx-mini-dims" style="padding-left:23px">${engine.FIT_KEYS.map(k => {
                    const v = rm.dims[k] ?? 0;
                    return `<div class="nx-md-item"><div class="nx-md-top"><span>${esc(engine.FIT_NAMES[k].slice(0, 2))}</span><b>${v}</b></div><div class="nx-md-track"><i style="width:${v}%;background:${PK_COLORS[i % PK_COLORS.length]}"></i></div></div>`;
                  }).join('')}</div>`
                : '';
              const colorDot = scoredRooms.length >= 2 && i < 4 ? `<i class="nx-pk-dot" style="background:${PK_COLORS[i % PK_COLORS.length]}"></i>` : '';
              return `<article class="nx-pk-row${i === 0 ? ' is-top' : ''}">
                <div class="nx-pr-top">
                  <div class="nx-pr-left">
                    <span class="nx-pr-rank${i === 0 ? ' top3 top1' : ''}">#${i + 1}</span>
                    ${colorDot}
                    <span class="nx-pr-name">${esc(rm.title)}</span>
                  </div>
                  <span class="nx-pr-score${rm.total < 60 ? ' low' : rm.total < 75 ? ' mid' : ''}">${rm.total}<small>分</small></span>
                </div>
                <div class="nx-pr-meta" style="padding-left:23px">
                  <span class="nx-pr-price">${money(rm.trueMonthly)}/月全成本</span>
                  ${rm.hiddenMonthly > 0 ? `<span class="nx-pr-dot">·</span><span>标价${money(rm.baseRent)} + 杂费${money(rm.hiddenMonthly)}</span>` : ''}
                  ${rm.commuteMin != null ? `<span class="nx-pr-dot">·</span><span>${rm.commuteMin}分</span>` : ''}
                </div>
                ${miniDims}
                <div class="nx-meta-pills" style="padding-left:23px">${flags}</div>
                ${starChips ? `<div class="nx-star-chips" style="padding-left:23px">${starChips}</div>` : ''}
                ${rm.note ? `<p class="nx-sub-note" style="padding-left:23px;color:var(--fg-secondary)">${esc(rm.note)}</p>` : ''}
                <div class="nx-pk-acts" style="padding-left:23px">
                  ${rm.plateId ? `<button type="button" class="nx-link-quiet" data-pick-plate="${esc(rm.plateId)}">看片区</button>` : ''}
                  ${rm.plateId ? `<button type="button" class="nx-link-quiet" data-edit-room="${esc(rm.id)}" data-plate-id="${esc(rm.plateId)}">编辑</button>` : ''}
                  ${deleteRoomBtnHtml(rm.id)}
                </div>
              </article>`;
            }).join('')
          : `<p class="nx-sub-note" style="padding:18px 14px">点上方片区胶囊 5 秒记一套看过的房（只填小区、月租、水电即可算真成本），记满 2 套自动生成横向对比与微信分享长图。</p>`;
        const oneHint = scoredRooms.length === 1
          ? `<div class="nx-pk-tip">再记 1 套看过的房，即可解锁「真实月全成本并排对比」与一键导出分享长图</div>`
          : '';
        body = addBar + roomPkBoard + oneHint + listHtml;
      } else {
        const savedPairs = entries.map(e => ({ entry: e, row: evalResult.plateRowById.get(e.id) || null }));
        const pkRows = savedPairs.filter(x => x.row).map(x => x.row).slice(0, 4);
        const totalSaved = savedPairs.filter(x => x.entry.saved).length;
        const visitedSaved = savedPairs.filter(x => x.entry.saved && x.row?.rooms?.length > 0).length;
        const tripBarHtml = totalSaved > 0
          ? `<div class="nx-trip-bar">
              <div class="nx-trip-head">
                <span>周末跑盘进度：已实地看 <strong>${visitedSaved} / ${totalSaved}</strong> 个片区</span>
                <small>${visitedSaved < totalSaved ? `还有 ${totalSaved - visitedSaved} 个待看` : '已全部实地看过'}</small>
              </div>
              <div class="nx-trip-track"><div class="nx-trip-fill" style="width:${Math.round((visitedSaved / totalSaved) * 100)}%"></div></div>
            </div>`
          : '';

        let platePkBoard = '';
        if (pkRows.length >= 2) {
          const pkItems = pkRows.map(r => ({
            fullName: r.plate.name,
            short: shortLbl(r.plate.name),
            plateId: r.plate.id,
          }));
          const matrixHtml = buildSpecMatrix(pkItems, [
            { label: '综合推荐', higher: true, vals: pkRows.map(r => r.fit.total), texts: pkRows.map(r => evalResult.dest1 ? `${r.fit.total}分` : '未设上班地') },
            {
              label: state.sqm > 0 ? `${state.sqm}㎡估租` : '参考单价',
              higher: false,
              vals: pkRows.map(r => (state.sqm > 0 && r.estMonthly) ? r.estMonthly : (r.plate.unitPrice ?? NaN)),
              texts: pkRows.map(r => (state.sqm > 0 && r.estMonthly) ? `约${money(r.estMonthly)}` : `${r.plate.unitPrice}/㎡`),
            },
            { label: '通勤时长', higher: false, vals: pkRows.map(r => r.route?.minutes ?? NaN), texts: pkRows.map(r => r.route ? `${r.route.minutes}分` : '未设上班地') },
            { label: '近一年涨跌', higher: false, vals: pkRows.map(r => r.trend?.yoy ?? NaN), texts: pkRows.map(r => fmtTrendBadge(r.trend?.yoy, 'yoy', true) || '—'), warnFn: v => v >= 8 },
            { label: '人口密度', higher: false, vals: pkRows.map(r => r.density ?? NaN), texts: pkRows.map(r => r.density != null ? `${(r.density / 10000).toFixed(2)}万` : '—') },
            { label: '避坑提醒', higher: false, vals: pkRows.map(r => r.risks?.length ?? 0), texts: pkRows.map(r => r.risks?.length ? `${r.risks.length}项` : '0项'), warnFn: v => v > 0 },
          ]);
          const dimGroups = engine.FIT_KEYS.map(dk => ({
            label: engine.FIT_NAMES[dk],
            max: 100,
            vals: pkRows.map(r => r.fit.dimensions[dk]?.score ?? NaN),
            subs: pkRows.map(r => {
              if (dk === 'commute') return r.route ? `${r.route.minutes}分` : '';
              if (dk === 'rent') return `${r.plate.unitPrice}/㎡`;
              if (dk === 'environment') return r.density != null ? `${(r.density / 10000).toFixed(1)}万` : '';
              return r.plate.lines?.length ? `${r.plate.lines.length}条地铁` : '';
            }),
          }));
          platePkBoard = `<section class="nx-pk-board">
            <div class="nx-pk-board-head">
              <strong>收藏片区横向对比（${pkRows.length} 个）</strong>
              <span class="nx-sub-note">点片区名可定位</span>
            </div>
            ${matrixHtml}
            <div class="nx-pk-share-bar">
              <button type="button" class="nx-pk-share-btn" data-copy-pk="plates">复制对比摘要</button>
              <button type="button" class="nx-pk-share-btn" data-export-pk-img="plates">存对比长图 PNG</button>
            </div>
            <details class="nx-pk-bars-fold">
              <summary><span>展开四维指标条明细</span><small>按需展开</small></summary>
              <div class="nx-pk-bars">${buildBarGroups(pkItems, dimGroups)}</div>
            </details>
          </section>`;
        }

        const cardsHtml = savedPairs.length
          ? savedPairs.map(({ entry: e, row }, i) => {
              const colorDot = pkRows.length >= 2 && row && i < 4 ? `<i class="nx-pk-dot" style="background:${PK_COLORS[i % PK_COLORS.length]}"></i>` : '';
              const roomCnt = row?.rooms?.length || 0;
              const statusBadge = roomCnt > 0
                ? `<span class="nx-visit-badge is-done">已看 ${roomCnt} 套</span>`
                : `<span class="nx-visit-badge is-todo">待实地看</span>`;
              const miniDims = row && evalResult.dest1
                ? `<div class="nx-mini-dims">${engine.FIT_KEYS.map(k => {
                    const v = row.fit.dimensions[k]?.score ?? 0;
                    return `<div class="nx-md-item"><div class="nx-md-top"><span>${esc(engine.FIT_NAMES[k].slice(0, 2))}</span><b>${v}</b></div><div class="nx-md-track"><i style="width:${v}%;background:${PK_COLORS[i % PK_COLORS.length]}"></i></div></div>`;
                  }).join('')}</div>`
                : '';
              const scCls = !row ? '' : row.fit.total >= 75 ? '' : row.fit.total >= 60 ? ' mid' : ' low';
              const metaBits = row
                ? [
                    row.plate.district.replace(/区$/, ''),
                    row.estMonthly ? `约${money(row.estMonthly)}/月 (${row.plate.unitPrice}元/㎡)` : `${row.plate.unitPrice}元/㎡`,
                    row.route ? `通勤 ${row.route.minutes}分` : '',
                    row.density != null ? `密度 ${(row.density / 10000).toFixed(2)}万` : '',
                  ].filter(Boolean).join(' · ')
                : '已收藏记录';
              return `<div class="nx-pk-row">
                <div class="nx-pr-top">
                  <div class="nx-pr-left">${colorDot}<span class="nx-pr-name">${esc(e.name)}</span>${statusBadge}</div>
                  ${row && evalResult.dest1 ? `<span class="nx-pr-score${scCls}">${row.fit.total}<small>分</small></span>` : ''}
                </div>
                <div class="nx-sub-note">${esc(metaBits)}</div>
                ${miniDims}
                <div class="nx-pk-acts">
                  ${row ? `<button type="button" class="nx-pk-cta-mini" data-pk-add-room="${esc(row.plate.id)}">+ 记看房</button>` : ''}
                  ${row ? `<button type="button" class="nx-link-quiet" data-pick-plate="${esc(row.plate.id)}">看片区</button>` : ''}
                  <button type="button" class="nx-link-quiet" style="color:var(--muted)" data-toggle-save="${esc(e.id)}" data-save-name="${esc(e.name)}">${e.saved ? '移除收藏' : '重新收藏'}</button>
                </div>
              </div>`;
            }).join('')
          : `<p class="nx-sub-note" style="padding:18px 14px">还没有收藏片区。在推荐列表点星标收藏 2 个以上片区，即可自动生成周末跑盘清单与横向对比。</p>`;
        const onePlateTip = pkRows.length === 1
          ? `<div class="nx-pk-tip">再收藏 1 个片区，即可自动生成多片区横向对比与分享长图</div>`
          : '';
        body = tripBarHtml + platePkBoard + onePlateTip + cardsHtml;
      }

      const pkView = $('#nx-pk-view');
      pkView.innerHTML = `
        <div class="nx-pk-head">
          <div class="nx-seg nx-seg-sm" role="group" aria-label="收藏与看房视图">
            <button type="button" data-wl-tab="rooms" aria-pressed="${activeTab === 'rooms'}">已看房源 ${scoredRooms.length}</button>
            <button type="button" data-wl-tab="plates" aria-pressed="${activeTab === 'plates'}">待看片区 ${entries.length}</button>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <button type="button" id="nx-btn-export" class="nx-link-quiet">导出</button>
            <label class="nx-link-quiet" style="cursor:pointer">导入<input id="nx-input-import" type="file" accept=".json,application/json" hidden></label>
          </div>
        </div>
        ${body}`;

      // 绑定片区快搜记房输入框（完全替代 117 项原生下拉框）
      const pkSearch = pkView.querySelector('[data-pk-plate-search]');
      const pkPop = pkView.querySelector('[data-pk-search-pop]');
      if (pkSearch && pkPop) {
        const renderPkSearch = q => {
          const term = String(q || '').trim();
          const hits = term
            ? atlas.plates.filter(pl => pl.name.includes(term) || pl.district.includes(term) || pl.streetName.includes(term)).slice(0, 6)
            : quickIds.map(id => engine.plateById.get(id)).filter(Boolean);
          if (!hits.length) {
            pkPop.innerHTML = `<div class="nx-sub-note" style="padding:6px 8px">未找到「${esc(term)}」对应片区</div>`;
          } else {
            pkPop.innerHTML = hits.map(pl =>
              `<button type="button" class="nx-pk-search-item" data-pk-add-room="${esc(pl.id)}"><span>+ ${esc(pl.name)}</span><small>${esc(pl.district.replace(/区$/, ''))} · ${esc(fmtPlateHintPrice(pl))}</small></button>`
            ).join('');
          }
          pkPop.hidden = false;
        };
        pkSearch.onfocus = () => renderPkSearch(pkSearch.value);
        pkSearch.oninput = () => renderPkSearch(pkSearch.value);
        pkSearch.onblur = () => setTimeout(() => { pkPop.hidden = true; }, 160);
      }

      const expBtn = $('#nx-btn-export');
      if (expBtn) expBtn.onclick = () => {
        const blob = new Blob([store.exportBackup()], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = `深圳租房收藏与看房-${new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        store.patch({ status: '已导出 JSON 备份' });
      };
      const impInput = $('#nx-input-import');
      if (impInput) impInput.onchange = async ev => {
        const file = ev.target.files?.[0];
        if (!file) return;
        try { store.importBackup(await file.text()); }
        catch (err) { store.patch({ status: '导入失败：' + err.message }); }
        ev.target.value = '';
      };
    }

    function buildDetailHtml() {
      const backBtn = `<button type="button" class="nx-back-chevron" data-close-detail><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 2.5 4.5 7 9 11.5"/></svg><span>返回</span></button>`;

      // 近景地铁站轻量详情卡片（左键/触屏直接操作，零右键门槛）
      if (selectedStation) {
        const lines = stationLinesIndex.get(selectedStation) || [];
        const nearPl = nearestPlateForStation(selectedStation);
        const nearRow = nearPl ? evalResult.plateRowById.get(nearPl.id) : null;
        const linesHtml = lines.length
          ? `<div class="nx-station-lines">${lines.map(ln => {
              const col = evIcons?.METRO_COLORS?.[ln] || '#2c7ea8';
              return `<span class="nx-line-pill"><i style="background:${col}"></i>${esc(ln)}号线</span>`;
            }).join('')}</div>`
          : '';
        return `<div class="nx-detail-wrap">
          <div class="nx-detail-nav">${backBtn}<span class="nx-meta-tag">地铁站</span></div>
          <div class="nx-detail-hero">
            <div><h2>${esc(selectedStation)}站</h2><p class="nx-kicker">${nearPl ? esc(`${nearPl.district} · 临近${nearPl.name}片区`) : '深圳地铁站点'}</p>${linesHtml}</div>
          </div>
          <div class="nx-cta-row">
            ${isCurDest(selectedStation)
              ? `<button type="button" class="nx-btn-dark" data-clear-work>取消上班地</button>`
              : `<button type="button" class="nx-btn-dark" data-set-work="${esc(selectedStation)}">设为上班地</button>`}
            <button type="button" class="nx-btn-subtle" data-set-work2="${esc(selectedStation)}">设为备选地</button>
          </div>
          ${nearRow ? `<div class="nx-inset-group" style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <div><strong>${esc(nearRow.plate.name)}片区</strong><div class="nx-sub-note">${esc(fmtPriceMain(nearRow))}${nearRow.estMonthly ? ` · ${nearRow.plate.unitPrice}元/㎡` : ''}</div></div>
            <button type="button" class="nx-link-quiet" data-pick-plate="${esc(nearRow.plate.id)}">看该片区</button>
          </div>` : ''}
        </div>`;
      }

      if (state.selectedAffId) {
        const ar = evalResult.affRowById?.get(state.selectedAffId);
        if (!ar) return '';
        const p = ar.project;
        const parentPl = engine.plateById.get(p.plateId);
        const priceVal = ar.estMonthly ? `约${money(ar.estMonthly)}/月` : p.unitPrice ? `${p.unitPrice}元/㎡` : '按官方批次定价';
        const commVal = p.multiDistrict ? '多区分散' : (ar.route ? ar.route.minutes + ' 分' : '未设上班地');
        const commSub = p.multiDistrict ? '分布龙岗/龙华/坪山/光明/大鹏5区' : (ar.route?.label || '设上班地后测算');
        const kickerText = p.multiDistrict ? `${p.district} · 政府保租房 · 多区分散配租` : `${p.district} · 政府保租房 · ${p.station}站`;
        return `<div class="nx-detail-wrap">
          <div class="nx-detail-nav">${backBtn}<span class="nx-meta-tag good">${esc(p.phaseLabel)}</span></div>
          <div class="nx-detail-hero"><div><h2>${esc(p.name)}</h2><p class="nx-kicker">${esc(kickerText)}</p></div></div>
          <div class="nx-inset-group nx-kpi-pair">
            <div class="nx-kpi-cell"><div class="nx-kpi-lbl"><span>${state.peak ? '上班早高峰' : '平时通勤'}</span></div><div class="nx-kpi-val">${esc(commVal)}</div><div class="nx-kpi-sub">${esc(commSub)}</div></div>
            <div class="nx-kpi-cell"><div class="nx-kpi-lbl"><span>官方参考</span></div><div class="nx-kpi-val">${esc(priceVal)}</div><div class="nx-kpi-sub">${esc(p.unitsText)}</div></div>
          </div>
          <div class="nx-cta-row">
            ${!p.multiDistrict ? (isCurDest(p.name) ? `<button type="button" class="nx-btn-dark" data-clear-work>取消上班地</button>` : `<button type="button" class="nx-btn-dark" data-set-work="${esc(p.name)}">设为上班地</button>`) : ''}
            ${parentPl && !p.multiDistrict ? `<button type="button" class="nx-btn-subtle" data-pick-plate="${esc(parentPl.id)}">看所属片区</button>` : ''}
          </div>
          <div class="nx-inset-group" style="display:flex;flex-direction:column;gap:6px">
            <p class="nx-sub-note" style="color:var(--fg)"><strong>申请对象：</strong>${esc(p.audience)} · ${esc(p.audienceDetail)}</p>
            <p class="nx-sub-note">${esc(p.timeline)} · ${esc(p.rooms)}</p>
            <p class="nx-sub-note" style="color:var(--fg-secondary)">${esc(p.summary)}</p>
            <p class="nx-sub-note" style="color:var(--warm)">注意：${esc(p.watchout)}</p>
            <p class="nx-sub-note">出处：${lnk(p.source, p.sourceName) || esc(p.sourceName)}</p>
          </div>
        </div>`;
      }

      if (state.selectedLandmarkId) {
        const lm = engine.landmarkById.get(state.selectedLandmarkId);
        if (!lm) return '';
        const aura = engine.landmarkAura(lm.id);
        const railPlates = aura ? [...aura.rail30].map(id => evalResult.plateRowById.get(id)).filter(Boolean).sort((a, b) => a.plate.unitPrice - b.plate.unitPrice).slice(0, 6) : [];
        return `<div class="nx-detail-wrap">
          <div class="nx-detail-nav">${backBtn}<span class="nx-meta-tag">${esc(lm.district)}</span></div>
          <div class="nx-detail-hero"><div><h2>${esc(lm.name)}</h2><p class="nx-kicker">${esc(lm.note)}</p></div></div>
          ${aura ? `<div class="nx-inset-group nx-kpi-pair">
            <div class="nx-kpi-cell"><div class="nx-kpi-lbl"><span>15分步行圈</span></div><div class="nx-kpi-val">${aura.walk15.size} 个片区</div></div>
            <div class="nx-kpi-cell"><div class="nx-kpi-lbl"><span>${aura.minutes}分轨交直达</span></div><div class="nx-kpi-val">${aura.rail30.size} 个片区</div></div>
          </div>` : ''}
          <div class="nx-cta-row">
            ${isCurDest(lm.name) ? `<button type="button" class="nx-btn-dark" data-clear-work>取消上班地</button>` : `<button type="button" class="nx-btn-dark" data-set-work="${esc(lm.name)}">设为上班地</button>`}
            <button type="button" class="nx-btn-subtle" data-set-work2="${esc(lm.name)}">设为备选地</button>
          </div>
          ${railPlates.length ? `<div class="nx-disclosure-list"><details class="nx-disclosure" open><summary><span>${aura.minutes} 分钟直达低价片区</span></summary><div class="nx-disc-body"><ul class="nx-clean-ul">${railPlates.map(r => `<li><button type="button" class="nx-link-quiet" style="padding:0" data-pick-plate="${esc(r.plate.id)}">${esc(r.plate.name)}</button><span class="nx-sub-note">${esc(fmtPriceMain(r))} · ${aura.timeMap.get(r.plate.id)}分</span></li>`).join('')}</ul></div></details></div>` : ''}
        </div>`;
      }

      if (state.selectedRiskId) {
        const rk = engine.riskById.get(state.selectedRiskId);
        if (!rk) return '';
        return `<div class="nx-detail-wrap">
          <div class="nx-detail-nav">${backBtn}<span class="nx-meta-tag warm">${esc(rk.kind)}</span></div>
          <div class="nx-detail-hero"><div><h2>${esc(rk.name)}</h2><p class="nx-kicker">${esc(rk.status)} · ${esc(rk.observed)}</p></div></div>
          <div class="nx-inset-group" style="display:flex;flex-direction:column;gap:6px">
            <p class="nx-sub-note" style="color:var(--fg)">${esc(rk.fact)}</p>
            <p class="nx-sub-note"><strong>现场核验建议：</strong>${esc(rk.check)} ${lnk(rk.url, rk.source)}</p>
          </div>
        </div>`;
      }

      if (state.selectedFacilityId) {
        const f = engine.facById.get(state.selectedFacilityId);
        if (!f) return '';
        return `<div class="nx-detail-wrap">
          <div class="nx-detail-nav">${backBtn}<span class="nx-meta-tag">${esc(FAC_CAT[f.category] || f.category)}</span></div>
          <div class="nx-detail-hero"><div><h2>${esc(f.name)}</h2><p class="nx-kicker">${esc(f.address || '')}</p></div></div>
          ${f.location?.gcj02 ? `<div class="nx-cta-row">
            ${isCurDest(f.name) ? `<button type="button" class="nx-btn-dark" data-clear-work>取消上班地</button>` : `<button type="button" class="nx-btn-dark" data-set-work="${esc(f.name)}">设为上班地</button>`}
          </div>` : ''}
          <p class="nx-sub-note">${lnk(f.source, f.sourceName || '政府公开资料')} ${f.osm?.source ? lnk(f.osm.source, 'OSM坐标') : ''}</p>
        </div>`;
      }

      if (state.selectedNoiseId) {
        const nc = engine.noiseById?.get(state.selectedNoiseId);
        if (!nc) return '';
        const isRail = nc.kind === 'elevated_rail';
        const affected = atlas.plates
          .filter(pl => (pl.noiseCorridors || []).some(x => x.id === nc.id))
          .map(pl => ({ pl, meters: pl.noiseCorridors.find(x => x.id === nc.id).meters }))
          .sort((a, b) => a.meters - b.meters)
          .slice(0, 12);
        return `<div class="nx-detail-wrap">
          <div class="nx-detail-nav">${backBtn}<span class="nx-meta-tag ${isRail ? '' : 'warm'}" style="${isRail ? 'background:#f3efff;color:#6b3ce0' : ''}">${isRail ? '地铁高架噪声带' : '高架快速路噪声带'}</span></div>
          <div class="nx-detail-hero"><div><h2>${esc(nc.name)}</h2><p class="nx-kicker">深圳真实线位参考 · 选房避坑核验</p></div></div>
          <div class="nx-inset-group nx-insight-box">
            <div class="nx-insight-head warm">噪声特征</div>
            <p class="nx-sub-note" style="color:var(--fg)">${esc(nc.fact)}</p>
            <div class="nx-insight-head">现场看房核验建议</div>
            <p class="nx-sub-note" style="color:var(--fg-secondary)">${esc(nc.check)}</p>
          </div>
          ${affected.length ? `<div class="nx-disclosure-list"><details class="nx-disclosure" open><summary><span>沿线 950m 内需留意片区</span><small>${affected.length} 个</small></summary>
            <div class="nx-disc-body"><ul class="nx-clean-ul">${affected.map(({ pl, meters }) => `<li><button type="button" class="nx-link-quiet" style="padding:0" data-pick-plate="${esc(pl.id)}">${esc(pl.name)}</button><span class="nx-sub-note">${esc(pl.district)} · 距线约 ${meters}m</span></li>`).join('')}</ul></div></details></div>` : ''}
        </div>`;
      }

      if (state.selectedDistrict) {
        const d = atlas.districts.find(x => x.n === state.selectedDistrict);
        if (!d) return '';
        return `<div class="nx-detail-wrap">
          <div class="nx-detail-nav">${backBtn}<button type="button" class="nx-link-quiet" data-close-macro>返回片区图</button></div>
          <div class="nx-detail-hero"><div><h2>${esc(d.n)}</h2><p class="nx-kicker">区级统计参考</p></div></div>
          <div class="nx-inset-group"><ul class="nx-clean-ul">
            <li><span>普通小区均价</span><strong>${d.community?.price ?? '—'} 元/㎡</strong></li>
            <li><span>集中式公寓</span><strong>${d.apartment?.price ?? '—'} 元/㎡</strong></li>
            <li><span>城中村单间</span><strong>${d.village?.range ? d.village.range.join('–') + ' 元/㎡' : '—'}</strong></li>
            <li><span>人口密度（七普）</span><strong>${d.density.toLocaleString('zh-CN')} 人/km²</strong></li>
          </ul></div>
        </div>`;
      }

      if (!state.selectedPlateId) return '';
      const row = evalResult.plateRowById.get(state.selectedPlateId);
      if (!row) return '';
      const pl = row.plate;
      const saved = store.isSaved(pl.id);
      const navUrl = evalResult.dest1 ? `https://uri.amap.com/navigation?${new URLSearchParams({
        from: `${pl.coord[0]},${pl.coord[1]},${pl.name}`,
        to: `${evalResult.dest1.coord[0]},${evalResult.dest1.coord[1]},${evalResult.dest1.name}`,
        mode: state.mode === 'drive' ? 'car' : 'bus',
      })}` : '';

      const scCls = row.fit.total >= 75 ? '' : row.fit.total >= 60 ? ' mid' : ' low';
      const kicker = [pl.district, pl.station ? pl.station + '站' : pl.streetName].filter(Boolean);
      const detailLinesHtml = pl.lines?.length
        ? `<div class="nx-detail-lines" aria-label="沿线探索">${pl.lines.map(ln =>
            `<button type="button" class="nx-line-chip${state.lineFocus === ln ? ' is-on' : ''}" data-line-focus="${esc(ln)}" style="--lc:${lineColor(ln)};--lc-ink:${lineInk(ln)}" title="沿${esc(lineLabel(ln))}探索其他片区"><i></i>${esc(ln)}</button>`
          ).join('')}<span class="nx-detail-lines-hint">点线路，沿线逛逛</span></div>`
        : '';

      const tags = [];
      if (row.premium?.status === 'premium') tags.push(`<span class="nx-meta-tag warm">${esc(premiumText(row.premium))}</span>`);
      else if (row.arbitrage.status === 'opportunity') tags.push(`<span class="nx-meta-tag good">具备议价空间</span>`);
      if (pl.streetDensity != null) tags.push(`<span class="nx-meta-tag">密度 ${(pl.streetDensity / 10000).toFixed(2)}万/km²</span>`);
      const yoyTag = fmtTrendBadge(row.trend?.yoy, 'yoy', true);
      if (yoyTag) {
        const yCls = row.trend.yoy >= 5 ? ' warm' : row.trend.yoy <= -2 ? ' good' : '';
        tags.push(`<span class="nx-meta-tag${yCls}">${esc(yoyTag)}</span>`);
      }
      if (row.risks.length) tags.push(`<span class="nx-meta-tag warm">${row.risks.length}项公开提醒</span>`);
      if (row.route?.extreme) tags.push('<span class="nx-meta-tag warm">超3小时极远通勤</span>');

      const dimHtml = `<div class="nx-inset-group nx-dim-grid">${engine.FIT_KEYS.map(k => {
        const d = row.fit.dimensions[k];
        const whyTxt = cleanCopy(d.why);
        return `<div class="nx-dim-cell">
          <div class="nx-dim-top"><span>${esc(engine.FIT_NAMES[k])}</span><strong>${d.score}</strong></div>
          <div class="nx-dim-track"><div class="nx-dim-fill" style="width:${d.score}%"></div></div>
          <div class="nx-dim-why" title="${esc(whyTxt)}">${esc(whyTxt)}</div>
        </div>`;
      }).join('')}</div>`;

      const plateMicros = (pl.microIds || []).map(id => engine.microById?.get(id)).filter(Boolean);

      // V1.5 五秒极速记房表单：核心 3 步（小区 + 月租 + 水电分段）5 秒即存，杂费/户型/点星评房优雅折叠；支持草稿自动保留不丢失
      let roomFormHtml = '';
      if (roomFormPlateId === pl.id) {
        const rm = editingRoomId ? store.getRoom(editingRoomId) : null;
        const dr = (roomFormDraft && roomFormDraft.plateId === pl.id && roomFormDraft.roomId === (rm?.id || '')) ? roomFormDraft : null;
        const initBase = dr ? (Number(dr.rent) || 0) : (rm?.rent || (row.estMonthly || (pl.unitPrice ? pl.unitPrice * (state.sqm || 35) : 2500)));
        const initRentStr = dr ? dr.rent : String(rm?.rent ?? initBase);
        const initUtilMode = dr?.utilityMode || rm?.utilityMode || 'civil';
        const initUtilExtraNum = initUtilMode === 'commercial' ? 220 : (initUtilMode === 'custom' ? (Number(dr ? dr.utilityExtra : rm?.utilityExtra) || 0) : 0);
        const initMgmt = Number(dr ? dr.mgmtFee : rm?.mgmtFee) || 0;
        const initNet = Number(dr ? dr.netFee : rm?.netFee) || 0;
        const initAgency = Number(dr ? dr.agencyFee : rm?.agencyFee) || 0;
        const initType = dr?.housingType || rm?.housingType || roomFormPrefill?.housingType || '电梯小区';
        const initHid = initMgmt + initNet + initUtilExtraNum + Math.round(initAgency / 12);
        const initTitle = dr ? dr.title : (rm?.title || roomFormPrefill?.title || '');
        const initWalk = dr ? dr.walkMin : (rm?.walkMin ?? roomFormPrefill?.walkMin ?? '');
        const initArea = dr ? dr.areaSqm : (rm?.areaSqm ?? (state.sqm || ''));
        const initNote = dr ? dr.note : (rm?.note || '');
        const initFlags = dr ? (dr.redFlags || []) : (rm?.redFlags || []);
        const initStars = dr ? (dr.stars || {}) : (rm?.stars || {});
        const hasExtra = dr ? Boolean(dr.moreOpen) : Boolean(rm && (rm.mgmtFee || rm.netFee || rm.agencyFee || rm.walkMin || rm.note || Object.values(rm.stars || {}).some(Boolean)));
        const microTypeToLabel = { modernEstate: '电梯小区', oldEstate: '老小区', village: '城中村', apartment: '品牌公寓' };
        const microQuickHtml = !rm && plateMicros.length
          ? `<div class="nx-micro-quick">${plateMicros.slice(0, 4).map(mc => {
              const hType = microTypeToLabel[mc.housingType] || '电梯小区';
              return `<button type="button" data-fill-micro="${esc(mc.name)}" data-fill-walk="${esc(mc.walkMin || '')}" data-fill-type="${esc(hType)}">+ ${esc(mc.name)}</button>`;
            }).join('')}</div>`
          : '';
        const initParts = [];
        if (initUtilExtraNum > 0) initParts.push(`水电 +¥${initUtilExtraNum}`);
        if (initMgmt) initParts.push(`物业 +¥${initMgmt}`);
        if (initNet) initParts.push(`网费 +¥${initNet}`);
        if (initAgency) initParts.push(`中介摊 +¥${Math.round(initAgency / 12)}`);
        const initBreak = initHid > 0
          ? `标价 ${money(initBase)} · ${initParts.join(' · ')}（隐形 +${money(initHid)}/月）`
          : '与标价一致，零隐形杂费';

        const starRowsHtml = store.STAR_KEYS.map(k => {
          const cur = Number(initStars?.[k]) || 0;
          const btns = [1, 2, 3, 4, 5].map(n =>
            `<button type="button" class="nx-star-dot${cur >= n ? ' is-lit' : ''}" data-star-key="${k}" data-star-val="${n}" aria-label="${esc(STAR_LABELS[k])} ${n}星">${STAR_SVG(cur >= n)}</button>`
          ).join('');
          return `<div class="nx-star-row">
            <span>${esc(STAR_LABELS[k])}</span>
            <input type="hidden" name="star_${k}" value="${cur || ''}">
            <div class="nx-star-btns">${btns}<span class="nx-star-val${cur ? ' is-set' : ''}" data-star-readout="${k}">${cur ? cur + '★' : '未评'}</span></div>
          </div>`;
        }).join('');

        roomFormHtml = `<form class="nx-room-form" data-room-form data-plate-id="${esc(pl.id)}" data-plate-name="${esc(pl.name)}" data-room-id="${esc(rm?.id || '')}">
          <h4><span>${rm ? '编辑看房卡片' : '快速记一套房'}<span class="nx-room-step-hint">${rm ? '' : '填3项即可存'}</span></span><button type="button" class="nx-link-quiet" data-cancel-room-form>取消</button></h4>
          <div class="nx-field">
            <label class="nx-field-lbl" for="nx-rf-title">小区 / 楼栋房号 *</label>
            <input id="nx-rf-title" class="nx-input" name="title" type="text" required value="${esc(initTitle)}" placeholder="例：${esc(pl.name)}花园 3栋802">
            ${microQuickHtml}
          </div>
          <div class="nx-field">
            <label class="nx-field-lbl" for="nx-rf-rent">标价月租(元) *</label>
            <input id="nx-rf-rent" class="nx-input" name="rent" type="number" min="100" max="100000" step="50" required value="${esc(initRentStr)}">
          </div>
          <div class="nx-field">
            <span class="nx-field-lbl">水电性质（决定隐形月成本）</span>
            <input type="hidden" name="utilityMode" value="${esc(initUtilMode)}">
            <div class="nx-util-seg" role="group" aria-label="水电性质">
              <button type="button" data-util-mode="civil" aria-pressed="${initUtilMode === 'civil'}">民水民电</button>
              <button type="button" data-util-mode="commercial" aria-pressed="${initUtilMode === 'commercial'}">商水电 +¥220</button>
              <button type="button" data-util-mode="custom" aria-pressed="${initUtilMode === 'custom'}">自定义</button>
            </div>
          </div>
          <label class="nx-field" data-util-custom-wrap${initUtilMode === 'custom' ? '' : ' hidden'}>
            <span class="nx-field-lbl">预计每月多花水电费(元)</span>
            <input class="nx-input" name="utilityExtra" type="number" min="0" max="3000" value="${esc(dr ? dr.utilityExtra : (rm?.utilityExtra ?? 200))}">
          </label>
          <div class="nx-cost-box${initHid > 0 ? ' is-extra' : ''}" data-true-cost-preview>
            <span>真实月全成本</span><strong>${money(initBase + initHid)}/月</strong>
            <span class="nx-sub-note" style="width:100%">${esc(initBreak)}</span>
          </div>
          <div class="nx-field">
            <span class="nx-field-lbl">踩雷红灯硬伤（有就轻点，没有可跳过）</span>
            <div class="nx-flag-grid">${store.RED_FLAGS.map(f => {
              const checked = initFlags.includes(f.id);
              return `<label class="nx-flag-lbl${checked ? ' is-on' : ''}"><input type="checkbox" name="redFlags" value="${esc(f.id)}"${checked ? ' checked' : ''}><span>${esc(f.label)}</span></label>`;
            }).join('')}</div>
          </div>
          <details class="nx-room-more"${hasExtra ? ' open' : ''}>
            <summary><span>补充杂费、户型与 6 项实测</span><small>选填</small></summary>
            <div class="nx-room-more-body">
              <div class="nx-grid-3">
                <label class="nx-field"><span class="nx-field-lbl">物业费(月)</span><input class="nx-input" name="mgmtFee" type="number" min="0" max="10000" value="${esc(dr ? dr.mgmtFee : (rm?.mgmtFee ?? 0))}"></label>
                <label class="nx-field"><span class="nx-field-lbl">网费/杂费</span><input class="nx-input" name="netFee" type="number" min="0" max="2000" value="${esc(dr ? dr.netFee : (rm?.netFee ?? 0))}"></label>
                <label class="nx-field"><span class="nx-field-lbl">中介费(次)</span><input class="nx-input" name="agencyFee" type="number" min="0" max="50000" value="${esc(dr ? dr.agencyFee : (rm?.agencyFee ?? 0))}"></label>
              </div>
              <div class="nx-field">
                <span class="nx-field-lbl">房屋类型</span>
                <input type="hidden" name="housingType" value="${esc(initType)}">
                <div class="nx-type-strip" role="group" aria-label="房屋类型">${HOUSING_TYPE_OPTS.map(t =>
                  `<button type="button" data-housing-type="${esc(t)}" aria-pressed="${initType === t}">${esc(t)}</button>`
                ).join('')}</div>
              </div>
              <div class="nx-grid-2">
                <label class="nx-field"><span class="nx-field-lbl">实测面积(㎡)</span><input class="nx-input" name="areaSqm" type="number" min="5" max="300" value="${esc(initArea)}"></label>
                <label class="nx-field"><span class="nx-field-lbl">步行到站(分)</span><input class="nx-input" name="walkMin" type="number" min="1" max="60" value="${esc(initWalk)}"></label>
              </div>
              <div class="nx-field">
                <span class="nx-field-lbl">现场 6 项打分（点星星，再点同星可取消）</span>
                <div class="nx-star-picker">${starRowsHtml}</div>
              </div>
              <label class="nx-field"><span class="nx-field-lbl">看房备忘</span><textarea class="nx-input" style="height:auto;padding:8px" name="note" rows="2" placeholder="例：东向早晒、房东直租押二付一、空调略旧">${esc(initNote)}</textarea></label>
            </div>
          </details>
          <div class="nx-cta-row"><button type="submit" class="nx-btn-good">${rm ? '保存修改' : '保存这套房'}</button><button type="button" class="nx-btn-subtle" data-cancel-room-form>取消</button></div>
        </form>`;
      }

      // 小区房 vs 城中村分形态价差参考卡（走廊分形态统计优先，其余片区诚实呈现区级参考口径）
      let housingGapHtml = '';
      const gap = pl.housingGap;
      if (gap) {
        if (gap.grain === 'corridor' && gap.rooms) {
          const hasR1 = Boolean(gap.rooms['1']?.length);
          const hasR2 = Boolean(gap.rooms['2']?.length);
          const autoRoom = (state.sqm >= 55 && hasR2) ? '2' : (hasR1 ? '1' : '2');
          const roomKey = (gapRoomPref && gap.rooms[gapRoomPref]?.length) ? gapRoomPref : autoRoom;
          const rows = gap.rooms[roomKey] || [];
          if (rows.length) {
            const maxHi = Math.max(...rows.map(r => r.high), 1) * 1.04;
            const segHtml = (hasR1 && hasR2)
              ? `<div class="nx-gap-seg" role="group" aria-label="户型口径">` +
                `<button type="button" data-gap-room="1" aria-pressed="${roomKey === '1'}">单间/一房</button>` +
                `<button type="button" data-gap-room="2" aria-pressed="${roomKey === '2'}">两房</button></div>`
              : '';
            const barsHtml = rows.map(r => {
              const lPct = Math.max(0, Math.min(86, (r.low / maxHi) * 100));
              const wPct = Math.max(8, Math.min(100 - lPct, ((r.high - r.low) / maxHi) * 100));
              const mPct = Math.max(lPct + 2, Math.min(lPct + wPct - 2, ((r.median || (r.low + r.high) / 2) / maxHi) * 100));
              const metaBits = [
                Array.isArray(r.sqm) ? `${r.sqm[0]}–${r.sqm[1]}㎡` : '',
                r.unitPrice ? `约${r.unitPrice}/㎡` : '',
              ].filter(Boolean).join(' · ');
              return `<div class="nx-gap-row" title="${esc(r.basis || '')}">
                <div class="nx-gap-row-top">
                  <span class="nx-gap-row-left"><span class="nx-gap-badge is-${esc(r.type)}">${esc(r.label)}</span><span class="nx-gap-meta">${esc(metaBits)}</span></span>
                  <span class="nx-gap-price">${money(r.low)}–${money(r.high)}<small>/月</small></span>
                </div>
                <div class="nx-gap-track"><div class="nx-gap-bar is-${esc(r.type)}" style="left:${lPct.toFixed(1)}%;width:${wPct.toFixed(1)}%"></div><i class="nx-gap-med is-${esc(r.type)}" style="left:${mPct.toFixed(1)}%"></i></div>
              </div>`;
            }).join('');
            const vRow = rows.find(r => r.type === 'village');
            const eRow = rows.find(r => r.type === 'modernEstate') || rows.find(r => r.type === 'oldEstate');
            let takeaway = '';
            if (vRow && eRow) {
              const diff = Math.max(0, Math.round(eRow.median - vRow.median));
              const ratio = vRow.median > 0 ? (eRow.median / vRow.median).toFixed(1) : '';
              takeaway = `同片区${eRow.label}中位比城中村贵约 ${money(diff)}/月（约 ${ratio}×）；城中村多为自定/商业水电，每月水电常多花 ¥150–¥300，实付价差会缩窄。`;
            } else if (eRow && !vRow) {
              const dr = gap.districtRef;
              takeaway = `本片区以成熟小区为主，城中村房源较少${dr?.villageRange ? `（同区城中村单间参考 ${dr.villageRange[0]}–${dr.villageRange[1]}元/㎡）` : ''}。`;
            }
            housingGapHtml = `<section class="nx-inset-group nx-gap-card" data-gap-grain="corridor">
              <div class="nx-gap-head">
                <div class="nx-gap-title-wrap"><span class="nx-gap-title">小区 vs 城中村价差</span><span class="nx-gap-grain is-corridor">走廊参考 · ${esc(gap.period)}</span></div>
                ${segHtml}
              </div>
              <div class="nx-gap-rows">${barsHtml}</div>
              ${takeaway ? `<p class="nx-gap-takeaway">${esc(takeaway)}</p>` : ''}
            </section>`;
          }
        } else if (gap.grain === 'district' && gap.districtRef) {
          const dr = gap.districtRef;
          const hasCurPair = Number.isFinite(dr.community) && Array.isArray(dr.villageRange) && dr.villageRange.length === 2;
          const has2022Pair = Array.isArray(dr.refs2022) && Number.isFinite(dr.refs2022[0]) && Number.isFinite(dr.refs2022[2]);
          if (hasCurPair) {
            const [vLo, vHi] = dr.villageRange;
            const vMid = (vLo + vHi) / 2;
            const axisMax = Math.max(dr.community, vHi, 1) * 1.08;
            const vL = Math.max(0, (vLo / axisMax) * 100);
            const vW = Math.max(8, ((vHi - vLo) / axisMax) * 100);
            const cW = Math.max(10, (dr.community / axisMax) * 100);
            const sqmEstV = state.sqm > 0 ? `按${state.sqm}㎡约${money(vLo * state.sqm)}–${money(vHi * state.sqm)}` : '区级单间区间';
            const sqmEstC = state.sqm > 0 ? `按${state.sqm}㎡约${money(dr.community * state.sqm)}/月` : '区级小区均价';
            const ratio = vMid > 0 ? (dr.community / vMid).toFixed(1) : '';
            housingGapHtml = `<section class="nx-inset-group nx-gap-card" data-gap-grain="district">
              <div class="nx-gap-head">
                <div class="nx-gap-title-wrap"><span class="nx-gap-title">小区 vs 城中村参考</span><span class="nx-gap-grain">${esc(dr.district)}区级 · 非本片区实测</span></div>
              </div>
              <div class="nx-gap-rows">
                <div class="nx-gap-row">
                  <div class="nx-gap-row-top">
                    <span class="nx-gap-row-left"><span class="nx-gap-badge is-village">城中村单间</span><span class="nx-gap-meta">${esc(sqmEstV)}</span></span>
                    <span class="nx-gap-price">${vLo}–${vHi}<small>元/㎡</small></span>
                  </div>
                  <div class="nx-gap-track"><div class="nx-gap-bar is-village" style="left:${vL.toFixed(1)}%;width:${vW.toFixed(1)}%"></div></div>
                </div>
                <div class="nx-gap-row">
                  <div class="nx-gap-row-top">
                    <span class="nx-gap-row-left"><span class="nx-gap-badge is-modernEstate">普通小区</span><span class="nx-gap-meta">${esc(sqmEstC)}</span></span>
                    <span class="nx-gap-price">${dr.community}<small>元/㎡</small></span>
                  </div>
                  <div class="nx-gap-track"><div class="nx-gap-bar is-modernEstate" style="left:0;width:${cW.toFixed(1)}%"></div></div>
                </div>
              </div>
              <p class="nx-gap-takeaway">${esc(dr.district)}普通小区均价约为城中村单间中位的 ${ratio}×；本片区暂缺独立分形态样本，看房建议以「记录实地看房」核实水电全成本。</p>
            </section>`;
          } else if (has2022Pair) {
            const [c22, , v22] = dr.refs2022;
            const axisMax = Math.max(c22, v22, 1) * 1.08;
            const ratio = v22 > 0 ? (c22 / v22).toFixed(1) : '';
            const curNote = Number.isFinite(dr.community)
              ? `${dr.district}当期普通小区均价 ${dr.community}元/㎡，城中村当期缺同口径统计（保留为空）；以下为 2022 市住建局历史基准（小区约为城中村 ${ratio}×）。`
              : `${dr.district}当期分形态数据不完整，以下为 2022 市住建局官方历史基准（小区约为城中村 ${ratio}×）。`;
            housingGapHtml = `<section class="nx-inset-group nx-gap-card" data-gap-grain="district">
              <div class="nx-gap-head">
                <div class="nx-gap-title-wrap"><span class="nx-gap-title">小区 vs 城中村参考</span><span class="nx-gap-grain">${esc(dr.district)} · 2022官方基准</span></div>
              </div>
              <div class="nx-gap-rows">
                <div class="nx-gap-row">
                  <div class="nx-gap-row-top">
                    <span class="nx-gap-row-left"><span class="nx-gap-badge is-village">城中村</span><span class="nx-gap-meta">2022市住建局参考</span></span>
                    <span class="nx-gap-price">${v22}<small>元/㎡</small></span>
                  </div>
                  <div class="nx-gap-track"><div class="nx-gap-bar is-village" style="left:0;width:${Math.max(10, (v22 / axisMax) * 100).toFixed(1)}%"></div></div>
                </div>
                <div class="nx-gap-row">
                  <div class="nx-gap-row-top">
                    <span class="nx-gap-row-left"><span class="nx-gap-badge is-modernEstate">普通小区</span><span class="nx-gap-meta">2022市住建局参考</span></span>
                    <span class="nx-gap-price">${c22}<small>元/㎡</small></span>
                  </div>
                  <div class="nx-gap-track"><div class="nx-gap-bar is-modernEstate" style="left:0;width:${Math.max(10, (c22 / axisMax) * 100).toFixed(1)}%"></div></div>
                </div>
              </div>
              <p class="nx-gap-takeaway">${esc(curNote)}</p>
            </section>`;
          }
        }
      }

      // 合规底线：只呈现片区级聚合统计区间（strictly grain === 'band' && low < high），严禁单套精确挂牌价冒充片区区间！
      const marketRents = gap?.grain === 'corridor'
        ? []
        : row.rentsMatched.filter(r => r.grain === 'band' && Number.isFinite(r.low) && Number.isFinite(r.high) && r.low < r.high);
      const catBands = [];
      const seenCat = new Set();
      for (const r of marketRents) {
        const key = `${r.type || 'all'}_${r.room}`;
        if (seenCat.has(key)) continue;
        seenCat.add(key);
        catBands.push(r);
        if (catBands.length >= 4) break;
      }

      const disclosures = [];
      if (row.rooms?.length) {
        disclosures.push(`<details class="nx-disclosure" open><summary><span>本片区看房实录 (${row.rooms.length})</span><small>去收藏与看房对比</small></summary>
          <div class="nx-disc-body">${row.rooms.map(rm => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <div><strong>${esc(rm.title)}</strong><div class="nx-sub-note">全成本 ${money(rm.trueMonthly)}/月 · ${rm.total}分</div></div>
            <div style="display:flex;gap:8px;align-items:center"><button type="button" class="nx-link-quiet" data-edit-room="${esc(rm.id)}" data-plate-id="${esc(pl.id)}">编辑</button>${deleteRoomBtnHtml(rm.id)}</div>
          </div>`).join('')}</div></details>`);
      }
      if (catBands.length) {
        disclosures.push(`<details class="nx-disclosure"><summary><span>片区统计参考区间</span><small>统计口径</small></summary>
          <div class="nx-disc-body"><ul class="nx-clean-ul">${catBands.map(r => {
            const tLbl = atlas.housingTypeMeta[r.type]?.label || '片区综合';
            const pStr = `${money(r.low)}–${money(r.high)}`;
            return `<li><span>${esc(tLbl)} · ${ROOM_LABEL[r.room] || r.room + '室'}<br><small class="nx-sub-note">${esc(r.period)} 片区参考（非单套挂牌）</small></span><strong>${esc(pStr)}</strong></li>`;
          }).join('')}</ul></div></details>`);
      }
      if (plateMicros.length) {
        const microFormType = { modernEstate: '电梯小区', oldEstate: '老小区', village: '城中村', apartment: '品牌公寓' };
        disclosures.push(`<details class="nx-disclosure"><summary><span>代表住区文字参考</span><small>${plateMicros.length} 处</small></summary>
          <div class="nx-disc-body">${plateMicros.slice(0, 10).map(mc => {
            const mt = evIcons?.MICRO_TYPES?.[mc.housingType] || { label: '住区', short: '住区', color: '#1d7a46', bg: '#e6f6ec' };
            const walkDesc = mc.station && mc.walkMin ? `步行至${mc.station}站约${mc.walkMin}分` : (mc.station ? `近${mc.station}站` : '');
            const desc = [mc.vibe, mc.watchout ? `留意：${mc.watchout}` : ''].filter(Boolean).join(' · ');
            const hType = microFormType[mc.housingType] || '电梯小区';
            return `<div class="nx-micro-ref-row">
              <div class="nx-micro-ref-top">
                <span class="nx-micro-ref-name"><span class="nx-micro-ref-tag" style="background:${mt.bg};color:${mt.color}">${esc(mt.short)}</span>${esc(mc.name)}</span>
                <span class="nx-micro-ref-meta">${walkDesc ? `<span class="nx-sub-note">${esc(walkDesc)}</span>` : ''}<button type="button" class="nx-micro-log-btn" data-open-room-form="${esc(pl.id)}" data-prefill-title="${esc(mc.name)}" data-prefill-walk="${esc(mc.walkMin || '')}" data-prefill-type="${esc(hType)}">记这套</button></span>
              </div>
              ${desc ? `<p class="nx-sub-note">${esc(desc)}</p>` : ''}
            </div>`;
          }).join('')}</div></details>`);
      }
      if (row.nearbyFacs.length || row.risks.length || row.route?.peakDetail || (evalResult.dest2 && row.route2) || pl.streetDensity != null) {
        const comm2Note = evalResult.dest2 && row.route2
          ? `<p class="nx-sub-note" style="color:var(--fg-secondary)">备选工作地 ${esc(evalResult.dest2.name)}：<strong>${row.route2.minutes} 分钟</strong></p>`
          : '';
        const densNote = pl.streetDensity != null
          ? `<p class="nx-sub-note">${esc(pl.streetName)}人口密度 ${(pl.streetDensity / 10000).toFixed(2)}万/km²（2020七普 ${(pl.streetPop / 10000).toFixed(1)}万人 / ${pl.streetAreaKm2}km²${(pl.subdivided || pl.clipId) ? ' · 同街道共用口径' : ''}）</p>`
          : '';
        disclosures.push(`<details class="nx-disclosure"><summary><span>配套、人口与公开提醒</span><small>${row.nearbyFacs.length + row.risks.length} 项</small></summary>
          <div class="nx-disc-body">
            ${row.route?.peakDetail ? `<p class="nx-sub-note" style="color:var(--warm)">${esc(row.route.peakDetail)}</p>` : ''}
            ${comm2Note}${densNote}
            ${row.nearbyFacs.length ? `<ul class="nx-clean-ul">${row.nearbyFacs.map(f => `<li><span>${esc(f.name)}</span><span class="nx-sub-note">${esc(FAC_CAT[f.category] || f.category)} · ${fmtDist(f.meters)}</span></li>`).join('')}</ul>` : ''}
            ${row.risks.length ? `<ul class="nx-clean-ul">${row.risks.map(rk => {
              const ico = evIcons ? evIcons.eventIconSvg(evIcons.eventTypeFor(rk)) : '';
              return `<li><span>${ico} <strong style="color:var(--warm)">${esc(rk.name)}</strong><br><small class="nx-sub-note">${esc(rk.check)}</small></span><span>${lnk(rk.url, rk.source)}</span></li>`;
            }).join('')}</ul>` : ''}
          </div></details>`);
      }
      if (row.affordable?.length || row.events.length || row.policies.length) {
        const cnt = (row.affordable?.length || 0) + row.events.length + row.policies.length;
        disclosures.push(`<details class="nx-disclosure"><summary><span>政府保租房与公开政策</span><small>${cnt} 条</small></summary>
          <div class="nx-disc-body"><ul class="nx-clean-ul">
            ${(row.affordable || []).map(ar => `<li><button type="button" class="nx-link-quiet" style="padding:0;text-align:left" data-aff="${esc(ar.project.id)}">${esc(ar.project.shortName)}</button><span class="nx-sub-note">${esc(ar.project.phaseLabel)}</span></li>`).join('')}
            ${row.events.map(ev => `<li><span>${esc(ev.title)}</span><span>${lnk(ev.source, '原文')}</span></li>`).join('')}
            ${row.policies.map(pol => `<li><span>${esc(pol.title)}</span><span>${lnk(pol.source, '公告')}</span></li>`).join('')}
          </ul></div></details>`);
      }

      // 近期涨跌、溢价与议价判断洞察块（保留时间、样本与可验证理由，全面去黑话）
      const insightParts = [];
      if (row.trend && (row.trend.yoy != null || row.trend.mom != null)) {
        const yoyStr = fmtTrendBadge(row.trend.yoy, 'yoy', true);
        const momStr = fmtTrendBadge(row.trend.mom, 'mom', true);
        const tTone = (row.trend.yoy >= 8) ? 'warm' : (row.trend.yoy <= -3 ? 'good' : '');
        insightParts.push(`<div class="nx-insight-row"><span class="nx-insight-head ${tTone}">近期租金走势</span><span><strong>${esc([yoyStr, momStr].filter(Boolean).join(' · '))}</strong></span></div>
          <p class="nx-sub-note">${esc(row.trend.period || '')} 商圈同户型统计参考（非单套挂牌）</p>`);
      }
      const pr = row.premium;
      if (pr && (pr.status === 'premium' || (pr.hub && pr.status !== 'direct' && pr.status !== 'no-hub' && pr.status !== 'no-work'))) {
        const isPrem = pr.status === 'premium';
        const headTxt = isPrem
          ? (pr.kind === 'peer'
              ? `比同通勤片区贵约 ${money(pr.extra)}/月（+${pr.pct}%）`
              : `近热门商圈溢价约 ${money(pr.extra)}/月`)
          : `近「${pr.hub.name}」步行约${pr.hub.walk}分`;
        const altChips = pr.alternatives?.length
          ? `<div class="nx-alt-row">${pr.alternatives.slice(0, 3).map(a => `<button type="button" class="nx-alt-chip" data-pick-plate="${esc(a.id)}">${esc(a.name)}<span>${state.sqm > 0 ? '约' + money(a.unitPrice * state.sqm) : a.unitPrice + '/㎡'} · ${a.minutes}分</span></button>`).join('')}</div>`
          : '';
        insightParts.push(`<div class="nx-insight-head ${isPrem ? 'warm' : ''}">${esc(headTxt)}</div>
          <p class="nx-sub-note" style="color:var(--fg-secondary)">${esc(cleanCopy(pr.reason))}</p>${altChips}`);
      }
      if (row.arbitrage?.reasons?.length) {
        insightParts.push(`<div class="nx-insight-head good">议价 / 捡漏依据</div>
          <ul class="nx-insight-ul">${row.arbitrage.reasons.map(r => `<li>· ${esc(cleanCopy(r))}</li>`).join('')}</ul>`);
      }
      if (row.alerts?.length) {
        insightParts.push(`<div class="nx-insight-head ${row.alerts[0].level === 'surge' ? 'warm' : row.alerts[0].level === 'drop' ? 'good' : ''}">近期异动提醒</div>
          <ul class="nx-insight-ul">${row.alerts.slice(0, 3).map(a => `<li>· <strong>${esc(cleanCopy(a.title))}</strong>${a.date ? `（${esc(a.date)}）` : ''} ${lnk(a.source, a.sourceLabel || '原文')}</li>`).join('')}</ul>`);
      }
      const insightHtml = insightParts.length
        ? `<div class="nx-inset-group nx-insight-box">${insightParts.join('')}</div>`
        : '';

      // 高架/轨交噪声体检 + 一键直达高德/腾讯实景（不自动偷开主图噪声层，点击芯片可查看详情）
      const plateNoises = pl.noiseCorridors || [];
      const aViewUrl = amapMarkerUrl(pl.coord, `${pl.name}片区`);
      const qViewUrl = qqMarkerUrl(pl.coord, `${pl.name}片区`, `${pl.district}${pl.streetName}`);
      const noiseBanner = plateNoises.length
        ? `<div class="nx-noise-chips">${plateNoises.map(nc => `<button type="button" class="nx-noise-chip ${nc.kind === 'elevated_rail' ? 'is-rail' : 'is-exp'}" data-noise="${esc(nc.id)}">${esc(nc.name)} · 约${nc.meters}m</button>`).join('')}</div>`
        : `<div class="nx-noise-ok">950m 内无主干高架或高架地铁穿越</div>`;
      const noiseRealviewHtml = `<section class="nx-inset-group nx-noise-card">
          <div class="nx-noise-head">
            <span>高架噪声体检与实景核验</span>
            <small class="nx-sub-note">${plateNoises.length ? `附近 ${plateNoises.length} 条 · 点芯片看线位` : '环境较安静'}</small>
          </div>
          ${noiseBanner}
          <div class="nx-realview-row">
            <a class="nx-realview-btn" href="${esc(aViewUrl)}" target="_blank" rel="noopener noreferrer">高德卫星 / 实景↗</a>
            <a class="nx-realview-btn" href="${esc(qViewUrl)}" target="_blank" rel="noopener noreferrer">腾讯街景 / 卫星↗</a>
          </div>
        </section>`;

      const mobMapBtn = (isMobile() && mobTab !== 'map') ? `<button type="button" class="nx-link-quiet" data-jump-map="${esc(pl.id)}">地图定位</button>` : '';
      const heroScoreHtml = evalResult.dest1
        ? `<div class="nx-hero-score${scCls}"><strong>${row.fit.total}</strong><span>综合推荐分</span></div>`
        : (row.estMonthly
            ? `<div class="nx-hero-score"><strong>约${money(row.estMonthly)}</strong><span>${state.sqm}㎡估月租</span></div>`
            : `<div class="nx-hero-score"><strong>${pl.unitPrice}</strong><span>元/㎡参考</span></div>`);
      const commKpiVal = row.route
        ? `${row.route.minutes} 分`
        : (!evalResult.dest1
            ? '未设上班地'
            : row.routeIssue === 'mode-unsupported'
              ? '暂不支持'
              : (state.mode === 'bus' ? '暂无公交' : '暂无路线'));
      const commKpiSub = (() => {
        if (!row.route) {
          return !evalResult.dest1
            ? '设上班地后测算'
            : row.routeIssue === 'mode-unsupported'
              ? '当前浏览器不支持离线解压，请切地铁'
              : (state.mode === 'bus' ? '无公交直达或换乘方案，可切地铁/驾车' : '当前方式暂无可达路线');
        }
        const rt = row.route;
        if (rt.extreme) return `${rt.label} · 超3小时极远距离`;
        if (state.mode === 'rail' && !rt.same && rt.origin && rt.terminal) {
          const rideTotal = (rt.ride || 0) + (rt.shuttleMinutes || 0);
          const extra = rt.peakExtra > 0 ? ` · 早高峰+${rt.peakExtra}分` : '';
          return `${rt.label} · ${rt.origin}→${rt.terminal}（乘${rideTotal}分·步${rt.walk}分${extra}）`;
        }
        if (state.mode === 'drive' && rt.walk > 0) {
          return `${rt.label}（含停取车约${rt.walk}分）`;
        }
        return rt.label;
      })();
      return `<div class="nx-detail-wrap">
        <div class="nx-detail-nav">
          ${backBtn}
          <div class="nx-detail-nav-acts">
            ${mobMapBtn}
            <button type="button" class="nx-star-btn" data-toggle-save="${esc(pl.id)}" data-save-name="${esc(pl.name + '片区')}" aria-pressed="${saved}" aria-label="${saved ? '取消收藏' : '收藏'}">${STAR_SVG(saved)}</button>
          </div>
        </div>
        <div class="nx-detail-hero">
          <div><h2>${esc(pl.name)}</h2><p class="nx-kicker">${esc(kicker.join(' · '))}</p>${detailLinesHtml}</div>
          ${heroScoreHtml}
        </div>
        <div class="nx-inset-group nx-kpi-pair">
          <div class="nx-kpi-cell">
            <div class="nx-kpi-lbl"><span>${state.peak ? '上班早高峰' : '平时通勤'}</span>${lnk(navUrl, '高德')}</div>
            <div class="nx-kpi-val">${esc(commKpiVal)}</div>
            <div class="nx-kpi-sub">${esc(commKpiSub)}</div>
          </div>
          <div class="nx-kpi-cell">
            <div class="nx-kpi-lbl"><span>${row.estMonthly ? state.sqm + '㎡估月租' : '参考单价'}</span>${gradeTag(pl)}</div>
            <div class="nx-kpi-val">${row.estMonthly ? '约' + money(row.estMonthly) + '/月' : pl.unitPrice + '元/㎡'}</div>
            <div class="nx-kpi-sub">${esc(row.estMonthly ? `${pl.unitPrice}元/㎡ · ${pl.unitBasis}` : pl.unitBasis)}</div>
            ${gradeOf(pl) === 'district' ? `<div class="nx-kpi-note">本片区暂无街道级参考价，用的是${esc(pl.district)}小区均价，实际可能偏差较大，以看房为准</div>` : gradeOf(pl) === 'street' && sameStreetCount(pl) > 1 ? `<div class="nx-kpi-note">与同街道另外 ${sameStreetCount(pl) - 1} 个片区共用这一参考价</div>` : ''}
          </div>
        </div>
        ${tags.length ? `<div class="nx-meta-pills">${tags.join('')}</div>` : ''}
        ${evalResult.dest1 ? dimHtml : ''}
        ${housingGapHtml}
        ${noiseRealviewHtml}
        ${insightHtml}
        <div class="nx-cta-row">
          <button type="button" class="nx-btn-dark" data-open-room-form="${esc(pl.id)}">记录实地看房</button>
          ${isCurDest(pl.name, pl.name + '板块')
            ? `<button type="button" class="nx-btn-subtle" data-clear-work aria-pressed="true">当前上班地</button>`
            : `<button type="button" class="nx-btn-subtle" data-set-work="${esc(pl.name + '板块')}">设为上班地</button>`}
        </div>
        ${roomFormHtml}
        ${disclosures.length ? `<div class="nx-disclosure-list">${disclosures.join('')}</div>` : ''}
      </div>`;
    }

    function captureRoomFormDraft() {
      const rForm = document.querySelector('[data-room-form]');
      if (!rForm) return;
      const fd = new FormData(rForm);
      const stars = {};
      for (const k of store.STAR_KEYS) {
        const v = fd.get('star_' + k);
        stars[k] = v ? Number(v) : null;
      }
      roomFormDraft = {
        plateId: rForm.dataset.plateId || '',
        roomId: rForm.dataset.roomId || '',
        title: String(fd.get('title') ?? ''),
        rent: String(fd.get('rent') ?? ''),
        utilityMode: String(fd.get('utilityMode') || 'civil'),
        utilityExtra: String(fd.get('utilityExtra') ?? '200'),
        mgmtFee: String(fd.get('mgmtFee') ?? '0'),
        netFee: String(fd.get('netFee') ?? '0'),
        agencyFee: String(fd.get('agencyFee') ?? '0'),
        housingType: String(fd.get('housingType') || '电梯小区'),
        areaSqm: String(fd.get('areaSqm') ?? ''),
        walkMin: String(fd.get('walkMin') ?? ''),
        redFlags: fd.getAll('redFlags').map(String),
        stars,
        note: String(fd.get('note') ?? ''),
        moreOpen: Boolean(rForm.querySelector('.nx-room-more')?.open),
      };
    }

    function bindRoomForm(container) {
      const rForm = container.querySelector('[data-room-form]');
      if (!rForm) return;
      const updatePreview = () => {
        const fd = new FormData(rForm);
        const uMode = fd.get('utilityMode') || 'civil';
        const customWrap = rForm.querySelector('[data-util-custom-wrap]');
        if (customWrap) customWrap.hidden = uMode !== 'custom';
        const base = Math.max(0, Number(fd.get('rent')) || 0);
        const mgmt = Math.max(0, Number(fd.get('mgmtFee')) || 0);
        const net = Math.max(0, Number(fd.get('netFee')) || 0);
        const uExtra = uMode === 'commercial' ? 220 : (uMode === 'custom' ? Math.max(0, Number(fd.get('utilityExtra')) || 0) : 0);
        const agMon = Math.round(Math.max(0, Number(fd.get('agencyFee')) || 0) / 12);
        const hid = mgmt + net + uExtra + agMon;
        const parts = [];
        if (uExtra > 0) parts.push(`水电 +¥${uExtra}`);
        if (mgmt > 0) parts.push(`物业 +¥${mgmt}`);
        if (net > 0) parts.push(`网费 +¥${net}`);
        if (agMon > 0) parts.push(`中介摊 +¥${agMon}`);
        const breakStr = hid > 0
          ? `标价 ${money(base)} · ${parts.join(' · ')}（隐形 +${money(hid)}/月）`
          : '与标价一致，零隐形杂费';
        const box = rForm.querySelector('[data-true-cost-preview]');
        if (box) {
          box.classList.toggle('is-extra', hid > 0);
          box.innerHTML = `<span>真实月全成本</span><strong>${money(base + hid)}/月</strong><span class="nx-sub-note" style="width:100%">${esc(breakStr)}</span>`;
        }
        captureRoomFormDraft();
      };

      rForm.querySelector('.nx-room-more')?.addEventListener('toggle', captureRoomFormDraft);
      rForm.addEventListener('click', ev => {
        const microBtn = ev.target.closest('[data-fill-micro]');
        if (microBtn) {
          const tInp = rForm.querySelector('input[name="title"]');
          if (tInp) {
            tInp.value = microBtn.dataset.fillMicro + ' ';
            tInp.focus();
          }
          const wInp = rForm.querySelector('input[name="walkMin"]');
          if (wInp && microBtn.dataset.fillWalk) wInp.value = microBtn.dataset.fillWalk;
          const hType = microBtn.dataset.fillType;
          if (hType) {
            const hInp = rForm.querySelector('input[name="housingType"]');
            if (hInp) hInp.value = hType;
            rForm.querySelectorAll('[data-housing-type]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.housingType === hType)));
          }
          captureRoomFormDraft();
          return;
        }
        const utilBtn = ev.target.closest('[data-util-mode]');
        if (utilBtn) {
          const mode = utilBtn.dataset.utilMode;
          const uInp = rForm.querySelector('input[name="utilityMode"]');
          if (uInp) uInp.value = mode;
          rForm.querySelectorAll('[data-util-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.utilMode === mode)));
          updatePreview();
          return;
        }
        const typeBtn = ev.target.closest('[data-housing-type]');
        if (typeBtn) {
          const val = typeBtn.dataset.housingType;
          const tInp = rForm.querySelector('input[name="housingType"]');
          if (tInp) tInp.value = val;
          rForm.querySelectorAll('[data-housing-type]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.housingType === val)));
          captureRoomFormDraft();
          return;
        }
        const starBtn = ev.target.closest('[data-star-key]');
        if (starBtn) {
          const key = starBtn.dataset.starKey;
          const clickedVal = Number(starBtn.dataset.starVal) || 0;
          const sInp = rForm.querySelector(`input[name="star_${key}"]`);
          const curVal = Number(sInp?.value) || 0;
          const nextVal = curVal === clickedVal ? 0 : clickedVal;
          if (sInp) sInp.value = nextVal ? String(nextVal) : '';
          rForm.querySelectorAll(`[data-star-key="${key}"]`).forEach(b => {
            const bv = Number(b.dataset.starVal) || 0;
            const lit = nextVal >= bv;
            b.classList.toggle('is-lit', lit);
            b.innerHTML = STAR_SVG(lit);
          });
          const ro = rForm.querySelector(`[data-star-readout="${key}"]`);
          if (ro) {
            ro.textContent = nextVal ? `${nextVal}★` : '未评';
            ro.classList.toggle('is-set', nextVal > 0);
          }
          captureRoomFormDraft();
        }
      });

      rForm.addEventListener('change', ev => {
        if (ev.target?.name === 'redFlags') {
          ev.target.closest('.nx-flag-lbl')?.classList.toggle('is-on', ev.target.checked);
        }
        updatePreview();
      });
      rForm.addEventListener('input', updatePreview);
      rForm.onsubmit = ev => {
        ev.preventDefault();
        const fd = new FormData(rForm);
        const title = String(fd.get('title') || '').trim();
        if (!title) return;
        const stars = {};
        for (const k of store.STAR_KEYS) {
          const v = fd.get('star_' + k);
          stars[k] = v ? Number(v) : null;
        }
        const payload = {
          id: rForm.dataset.roomId || undefined,
          plateId: rForm.dataset.plateId,
          plateName: rForm.dataset.plateName,
          title,
          housingType: fd.get('housingType'),
          areaSqm: fd.get('areaSqm'),
          walkMin: fd.get('walkMin'),
          rent: fd.get('rent'),
          mgmtFee: fd.get('mgmtFee'),
          netFee: fd.get('netFee'),
          utilityMode: fd.get('utilityMode'),
          utilityExtra: fd.get('utilityExtra'),
          agencyFee: fd.get('agencyFee'),
          redFlags: fd.getAll('redFlags'),
          stars,
          note: fd.get('note'),
        };
        const uMode = payload.utilityMode || 'civil';
        const uExtra = uMode === 'commercial' ? 220 : (uMode === 'custom' ? Math.max(0, Number(payload.utilityExtra) || 0) : 0);
        const estTrue = (Number(payload.rent) || 0) + (Number(payload.mgmtFee) || 0) + (Number(payload.netFee) || 0) + uExtra + Math.round((Number(payload.agencyFee) || 0) / 12);
        roomFormPlateId = '';
        roomFormPrefill = null;
        roomFormDraft = null;
        editingRoomId = '';
        const savedRoom = store.saveRoom(payload);
        if (savedRoom && store.isStorageOk?.() !== false) {
          const totalRooms = store.listRooms().length;
          showToast(totalRooms >= 2
            ? `已保存「${savedRoom.title}」· 全成本 ${money(estTrue)}/月 · 收藏与看房可横向对比`
            : `已保存「${savedRoom.title}」· 真实月全成本 ${money(estTrue)}/月`);
        }
      };
    }

    function hasAnySelection() {
      return !!(selectedStation || state.selectedPlateId || state.selectedAffId || state.selectedLandmarkId || state.selectedRiskId || state.selectedFacilityId || state.selectedDistrict || state.selectedNoiseId);
    }

    function renderSheets() {
      // 在任何刷新重写详情 DOM 前先保存未提交的看房表单草稿（防止点收藏/窗口缩放/跨标签同步清空草稿）
      if (roomFormPlateId) captureRoomFormDraft();
      const hasSel = hasAnySelection();
      const detailHtml = hasSel ? buildDetailHtml() : '';
      const mob = isMobile();

      $('#app-shell').setAttribute('data-active-mob-tab', mobTab);
      $('#app-shell').classList.toggle('side-collapsed', !mob && sideCollapsed);
      $('#nx-side-open').hidden = mob || !sideCollapsed;

      $$('#nx-side-tabs [data-side-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sideTab === sideTab)));
      $$('#nx-mobile-tabs [data-mob-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mobTab === mobTab)));

      const activeTab = mob ? mobTab : sideTab;
      const showDetailInSide = hasSel && (!mob || mobTab !== 'map');
      $('#nx-side-tabs-wrap').hidden = showDetailInSide;
      $('#nx-detail-view').hidden = !showDetailInSide;
      $('#nx-top-view').hidden = showDetailInSide || activeTab !== 'top';
      $('#nx-pk-view').hidden = showDetailInSide || activeTab !== 'pk';

      if (showDetailInSide) {
        $('#nx-detail-view').innerHTML = detailHtml;
        bindRoomForm($('#nx-detail-view'));
      } else if (activeTab === 'pk') {
        renderPkView();
      } else {
        renderTopView();
      }

      const sheet = $('#nx-mobile-sheet');
      if (mob && mobTab === 'map' && hasSel && detailHtml) {
        const isTall = sheet.classList.contains('sheet-tall');
        sheet.innerHTML = `<button type="button" class="nx-sheet-handle" data-sheet-handle aria-label="展开或收起详情抽屉" aria-expanded="${isTall}"></button>${detailHtml}`;
        if (roomFormPlateId && roomFormPlateId === state.selectedPlateId) sheet.classList.add('sheet-tall');
        sheet.hidden = false;
        bindRoomForm(sheet);
      } else {
        sheet.hidden = true;
        sheet.classList.remove('sheet-tall');
      }
    }

    function refresh() {
      if ((state.mode === 'drive' || state.mode === 'bus') && typeof engine.isModeReady === 'function' && !engine.isModeReady(state.mode) && !engine.getModeError?.(state.mode)) {
        const targetMode = state.mode;
        engine.ensureModeReady(targetMode).then(() => {
          if (state.mode === targetMode) refresh();
        });
      }
      evalResult = engine.evaluateAll(state, store);
      syncControls();
      showToast(state.status);
      renderSheets();
      $('#nx-legend').innerHTML = renderMapNow();
    }

    // 镜头与详情彻底解耦：关闭详情只收起卡片与清理选中高亮，绝不把地图镜头弹回全城，也绝不偷偷改动全局图层
    function clearSelection() {
      hideHover();
      setListHoverPlate('');
      roomFormPlateId = '';
      roomFormPrefill = null;
      roomFormDraft = null;
      editingRoomId = '';
      confirmDeleteRoomId = '';
      selectedStation = '';
      showToast('');
      store.patch({
        selectedPlateId: '', selectedPlaceId: '', selectedLandmarkId: '',
        selectedDistrict: '', selectedRiskId: '', selectedFacilityId: '', selectedAffId: '',
        selectedNoiseId: '', status: '',
      });
    }

    function fitIntoSafeArea(box = map.world, forSelection = false) {
      // 选中小片区时保留周边语境：视野至少覆盖约全城 1/9 宽，避免一下放大到只剩一块色块
      if (forSelection && box && map.world) {
        const minW = (map.world[2] - map.world[0]) * 0.11;
        const minH = (map.world[3] - map.world[1]) * 0.11;
        const bw = box[2] - box[0], bh = box[3] - box[1];
        if (bw < minW || bh < minH) {
          const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
          const hw = Math.max(bw, minW) / 2, hh = Math.max(bh, minH) / 2;
          box = [cx - hw, cy - hh, cx + hw, cy + hh];
        }
      }
      const mob = isMobile();
      const left = currentLeftInset();
      const stageH = $('#nx-stage')?.clientHeight || 640;
      const stageTop = $('#nx-stage')?.getBoundingClientRect().top || 0;
      const sheetBot = mob ? Math.ceil(($('#nx-sheet')?.getBoundingClientRect().bottom || (stageTop + 180)) - stageTop) : 0;
      const padT = mob ? Math.min(Math.round(stageH * 0.44), sheetBot + (forSelection ? 18 : 12)) : (forSelection ? 48 : 24);
      const padB = mob ? (forSelection ? Math.round(stageH * 0.50) : 72) : 72;
      if (mob || left <= 0) {
        map.camera.fit(box, { padTop: padT, padBottom: padB });
        return;
      }
      map.camera.fit(box, { padTop: padT, padBottom: padB });
      const v = map.camera.viewport();
      const availW = Math.max(200, v.w - left - 44);
      const availH = Math.max(160, v.h - padT - padB - 28);
      const boxW = Math.max(18, box[2] - box[0]);
      const boxH = Math.max(16, box[3] - box[1]);
      const unit = Math.min((v.w - 28) / (map.world[2] - map.world[0]), (v.h - 28) / (map.world[3] - map.world[1]));
      const targetK = Math.min(availW / boxW, availH / boxH);
      const zoom = Math.max(0.75, Math.min(42, targetK / unit));
      const k2 = unit * zoom;
      const cx = (box[0] + box[2]) / 2 - (left / 2) / k2;
      const cy = (box[1] + box[3]) / 2 + ((padB - padT) / 2) / k2;
      map.camera.restore({ cx, cy, zoom });
    }

    function selectPlate(plateId, fitCamera = false) {
      const pl = engine.plateById.get(plateId);
      if (!pl) return;
      hideHover();
      setListHoverPlate('');
      selectedStation = '';
      confirmDeleteRoomId = '';
      if (roomFormPlateId && roomFormPlateId !== plateId) {
        roomFormPlateId = '';
        roomFormPrefill = null;
        roomFormDraft = null;
      }
      if (!isMobile() && sideCollapsed) sideCollapsed = false;
      if (fitCamera || isMobile()) fitIntoSafeArea(pl.bounds, true);
      state.seen.add(plateId);
      store.patch({
        macroOpen: false,
        selectedPlateId: plateId, selectedPlaceId: '', selectedLandmarkId: '',
        selectedDistrict: '', selectedRiskId: '', selectedFacilityId: '', selectedAffId: '',
        selectedNoiseId: '', status: '',
      });
    }

    function selectAff(affId) {
      const ar = evalResult.affRowById?.get(affId);
      if (!ar) return;
      hideHover();
      selectedStation = '';
      const pl = engine.plateById.get(ar.project.plateId);
      if (pl && !ar.project.multiDistrict) fitIntoSafeArea(pl.bounds, true);
      if (isMobile() && mobTab === 'top') mobTab = 'map';
      store.patch({
        macroOpen: false,
        selectedAffId: affId, selectedPlateId: '', selectedLandmarkId: '',
        selectedRiskId: '', selectedFacilityId: '', selectedNoiseId: '', selectedDistrict: '', status: '',
      });
    }

    function selectStation(stName) {
      if (!stName) return;
      hideHover();
      selectedStation = stName;
      roomFormPlateId = '';
      roomFormPrefill = null;
      editingRoomId = '';
      if (!isMobile() && sideCollapsed) sideCollapsed = false;
      store.patch({
        selectedPlateId: '', selectedPlaceId: '', selectedLandmarkId: '',
        selectedDistrict: '', selectedRiskId: '', selectedFacilityId: '', selectedAffId: '',
        selectedNoiseId: '', status: '',
      });
    }

    function applyDestination(destName) {
      hideHover();
      setListHoverPlate('');
      searchIntent = 'plate';
      selectedStation = '';
      condOpen = false;
      sideTab = 'top';
      resultFreshPulse = true;
      if (!isMobile() && sideCollapsed) sideCollapsed = false;
      const nextLayers = { ...state.layers, commute: true, score: true, trend: false, premium: false, density: false };
      const nextFill = state.housingTrack === 'affordable' ? state.fillLayer : 'score';
      store.patch({
        work: destName, layers: nextLayers, fillLayer: nextFill,
        macroOpen: false, layout: 'geo',
        selectedPlateId: '', selectedPlaceId: '', selectedLandmarkId: '',
        selectedDistrict: '', selectedRiskId: '', selectedFacilityId: '', selectedAffId: '', selectedNoiseId: '',
        status: '',
      });
      if (evalResult?.dest1 && state.housingTrack !== 'affordable' && !state.macroOpen && state.layout !== 'radial') {
        const boxes = [];
        if (evalResult.dest1.coord) {
          const [dx, dy] = map.project(evalResult.dest1.coord);
          boxes.push([dx - 18, dy - 18, dx + 18, dy + 18]);
        }
        for (const r of (evalResult.topPlates || []).slice(0, 3)) {
          if (r.plate?.bounds) boxes.push(r.plate.bounds);
        }
        if (boxes.length) {
          const [x0, y0, x1, y1] = global.atlasExtent(boxes);
          const padX = Math.max(28, (x1 - x0) * 0.18);
          const padY = Math.max(22, (y1 - y0) * 0.20);
          fitIntoSafeArea([x0 - padX, y0 - padY, x1 + padX, y1 + padY], false);
          renderMapNow();
        }
      }
      const body = $('#nx-sheet-body');
      if (body) body.scrollTop = 0;
      const hitCnt = (evalResult?.eligiblePlates || []).length;
      const destShort = shortDest(destName);
      showToast(hitCnt > 0
        ? `已设上班地：${destShort} · 为你找到 ${hitCnt} 个推荐片区`
        : `已设上班地：${destShort} · 可适当放宽通勤或预算`);
    }

    function exitAdvancedView() {
      if (state.macroOpen && microCamera) {
        map.camera.restore(microCamera);
        microCamera = null;
      }
      const defFill = state.housingTrack === 'affordable' ? 'affordable' : (evalResult?.dest1 ? 'score' : 'rent');
      store.patch({
        macroOpen: false,
        layout: 'geo',
        fillLayer: defFill,
        selectedDistrict: '',
        layers: { ...state.layers, trend: false, premium: false, density: false },
        status: '',
      });
    }

    function applyAdvancedView(viewKey) {
      const cur = currentAdvView();
      if (cur === viewKey) { exitAdvancedView(); return; }
      if (viewKey === 'macro') {
        closePopovers();
        if (!state.macroOpen && map.camera.viewport().k > 1.8) microCamera = map.camera.snapshot();
        fitIntoSafeArea(map.world, false);
        store.patch({
          macroOpen: true, layout: 'geo', selectedDistrict: '',
          layers: { ...state.layers, trend: false, premium: false, density: false },
          status: '',
        });
        return;
      }
      if (state.macroOpen && microCamera) {
        map.camera.restore(microCamera);
        microCamera = null;
      }
      if (viewKey === 'radial') {
        if (!evalResult?.dest1) return;
        closePopovers();
        store.patch({
          macroOpen: false, layout: 'radial', fillLayer: 'commute',
          layers: { ...state.layers, commute: true, trend: false, premium: false, density: false },
          status: '',
        });
        return;
      }
      if (['trend', 'premium', 'density'].includes(viewKey)) {
        if (isMobile()) closePopovers();
        store.patch({
          macroOpen: false, layout: 'geo', fillLayer: viewKey,
          layers: {
            ...state.layers,
            trend: viewKey === 'trend',
            premium: viewKey === 'premium',
            density: viewKey === 'density',
          },
          status: '',
        });
      }
    }

    // ======================== 事件绑定 ========================
    const omni = $('#nx-omni-input');
    omni.onfocus = () => {
      if (evalResult?.dest1 && searchIntent === 'auto') searchIntent = 'plate';
      updateSearchModeUi();
      closePopovers('nx-omni-pop');
      renderOmniPop(omni.value);
    };
    omni.onblur = () => {
      setTimeout(() => {
        if ($('#nx-omni-pop')?.hidden) {
          searchIntent = evalResult?.dest1 ? 'plate' : 'work';
          updateSearchModeUi();
        }
      }, 180);
    };
    omni.oninput = () => { $('#nx-search-clear').hidden = !omni.value; renderOmniPop(omni.value); };
    $('#nx-search-clear').onclick = () => { omni.value = ''; $('#nx-search-clear').hidden = true; renderOmniPop(''); omni.focus(); };
    omni.onkeydown = ev => {
      if (ev.key === 'Escape') { closePopovers(); omni.blur(); return; }
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      const q = omni.value.trim();
      if (!q) return;
      const isWorkMode = !evalResult?.dest1 || searchIntent === 'work';
      const pl = atlas.plates.find(x => x.name.includes(q) || x.streetName.includes(q));
      const dest = engine.resolveDestination(q);
      if (isWorkMode) {
        if (dest) { omni.value = ''; $('#nx-search-clear').hidden = true; closePopovers(); applyDestination(dest.name); return; }
        if (pl) { omni.value = ''; $('#nx-search-clear').hidden = true; closePopovers(); selectPlate(pl.id, true); return; }
      } else {
        // 已设上班地时搜片区，优先查看该片区详情，绝不误覆盖当前上班地！
        if (pl) { omni.value = ''; $('#nx-search-clear').hidden = true; closePopovers(); selectPlate(pl.id, true); return; }
        if (dest) { omni.value = ''; $('#nx-search-clear').hidden = true; closePopovers(); applyDestination(dest.name); return; }
      }
      showToast(`未匹配到「${q}」`);
    };

    $('#nx-more-btn').onclick = ev => {
      ev.stopPropagation();
      const pop = $('#nx-more-pop');
      const open = pop.hidden;
      closePopovers();
      pop.hidden = !open;
      $('#nx-more-btn').setAttribute('aria-expanded', String(open));
    };

    const dimMoreBtn = $('#nx-dim-more-btn');
    if (dimMoreBtn) {
      dimMoreBtn.onclick = ev => {
        ev.stopPropagation();
        const pop = $('#nx-dim-pop');
        if (!pop) return;
        const open = pop.hidden;
        closePopovers();
        pop.hidden = !open;
        dimMoreBtn.setAttribute('aria-expanded', String(open));
      };
    }

    const toggleCond = () => {
      condOpen = !condOpen;
      syncControls();
      if (isMobile() && evalResult) renderMapNow();
    };
    $('#nx-cond-trigger').onclick = toggleCond;
    $('#nx-cond-apply').onclick = () => {
      condOpen = false;
      sideTab = 'top';
      resultFreshPulse = true;
      if (isMobile() && evalResult?.dest1) mobTab = 'top';
      if (hasAnySelection()) {
        clearSelection();
      } else {
        refresh();
      }
      const body = $('#nx-sheet-body');
      if (body) body.scrollTop = 0;
    };

    $('#nx-side-close').onclick = () => { sideCollapsed = true; refresh(); };
    $('#nx-side-open').onclick = () => { sideCollapsed = false; refresh(); };

    $('#nx-limit-range').oninput = e => { resultFreshPulse = true; store.patch({ limit: Number(e.target.value), status: '' }); };
    $('#nx-sqm-input').oninput = e => { resultFreshPulse = true; store.patch({ sqm: Math.max(0, Number(e.target.value) || 0), status: '' }); };
    $('#nx-budget-input').onchange = e => { resultFreshPulse = true; store.patch({ budget: Math.max(0, Number(e.target.value) || 0), status: '' }); };
    $('#nx-work2-input').onchange = e => {
      const raw = e.target.value.trim();
      if (!raw) { store.patch({ work2: '', status: '' }); return; }
      const r = engine.resolveDestination(raw);
      store.patch({ work2: r ? r.name : '', status: r ? `备选工作地：${r.name}` : '未匹配到该地点' });
    };
    $('#nx-limit2-input').onchange = e => store.patch({ limit2: Math.max(0, Number(e.target.value) || 0), status: '' });
    $('#nx-reset-all').onclick = () => {
      resultFreshPulse = true;
      store.patch({
        budget: 0, sqm: 35, mode: 'rail', peak: true, limit: 50,
        work2: '', limit2: 0, oppOnly: false,
        profile: 'balanced', weights: { ...store.PROFILES[0].weights },
        status: '已恢复默认条件（35㎡ · 早高峰）',
      });
    };

    $('#nx-weights-box').addEventListener('input', ev => {
      const inp = ev.target.closest('[data-weight]');
      if (inp) { resultFreshPulse = true; store.setWeight(inp.dataset.weight, inp.value); }
    });

    const topViewEl = $('#nx-top-view');
    if (topViewEl) {
      topViewEl.addEventListener('pointerover', ev => {
        if (ev.pointerType !== 'mouse') return;
        const hit = ev.target.closest?.('[data-pick-plate]');
        setListHoverPlate(hit ? hit.dataset.pickPlate : '');
      });
      topViewEl.addEventListener('pointerleave', () => setListHoverPlate(''));
    }

    document.addEventListener('keydown', ev => {
      const clModal = $('#nx-changelog-modal');
      if (ev.key === 'Tab' && clModal && !clModal.hidden) {
        const focusables = [...clModal.querySelectorAll('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')];
        if (focusables.length) {
          const first = focusables[0], last = focusables[focusables.length - 1];
          if (ev.shiftKey && (document.activeElement === first || !clModal.contains(document.activeElement))) {
            ev.preventDefault();
            last.focus();
          } else if (!ev.shiftKey && (document.activeElement === last || !clModal.contains(document.activeElement))) {
            ev.preventDefault();
            first.focus();
          }
        }
        return;
      }
      if (ev.key === 'Escape') {
        if (clModal && !clModal.hidden) { closeChangelogModal(); return; }
        const anyPopOpen = !$('#nx-more-pop').hidden || !$('#nx-omni-pop').hidden || !$('#nx-dim-pop')?.hidden;
        if (anyPopOpen) { closePopovers(); return; }
        if (confirmDeleteRoomId) { confirmDeleteRoomId = ''; renderSheets(); return; }
        if (hasAnySelection()) { ev.preventDefault(); clearSelection(); return; }
        if (state.lineFocus) { ev.preventDefault(); exitLineFocus(); }
        return;
      }
      if (ev.key === 'Enter' || ev.key === ' ') {
        const target = ev.target;
        const tag = String(target?.tagName || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A') return;
        const roleBtn = target?.closest?.('[role="button"]');
        if (!roleBtn) return;
        ev.preventDefault();
        roleBtn.click();
      }
    });

    // 桌面端鼠标滚轮横向滚动紧凑地铁线路条（防止 Windows 鼠标无法横拉）
    const sheetBodyEl = $('#nx-sheet-body');
    if (sheetBodyEl) {
      sheetBodyEl.addEventListener('wheel', ev => {
        const strip = ev.target.closest?.('.nx-line-chips.is-scroll');
        if (!strip || strip.scrollWidth <= strip.clientWidth + 1) return;
        if (Math.abs(ev.deltaY) > Math.abs(ev.deltaX)) {
          ev.preventDefault();
          strip.scrollLeft += ev.deltaY;
        }
      }, { passive: false });
    }

    document.body.addEventListener('click', ev => {
      if (ev.target === $('#nx-changelog-modal')) { closeChangelogModal(); return; }
      if (!ev.target.closest('.nx-pop-anchor,.nx-search-wrap,.nx-map-bottom,[data-change-work],[data-prompt-work]')) closePopovers();
      if (confirmDeleteRoomId && !ev.target.closest('[data-delete-room],[data-confirm-delete-room],[data-cancel-delete-room]')) {
        confirmDeleteRoomId = '';
        renderSheets();
      }
      const el = ev.target.closest('[data-open-changelog],[data-close-changelog],[data-cl-tab],[data-side-tab],[data-mob-tab],[data-jump-map],[data-browse-sort],[data-gap-room],[data-toggle-live-tiles],[data-toggle-cond],[data-toggle-opp],[data-set-work],[data-set-work2],[data-clear-work],[data-change-work],[data-prompt-work],[data-mode],[data-peak],[data-track],[data-sqm-quick],[data-budget-quick],[data-fill-layer],[data-aff-filter],[data-dismiss-aff-intro],[data-trend-kind],[data-adv-view],[data-exit-adv],[data-close-radial],[data-close-macro],[data-macro],[data-toggle-overlay],[data-fac-filter],[data-risk-filter],[data-reset-more],[data-zoom],[data-profile],[data-plate],[data-pick-plate],[data-landmark],[data-aff],[data-district],[data-risk],[data-fac],[data-noise],[data-station],[data-toggle-save],[data-close-detail],[data-open-room-form],[data-cancel-room-form],[data-edit-room],[data-delete-room],[data-confirm-delete-room],[data-cancel-delete-room],[data-wl-tab],[data-pk-add-room],[data-pk-room-metric],[data-copy-pk],[data-export-pk-img],[data-line-focus],[data-line-close],[data-line-scroll],[data-explore-hud]');
      if (!el) {
        if (ev.target === $('#nx-svg') && hasAnySelection()) clearSelection();
        return;
      }
      const d = el.dataset;
      if (d.lineScroll) {
        const strip = el.closest('.nx-line-scroll-box')?.querySelector('.nx-line-chips.is-scroll');
        if (strip) strip.scrollLeft += Number(d.lineScroll) || 0;
        return;
      }
      if ('openChangelog' in d) { openChangelogModal(d.openChangelog || 'about'); return; }
      if ('closeChangelog' in d) { closeChangelogModal(); return; }
      if (d.clTab) { clTab = d.clTab === 'log' ? 'log' : 'about'; renderChangelogModalBody(); return; }
      if (d.gapRoom) { gapRoomPref = d.gapRoom; renderSheets(); return; }
      if ('toggleLiveTiles' in d) {
        liveTilesOn = !liveTilesOn;
        renderMorePopover();
        renderMapNow();
        showToast(liveTilesOn ? '已开启暖纸街景底图（放大至片区自动浮现真实街道）' : '已切回纯矢量水彩底图');
        return;
      }
      if (d.lineFocus) {
        if (state.lineFocus === d.lineFocus && el.classList.contains('is-on')) { exitLineFocus(); return; }
        enterLineFocus(d.lineFocus);
        return;
      }
      if ('lineClose' in d) { exitLineFocus(); return; }
      if ('exploreHud' in d) {
        if (hasAnySelection()) clearSelection();
        sideTab = 'pk';
        if (isMobile()) mobTab = 'pk';
        if (!isMobile() && sideCollapsed) sideCollapsed = false;
        refresh();
        return;
      }
      if (d.sideTab) {
        sideTab = d.sideTab;
        clearSelection();
        renderSheets();
        const body = $('#nx-sheet-body');
        if (body) body.scrollTop = 0;
        return;
      }
      if (d.mobTab) { mobTab = d.mobTab; condOpen = false; clearSelection(); refresh(); return; }
      if (d.jumpMap) { mobTab = 'map'; selectPlate(d.jumpMap, true); return; }
      if (d.browseSort) { browseSort = d.browseSort; renderTopView(); return; }
      if ('toggleCond' in d) { toggleCond(); return; }
      if ('toggleOpp' in d) { resultFreshPulse = true; store.patch({ oppOnly: !state.oppOnly, status: !state.oppOnly ? '已筛选：仅看具备议价空间的片区' : '' }); return; }
      if (d.setWork) { omni.value = ''; $('#nx-search-clear').hidden = true; closePopovers(); applyDestination(d.setWork); return; }
      if (d.setWork2) { closePopovers(); store.patch({ work2: d.setWork2, selectedLandmarkId: '', status: `备选工作地：${d.setWork2}` }); return; }
      if ('clearWork' in d) { searchIntent = 'work'; store.patch({ work: '', layout: 'geo', status: '已清除上班地' }); return; }
      if ('changeWork' in d || 'promptWork' in d) { promptWorkSelect(); return; }
      if (d.mode) { resultFreshPulse = true; store.patch({ mode: d.mode, status: '' }); return; }
      if (d.peak !== undefined) { resultFreshPulse = true; store.patch({ peak: d.peak === '1', status: d.peak === '1' ? '已切至早高峰估时' : '已切至平时通勤估时' }); return; }
      if (d.track) {
        closePopovers();
        if (hasAnySelection()) clearSelection();
        store.setHousingTrack(d.track);
        if (d.track === 'affordable' && (map.camera.snapshot().zoom > 1.35 || map.camera.viewport().k > 1.8)) {
          fitIntoSafeArea(map.world, false);
          renderMapNow();
        }
        return;
      }
      if (d.sqmQuick !== undefined) { resultFreshPulse = true; store.patch({ sqm: Number(d.sqmQuick) || 0, status: '' }); return; }
      if (d.budgetQuick !== undefined) { resultFreshPulse = true; store.patch({ budget: Number(d.budgetQuick) || 0, status: '' }); return; }
      if (d.fillLayer) {
        closePopovers();
        if (!evalResult.dest1 && (d.fillLayer === 'score' || d.fillLayer === 'commute')) {
          promptWorkSelect();
          return;
        }
        if (state.macroOpen && microCamera) { map.camera.restore(microCamera); microCamera = null; }
        store.patch({
          macroOpen: false, layout: 'geo', fillLayer: d.fillLayer,
          layers: { ...state.layers, [d.fillLayer]: true, trend: false, premium: false, density: false },
          status: '',
        });
        return;
      }
      if (d.affFilter !== undefined) { store.patch({ affFilter: d.affFilter, status: '' }); return; }
      if ('dismissAffIntro' in d) {
        affIntroDismissed = true;
        try { global.localStorage?.setItem('shenzhen-rent-atlas.v15.affIntroDismissed', '1'); } catch {}
        renderTopView();
        return;
      }
      if (d.trendKind) { store.patch({ trendKind: d.trendKind, status: '' }); return; }
      if (d.advView) { closePopovers(); applyAdvancedView(d.advView); return; }
      if ('exitAdv' in d || 'closeRadial' in d || 'closeMacro' in d) { exitAdvancedView(); return; }
      if (d.macro) { store.patch({ macroOpen: true, macroMetric: d.macro, status: '' }); return; }
      if (d.toggleOverlay) {
        if (d.toggleOverlay === 'affordable' && state.housingTrack !== 'affordable') {
          store.patch({ layers: { ...state.layers, affordable: !state.layers.affordable }, status: '' });
        } else {
          store.toggleLayer(d.toggleOverlay);
        }
        return;
      }
      if (d.facFilter !== undefined) { store.patch({ facFilter: state.facFilter === d.facFilter ? '' : d.facFilter, status: '' }); return; }
      if (d.riskFilter !== undefined) { store.patch({ riskFilter: state.riskFilter === d.riskFilter ? '' : d.riskFilter, status: '' }); return; }
      if ('resetMore' in d) {
        if (microCamera) { map.camera.restore(microCamera); microCamera = null; }
        liveTilesOn = false;
        store.patch({
          macroOpen: false, layout: 'geo',
          fillLayer: state.housingTrack === 'affordable' ? 'affordable' : (evalResult?.dest1 ? 'score' : 'rent'),
          layers: {
            ...state.layers,
            score: true, rent: true,
            trend: false, premium: false, density: false,
            facilities: false, risks: false, noiseCorridors: false,
            affordable: state.housingTrack === 'affordable',
          },
          facFilter: '', riskFilter: '',
          mapFilter: { hub: true, mall: true, transit: true, terrain: true, neutralEvents: true, majorAlerts: true, micro: true },
          status: '已恢复默认图层显示',
        });
        return;
      }
      if (d.zoom) {
        if (d.zoom === 'reset') { fitIntoSafeArea(map.world); renderMapNow(); }
        else map.camera.control(d.zoom);
        return;
      }
      if (d.profile) { resultFreshPulse = true; store.setProfile(d.profile); return; }
      if (d.noise) {
        hideHover();
        selectedStation = '';
        if (!isMobile() && sideCollapsed) sideCollapsed = false;
        store.patch({
          selectedNoiseId: d.noise, selectedPlateId: '',
          selectedLandmarkId: '', selectedAffId: '', selectedRiskId: '', selectedFacilityId: '', selectedDistrict: '',
          status: '',
        });
        return;
      }
      if (d.station) { hideHover(); selectStation(d.station); return; }
      if (d.plate || d.pickPlate) { hideHover(); closePopovers(); selectPlate(d.plate || d.pickPlate, !!d.pickPlate); return; }
      if (d.landmark) { hideHover(); selectedStation = ''; if (!isMobile() && sideCollapsed) sideCollapsed = false; store.patch({ selectedLandmarkId: d.landmark, selectedPlateId: '', selectedAffId: '', selectedRiskId: '', selectedFacilityId: '', selectedNoiseId: '' }); return; }
      if (d.aff) { hideHover(); closePopovers(); selectAff(d.aff); return; }
      if (d.district) { hideHover(); selectedStation = ''; store.patch({ selectedDistrict: d.district, selectedPlateId: '', selectedNoiseId: '' }); return; }
      if (d.risk) { hideHover(); selectedStation = ''; if (!isMobile() && sideCollapsed) sideCollapsed = false; store.patch({ selectedRiskId: d.risk, selectedPlateId: '', selectedFacilityId: '', selectedNoiseId: '' }); return; }
      if (d.fac) { hideHover(); selectedStation = ''; if (!isMobile() && sideCollapsed) sideCollapsed = false; store.patch({ selectedFacilityId: d.fac, selectedPlateId: '', selectedRiskId: '', selectedNoiseId: '' }); return; }
      if (d.toggleSave) { store.toggleSave(d.toggleSave, d.saveName || d.toggleSave); return; }
      if ('closeDetail' in d) { clearSelection(); return; }
      const focusRoomForm = () => {
        if (isMobile()) $('#nx-mobile-sheet')?.classList.add('sheet-tall');
        requestAnimationFrame(() => {
          const rf = document.querySelector('[data-room-form]');
          const reduceMotion = typeof global.matchMedia === 'function' && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
          if (rf && typeof rf.scrollIntoView === 'function') rf.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
        });
      };
      if (d.openRoomForm) {
        if (roomFormPlateId !== d.openRoomForm || editingRoomId) roomFormDraft = null;
        roomFormPlateId = d.openRoomForm;
        editingRoomId = '';
        roomFormPrefill = d.prefillTitle ? { title: d.prefillTitle + ' ', walkMin: d.prefillWalk || '', housingType: d.prefillType || '' } : null;
        if (state.selectedPlateId !== d.openRoomForm) selectPlate(d.openRoomForm, false);
        else renderSheets();
        focusRoomForm();
        return;
      }
      if ('cancelRoomForm' in d) { roomFormPlateId = ''; roomFormPrefill = null; roomFormDraft = null; editingRoomId = ''; renderSheets(); return; }
      if (d.editRoom) {
        if (editingRoomId !== d.editRoom) roomFormDraft = null;
        editingRoomId = d.editRoom;
        roomFormPlateId = d.plateId || state.selectedPlateId;
        if (roomFormPlateId) selectPlate(roomFormPlateId, false);
        else renderSheets();
        focusRoomForm();
        return;
      }
      if (d.deleteRoom) { confirmDeleteRoomId = d.deleteRoom; renderSheets(); return; }
      if ('cancelDeleteRoom' in d) { confirmDeleteRoomId = ''; renderSheets(); return; }
      if (d.confirmDeleteRoom) {
        const rid = d.confirmDeleteRoom;
        confirmDeleteRoomId = '';
        if (editingRoomId === rid) { editingRoomId = ''; roomFormPlateId = ''; roomFormDraft = null; }
        store.deleteRoom(rid);
        return;
      }
      if (d.wlTab) { userPickedWlTab = true; store.patch({ wlTab: d.wlTab, status: '' }); return; }
      if (d.pkRoomMetric) { pkRoomMetric = d.pkRoomMetric; renderPkView(); return; }
      if (d.copyPk) { copyPkSummary(d.copyPk); return; }
      if (d.exportPkImg) { exportPkCompareImage(d.exportPkImg); return; }
      if ('pkAddRoom' in d) {
        const pid = d.pkAddRoom || evalResult.topPlates?.[0]?.plate.id || atlas.plates[0]?.id;
        if (pid) {
          if (roomFormPlateId !== pid || editingRoomId) roomFormDraft = null;
          roomFormPlateId = pid;
          editingRoomId = '';
          roomFormPrefill = null;
          if (isMobile()) mobTab = 'map';
          selectPlate(pid, true);
          focusRoomForm();
        }
      }
    });

    // 悬停结构化片区信息卡（租客母语文案，全左键/触屏零门槛）
    function buildHoverHtml(t) {
      if (t.dataset.plate) {
        const r = evalResult.plateRowById.get(t.dataset.plate);
        if (!r) return '';
        const pl = r.plate;
        const scCls = r.fit.total >= 75 ? '' : r.fit.total >= 60 ? ' mid' : ' low';
        const priceHead = evalResult.dest1
          ? `${r.fit.verified ? '✓' : ''}${r.fit.total}分 · ${fmtPriceMain(r)}`
          : fmtPriceMain(r);

        const subParts = [`${pl.district}·${pl.streetName}`];
        if (r.estMonthly) subParts.push(`单价 ${pl.unitPrice}元/㎡ × ${state.sqm}㎡`);
        if (r.route) {
          subParts.push(`${state.peak ? '上班早高峰' : '平时通勤'} ${r.route.minutes}分 (${r.route.label})${r.route.extreme ? ' · 极远' : ''}`);
        } else if (evalResult.dest1) {
          subParts.push(r.routeIssue === 'mode-unsupported'
            ? '当前浏览器不支持该模式离线解压'
            : (state.mode === 'bus' ? '暂无公交路线' : '暂无可达路线'));
        }
        const yoyStr = fmtTrendBadge(r.trend?.yoy, 'yoy', true);
        if (yoyStr) subParts.push(yoyStr);
        if (r.density != null) subParts.push(`密度 ${(r.density / 10000).toFixed(2)}万/km²`);
        const envDim = r.fit?.dimensions?.environment;
        const convDim = r.fit?.dimensions?.convenience;
        if (envDim && convDim) {
          subParts.push(`宜居 ${envDim.score}分 · 便利 ${convDim.score}分`);
        }

        const alerts = [];
        for (const a of (r.alerts || []).slice(0, 2)) {
          alerts.push(`<div class="nx-hc-alert ${esc(a.level)}"><span class="nx-hc-dot">!</span><span>${esc(cleanCopy(a.title))}</span></div>`);
        }
        if (r.premium?.status === 'premium') {
          alerts.push(`<div class="nx-hc-alert prem"><span class="nx-hc-dot">!</span><span>${esc(premiumText(r.premium))}</span></div>`);
        }
        for (const rk of (r.risks || []).slice(0, 2)) {
          const shortRisk = rk.name.split(' · ')[0];
          alerts.push(`<div class="nx-hc-alert risk"><span class="nx-hc-dot">!</span><span>${esc(rk.kind)} · ${esc(shortRisk)}</span></div>`);
        }

        const tags = [];
        const mt = evIcons ? evIcons.formatMetroTag(pl.lines) : null;
        if (mt) tags.push(`<span class="nx-hc-tag"><i class="nx-hc-metro-dot" style="background:${mt.color}"></i>${esc(mt.text)}</span>`);
        if (pl.malls?.length) tags.push(`<span class="nx-hc-tag">${esc(pl.malls[0].name)} ${fmtDist(pl.malls[0].meters)}</span>`);
        for (const pro of (envDim?.pros || []).slice(0, 2)) {
          if (pro.includes('公园') || pro.includes('山') || pro.includes('水库') || pro.includes('低密')) {
            tags.push(`<span class="nx-hc-tag good">${esc(pro)}</span>`);
          }
        }
        for (const con of (envDim?.cons || []).slice(0, 1)) {
          if (con.includes('噪声') || con.includes('污染') || con.includes('高密')) {
            tags.push(`<span class="nx-hc-tag">${esc(con)}</span>`);
          }
        }
        if ((pl.facCats || []).includes('health')) tags.push(`<span class="nx-hc-tag">医疗</span>`);
        if (r.arbitrage?.status === 'opportunity') tags.push(`<span class="nx-hc-tag good">可捡漏</span>`);
        if (r.premium?.status === 'direct') tags.push(`<span class="nx-hc-tag">步行可达</span>`);
        if (r.mastery?.visited) tags.push(`<span class="nx-hc-tag good">${r.mastery.avgStar ? '已看房 ' + r.mastery.avgStar + '★' : '已看房'}</span>`);

        return `<div class="nx-hc-head"><strong>${esc(pl.name)}</strong><span class="nx-hc-price${scCls}">${esc(priceHead)}</span></div>` +
          `<div class="nx-hc-sub">${esc(subParts.join(' · '))}</div>` +
          (alerts.length ? `<div class="nx-hc-alerts">${alerts.slice(0, 3).join('')}</div>` : '') +
          (tags.length ? `<div class="nx-hc-tags">${tags.slice(0, 5).join('')}</div>` : '') +
          `<div class="nx-hc-foot">点击查看片区详情与看房记录</div>`;
      }
      if (t.dataset.landmark) {
        const lm = engine.landmarkById.get(t.dataset.landmark);
        if (!lm) return '';
        return `<div class="nx-hc-head"><strong>${esc(lm.name)}</strong></div><div class="nx-hc-sub">${esc(lm.district)} · ${esc(lm.note)}</div><div class="nx-hc-foot">点击查看通勤辐射圈或设为上班地</div>`;
      }
      if (t.dataset.aff) {
        const ar = evalResult.affRowById?.get(t.dataset.aff);
        if (!ar) return '';
        const p = ar.project;
        const pTxt = ar.estMonthly ? `约${money(ar.estMonthly)}/月` : p.unitPrice ? `${p.unitPrice}元/㎡` : p.unitsText;
        return `<div class="nx-hc-head"><strong>${esc(p.name)}</strong><span class="nx-hc-price">${esc(pTxt)}</span></div>` +
          `<div class="nx-hc-sub">${esc([p.phaseLabel, p.audience, p.unitsText, ar.route ? '通勤 ' + ar.route.minutes + '分' : ''].filter(Boolean).join(' · '))}</div>` +
          `<div class="nx-hc-foot">点击查看申请条件与官方公告</div>`;
      }
      if (t.dataset.risk) {
        const rk = engine.riskById.get(t.dataset.risk);
        return rk ? `<div class="nx-hc-head"><strong>${esc(rk.name)}</strong></div><div class="nx-hc-sub">${esc(rk.kind)} · ${esc(rk.status)} · ${esc(rk.observed)}</div><div class="nx-hc-foot">点击查看现场核验建议与出处</div>` : '';
      }
      if (t.dataset.fac) {
        const f = engine.facById.get(t.dataset.fac);
        return f ? `<div class="nx-hc-head"><strong>${esc(f.name)}</strong></div><div class="nx-hc-sub">${esc(FAC_CAT[f.category] || f.category)}${f.address ? ' · ' + esc(f.address) : ''}</div><div class="nx-hc-foot">点击查看详情或设为上班地</div>` : '';
      }
      if (t.dataset.noise) {
        const nc = engine.noiseById?.get(t.dataset.noise);
        if (!nc) return '';
        return `<div class="nx-hc-head"><strong>${esc(nc.name)}</strong><span class="nx-hc-price low">${nc.kind === 'elevated_rail' ? '高架地铁' : '高架快速路'}</span></div>` +
          `<div class="nx-hc-sub">${esc(nc.fact)}</div>` +
          `<div class="nx-hc-foot">点击查看看房避坑建议与沿线片区</div>`;
      }
      if (t.dataset.station) {
        const lns = stationLinesIndex.get(t.dataset.station) || [];
        return `<div class="nx-hc-head"><strong>${esc(t.dataset.station)}站</strong><span class="nx-hc-price">${lns.length ? esc(lns.join('/') + '号线') : '地铁站'}</span></div>` +
          `<div class="nx-hc-foot">点击查看站点线路或设为上班地</div>`;
      }
      if (t.dataset.district) {
        return `<div class="nx-hc-head"><strong>${esc(t.dataset.district)}</strong></div><div class="nx-hc-sub">${esc(t.getAttribute('aria-label') || '')}</div>`;
      }
      return '';
    }

    let cachedHoverStageRect = null;
    let cachedHoverW = 284, cachedHoverH = 160;
    const clearHoverRect = () => { cachedHoverStageRect = null; };
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', clearHoverRect);
    svgEl.addEventListener('pointermove', ev => {
      if (ev.pointerType !== 'mouse' || ev.buttons !== 0 || svgEl.classList.contains('panning')) { hideHover(); return; }
      const t = ev.target.closest?.('[data-noise],[data-station],[data-plate],[data-landmark],[data-aff],[data-risk],[data-fac],[data-district]');
      const key = t ? (t.dataset.noise || t.dataset.station || t.dataset.plate || t.dataset.landmark || t.dataset.aff || t.dataset.risk || t.dataset.fac || t.dataset.district || '') : '';
      if (!key) { hideHover(); return; }
      const isSameSelected =
        (t.dataset.plate && t.dataset.plate === state.selectedPlateId) ||
        (t.dataset.station && t.dataset.station === selectedStation) ||
        (t.dataset.aff && t.dataset.aff === state.selectedAffId) ||
        (t.dataset.landmark && t.dataset.landmark === state.selectedLandmarkId) ||
        (t.dataset.risk && t.dataset.risk === state.selectedRiskId) ||
        (t.dataset.fac && t.dataset.fac === state.selectedFacilityId) ||
        (t.dataset.noise && t.dataset.noise === state.selectedNoiseId) ||
        (t.dataset.district && t.dataset.district === state.selectedDistrict);
      if (isSameSelected) { hideHover(); return; }
      if (key !== lastHover) {
        lastHover = key;
        hCard.innerHTML = buildHoverHtml(t);
        hCard.hidden = !hCard.innerHTML;
        if (!hCard.hidden) {
          cachedHoverStageRect = stageEl.getBoundingClientRect();
          cachedHoverW = hCard.offsetWidth || 284;
          cachedHoverH = hCard.offsetHeight || 160;
        }
      }
      if (!hCard.hidden) {
        const sr = cachedHoverStageRect || (cachedHoverStageRect = stageEl.getBoundingClientRect());
        let left = ev.clientX - sr.left + 16;
        let top = ev.clientY - sr.top + 16;
        if (left + cachedHoverW > sr.width - 12) left = ev.clientX - sr.left - cachedHoverW - 14;
        if (top + cachedHoverH > sr.height - 12) top = ev.clientY - sr.top - cachedHoverH - 12;
        hCard.style.transform = `translate3d(${Math.round(Math.max(8, left))}px,${Math.round(Math.max(8, top))}px,0)`;
      }
    });
    svgEl.addEventListener('pointerleave', hideHover);

    // 静默保留 contextmenu 快捷设为上班地（老手快捷键，不在界面提示中强迫使用）
    svgEl.addEventListener('contextmenu', ev => {
      const t = ev.target.closest?.('[data-station],[data-plate],[data-landmark],[data-fac]');
      if (!t) return;
      let targetWork = '';
      if (t.dataset.station) {
        targetWork = t.dataset.station;
      } else if (t.dataset.plate) {
        const pl = engine.plateById.get(t.dataset.plate);
        if (pl) targetWork = pl.name + '板块';
      } else if (t.dataset.landmark) {
        const lm = engine.landmarkById.get(t.dataset.landmark);
        if (lm) targetWork = lm.name;
      } else if (t.dataset.fac) {
        const f = engine.facById.get(t.dataset.fac);
        if (f?.location?.gcj02) targetWork = f.name;
      }
      if (!targetWork) return;
      ev.preventDefault();
      hideHover();
      applyDestination(targetWork);
    });

    // 手机抽屉拖拽手势（同时支持键盘 Enter/Space 点击手柄展开收起）
    const sheetEl = $('#nx-mobile-sheet');
    let sheetStartY = null, sheetMoved = false;
    const syncHandleAria = () => {
      const hBtn = sheetEl.querySelector('[data-sheet-handle]');
      if (hBtn) hBtn.setAttribute('aria-expanded', String(sheetEl.classList.contains('sheet-tall')));
    };
    sheetEl.addEventListener('pointerdown', ev => {
      if (!ev.target.closest('[data-sheet-handle]')) return;
      sheetStartY = ev.clientY; sheetMoved = false;
    });
    sheetEl.addEventListener('pointermove', ev => { if (sheetStartY != null && Math.abs(ev.clientY - sheetStartY) > 10) sheetMoved = true; });
    sheetEl.addEventListener('pointerup', ev => {
      if (sheetStartY == null) return;
      const dy = ev.clientY - sheetStartY; sheetStartY = null;
      if (dy > 55) {
        if (sheetEl.classList.contains('sheet-tall')) {
          sheetEl.classList.remove('sheet-tall');
          syncHandleAria();
          setTimeout(() => renderMapNow(), 240);
        } else {
          clearSelection();
        }
      } else if (dy < -40 || !sheetMoved) {
        sheetEl.classList.toggle('sheet-tall');
        syncHandleAria();
        setTimeout(() => renderMapNow(), 240);
      }
    });
    sheetEl.addEventListener('click', ev => {
      if (ev.detail === 0 && ev.target.closest('[data-sheet-handle]')) {
        sheetEl.classList.toggle('sheet-tall');
        syncHandleAria();
        setTimeout(() => renderMapNow(), 240);
      }
    });

    let resizeTimer = 0;
    global.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!evalResult) return;
        const nowMob = isMobile();
        const breakpointChanged = nowMob !== lastWasMobile;
        lastWasMobile = nowMob;
        // 正在填写看房表单且未跨越桌面/手机断点时，仅重绘地图，不打断输入光标；跨断点时也会通过 roomFormDraft 无损恢复草稿
        if (!breakpointChanged && document.querySelector('[data-room-form]')) {
          renderMapNow();
          return;
        }
        refresh();
      }, 100);
    });

    if (typeof ResizeObserver === 'function') {
      let raf = 0;
      new ResizeObserver(() => {
        if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderMapNow(); });
      }).observe($('#nx-svg'));
    }

    refresh();
    requestAnimationFrame(() => {
      const initPl = state.selectedPlateId ? engine.plateById.get(state.selectedPlateId) : null;
      fitIntoSafeArea(initPl ? initPl.bounds : map.world, Boolean(initPl));
      renderMapNow();
    });

    // 仅当通过本机 launcher.py 启动（127.0.0.1 / localhost）时，探测本地瓦片代理状态以解锁样式 D 开关；单文件离线零网络请求
    if (
      typeof global.fetch === 'function' &&
      global.location?.protocol === 'http:' &&
      (global.location.hostname === '127.0.0.1' || global.location.hostname === 'localhost')
    ) {
      global.fetch('/api/status', { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then(json => {
          if (json?.ok && json?.data?.hasTileProxy) {
            launcherLive = true;
            if (qs.get('tiles') === '1') liveTilesOn = true;
            renderMorePopover();
            if (liveTilesOn) renderMapNow();
          }
        })
        .catch(() => {});
    }
  }

  if (typeof document !== 'undefined') bootNext();
})(typeof window !== 'undefined' ? window : globalThis);
