/* 深圳租房新版地图渲染器：塞尔达旷野色块地图 × Apple 极简胶囊/近景信息牌 × 图层按需叠加 */
(function (global) {
  'use strict';

  // 6 类公开负面/避坑纯矢量图标（既用于地图风险点位，也嵌入片区近景/图层副条；darkColor 保障深底胶囊 ≥8:1 可读性）
  const EVENT_TYPES = {
    works:  { label: '施工绕行', color: '#b45c08', darkColor: '#fbbf24', bg: '#fff4e5', icon: '<path d="M-8 -4H8V2H-8ZM-5 2V7M5 2V7M-6 0l3-4M0 0l3-4M6 0l2-3"/>' },
    air:    { label: '工业气味', color: '#586910', darkColor: '#bef264', bg: '#f4f7e4', icon: '<path d="M-8 6V-1l5 2v-4l6 3v-5h3l1 11ZM3-8q-2-2 1-3m1 3q3-1 3-3"/>' },
    rail:   { label: '轨道噪声', color: '#5e3ec0', darkColor: '#c4b5fd', bg: '#f3efff', icon: '<rect x="-8" y="-7" width="9" height="12" rx="2"/><path d="M-7-3H0M-6 7l2-2m4 2-2-2M4-3q4 3 0 6m3-9q7 6 0 12"/>' },
    flight: { label: '航空噪声', color: '#146296', darkColor: '#7dd3fc', bg: '#eaf5fc', icon: '<path d="M0-9c1 0 1.5 1.2 1.5 3.2V-2L8 3v2L1.5 2.2v3.5L4 8v1L0 7.5-4 9V8l2.5-2.3V2.2L-8 5V3l6.5-5v-3.8C-1.5-7.8-1-9 0-9Z" fill="currentColor" stroke="none"/>' },
    crowd:  { label: '枢纽客流', color: '#8a5500', darkColor: '#fcd34d', bg: '#fdf4e1', icon: '<circle cx="-2" cy="-4.5" r="2.6"/><path d="M-8 6V4a6 6 0 0 1 12 0v2ZM4-6a2.5 2.5 0 0 1 0 5m2 2q3 .5 3 5"/>' },
    noise:  { label: '生活噪声', color: '#a8283c', darkColor: '#fda4af', bg: '#fdecef', icon: '<path d="M-8-3h4l5-4V7l-5-4h-4ZM4-3q3 3 0 6m3-9q6 6 0 12"/>' },
  };

  // 深圳地铁真实线路色（4/11 号线略加深以保证白字 ≥5.2:1，其余 15 条明色线路经 metroInk 统一配深墨字 ≥4.8:1）
  const METRO_COLORS = {
    '1': '#28b865', '2/8': '#e68c42', '2': '#e68c42', '3': '#39a7e0', '4': '#c83332',
    '5': '#a66bd4', '6': '#34b3a0', '7': '#3e8ce0', '9': '#b88565', '10': '#eb6ca2',
    '11': '#a83c67', '12': '#bf98de', '13': '#f09a43', '14': '#e8c448', '16': '#5d8be0',
    '6支': '#5fc4b4', '20': '#7fc2e3',
  };
  const DARK_METRO_LINES = new Set(['4', '11']);
  function metroInk(lineId) {
    return DARK_METRO_LINES.has(String(lineId || '').replace(/号线$/, '')) ? '#ffffff' : '#1d1d1f';
  }

  const BUFF_GLYPHS = {
    mall:   { color: '#0e69a3', path: 'M2 4h6l.7 5.2H1.3ZM3.4 4V2.8a1.6 1.6 0 0 1 3.2 0V4' },
    park:   { color: '#176c3d', path: 'M5 1.2L2.2 5.6h1.6L1.8 8.2h6.4L6.2 5.6h1.6ZM5 8.2V9.6' },
    health: { color: '#b8331e', path: 'M5 1.8v6.4M1.8 5h6.4' },
    school: { color: '#5e3ec0', path: 'M1 4.4L5 2.2l4 2.2-4 2.2ZM2.6 5.4v2.3L5 8.9l2.4-1.2V5.4' },
  };

  // 代表住区文字参考分类标签（仅用于片区详情折叠参考，不在地图撒点；全色阶 ≥5.3:1）
  const MICRO_TYPES = {
    modernEstate: { label: '花园小区', short: '花园', color: '#176c3d', bg: '#e6f6ec' },
    oldEstate:    { label: '老小区',   short: '老小区', color: '#155c8c', bg: '#e8f4fc' },
    village:      { label: '城中村',   short: '城中村', color: '#9a500c', bg: '#fdf2e4' },
    apartment:    { label: '公寓',     short: '公寓',   color: '#5b39b8', bg: '#f2edff' },
    affordable:   { label: '保租房',   short: '保租',   color: '#0f6e75', bg: '#e6f6f7' },
  };

  function eventTypeFor(risk) {
    return ({
      '施工绕行': 'works', '工业废气': 'air', '工业异味': 'air',
      '轨道噪声': 'rail', '机场运行': 'flight', '铁路枢纽': 'crowd', '生活噪声': 'noise',
    })[risk?.kind] || 'works';
  }
  function eventGlyph(type, strokeColor) {
    const t = EVENT_TYPES[type] || EVENT_TYPES.works;
    const col = strokeColor || t.color;
    return `<g aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" style="color:${col}">${t.icon}</g>`;
  }
  function eventIconSvg(type, cls = 'nx-ev-ico') {
    return `<svg class="${cls}" viewBox="-12 -12 24 24" aria-hidden="true" focusable="false">${eventGlyph(type)}</svg>`;
  }
  function formatMetroTag(lines) {
    if (!lines?.length) return null;
    const color = METRO_COLORS[lines[0]] || '#2c7ea8';
    const clean = lines.map(l => (lines.length > 1 && l === '2/8') ? '2' : l);
    let text;
    if (clean.length === 1) text = `${clean[0]}号线`;
    else if (clean.length === 2) text = `${clean[0]}/${clean[1]}号线`;
    else if (clean.length === 3) text = `${clean[0]}/${clean[1]}/${clean[2]}线`;
    else text = `${clean[0]}/${clean[1]}等${clean.length}线`;
    return { text, color };
  }

  global.NextEventIcons = { EVENT_TYPES, METRO_COLORS, MICRO_TYPES, metroInk, eventTypeFor, eventIconSvg, formatMetroTag };

  function textWidth(str, fontSize) {
    let total = 0;
    for (const ch of String(str || '')) {
      const c = ch.charCodeAt(0);
      if (ch === '%') total += fontSize * 0.90;
      else if ('(),.· '.includes(ch)) total += fontSize * 0.42;
      else if (c < 128 || '¥–↑↓↘◆◈★✓/+-'.includes(ch)) total += fontSize * 0.64;
      else total += fontSize * 1.03;
    }
    return total;
  }

  function tierForZoom(k) {
    return (k >= 0.9) + (k >= 2.2) + (k >= 2.9) + (k >= 4.0);
  }

  // 缩放自适应阅读字号比例：全城概览精巧不打架，放大到街道/片区时平滑放大至 14–15px 舒适阅读级
  function labelScaleFor(k, isCompact) {
    const boost = Math.max(0, Math.log2(Math.max(1, k / (isCompact ? 2.0 : 2.1))));
    return isCompact
      ? Math.min(1.26, 1 + boost * 0.14)
      : Math.min(1.44, 1.04 + boost * 0.155);
  }

  function createNextMap(svg, atlas, engine, timing, esc) {
    const world = global.atlasExtent(atlas.plates.map(p => p.bounds));
    let lastPayload = null;
    let lastGeoEval = null, lastGeoKey = '';
    let cachedGeoEl = null, cachedOvEl = null;
    let gpuBase = null;
    let lastPatternK = 0;
    let lastRimWorldBox = null, lastRimK = 0;
    let lastHitPlateId = '';
    const hasRealStage = Boolean(svg && svg.style && svg.parentElement && svg.parentElement.classList?.contains('nx-stage'));
    function overscanFor(w, h) {
      return hasRealStage ? Math.min(220, Math.max(120, Math.round(Math.min(w, h) * 0.24))) : 0;
    }
    function applySvgFrame(w, h, pad = 0) {
      if (hasRealStage) {
        svg.style.transform = '';
        if (pad > 0) {
          svg.style.left = `${-pad}px`;
          svg.style.top = `${-pad}px`;
          svg.style.width = `${w + pad * 2}px`;
          svg.style.height = `${h + pad * 2}px`;
          svg.style.transformOrigin = `${pad}px ${pad}px`;
        } else {
          svg.style.left = '0px';
          svg.style.top = '0px';
          svg.style.width = '100%';
          svg.style.height = '100%';
          svg.style.transformOrigin = '0px 0px';
        }
      }
      svg.setAttribute('viewBox', pad > 0 ? `${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}` : `0 0 ${w} ${h}`);
    }

    const west = atlas.stations.find(s => s[0] === '宝安中心');
    const east = atlas.stations.find(s => s[0] === '坪山围');
    const lonScale = (east[1] - west[1]) / (east[3][0] - west[3][0]);
    const RAD = Math.PI / 180;
    const merc = lat => Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2));
    const project = ll => [
      west[1] + (ll[0] - west[3][0]) * lonScale,
      west[2] - (merc(ll[1]) - merc(west[3][1])) * lonScale / RAD,
    ];
    const stationXY = name => engine.nodes.has(name) ? project(engine.nodes.get(name).coord) : null;
    const walkRadiusMapUnits = Math.abs((900 / 102700) * lonScale);

    // 预建 352 座真实地铁站主线路色索引（用于近景地图与片区微缩沙盘站点着色）
    const stationLinesMap = new Map();
    for (const m of atlas.metro || []) {
      const ln = String(m.id || '').replace(/号线$/, '');
      for (const st of m.s || []) {
        if (!stationLinesMap.has(st)) stationLinesMap.set(st, []);
        const arr = stationLinesMap.get(st);
        if (!arr.includes(ln)) arr.push(ln);
      }
    }
    const stationColor = name => {
      const lns = stationLinesMap.get(name);
      return (lns && METRO_COLORS[lns[0]]) || '#2c7ea8';
    };

    // 预解析 117 片区及裁切街道多边形环，用于近景「方案 C」毫秒级精确射线法视野中心片区探测
    function parseRings(pathStr) {
      const rings = [];
      let cur = null;
      const re = /([MLZ])([^MLZ]*)/g;
      let m;
      while ((m = re.exec(String(pathStr || '')))) {
        const cmd = m[1];
        if (cmd === 'Z') {
          if (cur && cur.length >= 3) rings.push(cur);
          cur = null;
          continue;
        }
        const nums = m[2].trim().split(/[\s,]+/).map(Number);
        if (cmd === 'M') {
          if (cur && cur.length >= 3) rings.push(cur);
          cur = [];
        }
        if (!cur) cur = [];
        for (let i = 0; i + 1 < nums.length; i += 2) {
          if (Number.isFinite(nums[i]) && Number.isFinite(nums[i + 1])) cur.push([nums[i], nums[i + 1]]);
        }
      }
      if (cur && cur.length >= 3) rings.push(cur);
      return rings;
    }
    function pointInRings(x, y, rings) {
      let inside = false;
      for (const ring of rings) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const xi = ring[i][0], yi = ring[i][1];
          const xj = ring[j][0], yj = ring[j][1];
          if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) {
            inside = !inside;
          }
        }
      }
      return inside;
    }
    const plateRings = new Map((atlas.plates || []).map(p => [p.id, parseRings(p.p)]));
    const clipRings = new Map((atlas.streetClips || []).map(c => [c.id, parseRings(c.p)]));
    let viewportHook = null;

    // 可选联网模式「样式 D」暖纸街景底图（仅本机 launcher.py 且用户开启时生效；离线单文件始终隐藏）
    const tileHost = typeof document !== 'undefined' ? document.getElementById('nx-tile-layer') : null;
    let tileCanvas = null;
    let tileBase = null;
    const tileImgs = new Map();
    const westMerc = merc(west[3][1]);
    const worldToLonMerc = (wx, wy) => [
      west[3][0] + (wx - west[1]) / lonScale,
      westMerc - (wy - west[2]) * RAD / lonScale,
    ];
    function syncTileLayer(view, rimTier, active) {
      if (!tileHost) return;
      if (!active || !view || rimTier <= 0) {
        tileHost.hidden = true;
        tileHost.classList.remove('is-mid', 'is-close');
        tileBase = null;
        return;
      }
      if (!tileCanvas) {
        tileCanvas = document.createElement('div');
        tileCanvas.className = 'nx-tile-canvas';
        tileHost.appendChild(tileCanvas);
      }
      tileHost.hidden = false;
      tileHost.classList.toggle('is-mid', rimTier === 1);
      tileHost.classList.toggle('is-close', rimTier >= 2);
      tileBase = { k: view.k, tx: view.tx, ty: view.ty };
      tileCanvas.style.transform = 'matrix(1,0,0,1,0,0)';

      const z = Math.max(10, Math.min(17, Math.round(Math.log2((360 * lonScale * view.k) / 256))));
      const n = Math.pow(2, z);
      const tileWorld = (360 / n) * lonScale;
      const sizePx = tileWorld * view.k;
      const [lonMin, mercMax] = worldToLonMerc((-view.tx) / view.k, (-view.ty) / view.k);
      const [lonMax, mercMin] = worldToLonMerc((view.w - view.tx) / view.k, (view.h - view.ty) / view.k);
      const x0 = Math.max(0, Math.floor(((lonMin + 180) / 360) * n) - 1);
      const x1 = Math.min(n - 1, Math.floor(((lonMax + 180) / 360) * n) + 1);
      const y0 = Math.max(0, Math.floor(((1 - mercMax / Math.PI) / 2) * n) - 1);
      const y1 = Math.min(n - 1, Math.floor(((1 - mercMin / Math.PI) / 2) * n) + 1);

      const keep = new Set();
      for (let txIdx = x0; txIdx <= x1; txIdx++) {
        const lonW = (txIdx / n) * 360 - 180;
        const wx0 = west[1] + (lonW - west[3][0]) * lonScale;
        const leftPx = wx0 * view.k + view.tx;
        for (let tyIdx = y0; tyIdx <= y1; tyIdx++) {
          const mercN = Math.PI * (1 - (2 * tyIdx) / n);
          const wy0 = west[2] - (mercN - westMerc) * lonScale / RAD;
          const topPx = wy0 * view.k + view.ty;
          const tKey = `${z}/${txIdx}/${tyIdx}`;
          keep.add(tKey);
          let img = tileImgs.get(tKey);
          if (!img) {
            img = document.createElement('img');
            img.className = 'nx-tile-img';
            img.alt = '';
            img.decoding = 'async';
            img.draggable = false;
            img.src = `/api/tile/${z}/${txIdx}/${tyIdx}.png`;
            img.onerror = () => { img.style.visibility = 'hidden'; };
            tileImgs.set(tKey, img);
            tileCanvas.appendChild(img);
          }
          img.style.left = `${leftPx.toFixed(1)}px`;
          img.style.top = `${topPx.toFixed(1)}px`;
          img.style.width = `${(sizePx + 0.6).toFixed(1)}px`;
          img.style.height = `${(sizePx + 0.6).toFixed(1)}px`;
        }
      }
      for (const [tKey, img] of tileImgs.entries()) {
        if (!keep.has(tKey)) {
          img.remove();
          tileImgs.delete(tKey);
        }
      }
    }

    // 60fps/120fps 纯 GPU 合成层平移缩放：优先移动带过扫缓冲的整个 SVG 图层（拖动期间零 SVG 重绘、零 Skia 栅格化），跨出缓冲边界再无缝重烘焙一次
    function fastTransform(view) {
      if (hasRealStage && gpuBase && gpuBase.pad > 0 && gpuBase.w === view.w && gpuBase.h === view.h) {
        const rk = view.k / gpuBase.k;
        const dx = view.tx - gpuBase.tx * rk;
        const dy = view.ty - gpuBase.ty * rk;
        const p = gpuBase.pad;
        const isZooming = Math.abs(rk - 1) >= 0.002;
        const coversEdges =
          (-p * rk + dx <= 2) &&
          (-p * rk + dy <= 2) &&
          ((view.w + p) * rk + dx >= view.w - 2) &&
          ((view.h + p) * rk + dy >= view.h - 2);
        if ((isZooming && rk >= 0.45 && rk <= 2.2) || (!isZooming && coversEdges)) {
          svg.style.transform = `matrix(${rk.toFixed(5)},0,0,${rk.toFixed(5)},${dx.toFixed(2)},${dy.toFixed(2)})`;
          if (tileCanvas && tileBase && tileHost && !tileHost.hidden) {
            const trk = view.k / tileBase.k;
            const tdx = view.tx - tileBase.tx * trk, tdy = view.ty - tileBase.ty * trk;
            tileCanvas.style.transform = `matrix(${trk.toFixed(5)},0,0,${trk.toFixed(5)},${tdx.toFixed(2)},${tdy.toFixed(2)})`;
          }
          if (lastPayload && typeof viewportHook === 'function') viewportHook(viewportCenterPlate(lastPayload, view));
          return true;
        }
        return false;
      }
      if (typeof svg.querySelector !== 'function') return false;
      const geo = cachedGeoEl || svg.querySelector('.v3-geo');
      if (!geo || !geo.dataset?.baseK) return false;
      const baseK = Number(geo.dataset.baseK), btx = Number(geo.dataset.baseTx), bty = Number(geo.dataset.baseTy);
      geo.setAttribute('transform', `matrix(${view.k.toFixed(5)} 0 0 ${view.k.toFixed(5)} ${view.tx.toFixed(2)} ${view.ty.toFixed(2)})`);
      const ov = cachedOvEl || svg.querySelector('.v3-overlay');
      if (ov) {
        const rk = view.k / baseK;
        const dx = view.tx - btx * rk, dy = view.ty - bty * rk;
        ov.setAttribute('transform', `matrix(${rk.toFixed(5)} 0 0 ${rk.toFixed(5)} ${dx.toFixed(2)} ${dy.toFixed(2)})`);
      }
      if (tileCanvas && tileBase && tileHost && !tileHost.hidden) {
        const trk = view.k / tileBase.k;
        const tdx = view.tx - tileBase.tx * trk, tdy = view.ty - tileBase.ty * trk;
        tileCanvas.style.transform = `matrix(${trk.toFixed(5)},0,0,${trk.toFixed(5)},${tdx.toFixed(2)},${tdy.toFixed(2)})`;
      }
      if (lastPayload && typeof viewportHook === 'function') viewportHook(viewportCenterPlate(lastPayload, view));
      return true;
    }

    const camera = global.makeMapCamera(
      svg, world,
      () => { if (lastPayload) render(lastPayload); },
      () => !!lastPayload && !(lastPayload.state.layers?.commute && lastPayload.state.layout === 'radial' && lastPayload.evalResult.dest1),
      fastTransform
    );

    const SCORE_CUTS = [60, 72, 82];
    // 租金 5 档按全城片区参考单价的五分位切分（而非拍脑袋的固定阈值），保证每种颜色都有足量片区、色块均衡
    const UNIT_CUTS = (() => {
      const vals = atlas.plates.map(p => p.unitPrice).filter(v => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
      if (vals.length < 10) return [55, 70, 85, 100];
      const q = f => vals[Math.min(vals.length - 1, Math.floor(vals.length * f))];
      const cuts = [q(0.2), q(0.4), q(0.6), q(0.8)].map(v => Math.round(v));
      for (let i = 1; i < cuts.length; i++) if (cuts[i] <= cuts[i - 1]) cuts[i] = cuts[i - 1] + 1;
      return cuts;
    })();
    const COMMUTE_CUTS = [25, 40, 60];
    // 价格数据粒度：sample=片区挂牌样本换算 · street=政府街道参考价（同街道多片区共用）· district=只有区级均价 · none=无数据
    const priceGrade = pl => {
      const b = String(pl?.unitBasis || '');
      if (!pl?.unitPrice) return 'none';
      if (b.includes('挂牌') || b.includes('行情')) return 'sample';
      if (b.includes('街道')) return 'street';
      return 'district';
    };
    const YOY_CUTS = [-8, -1, 1, 8];
    const MOM_CUTS = [-3, -0.5, 0.5, 3];
    const DENSITY_CUTS = [8000, 15000, 22000];
    const DIST_DENSITY_CUTS = [5000, 10100, 13000];
    const ENV_CUTS = [58, 70, 82];
    const CONV_CUTS = [55, 70, 82];
    const LIVABLE_CUTS = [60, 70, 80];
    const DENSITY_CHIP_TONES = [
      { bg: '#e6f5ec', tc: '#19663c' },
      { bg: '#e8f3fa', tc: '#175a80' },
      { bg: '#fbf1dc', tc: '#8c5a08' },
      { bg: '#fbe9e6', tc: '#9e2e1d' },
    ];

    const pickColor = (val, cuts, colors) => Number.isFinite(val) ? colors[cuts.filter(c => val >= c).length] : null;
    const fmtShortMoney = n => `¥${Math.round(n).toLocaleString('zh-CN')}`;
    const fmtDist = m => m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(1)}km`;
    const distM = (a, b) => Math.hypot((a[0] - b[0]) * 102700, (a[1] - b[1]) * 110850);
    const fmtDensity = d => d == null ? '' : `${(d / 10000).toFixed(2)}万/km²`;
    const densityTier = d => Number.isFinite(d) ? DENSITY_CUTS.filter(c => d >= c).length : 1;
    const trendValFor = (row, state) => state.trendKind === 'mom' ? row.trend?.mom : row.trend?.yoy;
    const fmtTrendSigned = tv => tv == null ? '' : `${tv > 0 ? '+' : ''}${Number(tv.toFixed(1))}%`;
    const plateAffList = (row, state) => {
      const list = row.affordable || [];
      return state.affFilter ? list.filter(a => a.project.phase === state.affFilter) : list;
    };

    // 未设上班地前，市场房主视角默认展示客观参考租金（rent），设完上班地再解锁个性化推荐分与通勤圈
    function effectiveFill(state, evalResult) {
      if (state.housingTrack === 'affordable') return 'affordable';
      const fm = state.fillLayer || 'score';
      if (!evalResult?.dest1 && (fm === 'score' || fm === 'commute')) return 'rent';
      return fm;
    }

    function plateFill(row, state, M, evalResult) {
      const fillMode = effectiveFill(state, evalResult);
      if (fillMode === 'affordable') {
        const list = plateAffList(row, state);
        if (!list.length) return M.affColors.none;
        const hasAct = list.some(a => a.project.phase === 'active');
        const hasUp = list.some(a => a.project.phase === 'upcoming');
        if (hasAct && hasUp) return M.affColors.mixed;
        if (hasAct) return M.affColors.active;
        if (hasUp) return M.affColors.upcoming;
        return M.affColors.recent;
      }
      if (!row.eligible) return M.hatchBg;
      if (fillMode === 'score') return pickColor(row.fit?.total, SCORE_CUTS, M.scoreColors) || M.districtFill;
      if (fillMode === 'commute') return pickColor(row.route?.minutes, COMMUTE_CUTS, M.commuteColors) || M.districtFill;
      if (fillMode === 'environment') return pickColor(row.fit?.dimensions?.environment?.score, ENV_CUTS, M.envColors || M.scoreColors) || M.districtFill;
      if (fillMode === 'convenience') return pickColor(row.fit?.dimensions?.convenience?.score, CONV_CUTS, M.convColors || M.commuteColors) || M.districtFill;
      if (fillMode === 'livable') return pickColor(row.fit?.livable?.score, LIVABLE_CUTS, M.livableColors || M.scoreColors) || M.districtFill;
      if (fillMode === 'premium') {
        if (row.premium?.status === 'premium') return M.radarColors.premium;
        return M.radarColors[row.arbitrage.status] || M.radarColors.neutral;
      }
      if (fillMode === 'trend') {
        return pickColor(trendValFor(row, state), state.trendKind === 'mom' ? MOM_CUTS : YOY_CUTS, M.trendColors);
      }
      if (fillMode === 'density') return pickColor(row.density, DENSITY_CUTS, M.densityColors) || M.districtFill;
      if (fillMode === 'rent') return pickColor(row.plate.unitPrice, UNIT_CUTS, M.unitColors) || M.districtFill;
      return M.districtFill;
    }

    function priceTextFor(row, state, withUnit = false) {
      if (state.sqm > 0 && row.estMonthly) return `约${fmtShortMoney(row.estMonthly)}${withUnit ? '/月' : ''}`;
      return row.plate.unitPrice ? `${row.plate.unitPrice}/㎡` : '';
    }

    // 概览主指标（严格克制，由底图主视图 + 图层开关联合决定）
    function overviewMetric(row, state, evalResult) {
      const fm = effectiveFill(state, evalResult);
      const L = state.layers || {};
      if (state.housingTrack === 'affordable' || fm === 'affordable') {
        const list = plateAffList(row, state);
        // 保租房专场下，无项目的远郊空白片区绝不渲染 313分/464分 等通勤噪点
        if (!list.length) return { text: '', tone: 'sub' };
        return { text: `${list.length}保租`, tone: 'good' };
      }
      if (!row.eligible) return { text: '', tone: 'sub' };

      const tv = trendValFor(row, state);
      const isPrem = row.premium?.status === 'premium';
      const isOpp = row.arbitrage?.status === 'opportunity';

      const trendBit = (L.trend && tv != null && Math.abs(tv) >= 0.5)
        ? `${tv > 0 ? '↑' : '↓'}${Math.abs(tv) >= 10 ? Math.round(Math.abs(tv)) : Number(Math.abs(tv).toFixed(1))}%`
        : '';

      if (fm === 'environment') {
        const sc = row.fit?.dimensions?.environment?.score;
        return sc != null ? { text: `宜居${sc}`, tone: sc >= 82 ? 'good' : sc < 58 ? 'warm' : 'sub' } : { text: '', tone: 'sub' };
      }
      if (fm === 'convenience') {
        const sc = row.fit?.dimensions?.convenience?.score;
        return sc != null ? { text: `便利${sc}`, tone: sc >= 82 ? 'good' : sc < 55 ? 'warm' : 'sub' } : { text: '', tone: 'sub' };
      }
      if (fm === 'livable') {
        const sc = row.fit?.livable?.score;
        return sc != null ? { text: `品质${sc}`, tone: sc >= 80 ? 'good' : sc < 60 ? 'warm' : 'sub' } : { text: '', tone: 'sub' };
      }

      if (fm === 'trend') {
        if (tv == null) return { text: '', tone: 'sub' };
        return { text: fmtTrendSigned(tv), tone: tv > 0 ? 'warm' : tv < 0 ? 'good' : 'sub' };
      }
      if (fm === 'premium') {
        if (isPrem) return { text: `贵¥${Math.round(row.premium.extra)}`, tone: 'warm' };
        if (isOpp) return { text: '可捡漏', tone: 'good' };
        if (row.premium?.status === 'direct') return { text: '步行圈', tone: 'sub' };
      }
      if (fm === 'density') {
        return row.density != null ? { text: `${(row.density / 10000).toFixed(1)}万`, tone: 'sub' } : { text: '', tone: 'sub' };
      }
      if (fm === 'rent') {
        const base = priceTextFor(row, state);
        if (base && trendBit) {
          return { text: `${base} ${trendBit}`, tone: tv >= 5 ? 'warm' : tv <= -2 ? 'good' : 'sub' };
        }
        return { text: base, tone: 'sub' };
      }
      if (fm === 'commute' && row.route) {
        return { text: trendBit ? `${row.route.minutes}分 ${trendBit}` : `${row.route.minutes}分`, tone: trendBit ? (tv >= 5 ? 'warm' : tv <= -2 ? 'good' : 'sub') : 'sub' };
      }
      if (evalResult?.dest1 && row.fit?.total != null) {
        return { text: trendBit ? `${row.fit.total}分 ${trendBit}` : `${row.fit.total}分`, tone: trendBit ? (tv >= 5 ? 'warm' : tv <= -2 ? 'good' : 'sub') : 'sub' };
      }
      return { text: priceTextFor(row, state), tone: 'sub' };
    }

    // Apple 极简胶囊 + 图层严格可控 + 三级响应式降级（空间不足时降级为短地名，严禁裁剪成匿名裸分！）
    function buildPlatePill(row, px, py, state, evalResult, M, k, reserve, forceReserve, topRank, focusedId, isCompact, safeBox) {
      const pl = row.plate;
      const L = state.layers || {};
      const active = pl.id === focusedId;
      const saved = row.mastery?.saved;
      const visited = row.mastery?.visited;
      const hasWork = Boolean(evalResult?.dest1);
      const effFill = effectiveFill(state, evalResult);
      const isAffOnly = state.housingTrack === 'affordable' || effFill === 'affordable';
      const isPrem = row.premium?.status === 'premium';
      const isOpp = row.arbitrage?.status === 'opportunity';
      const isWalk = row.premium?.status === 'direct';
      const tv = trendValFor(row, state);
      const showAlerts = !isAffOnly && state.mapFilter?.majorAlerts !== false;
      const topAlert = showAlerts ? (row.alerts?.find(a => a.priority >= 2) || null) : null;
      const baseScale = labelScaleFor(k, isCompact);

      const mObj = overviewMetric(row, state, evalResult);

      // 超出当前预算/通勤条件的片区：近景放大时保留克制的半透明片区名标，避免变成无名灰块
      if (!isAffOnly && !row.eligible && !active && !saved && topRank === 0) {
        if (k < 1.85) return '';
        const nm = k >= 3.2 ? pl.name : String(pl.name || '').split('·')[0];
        const mScale = Math.max(0.92, baseScale * 0.85);
        const fsM = 9.8, mh = 18;
        const mw = Math.ceil(textWidth(nm, fsM) + 12);
        const sw = mw * mScale, sh = mh * mScale;
        const tries = [[0, 0], [0, -10 * mScale], [0, 10 * mScale], [-12 * mScale, 0], [12 * mScale, 0]];
        const hit = tries.find(([ox, oy]) => reserve(px - sw / 2 + ox, py - sh / 2 + oy, sw, sh));
        if (!hit) return '';
        const bx = px - sw / 2 + hit[0], by = py - sh / 2 + hit[1];
        const aria = `${pl.district}·${pl.name}片区（超出当前筛选条件）`;
        return `<g class="nx-pill is-muted" data-plate="${esc(pl.id)}" data-tier="muted" role="button" tabindex="0" aria-label="${esc(aria)}" transform="translate(${bx.toFixed(1)} ${by.toFixed(1)}) scale(${mScale.toFixed(3)})">` +
          `<rect x="0" y="0" width="${mw}" height="${mh}" rx="${(mh / 2).toFixed(1)}" fill="rgba(255,253,248,0.92)" stroke="rgba(92,74,50,0.28)" stroke-width="0.8"/>` +
          `<text class="no-stroke" x="${(mw / 2).toFixed(1)}" y="${(mh / 2 + 3.3).toFixed(1)}" text-anchor="middle" fill="#4c4236" font-size="${fsM}" font-weight="600">${esc(nm)}</text></g>`;
      }

      // 严格遵循图层面板开关：人口密度 / 溢价捡漏 / 避坑图标关闭后即真正隐藏，不再被缩放强行常驻
      // 主动选中超上限片区时，黑标牌依然完整展示估算月租、通勤分钟与「超上限」副条，不再只剩 2 个字
      const wantDensity = !isAffOnly && row.eligible && row.density != null && (L.density || effFill === 'density');
      const wantPremChip = !isAffOnly && row.eligible && (isPrem || isOpp || isWalk) && (L.premium || effFill === 'premium' || active);
      const filteredRisks = (row.risks || []).filter(rk => !state.riskFilter || eventTypeFor(rk) === state.riskFilter);
      const wantRisks = !isAffOnly && (row.eligible || active) && filteredRisks.length > 0 && (L.risks || active);
      const richHead = !isAffOnly && ((row.eligible && k >= 2.35) || active);
      const wantSubStrip = !isAffOnly && (
        active ||
        (row.eligible && (
          wantDensity || wantPremChip || wantRisks ||
          (k >= 2.6 && (pl.lines?.length || (k >= 3.2 && pl.facCats?.length) || visited))
        ))
      );

      if (!active && !mObj.text && !saved && topRank === 0 && !wantSubStrip) return '';

      const isTop3 = topRank > 0 && !active;
      const isTop1 = topRank === 1 && !active;
      const bg = active ? M.activePillBg : (isTop1 ? '#effaf3' : isTop3 ? '#f5fcf7' : M.pillBg);
      const border = active
        ? M.activePillBorder
        : (isTop1 ? '#1d7a46' : isTop3 ? '#2c8250' : (isPrem && L.premium ? M.pillWarm : isOpp && L.premium ? M.pillGood : M.pillBorder));
      const strokeW = active ? 1.5 : (isTop1 ? 1.65 : isTop3 ? 1.3 : 0.9);
      const shadowCol = isTop3 ? 'rgba(29,122,70,0.20)' : 'rgba(47,38,27,0.13)';
      const topCls = isTop1 ? ' is-top3 is-top1' : (isTop3 ? ' is-top3' : '');
      const tc = active ? M.activePillText : (row.eligible ? M.pillText : M.radialText);
      const fs = active ? 11.2 : (isTop1 ? 10.9 : 10.5);
      const headH = active ? 23 : (isTop3 ? 22 : 20.5);
      const aria = `${pl.district}·${pl.name}片区${mObj.text ? ' · ' + mObj.text : ''}`;
      const renderRankChip = (xPos) => {
        if (!topRank || saved) return { w: 0, svg: '' };
        const badgeBg = active ? (topRank === 1 ? '#d99a1e' : '#176c3d') : (topRank === 1 ? '#d99a1e' : '#176c3d');
        const badgeInk = topRank === 1 ? '#1d160b' : '#ffffff';
        const bw = 20, bh = 14.5;
        return {
          w: bw + 5,
          svg: `<rect x="${xPos.toFixed(1)}" y="${((headH - bh) / 2).toFixed(1)}" width="${bw}" height="${bh}" rx="7.2" fill="${badgeBg}"/>` +
            `<text class="no-stroke" x="${(xPos + bw / 2).toFixed(1)}" y="${(headH / 2 + 3.2).toFixed(1)}" text-anchor="middle" fill="${badgeInk}" font-size="9" font-weight="800">#${topRank}</text>`,
        };
      };

      const buildAlert = (headXNum, hw) => {
        if (!topAlert || !row.eligible) return '';
        const aFill = topAlert.level === 'surge' ? M.pillWarm : topAlert.level === 'drop' ? M.pillGood : '#9e6600';
        return `<g class="nx-alert-badge alert-${topAlert.level}" transform="translate(${(headXNum + hw - 1.5).toFixed(1)} 1.5)" pointer-events="none">` +
          `<circle r="6" fill="${aFill}" stroke="#ffffff" stroke-width="1.3"/>` +
          `<text class="no-stroke" x="0" y="3.2" text-anchor="middle" fill="#ffffff" font-size="9" font-weight="900">!</text></g>`;
      };

      const placeBox = (wLocal, hLocal, scale, triesList) => {
        const sw = wLocal * scale, sh = hLocal * scale;
        let bx0 = px - sw / 2, by0 = py - sh / 2;
        if (active) {
          if (isCompact && safeBox) {
            const minX = 8, maxX = Math.max(minX, safeBox.w - sw - 8);
            const minY = safeBox.safeTop + 4;
            const maxY = Math.max(minY, safeBox.safeBottomY - sh - 4);
            bx0 = Math.max(minX, Math.min(maxX, bx0));
            by0 = Math.max(minY, Math.min(maxY, by0));
          }
          forceReserve(bx0, by0, sw, sh);
          return [bx0, by0, 0, 0];
        }
        const hit = triesList.find(([ox, oy]) => reserve(bx0 + ox * scale, by0 + oy * scale, sw, sh));
        return hit ? [bx0 + hit[0] * scale, by0 + hit[1] * scale, hit[0], hit[1]] : null;
      };

      const TOP_TRIES = [
        [0, 0], [-20, 0], [0, -18], [0, 18], [20, 0],
        [0, -34], [0, 34], [-44, -22], [44, -22], [-44, 22], [44, 22],
        [-54, 0], [54, 0], [0, -48], [0, 48], [-32, -42], [32, -42], [-32, 42], [32, 42],
        [-66, -34], [66, -34], [-66, 34], [66, 34], [0, -64], [0, 64],
      ];

      const buildLeader = (wLocal, hLocal, scale, bx, by, ox, oy) => {
        if (topRank <= 0 || Math.hypot(ox, oy) < 20) return '';
        const ax = (px - bx) / scale, ay = (py - by) / scale;
        const cxL = wLocal / 2, cyL = hLocal / 2;
        return `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${cxL.toFixed(1)}" y2="${cyL.toFixed(1)}" stroke="${M.pillBorder}" stroke-width="1" stroke-dasharray="2.5 2" opacity="0.82" pointer-events="none"/>` +
          `<circle cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="2.6" fill="${M.pillText}" stroke="#ffffff" stroke-width="1" pointer-events="none"/>`;
      };

      // -------- Tier 1: 完整富信息双行卡（优先展示；空间不够时优雅降级到 Tier 2 而非隐藏片区） --------
      if (richHead || wantSubStrip) {
        let headW = 0, headInner = '';
        if (richHead) {
          const rkBadge = renderRankChip(6);
          const nameTxt = `${saved ? '★ ' : ''}${pl.name}`;
          const nameW = textWidth(nameTxt, fs);
          const nameX = rkBadge.w ? 6 + rkBadge.w : 8;
          let scVal = (hasWork && row.eligible) ? row.fit?.total : null;
          let scTxt = scVal != null ? `${row.fit.verified ? '✓' : ''}${scVal}分` : '';
          if (row.eligible && (effFill === 'environment' || effFill === 'convenience' || effFill === 'livable')) {
            scVal = effFill === 'environment' ? row.fit?.dimensions?.environment?.score
              : effFill === 'convenience' ? row.fit?.dimensions?.convenience?.score
              : row.fit?.livable?.score;
            const prefixDim = effFill === 'environment' ? '宜居' : effFill === 'convenience' ? '便利' : '品质';
            scTxt = scVal != null ? `${prefixDim}${scVal}` : '';
          }
          const scW = scTxt ? Math.ceil(textWidth(scTxt, 9.4) + 9) : 0;

          const rSegs = [], rSvgSegs = [];
          const pTxt = priceTextFor(row, state, true);
          const showTrendInline = (L.trend || effFill === 'trend' || active) && tv != null && Math.abs(tv) >= 0.5;
          const tStr = showTrendInline ? fmtTrendSigned(tv) : '';
          const tCol = active ? (tv > 0 ? '#ffb39b' : '#80f0b4') : (tv > 0 ? M.pillWarm : M.pillGood);

          if (pTxt) {
            if (tStr) {
              rSegs.push(`${pTxt}(${tStr})`);
              rSvgSegs.push(`${esc(pTxt)}<tspan fill="${tCol}" font-weight="750">(${esc(tStr)})</tspan>`);
            } else {
              rSegs.push(pTxt);
              rSvgSegs.push(esc(pTxt));
            }
          } else if (tStr) {
            rSegs.push(tStr);
            rSvgSegs.push(`<tspan fill="${tCol}" font-weight="750">${esc(tStr)}</tspan>`);
          }
          if (row.route) {
            const cTxt = `${row.route.minutes}分`;
            rSegs.push(cTxt);
            rSvgSegs.push(esc(cTxt));
          }

          const rightPlain = rSegs.join(' · ');
          const rightW = rightPlain ? textWidth(rightPlain, 10) + 10 : 0;
          headW = Math.ceil(nameX + nameW + (scW ? scW + 6 : 0) + rightW + 8);

          const scBg = active ? '#38383a' : scVal >= 82 ? '#d9f2e3' : scVal >= 72 ? '#e2f3ec' : scVal >= 60 ? '#fbf1da' : '#fceae7';
          const scTc = active ? '#9ef2c3' : scVal >= 82 ? '#146237' : scVal >= 72 ? '#175d46' : scVal >= 60 ? '#8c5a08' : '#b03320';
          const scX = nameX + nameW + 5;
          const scSvg = scTxt
            ? `<rect x="${scX.toFixed(1)}" y="${((headH - 14) / 2).toFixed(1)}" width="${scW}" height="14" rx="4" fill="${scBg}"/>` +
              `<text class="no-stroke" x="${(scX + scW / 2).toFixed(1)}" y="${(headH / 2 + 3.2).toFixed(1)}" text-anchor="middle" fill="${scTc}" font-size="9.4" font-weight="750">${esc(scTxt)}</text>`
            : '';
          const rightCol = active ? M.activePillSub : M.pillSub;
          const sepSvg = `<tspan fill="${active ? '#8e8e93' : '#9c8f7d'}"> · </tspan>`;

          headInner = rkBadge.svg +
            `<text class="no-stroke" x="${nameX.toFixed(1)}" y="${(headH / 2 + 3.6).toFixed(1)}" fill="${tc}" font-size="${fs}" font-weight="700">${esc(nameTxt)}</text>` +
            scSvg +
            (rightPlain ? `<text class="no-stroke" x="${(headW - 8).toFixed(1)}" y="${(headH / 2 + 3.4).toFixed(1)}" text-anchor="end" fill="${rightCol}" font-size="10" font-weight="650">${rSvgSegs.join(sepSvg)}</text>` : '');
        } else {
          // 图层触发副条时的精简主行
          const rkBadge = renderRankChip(5.5);
          const prefix = saved ? '★ ' : '';
          const shortName = k < 2.2 ? String(pl.name || '').split('·')[0] : pl.name;
          const metric = mObj.text;
          const nameX = rkBadge.w ? 5.5 + rkBadge.w : 7;
          const labelW = textWidth(prefix + shortName, fs);
          const metricW = metric ? textWidth(metric, fs) + 8 : 0;
          headW = Math.ceil(nameX + labelW + metricW + 7);
          const subCol = active ? M.activePillSub : (mObj.tone === 'good' ? M.pillGood : mObj.tone === 'warm' ? M.pillWarm : M.pillSub);
          headInner = rkBadge.svg +
            `<text class="no-stroke" x="${nameX.toFixed(1)}" y="${(headH / 2 + 3.6).toFixed(1)}" fill="${tc}" font-size="${fs}" font-weight="${isTop3 ? 700 : 650}">${esc(prefix + shortName)}</text>` +
            (metric ? `<text class="no-stroke" x="${(headW - 7).toFixed(1)}" y="${(headH / 2 + 3.6).toFixed(1)}" text-anchor="end" fill="${subCol}" font-size="${fs}" font-weight="750">${esc(metric)}</text>` : '');
        }

        // 副行（超上限提示/地铁/人口密度/配套图标/溢价捡漏/避坑）
        let subSvg = '', subW = 0, subH = 0;
        const subFs = 9.3;
        if (wantSubStrip) {
          const items = [];
          if (active && !row.eligible) {
            const exChip = row.routeIssue === 'mode-unsupported'
              ? '暂不支持'
              : row.routeIssue === 'unreachable'
                ? (state.mode === 'bus' ? '无公交' : '无路线')
                : (row.exclusions?.includes('超预算') && !row.exclusions?.includes('通勤超上限'))
                  ? '超预算'
                  : '超上限';
            items.push({ kind: 'chip', text: exChip, bg: '#5c261e', tc: '#ffc4b8', w: Math.ceil(textWidth(exChip, subFs) + 10) });
          }
          if (k >= 2.6 || active) {
            const mt = formatMetroTag(pl.lines);
            if (mt) items.push({ kind: 'metro', text: mt.text, dot: mt.color, w: Math.ceil(textWidth(mt.text, subFs) + 13) });
          }
          if (wantDensity) {
            const dt = DENSITY_CHIP_TONES[densityTier(row.density)] || DENSITY_CHIP_TONES[1];
            const dTxt = `人口 ${fmtDensity(row.density)}`;
            items.push({ kind: 'chip', text: dTxt, bg: active ? '#323236' : dt.bg, tc: active ? '#d4d4d8' : dt.tc, w: Math.ceil(textWidth(dTxt, subFs) + 10) });
          }
          if (k >= 3.2 || active) {
            const cats = new Set(pl.facCats || []);
            for (const ck of ['mall', 'park', 'health', 'school']) {
              if (cats.has(ck)) items.push({ kind: 'glyph', g: BUFF_GLYPHS[ck], w: 10 });
            }
          }
          if (wantPremChip && effFill !== 'premium') {
            if (isPrem) {
              const pTxt = `贵¥${Math.round(row.premium.extra)}`;
              items.push({ kind: 'chip', text: pTxt, bg: active ? '#5c261e' : '#fbe9e6', tc: active ? '#ffc4b8' : M.pillWarm, w: Math.ceil(textWidth(pTxt, subFs) + 9) });
            } else if (isOpp) {
              items.push({ kind: 'chip', text: '可捡漏', bg: active ? '#184d30' : '#e5f5ec', tc: active ? '#8ef0b8' : M.pillGood, w: 38 });
            } else if (isWalk) {
              items.push({ kind: 'chip', text: '步行圈', bg: active ? '#4a3811' : '#fbf1dc', tc: active ? '#f6d476' : '#8c5a08', w: 38 });
            }
          }
          if (visited && (k >= 2.5 || active)) {
            const vTxt = row.mastery.avgStar ? `已看${row.mastery.avgStar}★` : '已看房';
            items.push({ kind: 'chip', text: vTxt, bg: active ? '#184d30' : '#e5f5ec', tc: active ? '#8ef0b8' : M.pillGood, w: Math.ceil(textWidth(vTxt, subFs) + 8) });
          }

          const riskItems = [];
          if (wantRisks) {
            for (const rk of filteredRisks) {
              riskItems.push({ kind: 'risk', type: eventTypeFor(rk), w: 12 });
              if (riskItems.length >= 3) break;
            }
          }

          if (items.length || riskItems.length) {
            let cx = 5;
            const partsSub = [];
            const drawSub = it => {
              if (it.kind === 'metro') {
                partsSub.push(
                  `<circle cx="${(cx + 3.2).toFixed(1)}" cy="8.2" r="2.7" fill="${it.dot}"/>` +
                  `<text class="no-stroke" x="${(cx + 8).toFixed(1)}" y="11.3" fill="${active ? '#e5e5ea' : '#3a342c'}" font-size="${subFs}" font-weight="650">${esc(it.text)}</text>`
                );
              } else if (it.kind === 'chip') {
                partsSub.push(
                  `<rect x="${cx.toFixed(1)}" y="2" width="${it.w}" height="12.5" rx="3.5" fill="${it.bg}"/>` +
                  `<text class="no-stroke" x="${(cx + it.w / 2).toFixed(1)}" y="11.1" text-anchor="middle" fill="${it.tc}" font-size="${subFs}" font-weight="700">${esc(it.text)}</text>`
                );
              } else if (it.kind === 'glyph') {
                partsSub.push(`<g transform="translate(${cx.toFixed(1)} 3.2)" fill="none" stroke="${active ? '#d1d1d6' : it.g.color}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><path d="${it.g.path}"/></g>`);
              } else if (it.kind === 'risk') {
                const info = EVENT_TYPES[it.type];
                const rCol = active ? (info.darkColor || '#fbbf24') : info.color;
                partsSub.push(`<g transform="translate(${(cx + 5.5).toFixed(1)} 8.2) scale(0.54)" fill="none" stroke="${rCol}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:${rCol}">${info.icon}</g>`);
              }
              cx += it.w + 4;
            };
            items.forEach(drawSub);
            if (items.length && riskItems.length) {
              partsSub.push(`<line x1="${(cx - 1.5).toFixed(1)}" y1="3" x2="${(cx - 1.5).toFixed(1)}" y2="13.5" stroke="${active ? 'rgba(255,255,255,0.2)' : 'rgba(89,72,52,0.22)'}" stroke-width="0.9"/>`);
              cx += 2.5;
            }
            riskItems.forEach(drawSub);
            subW = Math.ceil(cx + 2);
            subH = 16.5;
            subSvg = partsSub.join('');
          }
        }

        const totalW = Math.max(headW, subW);
        const totalH = headH + (subH ? subH + 1.5 : 0);
        const t1Tries = topRank > 0
          ? TOP_TRIES
          : (saved || topAlert)
            ? [[0, 0], [-20, 0], [0, -16], [0, 16], [20, 0], [-22, -14]]
            : [[0, 0], [0, -14], [0, 14]];
        const pos1 = placeBox(totalW, totalH, baseScale, t1Tries);
        if (pos1) {
          const [bx, by, ox1, oy1] = pos1;
          const headXNum = (totalW - headW) / 2;
          const rx = subH ? 9 : (headH / 2).toFixed(1);
          const subBar = subH
            ? `<g transform="translate(${((totalW - subW) / 2).toFixed(1)} ${(headH + 1.5).toFixed(1)})">` +
              `<rect x="0" y="0" width="${subW}" height="${subH}" rx="5" fill="${active ? 'rgba(29,29,31,0.92)' : 'rgba(255,253,248,0.94)'}" stroke="${border}" stroke-width="0.8"/>` +
              `${subSvg}</g>`
            : '';
          return `<g class="nx-pill${active ? ' is-active' : ''}${topCls}${subH ? ' has-sub' : ''}" data-plate="${esc(pl.id)}" data-tier="full" data-scale="${baseScale.toFixed(2)}" role="button" tabindex="0" aria-label="${esc(aria)}" transform="translate(${bx.toFixed(1)} ${by.toFixed(1)}) scale(${baseScale.toFixed(3)})">` +
            buildLeader(totalW, totalH, baseScale, bx, by, ox1, oy1) +
            `<g transform="translate(${headXNum.toFixed(1)} 0)"><rect x="0" y="1.6" width="${headW}" height="${headH}" rx="${rx}" fill="${shadowCol}" pointer-events="none"/><rect x="0" y="0" width="${headW}" height="${headH}" rx="${rx}" fill="${bg}" stroke="${border}" stroke-width="${strokeW}"/>${headInner}</g>` +
            subBar + buildAlert(headXNum, headW) + `</g>`;
        }
      }

      // -------- Tier 2: 紧凑单行胶囊（始终保留片区短名，严禁裁剪成无名裸分！Top 3 带绿金目标徽章） --------
      const shortName = k < 2.6 ? String(pl.name || '').split('·')[0] : pl.name;
      const label = shortName;
      const rkBadge2 = renderRankChip(5.5);
      const prefix = saved ? '★ ' : (visited ? '✓ ' : '');
      const rawMetric = mObj.text;
      const metric = (isCompact && k < 2.0 && /^\d+分$/.test(rawMetric)) ? rawMetric.slice(0, -1) : rawMetric;
      const nameX2 = rkBadge2.w ? 5.5 + rkBadge2.w : 7;
      const fullTxt = `${prefix}${label}${metric ? '  ' + metric : ''}`;
      if (fullTxt) {
        const cHeadW = Math.ceil(nameX2 + textWidth(prefix + label, fs) + (metric ? textWidth(metric, fs) + 8 : 0) + 7);
        const cScale = (richHead || wantSubStrip) ? Math.max(0.96, baseScale * 0.92) : baseScale;
        const t2Tries = topRank > 0
          ? TOP_TRIES
          : (saved || topAlert)
            ? [[0, 0], [-18, 0], [0, -14], [0, 14], [18, 0], [-20, -12]]
            : [[0, 0], [0, -12], [0, 12], [-14, 0], [14, 0]];
        const pos2 = placeBox(cHeadW, headH, cScale, t2Tries);
        if (pos2) {
          const [bx, by, ox2, oy2] = pos2;
          const subCol = active
            ? M.activePillSub
            : (isTop3 ? '#166b3c' : (mObj.tone === 'good' ? M.pillGood : mObj.tone === 'warm' ? M.pillWarm : M.pillSub));
          let cInner = rkBadge2.svg;
          if (label && metric) {
            cInner += `<text class="no-stroke" x="${nameX2.toFixed(1)}" y="${(headH / 2 + 3.6).toFixed(1)}" fill="${tc}" font-size="${fs}" font-weight="${(active || isTop3) ? 700 : 600}">${esc(prefix + label)}</text>` +
              `<text class="no-stroke" x="${(cHeadW - 7).toFixed(1)}" y="${(headH / 2 + 3.6).toFixed(1)}" text-anchor="end" fill="${subCol}" font-size="${fs}" font-weight="750">${esc(metric)}</text>`;
          } else {
            cInner += `<text class="no-stroke" x="${rkBadge2.w ? nameX2.toFixed(1) : (cHeadW / 2).toFixed(1)}" y="${(headH / 2 + 3.6).toFixed(1)}" ${rkBadge2.w ? '' : 'text-anchor="middle" '}fill="${tc}" font-size="${fs}" font-weight="750">${esc(prefix + label)}</text>`;
          }
          const rx = (headH / 2).toFixed(1);
          return `<g class="nx-pill${active ? ' is-active' : ''}${topCls}" data-plate="${esc(pl.id)}" data-tier="compact" data-scale="${cScale.toFixed(2)}" role="button" tabindex="0" aria-label="${esc(aria)}" transform="translate(${bx.toFixed(1)} ${by.toFixed(1)}) scale(${cScale.toFixed(3)})">` +
            buildLeader(cHeadW, headH, cScale, bx, by, ox2, oy2) +
            `<rect x="0" y="1.6" width="${cHeadW}" height="${headH}" rx="${rx}" fill="${shadowCol}" pointer-events="none"/>` +
            `<rect x="0" y="0" width="${cHeadW}" height="${headH}" rx="${rx}" fill="${bg}" stroke="${border}" stroke-width="${strokeW}"/>${cInner}` +
            buildAlert(0, cHeadW) + `</g>`;
        }
      }

      // -------- Tier 3: 极简微名标（高密度邻接区仍挤不下时，收窄为纯短名，尽量不丢片区且绝不丢地名） --------
      const microTxt = `${saved ? '★' : (topRank > 0 ? `#${topRank} ` : '')}${String(pl.name || '').split('·')[0]}`;
      if (!microTxt) return '';
      const mFs = 9.8, mH = 18;
      const mW = Math.ceil(textWidth(microTxt, mFs) + 12);
      const mScale = Math.max(0.9, baseScale * 0.84);
      const t3Tries = topRank > 0 ? TOP_TRIES : [[0, 0], [0, -10], [0, 10], [-12, 0], [12, 0], [-10, -10], [10, 10]];
      const pos3 = placeBox(mW, mH, mScale, t3Tries);
      if (!pos3) return '';
      const [bx3, by3, ox3, oy3] = pos3;
      return `<g class="nx-pill is-micro${topCls}" data-plate="${esc(pl.id)}" data-tier="micro" data-scale="${mScale.toFixed(2)}" role="button" tabindex="0" aria-label="${esc(aria)}" transform="translate(${bx3.toFixed(1)} ${by3.toFixed(1)}) scale(${mScale.toFixed(3)})">` +
        buildLeader(mW, mH, mScale, bx3, by3, ox3, oy3) +
        `<rect x="0" y="1.1" width="${mW}" height="${mH}" rx="${(mH / 2).toFixed(1)}" fill="${shadowCol}" pointer-events="none"/>` +
        `<rect x="0" y="0" width="${mW}" height="${mH}" rx="${(mH / 2).toFixed(1)}" fill="${bg}" stroke="${border}" stroke-width="${isTop3 ? 1.25 : 0.85}"/>` +
        `<text class="no-stroke" x="${(mW / 2).toFixed(1)}" y="${(mH / 2 + 3.3).toFixed(1)}" text-anchor="middle" fill="${tc}" font-size="${mFs}" font-weight="${isTop3 ? 750 : 650}">${esc(microTxt)}</text></g>`;
    }

    const MACRO_META = {
      community: { title: '小区均价', cuts: [50, 70, 95], labels: ['<50', '50–70', '70–95', '≥95'], val: d => d.community?.price ?? null, fmt: v => `${v}元/㎡` },
      apartment: { title: '公寓均价', cuts: [55, 80, 110], labels: ['<55', '55–80', '80–110', '≥110'], val: d => d.apartment?.price ?? null, fmt: v => `${v}元/㎡` },
      village:   { title: '城中村', cuts: [40, 55, 75], labels: ['<40', '40–55', '55–75', '≥75'], val: d => d.village?.range ? Math.round((d.village.range[0] + d.village.range[1]) / 2) : null, fmt: (v, d) => d.village?.range ? `${d.village.range[0]}–${d.village.range[1]}` : '—' },
      listing:   { title: '挂牌综合', cuts: [50, 70, 95], labels: ['<50', '50–70', '70–95', '≥95'], val: d => d.listingPrice ?? null, fmt: v => `${v}元/㎡` },
      ref2022:   { title: '2022参考', cuts: [50, 70, 95], labels: ['<50', '50–70', '70–95', '≥95'], val: d => d.refs2022?.[0] ?? null, fmt: v => `${v}元/㎡` },
      density:   { title: '人口密度', cuts: DIST_DENSITY_CUTS, labels: ['<0.5万', '0.5–1.0', '1.0–1.3', '≥1.3万'], val: d => d.density ?? null, fmt: v => fmtDensity(v) },
    };

    function legendMarkup(state, evalResult, M) {
      const title = text => `<span class="nx-leg-title">${esc(text)}</span>`;
      const stop = (color, text) => `<span class="nx-leg-item"><i class="nx-leg-sw" style="background:${color}"></i>${esc(text)}</span>`;
      if (state.macroOpen) {
        const m = MACRO_META[state.macroMetric] || MACRO_META.community;
        const pal = state.macroMetric === 'density' ? M.densityColors : [M.unitColors[0], M.unitColors[1], M.unitColors[3], M.unitColors[4]];
        return title(`${m.title}：`) + m.labels.map((l, i) => stop(pal[i], l)).join('');
      }
      const isRadial = Boolean(state.layers?.commute && state.layout === 'radial' && evalResult?.dest1);
      const fm = isRadial ? 'commute' : effectiveFill(state, evalResult);
      if (fm === 'score') {
        return title('推荐分：') + stop(M.scoreColors[0], '<60') + stop(M.scoreColors[1], '60–71') + stop(M.scoreColors[2], '72–81') + stop(M.scoreColors[3], '≥82');
      }
      if (fm === 'commute') {
        return title(state.peak ? '早高峰：' : '平时通勤：') + stop(M.commuteColors[0], '<25分') + stop(M.commuteColors[1], '25–39') + stop(M.commuteColors[2], '40–59') + stop(M.commuteColors[3], '≥60');
      }
      if (fm === 'livable') {
        const pal = M.livableColors || M.scoreColors;
        return title('品质(宜居+便利)：') + stop(pal[0], '<60') + stop(pal[1], '60–69') + stop(pal[2], '70–79') + stop(pal[3], '≥80');
      }
      if (fm === 'environment') {
        const pal = M.envColors || M.scoreColors;
        return title('宜居(噪/污/密/绿)：') + stop(pal[0], '<58') + stop(pal[1], '58–69') + stop(pal[2], '70–81') + stop(pal[3], '≥82');
      }
      if (fm === 'convenience') {
        const pal = M.convColors || M.commuteColors;
        return title('便利(轨交/商圈)：') + stop(pal[0], '<55') + stop(pal[1], '55–69') + stop(pal[2], '70–81') + stop(pal[3], '≥82');
      }
      if (fm === 'rent') {
        const C = UNIT_CUTS;
        const estSw = `<span class="nx-leg-item nx-leg-est" title="该片区只有区级小区均价，精度低于街道参考价"><i class="nx-leg-sw is-est"></i>斜纹=区均估算</span>`;
        if (state.sqm > 0) {
          const sq = state.sqm;
          const r = v => fmtShortMoney(Math.round(v * sq / 50) * 50);
          return title('估月租：') +
            stop(M.unitColors[0], `<${r(C[0])}`) +
            stop(M.unitColors[1], `${r(C[0])}+`) +
            stop(M.unitColors[2], `${r(C[1])}+`) +
            stop(M.unitColors[3], `${r(C[2])}+`) +
            stop(M.unitColors[4], `≥${r(C[3])}`) + estSw;
        }
        return title('单价：') + stop(M.unitColors[0], `<${C[0]}/㎡`) + stop(M.unitColors[1], `${C[0]}+`) + stop(M.unitColors[2], `${C[1]}+`) + stop(M.unitColors[3], `${C[2]}+`) + stop(M.unitColors[4], `≥${C[3]}`) + estSw;
      }
      if (fm === 'trend') {
        const tags = state.trendKind === 'mom' ? ['<-3%', '-3~0', '平', '+0.5~3', '≥+3%'] : ['<-8%', '-8~-1', '平', '+1~8', '≥+8%'];
        return title(state.trendKind === 'mom' ? '月涨跌：' : '年涨跌：') + tags.map((t, i) => stop(M.trendColors[i], t)).join('');
      }
      if (fm === 'premium') {
        return title('性价比：') + stop(M.radarColors.opportunity, '可捡漏') + stop(M.radarColors.premium, '偏贵溢价') + stop(M.radarColors.mixed, '分化');
      }
      if (fm === 'density') {
        return title('人口密度：') + stop(M.densityColors[0], '<0.8万') + stop(M.densityColors[1], '0.8–1.5') + stop(M.densityColors[2], '1.5–2.2') + stop(M.densityColors[3], '≥2.2万/km²');
      }
      if (fm === 'affordable') {
        return title('保租房：') + stop(M.affColors.active, '申请中') + stop(M.affColors.recent, '往期') + stop(M.affColors.upcoming, '在建');
      }
      return '';
    }

    function renderMacro(state, M) {
      lastGeoEval = null; lastGeoKey = ''; lastRimWorldBox = null; lastRimK = 0;
      const view = camera.viewport(), { w, h, k, tx, ty, pt } = view;
      const pad = overscanFor(w, h);
      const m = MACRO_META[state.macroMetric] || MACRO_META.community;
      const pal = state.macroMetric === 'density' ? M.densityColors : [M.unitColors[0], M.unitColors[1], M.unitColors[3], M.unitColors[4]];
      applySvgFrame(w, h, pad);
      const parts = [
        `<rect${pad > 0 ? ` x="${-pad}" y="${-pad}"` : ''} width="100%" height="100%" fill="${M.bg}" pointer-events="none"/>`,
        `<defs><pattern id="nx-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="scale(${1 / k})"><rect width="7" height="7" fill="${M.hatchBg}"/><path d="M-1 1L1 -1M0 7L7 0M6 8L8 6" stroke="${M.hatchLine}" stroke-width=".9"/></pattern></defs>`,
        `<g class="v3-geo" data-zoom-tier="${tierForZoom(k)}" data-base-k="${k}" data-base-tx="${tx}" data-base-ty="${ty}" transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${k})">`,
      ];
      for (const d of atlas.districts) {
        const val = m.val(d);
        const fill = pickColor(val, m.cuts, pal) || 'url(#nx-hatch)';
        const active = state.selectedDistrict === d.n;
        const labelVal = val != null ? m.fmt(val, d) : '缺同口径';
        parts.push(`<path class="plate-shape" data-district="${esc(d.n)}" role="button" tabindex="0" aria-label="${esc(d.n + ' · ' + labelVal)}" d="${d.p}" fill="${fill}" stroke="${active ? M.selectedStroke : M.plateStroke}" stroke-width="${active ? 2.4 : 1}" vector-effect="non-scaling-stroke"/>`);
      }
      parts.push('</g><g class="v3-overlay">');
      for (const d of atlas.districts) {
        const [x, y] = pt(d.a);
        if (x < 10 || x > w - 10 || y < 10 || y > h - 10) continue;
        const val = m.val(d);
        const nameTxt = d.n.replace(/新区$|区$/, '');
        const txt = val != null ? m.fmt(val, d) : '—';
        const bw = Math.ceil(Math.max(textWidth(nameTxt, 12), textWidth(txt, 10.5)) + 16);
        const bh = 31;
        parts.push(
          `<g class="nx-macro-badge" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" pointer-events="none">` +
          `<rect x="${(-bw / 2).toFixed(1)}" y="${(-bh / 2 + 1.4).toFixed(1)}" width="${bw}" height="${bh}" rx="8.5" fill="rgba(47,38,27,0.16)"/>` +
          `<rect x="${(-bw / 2).toFixed(1)}" y="${(-bh / 2).toFixed(1)}" width="${bw}" height="${bh}" rx="8.5" fill="rgba(255,255,252,0.94)" stroke="rgba(54,44,31,0.28)" stroke-width="0.9"/>` +
          `<text class="no-stroke" x="0" y="-1.8" text-anchor="middle" fill="${M.pillText}" font-size="12" font-weight="700">${esc(nameTxt)}</text>` +
          `<text class="no-stroke" x="0" y="11.2" text-anchor="middle" fill="#4f4232" font-size="10.5" font-weight="650">${esc(txt)}</text>` +
          `</g>`
        );
      }
      parts.push('</g>');
      svg.innerHTML = parts.join('');
      cachedGeoEl = typeof svg.querySelector === 'function' ? svg.querySelector('.v3-geo') : null;
      cachedOvEl = typeof svg.querySelector === 'function' ? svg.querySelector('.v3-overlay') : null;
      gpuBase = { k, tx, ty, w, h, pad };
    }

    function renderRadial(state, evalResult, M, leftInset = 0) {
      lastGeoEval = null; lastGeoKey = ''; lastRimWorldBox = null; lastRimK = 0;
      cachedGeoEl = null; cachedOvEl = null; gpuBase = null;
      const dest = evalResult.dest1;
      const rectHost = hasRealStage ? svg.parentElement : svg;
      const rect = rectHost.getBoundingClientRect();
      const w = rect.width || 1100, h = rect.height || 700;
      const isCompact = w < 900;
      const usableLeft = isCompact ? 0 : leftInset;
      const cx = usableLeft + (w - usableLeft) / 2;
      const cy = h / 2 - (isCompact ? 10 : 12);
      const maxR = Math.min((w - usableLeft) - (isCompact ? 36 : 80), h - (isCompact ? 190 : 140)) * 0.43;
      applySvgFrame(w, h, 0);
      const parts = [`<rect width="100%" height="100%" fill="${M.bg}" pointer-events="none"/>`];
      const limit = state.limit;

      const occupied = [[cx - 34, cy - 22, cx + 34, cy + 36]];
      for (let m = 10; m <= limit; m += 10) {
        const r = (m / limit) * maxR;
        const fillRing = m === limit ? M.districtFill : 'none';
        parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${fillRing}" fill-opacity="${m === limit ? '0.42' : '0'}" stroke="${M.radialRing}" stroke-width="1.2" stroke-dasharray="4 4"/>`);
        const lx = cx - 6, ly = cy - r - 4;
        occupied.push([lx - 28, ly - 11, lx + 4, ly + 3]);
        parts.push(`<text class="no-stroke" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="end" fill="${M.radialText}" font-size="11" font-weight="650">${m}分</text>`);
      }
      for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        parts.push(`<line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(cx + Math.cos(a) * maxR).toFixed(1)}" y2="${(cy + Math.sin(a) * maxR).toFixed(1)}" stroke="${M.radialAxis}" stroke-width="1"/>`);
      }

      const toXY = (coord, min) => {
        const dx = (coord[0] - dest.coord[0]) * Math.cos(dest.coord[1] * RAD);
        const dy = dest.coord[1] - coord[1];
        const ang = Math.atan2(dy, dx);
        const r = Math.min(1, min / limit) * maxR;
        return [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
      };

      const canLabel = (x, y, bw, bh) => {
        if (x < usableLeft + 10 || x + bw > w - 10 || y < 12 || y + bh > h - 82) return false;
        if (occupied.some(b => x < b[2] + 4 && x + bw > b[0] - 4 && y < b[3] + 3 && y + bh > b[1] - 3)) return false;
        occupied.push([x, y, x + bw, y + bh]);
        return true;
      };

      const reachable = evalResult.plateRows.filter(r => r.route && r.route.minutes <= limit)
        .sort((a, b) =>
          Number(b.plate.id === state.selectedPlateId) - Number(a.plate.id === state.selectedPlateId) ||
          Number(!!b.mastery?.saved) - Number(!!a.mastery?.saved) ||
          Number(b.eligible) - Number(a.eligible) ||
          (b.fit?.total ?? 0) - (a.fit?.total ?? 0)
        );

      const pts = reachable.map(row => ({ row, xy: toXY(row.plate.coord, row.route.minutes) }));
      const dotsSvg = [];
      const labelsSvg = [];

      for (const { row, xy: [px, py] } of pts) {
        const active = row.plate.id === state.selectedPlateId;
        const saved = row.mastery?.saved;
        const dotFill = !row.eligible ? M.hatchLine : (pickColor(row.route.minutes, COMMUTE_CUTS, M.commuteColors) || M.destColor);
        const aria = `${row.plate.name}片区 · ${row.route.minutes}分钟 · ${row.fit.total}分`;
        dotsSvg.push(`<g data-plate="${esc(row.plate.id)}" role="button" tabindex="0" aria-label="${esc(aria)}" transform="translate(${px.toFixed(1)} ${py.toFixed(1)})">` +
          `${active || saved ? `<circle r="${active ? 10 : 8}" fill="none" stroke="${active ? M.selectedStroke : M.destColor}" stroke-width="1.8"/>` : ''}` +
          `<circle r="${active ? 6 : 4.6}" fill="${dotFill}" stroke="${active ? '#ffffff' : '#463726'}" stroke-width="1.4"/></g>`);
        if (active || saved || row.eligible) {
          const metric = state.sqm > 0 && row.estMonthly ? `约${fmtShortMoney(row.estMonthly)}` : `${row.route.minutes}分`;
          const shortN = String(row.plate.name || '').split('·')[0];
          const text = `${shortN} ${metric}`;
          const bw = textWidth(text, 10.5) + 12;
          const tries = [[px + 8, py - 9], [px - bw - 8, py - 9], [px - bw / 2, py - 24], [px - bw / 2, py + 8]];
          const hit = tries.find(([lx, ly]) => canLabel(lx, ly, bw, 18));
          if (hit) {
            const [lx, ly] = hit;
            labelsSvg.push(`<g data-plate="${esc(row.plate.id)}" aria-hidden="true">` +
              `<rect x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" width="${bw.toFixed(0)}" height="18" rx="9" fill="${active ? M.activePillBg : M.pillBg}" stroke="${active ? M.activePillBorder : M.pillBorder}" stroke-width="0.9"/>` +
              `<text class="no-stroke" x="${(lx + 6).toFixed(1)}" y="${(ly + 12.5).toFixed(1)}" fill="${active ? M.activePillText : M.pillText}" font-size="10.5" font-weight="650">${esc(text)}</text></g>`);
          }
        }
      }
      parts.push(...dotsSvg, ...labelsSvg);

      const dLabel = String(dest.name || '').replace(/板块$/, '');
      const dw = Math.ceil(textWidth(dLabel, 12) + 22);
      parts.push(`<g transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)})"><circle r="13" fill="${M.destColor}" fill-opacity="0.24"/><circle r="6.5" fill="${M.destColor}" stroke="#ffffff" stroke-width="2"/><rect x="${(-dw / 2).toFixed(1)}" y="11" width="${dw}" height="22" rx="11" fill="${M.destColor}" stroke="#ffffff" stroke-width="1.3"/><text class="no-stroke" x="0" y="25.5" text-anchor="middle" fill="${M.destInk}" font-size="11.5" font-weight="800">${esc(dLabel)}</text></g>`);
      svg.innerHTML = parts.join('');
    }

    function renderGeo(state, evalResult, M, leftInset = 0, selectedStation = '', topInset = 0, bottomInset = 0, liveTiles = false) {
      const view = camera.viewport(), { w, h, k, tx, ty, pt } = view;
      const isCompact = w < 900;
      const camZoom = camera.snapshot().zoom || 1;
      const pad = overscanFor(w, h);
      applySvgFrame(w, h, pad);
      const fmt = n => Number(n).toFixed(2);
      const inView = ([x0, y0, x1, y1]) => x1 * k + tx > -20 && x0 * k + tx < w + 20 && y1 * k + ty > -20 && y0 * k + ty < h + 20;

      const activeAff = state.selectedAffId ? evalResult.affRowById?.get(state.selectedAffId) : null;
      const focusedPlateId = state.selectedPlateId || (activeAff ? activeAff.project.plateId : '');
      const focusedRow = focusedPlateId ? evalResult.plateRowById.get(focusedPlateId) : null;
      const aura = state.selectedLandmarkId ? engine.landmarkAura(state.selectedLandmarkId) : null;
      const L = state.layers || {};
      const mf = state.mapFilter || { hub: true, mall: true, transit: true, terrain: true, neutralEvents: true, majorAlerts: true, micro: true };
      const effFill = effectiveFill(state, evalResult);
      const metroAlpha = L.commute ? 1 : (k >= 2.2 ? 0.8 : 0.45);
      const showPremiumOverlays = state.housingTrack !== 'affordable' && (L.premium || effFill === 'premium');
      // 沿地铁线探索：聚焦线路时，非沿线片区淡出，线路本身用官方线路色加粗描出
      const lineFocus = state.housingTrack !== 'affordable' ? (state.lineFocus || '') : '';
      const lineSet = lineFocus ? new Set(state.lineFocusPlates?.length ? state.lineFocusPlates : atlas.plates.filter(p => (p.lines || []).includes(lineFocus)).map(p => p.id)) : null;

      // 噪声带严格尊重图层开关：仅当用户主动打开「高架噪声带」或点击单条噪声芯片查看详情时渲染，选中片区绝不偷偷开关
      let activeNoiseList = [];
      if (L.noiseCorridors) {
        activeNoiseList = atlas.noiseCorridors || [];
      } else if (state.selectedNoiseId) {
        const hit = engine.noiseById?.get(state.selectedNoiseId);
        if (hit) activeNoiseList = [hit];
      }
      const activeNoiseKey = activeNoiseList.map(c => c.id).join(',');

      // 方案 A 语义缩放分阶（按分辨率无关的 camZoom 切换，桌面端与手机端体验完全一致）：
      // 远景海拉鲁满铺(0) -> 中景过渡退色(1, >=2.0x) -> 近景中心清透+彩铅水彩内晕疆界(2, >=3.2x)
      const zoomRimTier = camZoom >= 3.2 ? 2 : (camZoom >= 2.0 ? 1 : 0);
      const tilesActive = Boolean(liveTiles) && zoomRimTier > 0;
      syncTileLayer(view, zoomRimTier, Boolean(liveTiles));

      // 静动分层：平移缩放停稳若底图数据/选中态/语义缩放分阶未变且近景水彩内晕仍完整覆盖视口，直接复用常驻 .v3-geo 矢量底图，只刷新轻量标牌层
      const geoKey = [
        M.bg, effFill, state.housingTrack, state.affFilter, state.trendKind,
        state.sqm, state.budget, state.profile, focusedPlateId, state.selectedLandmarkId,
        mf.terrain !== false, L.commute, showPremiumOverlays, metroAlpha, (state.usedHubs || []).join(','),
        activeNoiseKey, state.selectedNoiseId || '', lineFocus, zoomRimTier, isCompact ? 'm' : 'd', tilesActive ? 't' : '', pad,
      ].join('|');
      const existingGeo = cachedGeoEl || (typeof svg.querySelector === 'function' ? svg.querySelector('.v3-geo') : null);
      const existingOv = cachedOvEl || (typeof svg.querySelector === 'function' ? svg.querySelector('.v3-overlay') : null);
      const curWx0 = (-pad - tx) / k, curWy0 = (-pad - ty) / k;
      const curWx1 = (w + pad - tx) / k, curWy1 = (h + pad - ty) / k;
      const rimCoversView = zoomRimTier === 0 || Boolean(
        lastRimWorldBox &&
        curWx0 >= lastRimWorldBox[0] && curWy0 >= lastRimWorldBox[1] &&
        curWx1 <= lastRimWorldBox[2] && curWy1 <= lastRimWorldBox[3]
      );
      const rimScaleOk = zoomRimTier === 0 || (lastRimK > 0 && Math.abs(Math.log(k / lastRimK)) <= 0.35);
      const reuseGeo = Boolean(existingGeo && existingOv && lastGeoEval === evalResult && lastGeoKey === geoKey && rimCoversView && rimScaleOk);

      let geoPrefixParts = null;
      if (!reuseGeo) {
        const clipPathById = new Map((atlas.streetClips || []).map(c => [c.id, c.p]));
        const clipsMarkup = (atlas.streetClips || []).map(c => `<clipPath id="${esc(c.id)}"><path d="${c.p}"/></clipPath>`).join('');
        // 视口裁剪近景内晕：仅对当前视野+大缓冲框内的片区生成 <clipPath> 与彩铅水彩内晕（近景节点数直降 75%~90%，彻底消除 117 路全图裁剪栅格化）
        let rimBox = null;
        let rimPlateIds = null;
        if (zoomRimTier > 0) {
          const rimPadX = pad + 140;
          const rimPadY = pad + 140;
          rimBox = [(-rimPadX - tx) / k, (-rimPadY - ty) / k, (w + rimPadX - tx) / k, (h + rimPadY - ty) / k];
          rimPlateIds = new Set();
          for (const p of atlas.plates) {
            if (p.id === focusedPlateId) { rimPlateIds.add(p.id); continue; }
            const b = p.bounds;
            if (b && b[2] >= rimBox[0] && b[0] <= rimBox[2] && b[3] >= rimBox[1] && b[1] <= rimBox[3]) rimPlateIds.add(p.id);
          }
        }
        const plateClipsMarkup = rimPlateIds
          ? atlas.plates.filter(p => rimPlateIds.has(p.id)).map(p => `<clipPath id="pc-${esc(p.id)}"><path d="${p.p}"/></clipPath>`).join('')
          : '';
        const bgOpAttr = tilesActive ? ' fill-opacity="0"' : '';
        const distOpAttr = tilesActive ? ` fill-opacity="${zoomRimTier === 2 ? '0.06' : '0.32'}"` : '';
        const bgPosAttr = pad > 0 ? ` x="${-pad}" y="${-pad}"` : '';
        const parts = [
          `<rect${bgPosAttr} width="100%" height="100%" fill="${M.bg}"${bgOpAttr} pointer-events="none"/>`,
          `<defs>` +
            `<marker id="nx-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1 1.5L8.5 5L1 8.5Z" fill="#a66b08"/></marker>` +
            `<pattern id="nx-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="scale(0.5)"><rect width="7" height="7" fill="${M.hatchBg}"/><path d="M-1 1L1 -1M0 7L7 0M6 8L8 6" stroke="${M.hatchLine}" stroke-width=".9"/></pattern>` +
            `<pattern id="nx-est" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45) scale(${(0.9 / k).toFixed(4)})"><rect width="1.6" height="5" fill="${M.estHatch}"/></pattern>` +
            `<pattern id="nx-mtn" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="scale(${(1 / k).toFixed(4)})"><circle cx="1.5" cy="1.5" r="0.85" fill="${M.mountainHatch}"/><circle cx="4.5" cy="4.5" r="0.85" fill="${M.mountainHatch}"/></pattern>` +
            clipsMarkup + plateClipsMarkup +
          `</defs>`,
          `<g class="v3-geo" data-zoom-tier="${tierForZoom(k)}" data-rim-tier="${zoomRimTier}" data-live-tiles="${tilesActive ? '1' : '0'}" data-base-k="${k}" data-base-tx="${tx}" data-base-ty="${ty}" transform="matrix(${k.toFixed(5)} 0 0 ${k.toFixed(5)} ${fmt(tx)} ${fmt(ty)})">`,
        ];
        lastRimWorldBox = rimBox;
        lastRimK = zoomRimTier > 0 ? k : 0;
        lastPatternK = k;

        for (const d of atlas.districts) {
          parts.push(`<path d="${d.p}" fill="${M.districtFill}"${distOpAttr} stroke="${M.districtStroke}" stroke-width="0.9" vector-effect="non-scaling-stroke" pointer-events="none"/>`);
        }

        const byClip = new Map(), unclipped = [];
        for (const row of evalResult.plateRows) {
          if (row.plate.id === focusedPlateId) continue;
          if (row.plate.clipId) {
            if (!byClip.has(row.plate.clipId)) byClip.set(row.plate.clipId, []);
            byClip.get(row.plate.clipId).push(row);
          } else unclipped.push(row);
        }

        const showEst = effFill === 'rent' || effFill === 'score';
        const lineAccent = lineFocus ? (METRO_COLORS[lineFocus] || METRO_COLORS[String(lineFocus).replace(/支$/, '')] || '#2c7ea8') : '';
        const traceParts = [];
        const linePlateOutlines = [];
        const drawPlatePath = row => {
          const pl = row.plate;
          const inAuraWalk = aura?.walk15.has(pl.id);
          const inAura30 = aura?.rail30.has(pl.id);
          const offLine = Boolean(lineSet) && !lineSet.has(pl.id);
          const onLine = Boolean(lineSet) && lineSet.has(pl.id);
          const dimmed = Boolean(focusedPlateId) || (aura && !inAura30 && !inAuraWalk) || offLine;
          // 沿线探索模式：非沿线片区退为低饱和冷暖中性羊皮纸，使沿线片区以高饱和原色 + 线路主题色醒目浮现
          const rawFill = plateFill(row, state, M, evalResult) || 'url(#nx-hatch)';
          const fill = offLine ? '#e2d8c0' : rawFill;
          const isColorFill = typeof fill === 'string' && fill.startsWith('#');
          const strokeCol = offLine ? '#b5a78c' : (inAuraWalk ? M.destColor : inAura30 ? M.selectedStroke : M.plateStroke);
          const strokeW = offLine ? 0.72 : (inAuraWalk ? 2.2 : inAura30 ? 1.5 : (zoomRimTier === 2 ? 1.15 : ((pl.clipId || pl.subdivided) ? 0.78 : 0.92)));
          const fillOp = zoomRimTier === 2
            ? (offLine ? '0.04' : onLine ? '0.26' : dimmed ? '0.09' : '0.16')
            : zoomRimTier === 1
              ? (offLine ? '0.12' : onLine ? '0.68' : dimmed ? '0.26' : '0.52')
              : (offLine ? '0.32' : onLine ? '1' : dimmed ? '0.46' : '0.96');
          // 近景改用柔和实线边界（取代 117 个放大多边形的 stroke-dasharray，消除 Skia 数万段虚线切分引起的 40ms+ GPU 阻塞）
          const borderOpAttr = offLine
            ? ' stroke-opacity="0.46"'
            : ((zoomRimTier > 0 && !inAuraWalk && !inAura30)
              ? ` stroke-opacity="${zoomRimTier === 2 ? '0.50' : '0.64'}"`
              : '');
          let rimHtml = '';
          if (!offLine && rimPlateIds && isColorFill && row.eligible && rimPlateIds.has(pl.id)) {
            const outerOp = zoomRimTier === 2
              ? (onLine ? '0.36' : dimmed ? '0.15' : '0.28')
              : (onLine ? '0.44' : dimmed ? '0.22' : '0.36');
            const innerOp = zoomRimTier === 2
              ? (onLine ? '0.72' : dimmed ? '0.32' : '0.60')
              : '';
            const outerW = (isCompact ? 18 : 24) / k;
            const innerW = (isCompact ? 6 : 7.5) / k;
            const midW = (isCompact ? 11 : 14) / k;
            const rimStrokes = zoomRimTier === 2
              ? `<path d="${pl.p}" fill="none" stroke="${fill}" stroke-opacity="${outerOp}" stroke-width="${outerW.toFixed(3)}" stroke-linejoin="bevel"/>` +
                `<path d="${pl.p}" fill="none" stroke="${fill}" stroke-opacity="${innerOp}" stroke-width="${innerW.toFixed(3)}" stroke-linejoin="bevel"/>`
              : `<path d="${pl.p}" fill="none" stroke="${fill}" stroke-opacity="${outerOp}" stroke-width="${midW.toFixed(3)}" stroke-linejoin="bevel"/>`;
            rimHtml = `<g class="plate-rim" clip-path="url(#pc-${esc(pl.id)})" pointer-events="none">${rimStrokes}</g>`;
          }
          if (onLine && lineAccent) {
            linePlateOutlines.push(
              `<path class="line-focus-plate" d="${pl.p}" fill="none" stroke="#fffdf6" stroke-opacity="0.88" stroke-width="4.2" stroke-linejoin="round" vector-effect="non-scaling-stroke" pointer-events="none"/>` +
              `<path class="line-focus-plate-stroke" d="${pl.p}" fill="none" stroke="${lineAccent}" stroke-opacity="0.92" stroke-width="2.1" stroke-linejoin="round" vector-effect="non-scaling-stroke" pointer-events="none"/>`
            );
          }
          const est = !offLine && showEst && row.eligible && priceGrade(pl) === 'district' && (!rimPlateIds || rimPlateIds.has(pl.id))
            ? `<path d="${pl.p}" fill="url(#nx-est)" fill-rule="evenodd" stroke="none" pointer-events="none" opacity="${zoomRimTier === 2 ? '0.45' : '1'}"/>`
            : '';
          // 探索印记：点开过=墨色虚线足迹 · 收藏=金色描边 · 实地看过房=森绿双线（像在纸地图上做的记号）
          let trace = '';
          if (state.housingTrack !== 'affordable') {
            if (row.mastery?.visited) {
              trace = `<path class="trace-visited" d="${pl.p}" fill="none" stroke="#1d7a46" stroke-width="2.6" stroke-linejoin="round" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
            } else if (row.mastery?.saved) {
              trace = `<path class="trace-saved" d="${pl.p}" fill="none" stroke="#d99a1e" stroke-width="2.4" stroke-linejoin="round" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
            } else if (state.seen?.has?.(pl.id)) {
              trace = `<path class="trace-seen" d="${pl.p}" fill="none" stroke="#2b2118" stroke-opacity="0.62" stroke-width="1.5" stroke-dasharray="1.2 2.6" stroke-linecap="round" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
            }
          }
          if (trace) traceParts.push(pl.clipId ? `<g clip-path="url(#${esc(pl.clipId)})">${trace}</g>` : trace);
          return `<path class="plate-shape" data-plate="${esc(pl.id)}" role="button" tabindex="0" aria-label="${esc(pl.district + '·' + pl.name)}" d="${pl.p}" fill="${fill}" fill-opacity="${fillOp}" fill-rule="evenodd" stroke="${strokeCol}" stroke-width="${strokeW}"${borderOpAttr} vector-effect="non-scaling-stroke"/>` + rimHtml + est;
        };

        for (const row of unclipped) parts.push(drawPlatePath(row));
        for (const [clipId, rows] of byClip) {
          parts.push(`<g clip-path="url(#${esc(clipId)})">${rows.map(drawPlatePath).join('')}</g>`);
          const parentD = clipPathById.get(clipId);
          if (parentD) parts.push(`<path d="${parentD}" fill="none" stroke="${M.clipOuterStroke}" stroke-width="1" vector-effect="non-scaling-stroke" pointer-events="none"/>`);
        }

        // 样式 D 近景开启真实街景底图时隐藏示意山体/水库椭圆，避免与真实地形水系重影
        if (mf.terrain !== false && !(tilesActive && zoomRimTier === 2)) {
          for (const m of atlas.terrain.mountains) {
            parts.push(`<path class="terrain-mtn" d="${m.p}" fill="url(#nx-mtn)" stroke="${M.mountainStroke}" stroke-width="0.9" stroke-dasharray="3 2.4" vector-effect="non-scaling-stroke" pointer-events="none"/>`);
          }
          for (const wt of atlas.terrain.water) {
            parts.push(`<path class="terrain-water" d="${wt.p}" fill="${M.waterFill}" fill-opacity="0.94" stroke="${M.waterStroke}" stroke-width="0.85" vector-effect="non-scaling-stroke" pointer-events="none"/>`);
          }
          if (atlas.terrain.airport) {
            parts.push(`<path d="${atlas.terrain.airport.p}" fill="${M.airportFill}" fill-opacity="0.82" stroke="${M.airportStroke}" stroke-dasharray="3 2" stroke-width="0.9" vector-effect="non-scaling-stroke" pointer-events="none"/>`);
          }
        }
        if (traceParts.length) parts.push(`<g class="plate-traces">${traceParts.join('')}</g>`);
        if (linePlateOutlines.length) parts.push(`<g class="line-focus-plates" pointer-events="none">${linePlateOutlines.join('')}</g>`);

        parts.push(`<g class="metro-skeleton" fill="none" stroke="${M.metroStroke}" opacity="${metroAlpha}" stroke-width="${L.commute ? 1.15 : 0.85}" stroke-linecap="round" stroke-linejoin="round" pointer-events="none">`);
        for (const line of atlas.metroLines) parts.push(`<path d="${line.p}" vector-effect="non-scaling-stroke"/>`);
        parts.push('</g>');

        if (lineFocus) {
          const fl = atlas.metroLines.find(l => l.id === lineFocus);
          const lcol = METRO_COLORS[lineFocus] || METRO_COLORS[String(lineFocus).replace(/支$/, '')] || '#2c7ea8';
          if (fl) {
            parts.push(`<g class="line-focus" fill="none" stroke-linecap="round" stroke-linejoin="round" pointer-events="none">` +
              `<path d="${fl.p}" stroke="#fffdf6" stroke-width="7.5" vector-effect="non-scaling-stroke"/>` +
              `<path d="${fl.p}" stroke="${lcol}" stroke-width="4" vector-effect="non-scaling-stroke"/></g>`);
          }
        }

        // 纯矢量双层选中轮廓（彻底淘汰全屏 CPU 滤镜 feMorphology，近景同步保留方案 A 清透中心与彩铅内晕）
        if (focusedRow) {
          const fpl = focusedRow.plate;
          const fFill = plateFill(focusedRow, state, M, evalResult) || M.districtFill;
          const fIsColor = typeof fFill === 'string' && fFill.startsWith('#');
          const fFillOp = zoomRimTier === 2 ? '0.20' : zoomRimTier === 1 ? '0.56' : '1';
          let fRim = '';
          if (rimPlateIds && fIsColor && rimPlateIds.has(fpl.id)) {
            const fOuterW = (isCompact ? 18 : 24) / k;
            const fInnerW = (isCompact ? 6.5 : 8) / k;
            const fMidW = (isCompact ? 11 : 14) / k;
            const fRimStrokes = zoomRimTier === 2
              ? `<path d="${fpl.p}" fill="none" stroke="${fFill}" stroke-opacity="0.30" stroke-width="${fOuterW.toFixed(3)}" stroke-linejoin="bevel"/>` +
                `<path d="${fpl.p}" fill="none" stroke="${fFill}" stroke-opacity="0.64" stroke-width="${fInnerW.toFixed(3)}" stroke-linejoin="bevel"/>`
              : `<path d="${fpl.p}" fill="none" stroke="${fFill}" stroke-opacity="0.38" stroke-width="${fMidW.toFixed(3)}" stroke-linejoin="bevel"/>`;
            fRim = `<g class="plate-rim" clip-path="url(#pc-${esc(fpl.id)})" pointer-events="none">${fRimStrokes}</g>`;
          }
          const inner =
            `<path d="${fpl.p}" fill="none" fill-rule="evenodd" stroke="${M.selectedGlow}" stroke-opacity="0.48" stroke-width="6.4" stroke-linejoin="round" vector-effect="non-scaling-stroke" pointer-events="none"/>` +
            `<path class="plate-shape plate-selected" data-plate="${esc(fpl.id)}" role="button" tabindex="0" aria-label="${esc(fpl.name)}" d="${fpl.p}" fill="${fFill}" fill-opacity="${fFillOp}" fill-rule="evenodd" stroke="${M.selectedStroke}" stroke-width="2.1" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` +
            fRim +
            (zoomRimTier === 0 ? `<path d="${fpl.p}" fill="${M.selectedTint}" fill-rule="evenodd" stroke="none" pointer-events="none"/>` : '');
          parts.push(`<g id="nx-sel-glow" class="plate-selected-wrap">${fpl.clipId ? `<g clip-path="url(#${esc(fpl.clipId)})">${inner}</g>` : inner}</g>`);
        }

        if (aura) {
          const [lx, ly] = project(aura.landmark.coord);
          parts.push(`<circle class="landmark-aura-ring" cx="${fmt(lx)}" cy="${fmt(ly)}" r="${fmt(walkRadiusMapUnits)}" fill="${M.selectedTint}" stroke="${M.selectedStroke}" stroke-width="1.8" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" pointer-events="none"/>`);
        } else if (showPremiumOverlays && evalResult.dest1 && engine.hubNodes?.length) {
          const usedSet = new Set(state.usedHubs || []);
          for (const hub of engine.hubNodes) {
            const [hx, hy] = project(hub.coord);
            const isOwn = hub.name === evalResult.dest1.name || hub.name === evalResult.dest2?.name;
            const isUsed = usedSet.has(hub.name);
            const stroke = isOwn ? M.destColor : isUsed ? M.walkColor : M.radarColors.premium;
            parts.push(`<circle cx="${fmt(hx)}" cy="${fmt(hy)}" r="${fmt(walkRadiusMapUnits)}" fill="none" stroke="${stroke}" stroke-width="${isOwn ? 1.8 : 1.2}" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" pointer-events="none"/>`);
          }
        }

        // 深圳高架快速路与地铁高架噪声带（仅当手动开图层或选中片区周边时显示，退出片区立即自动清空）
        if (activeNoiseList.length) {
          parts.push('<g class="noise-corridors" fill="none" stroke-linecap="round" stroke-linejoin="round">');
          for (const nc of activeNoiseList) {
            const isRail = nc.kind === 'elevated_rail';
            const isSel = state.selectedNoiseId === nc.id;
            const col = isRail ? '#6b3ce0' : '#d64527';
            const haloW = isSel ? 10 : 6.8;
            const coreW = isSel ? 2.8 : 2.0;
            const dash = isRail ? '4 3' : '7 4';
            parts.push(`<g class="noise-corridor${isSel ? ' is-sel' : ''}" data-noise="${esc(nc.id)}" role="button" tabindex="0" aria-label="${esc(nc.name)}">` +
              `<path d="${nc.p}" stroke="${col}" stroke-opacity="${isSel ? '0.38' : '0.20'}" stroke-width="${haloW}" vector-effect="non-scaling-stroke"/>` +
              `<path d="${nc.p}" stroke="${col}" stroke-opacity="${isSel ? '0.98' : '0.84'}" stroke-width="${coreW}" stroke-dasharray="${dash}" vector-effect="non-scaling-stroke"/></g>`);
          }
          parts.push('</g>');
        }

        parts.push('</g><g class="v3-overlay">');
        geoPrefixParts = parts;
      }

      const ovParts = [];
      const parts = ovParts;

      // 办公外迁走廊弧线（开启溢价图层且未关闭外迁走廊时展示）
      if (showPremiumOverlays && mf.neutralEvents !== false && atlas.migrations?.length) {
        for (const mig of atlas.migrations) {
          const [x1, y1] = pt(mig.fromXy), [x2, y2] = pt(mig.toXy);
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - 20;
          parts.push(`<path class="migration-arc" d="M${fmt(x1)},${fmt(y1)} Q${fmt(mx)},${fmt(my)} ${fmt(x2)},${fmt(y2)}" fill="none" stroke="#7f4e00" stroke-width="1.6" stroke-dasharray="5 3" opacity="0.86" marker-end="url(#nx-arrow)" pointer-events="none"/>`);
          if (k >= 1.75) {
            parts.push(`<text x="${fmt(mx)}" y="${fmt(my + 4)}" text-anchor="middle" fill="#593802" stroke="rgba(255,253,248,0.94)" stroke-width="3.4" stroke-linejoin="round" paint-order="stroke fill" font-size="10" font-weight="700" pointer-events="none">${esc(mig.label)}</text>`);
          }
        }
      }

      const activePlace = state.selectedPlaceId ? evalResult.placeRowById.get(state.selectedPlaceId) : null;
      const activeRoute = activeAff?.route || activePlace?.route || focusedRow?.route || null;
      const originCoord = activeAff?.project.coord || activePlace?.place.coord || focusedRow?.plate.coord || null;
      if (activeRoute && originCoord && evalResult.dest1) {
        const startXY = project(originCoord);
        const destXY = project(evalResult.dest1.coord);
        if (state.mode === 'rail' && activeRoute.legs?.length) {
          const railPts = [];
          for (const leg of activeRoute.legs) {
            const stList = timing.lines[leg.line]?.stations;
            if (!stList) continue;
            const a = stList.indexOf(leg.from), b = stList.indexOf(leg.to);
            if (a < 0 || b < 0) continue;
            const seg = stList.slice(Math.min(a, b), Math.max(a, b) + 1);
            if (a > b) seg.reverse();
            for (const nm of seg) {
              const p = stationXY(nm);
              if (p && (!railPts.length || Math.hypot(p[0] - railPts.at(-1)[0], p[1] - railPts.at(-1)[1]) > 0.05)) railPts.push(p);
            }
          }
          if (railPts.length) {
            const [s1, s2] = [pt(startXY), pt(railPts[0])];
            if (Math.hypot(s1[0] - s2[0], s1[1] - s2[1]) > 3) {
              parts.push(`<line x1="${fmt(s1[0])}" y1="${fmt(s1[1])}" x2="${fmt(s2[0])}" y2="${fmt(s2[1])}" stroke="${M.routeGlow}" stroke-width="4.2" pointer-events="none"/><line x1="${fmt(s1[0])}" y1="${fmt(s1[1])}" x2="${fmt(s2[0])}" y2="${fmt(s2[1])}" stroke="${M.walkColor}" stroke-width="2" stroke-dasharray="4 4" pointer-events="none"/>`);
            }
            if (railPts.length > 1) {
              const rStr = railPts.map(p => pt(p).map(fmt).join(',')).join(' ');
              parts.push(`<polyline points="${rStr}" fill="none" stroke="${M.routeGlow}" stroke-width="5.6" stroke-linejoin="round" pointer-events="none"/><polyline points="${rStr}" fill="none" stroke="${M.routeColor}" stroke-width="2.6" stroke-linejoin="round" pointer-events="none"/>`);
            }
            const [e1, e2] = [pt(railPts.at(-1)), pt(destXY)];
            if (Math.hypot(e1[0] - e2[0], e1[1] - e2[1]) > 3) {
              parts.push(`<line x1="${fmt(e1[0])}" y1="${fmt(e1[1])}" x2="${fmt(e2[0])}" y2="${fmt(e2[1])}" stroke="${M.routeGlow}" stroke-width="4.2" pointer-events="none"/><line x1="${fmt(e1[0])}" y1="${fmt(e1[1])}" x2="${fmt(e2[0])}" y2="${fmt(e2[1])}" stroke="${M.walkColor}" stroke-width="2" stroke-dasharray="4 4" pointer-events="none"/>`);
            }
          }
        } else {
          const str = [startXY, destXY].map(p => pt(p).map(fmt).join(',')).join(' ');
          parts.push(`<polyline points="${str}" fill="none" stroke="${M.routeGlow}" stroke-width="4.6" pointer-events="none"/><polyline points="${str}" fill="none" stroke="${M.routeColor}" stroke-width="2.3" stroke-dasharray="6 4" pointer-events="none"/>`);
        }
      }

      const uiScale = labelScaleFor(k, isCompact);
      const pinScale = Math.min(1.26, 1 + (uiScale - 1) * 0.72);
      const hasMobileDrawer = Boolean(focusedPlateId || state.selectedLandmarkId || state.selectedRiskId || state.selectedFacilityId || state.selectedNoiseId || state.selectedDistrict || selectedStation);
      const mapMidX = leftInset + (w - leftInset) / 2;
      const safeTop = isCompact ? Math.max(8, topInset > 0 ? topInset : 184) : 0;
      const safeBottom = isCompact ? Math.max(8, bottomInset > 0 ? bottomInset : (hasMobileDrawer ? Math.round(h * 0.48) + 12 : 76)) : 0;
      const safeBottomY = Math.max(safeTop + 60, h - safeBottom);
      const safeBox = { w, h, safeTop, safeBottomY };
      const reserveVp = camZoom >= 1.85 && (!isCompact || !hasMobileDrawer);
      const occupied = isCompact
        ? [
            [0, 0, w, safeTop],
            ...(reserveVp ? [[Math.max(8, mapMidX - 135), safeTop, Math.min(w - 8, mapMidX + 135), safeTop + 38]] : []),
            [0, safeBottomY, w, h],
          ]
        : [
            ...(leftInset > 0 ? [[0, 0, leftInset + 12, h]] : [[0, 0, 58, 58]]),
            ...(reserveVp ? [[mapMidX - 150, 8, mapMidX + 150, 52]] : []),
            [w - 110, 0, w, 60],
            [w - 64, h - 140, w, h],
            [mapMidX - 240, h - 72, mapMidX + 240, h],
          ];
      const reserve = (x, y, bw, bh) => {
        if (x < 6 || y < 6 || x + bw > w - 6 || y + bh > h - 6) return false;
        if (occupied.some(b => x < b[2] + 3 && x + bw > b[0] - 3 && y < b[3] + 2.5 && y + bh > b[1] - 2.5)) return false;
        occupied.push([x, y, x + bw, y + bh]);
        return true;
      };
      const forceReserve = (x, y, bw, bh) => { occupied.push([x, y, x + bw, y + bh]); };

      // 1. 目的地金标（最高优先级；移动端严格避开顶浮窗与底部抽屉遮挡，杜绝腰斩）
      const destLayer = [];
      const destScreenPts = [];
      let dest1ScreenPt = null;
      for (const [isPrimary, destObj, col, ink] of [
        [true, evalResult.dest1, M.destColor, M.destInk],
        [false, evalResult.dest2, M.dest2Color, '#ffffff'],
      ]) {
        if (!destObj) continue;
        const [wx, wy] = pt(project(destObj.coord));
        if (wx < -12 || wx > w + 12 || wy < -12 || wy > h + 12) continue;
        if (isCompact && (wy < safeTop - 4 || wy > safeBottomY + 4)) continue;
        destScreenPts.push([wx, wy]);
        if (isPrimary) dest1ScreenPt = [wx, wy];
        forceReserve(wx - 16 * pinScale, wy - 16 * pinScale, 32 * pinScale, 32 * pinScale);
        const disp = String(destObj.name || '').replace(/板块$/, '');
        const txt = (isPrimary ? '★ ' : '◆ ') + disp;
        const bw = Math.ceil(textWidth(txt, 11.5) + 18), bh = 24;
        const offsets = [[-bw / 2, -bh - 12], [-bw / 2, 14], [14, -bh / 2], [-bw - 14, -bh / 2]];
        let [dx, dy] = offsets.find(([ox, oy]) => reserve(wx + ox * pinScale, wy + oy * pinScale, bw * pinScale, bh * pinScale)) || offsets[0];
        if (isCompact) {
          const boxTop = wy + dy * pinScale;
          const boxBot = boxTop + bh * pinScale;
          if (boxBot > safeBottomY - 3) {
            dy = (safeBottomY - 3 - bh * pinScale - wy) / pinScale;
          }
          if (wy + dy * pinScale < safeTop + 3) {
            dy = (safeTop + 3 - wy) / pinScale;
          }
          const boxLeft = wx + dx * pinScale;
          const boxRight = boxLeft + bw * pinScale;
          if (boxLeft < 6) dx = (6 - wx) / pinScale;
          else if (boxRight > w - 6) dx = (w - 6 - bw * pinScale - wx) / pinScale;
        }
        forceReserve(wx + dx * pinScale, wy + dy * pinScale, bw * pinScale, bh * pinScale);
        destLayer.push(`<g class="dest-beacon" transform="translate(${fmt(wx)} ${fmt(wy)}) scale(${pinScale.toFixed(3)})" pointer-events="none">` +
          `<circle r="15" fill="${col}" fill-opacity="0.24"/>` +
          `<circle r="6" fill="${col}" stroke="#ffffff" stroke-width="2"/>` +
          `<rect x="${fmt(dx)}" y="${fmt(dy + 1.6)}" width="${bw}" height="${bh}" rx="12" fill="rgba(47,38,27,0.16)" pointer-events="none"/>` +
          `<rect x="${fmt(dx)}" y="${fmt(dy)}" width="${bw}" height="${bh}" rx="12" fill="${col}" stroke="#ffffff" stroke-width="1.5"/>` +
          `<text class="no-stroke" x="${fmt(dx + bw / 2)}" y="${fmt(dy + 15.8)}" text-anchor="middle" fill="${ink}" font-size="11.5" font-weight="800">${esc(txt)}</text></g>`);
      }

      // 2. 保租房项目标（手机端自动精简为 ≤14 字，多区项目诚实标注多区分散）
      const affLayer = [];
      if (state.housingTrack === 'affordable' || L.affordable) {
        const affItems = (evalResult.affordableRows || []).filter(r => !state.affFilter || r.project.phase === state.affFilter);
        for (const r of affItems) {
          const pr = r.project;
          const [ax, ay] = pt(pr.xy);
          if (ax < 10 || ax > w - 10 || ay < 10 || ay > h - 10) continue;
          const active = state.selectedAffId === pr.id;
          let txt;
          if (isCompact) {
            if (pr.multiDistrict) {
              txt = '市级894套·多区';
            } else {
              const sName = pr.shortName.replace(/保租$|公租$|\(封顶\)|\(未来\)|\(分批\)/g, '');
              const sVal = r.estMonthly ? fmtShortMoney(r.estMonthly) : (pr.unitPrice ? `${Math.round(pr.unitPrice)}/㎡` : (pr.phase === 'upcoming' ? '在建' : pr.phase === 'active' ? '受理' : '往期'));
              txt = `${sName}·${sVal}${L.commute && r.route ? '·' + r.route.minutes + '分' : ''}`;
            }
          } else {
            if (pr.multiDistrict) {
              txt = `${pr.shortName} · 多区分散`;
            } else {
              const pVal = r.estMonthly ? fmtShortMoney(r.estMonthly) : (pr.unitPrice ? pr.unitPrice + '/㎡' : pr.phaseLabel);
              txt = `${pr.shortName} · ${pVal}${L.commute && r.route ? ' · ' + r.route.minutes + '分' : ''}`;
            }
          }
          const bw = Math.ceil(textWidth(txt, 10) + 16), bh = 21;
          const sbw = bw * pinScale, sbh = bh * pinScale;
          const offsets = [
            [0, 0], [0, -24 * pinScale], [0, 24 * pinScale], [sbw / 2 + 8, 0], [-sbw / 2 - 8, 0],
            [sbw / 2 + 8, -24 * pinScale], [-sbw / 2 - 8, -24 * pinScale], [sbw / 2 + 8, 24 * pinScale], [-sbw / 2 - 8, 24 * pinScale], [0, 48 * pinScale],
          ];
          const off = active ? [0, 0] : offsets.find(([ox, oy]) => reserve(ax + ox - sbw / 2, ay + oy - sbh / 2, sbw, sbh));
          if (!off) continue;
          if (active) forceReserve(ax - sbw / 2, ay - sbh / 2, sbw, sbh);
          const [ox, oy] = off;
          const col = pr.phase === 'active' ? M.affColors.active : pr.phase === 'upcoming' ? M.affColors.upcoming : M.affColors.recent;
          const stem = (ox || oy) ? `<line x1="${fmt(-ox / pinScale)}" y1="${fmt(-oy / pinScale)}" x2="0" y2="0" stroke="${col}" stroke-width="1" stroke-dasharray="2 2" opacity="0.7" pointer-events="none"/><circle cx="${fmt(-ox / pinScale)}" cy="${fmt(-oy / pinScale)}" r="3" fill="${col}" stroke="#ffffff" stroke-width="1" pointer-events="none"/>` : '';
          affLayer.push(`<g class="aff-pin" data-aff="${esc(pr.id)}" role="button" tabindex="0" aria-label="${esc(pr.name + ' · ' + pr.phaseLabel)}" transform="translate(${fmt(ax + ox)} ${fmt(ay + oy)}) scale(${pinScale.toFixed(3)})">` +
            stem +
            `<rect x="${fmt(-bw / 2)}" y="${fmt(-bh / 2 + 1.4)}" width="${bw}" height="${bh}" rx="10.5" fill="rgba(47,38,27,0.13)" pointer-events="none"/>` +
            `<rect x="${fmt(-bw / 2)}" y="${fmt(-bh / 2)}" width="${bw}" height="${bh}" rx="10.5" fill="${active ? M.activePillBg : M.pillBg}" stroke="${active ? M.activePillBorder : col}" stroke-width="1.4"/>` +
            `<circle cx="${fmt(-bw / 2 + 8)}" cy="0" r="3" fill="${col}"/>` +
            `<text class="no-stroke" x="${fmt(-bw / 2 + 14)}" y="3.5" fill="${active ? M.activePillText : M.pillText}" font-size="10" font-weight="650">${esc(txt)}</text></g>`);
        }
      }

      // 3. 片区标牌层（严格优先于周边配套/风险标与道路标签）
      const affOnly = state.housingTrack === 'affordable';
      const topRankMap = evalResult.topRankById || new Map();
      const bannerLayer = [];
      const visPlates = affOnly
        ? []
        : evalResult.plateRows.filter(r => inView(r.plate.bounds) && (!lineSet || lineSet.has(r.plate.id) || r.plate.id === focusedPlateId));

      visPlates.sort((a, b) =>
        Number(b.plate.id === focusedPlateId) - Number(a.plate.id === focusedPlateId) ||
        (topRankMap.get(a.plate.id) || 99) - (topRankMap.get(b.plate.id) || 99) ||
        Number(b.alerts?.some(x => x.priority >= 2)) - Number(a.alerts?.some(x => x.priority >= 2)) ||
        Number(b.mastery?.saved) - Number(a.mastery?.saved) ||
        (b.fit?.total ?? 0) - (a.fit?.total ?? 0) ||
        (b.plate.bounds[2] - b.plate.bounds[0]) - (a.plate.bounds[2] - a.plate.bounds[0])
      );

      for (const row of visPlates) {
        let [px, py] = pt(row.plate.xy);
        if (px < 10 || px > w - 10 || py < 10 || py > h - 10) continue;
        if (row.plate.id === focusedPlateId && dest1ScreenPt && Math.hypot(px - dest1ScreenPt[0], py - dest1ScreenPt[1]) < 32 * pinScale) {
          py = Math.min(h - 70, dest1ScreenPt[1] + 34 * pinScale);
        }
        const pill = buildPlatePill(row, px, py, state, evalResult, M, k, reserve, forceReserve, topRankMap.get(row.plate.id) || 0, focusedPlateId, isCompact, safeBox);
        if (pill) bannerLayer.push(pill);
      }

      // 4. 噪声带标签（走统一 reserve()，沿线择优避开选中片区主标牌）
      const noiseLabelLayer = [];
      if (activeNoiseList.length) {
        const nFs = +(9.4 * pinScale).toFixed(1);
        for (const nc of activeNoiseList) {
          if (!inView(nc.bounds)) continue;
          const isRail = nc.kind === 'elevated_rail';
          const isSel = state.selectedNoiseId === nc.id;
          const bw = Math.ceil(textWidth(nc.short, nFs) + 14), bh = Math.ceil(nFs * 1.65);
          const candidates = (nc.coords || [])
            .map(ll => pt(project(ll)))
            .filter(p => p[0] >= 36 && p[0] <= w - 36 && p[1] >= 36 && p[1] <= h - 60)
            .sort((a, b) => Math.hypot(a[0] - mapMidX, a[1] - h / 2) - Math.hypot(b[0] - mapMidX, b[1] - h / 2));
          let placed = null;
          for (const [nx, ny] of candidates) {
            if (isSel) { forceReserve(nx - bw / 2, ny - bh / 2, bw, bh); placed = [nx, ny]; break; }
            if (reserve(nx - bw / 2, ny - bh / 2, bw, bh)) { placed = [nx, ny]; break; }
          }
          if (!placed) continue;
          const [nx, ny] = placed;
          const col = isRail ? '#5e3ec0' : '#b8331e';
          const bg = isSel ? col : (isRail ? '#f5f1ff' : '#fff3f0');
          const fg = isSel ? '#ffffff' : col;
          noiseLabelLayer.push(`<g class="noise-tag" data-noise="${esc(nc.id)}" role="button" tabindex="0" aria-label="${esc(nc.name)}" transform="translate(${fmt(nx)} ${fmt(ny)})">` +
            `<rect x="${fmt(-bw / 2)}" y="${fmt(-bh / 2)}" width="${bw}" height="${bh}" rx="${(bh / 2).toFixed(1)}" fill="${bg}" stroke="${col}" stroke-width="${isSel ? 1.4 : 1}"/>` +
            `<text class="no-stroke" x="0" y="${(nFs * 0.34).toFixed(1)}" text-anchor="middle" fill="${fg}" font-size="${nFs}" font-weight="700">${esc(nc.short)}</text></g>`);
        }
      }

      // 5. 选中片区周边影响连线（严格走 reserve() 多向避让，空间不足退化为纯圆点/图标，绝不压盖选中主标牌或路名！）
      const influenceLinesLayer = [];
      const influenceLayer = [];
      if (focusedRow && !affOnly) {
        const [ox, oy] = pt(focusedRow.plate.xy);
        const placeInfLabel = (ax, ay, bw, bh, anchorR) => {
          const gap = anchorR + 6;
          const tries = [
            [ax + gap, ay - bh / 2],
            [ax - gap - bw, ay - bh / 2],
            [ax - bw / 2, ay - gap - bh],
            [ax - bw / 2, ay + gap],
            [ax + gap, ay - gap - bh],
            [ax - gap - bw, ay - gap - bh],
            [ax + gap, ay + gap],
            [ax - gap - bw, ay + gap],
            [ax + gap + 18, ay - bh / 2 - 18],
            [ax - gap - bw - 18, ay - bh / 2 + 18],
          ];
          return tries.find(([lx, ly]) => reserve(lx, ly, bw, bh)) || null;
        };

        if (mf.neutralEvents !== false || L.facilities) {
          const greenTargets = [];
          const seenNames = new Set();
          for (const m of focusedRow.plate.malls || []) {
            if (m.meters > 1800) continue;
            seenNames.add(m.name);
            greenTargets.push({ kind: 'landmark', id: m.id, name: m.name, dist: fmtDist(m.meters), coord: m.coord });
          }
          for (const f of focusedRow.nearbyFacs || []) {
            if (f.meters > 1800 || seenNames.has(f.name)) continue;
            seenNames.add(f.name);
            greenTargets.push({ kind: 'fac', id: f.id, name: f.name, dist: fmtDist(f.meters), coord: f.location.gcj02 });
          }
          for (const gt of greenTargets.slice(0, 2)) {
            const [tx2, ty2] = pt(project(gt.coord));
            if (tx2 < 10 || tx2 > w - 10 || ty2 < 10 || ty2 > h - 10) continue;
            const mx = (ox + tx2) / 2, my = (oy + ty2) / 2 - 8;
            const attr = gt.kind === 'landmark' ? `data-landmark="${esc(gt.id)}"` : `data-fac="${esc(gt.id)}"`;
            const shortGt = gt.name.length > 8 ? gt.name.replace(/^深圳市[^区]+区/, '') : gt.name;
            const tagTxt = `${shortGt} ${gt.dist}`;
            const bw = Math.ceil(textWidth(tagTxt, 9.8) + 12), bh = 18;
            influenceLinesLayer.push(`<path class="influence-line-good" d="M${fmt(ox)},${fmt(oy)} Q${fmt(mx)},${fmt(my)} ${fmt(tx2)},${fmt(ty2)}" fill="none" stroke="${M.walkColor}" stroke-width="1.5" stroke-dasharray="3 3" opacity="0.82" pointer-events="none"/>`);
            const hit = placeInfLabel(tx2, ty2, bw, bh, 5);
            const gDotFree = !occupied.some(b => tx2 - 4.5 < b[2] && tx2 + 4.5 > b[0] && ty2 - 4.5 < b[3] && ty2 + 4.5 > b[1]);
            if (hit) {
              const [lx, ly] = hit;
              const cxLbl = lx + bw / 2, cyLbl = ly + bh / 2;
              if (Math.hypot(cxLbl - tx2, cyLbl - ty2) > bw / 2 + 12) {
                influenceLinesLayer.push(`<line x1="${fmt(tx2)}" y1="${fmt(ty2)}" x2="${fmt(cxLbl)}" y2="${fmt(cyLbl)}" stroke="${M.walkColor}" stroke-width="1" stroke-dasharray="2 2" opacity="0.7" pointer-events="none"/>`);
              }
              if (!gDotFree) {
                influenceLinesLayer.push(`<circle cx="${fmt(tx2)}" cy="${fmt(ty2)}" r="4.2" fill="${M.walkColor}" stroke="#ffffff" stroke-width="1.4" pointer-events="none"/>`);
              }
              influenceLayer.push(`<g ${attr} role="button" tabindex="0" aria-label="${esc(tagTxt)}">` +
                (gDotFree ? `<circle cx="${fmt(tx2)}" cy="${fmt(ty2)}" r="4.2" fill="${M.walkColor}" stroke="#ffffff" stroke-width="1.4"/>` : '') +
                `<rect x="${fmt(lx)}" y="${fmt(ly + 1.4)}" width="${bw}" height="${bh}" rx="9" fill="rgba(47,38,27,0.12)" pointer-events="none"/>` +
                `<rect x="${fmt(lx)}" y="${fmt(ly)}" width="${bw}" height="${bh}" rx="9" fill="#fffdf8" stroke="${M.walkColor}" stroke-width="1"/>` +
                `<text class="no-stroke" x="${fmt(lx + 6)}" y="${fmt(ly + 12.2)}" fill="#175c34" font-size="9.8" font-weight="650">${esc(tagTxt)}</text></g>`);
            } else if (gDotFree) {
              // 空间不足时退化为干净可点击圆点，零遮挡！
              influenceLayer.push(`<g ${attr} role="button" tabindex="0" aria-label="${esc(tagTxt)}" transform="translate(${fmt(tx2)} ${fmt(ty2)})">` +
                `<circle r="5" fill="${M.walkColor}" stroke="#ffffff" stroke-width="1.6"/></g>`);
            } else {
              influenceLinesLayer.push(`<g ${attr} role="button" tabindex="0" aria-label="${esc(tagTxt)}" transform="translate(${fmt(tx2)} ${fmt(ty2)})">` +
                `<circle r="4.5" fill="${M.walkColor}" stroke="#ffffff" stroke-width="1.4"/></g>`);
            }
          }
        }

        const localRisks = (focusedRow.risks || []).filter(rk =>
          distM(focusedRow.plate.coord, rk.coord) <= 2200 &&
          (!state.riskFilter || eventTypeFor(rk) === state.riskFilter)
        ).slice(0, 2);
        for (const rk of localRisks) {
          const [rx, ry] = pt(project(rk.coord));
          if (rx < 10 || rx > w - 10 || ry < 10 || ry > h - 10) continue;
          const rt = eventTypeFor(rk);
          const info = EVENT_TYPES[rt];
          const mx = (ox + rx) / 2, my = (oy + ry) / 2 + 8;
          const tagTxt = `${info.label} · ${rk.name.split(' · ')[0]}`;
          const bw = Math.ceil(textWidth(tagTxt, 9.8) + 12), bh = 18;
          influenceLinesLayer.push(`<path class="influence-line-risk" d="M${fmt(ox)},${fmt(oy)} Q${fmt(mx)},${fmt(my)} ${fmt(rx)},${fmt(ry)}" fill="none" stroke="${M.pillWarm}" stroke-width="1.5" stroke-dasharray="3 3" opacity="0.82" pointer-events="none"/>`);
          const hit = placeInfLabel(rx, ry, bw, bh, 11);
          const dotFree = !occupied.some(b => rx - 10 < b[2] && rx + 10 > b[0] && ry - 10 < b[3] && ry + 10 > b[1]);
          const smallDotFree = !occupied.some(b => rx - 4.5 < b[2] && rx + 4.5 > b[0] && ry - 4.5 < b[3] && ry + 4.5 > b[1]);
          if (hit) {
            const [lx, ly] = hit;
            const cxLbl = lx + bw / 2, cyLbl = ly + bh / 2;
            influenceLinesLayer.push(`<line x1="${fmt(rx)}" y1="${fmt(ry)}" x2="${fmt(cxLbl)}" y2="${fmt(cyLbl)}" stroke="${M.pillWarm}" stroke-width="1" stroke-dasharray="2 2" opacity="0.72" pointer-events="none"/>`);
            let marker = '';
            if (dotFree) {
              forceReserve(rx - 10, ry - 10, 20, 20);
              marker = `<g transform="translate(${fmt(rx)} ${fmt(ry)})"><circle cy="1.3" r="9.5" fill="rgba(47,38,27,0.12)" pointer-events="none"/><circle r="9.5" fill="${info.bg}" stroke="${info.color}" stroke-width="1.4"/>${eventGlyph(rt)}</g>`;
            } else if (smallDotFree) {
              marker = `<circle cx="${fmt(rx)}" cy="${fmt(ry)}" r="4.2" fill="${info.color}" stroke="#ffffff" stroke-width="1.4"/>`;
            } else {
              // 锚点落在已有配套/片区标牌上时退入底层，绝不压盖任何文字（如红山6979 127m）！
              influenceLinesLayer.push(`<circle cx="${fmt(rx)}" cy="${fmt(ry)}" r="4.2" fill="${info.color}" stroke="#ffffff" stroke-width="1.4" pointer-events="none"/>`);
            }
            influenceLayer.push(`<g class="event-marker" data-risk="${esc(rk.id)}" role="button" tabindex="0" aria-label="${esc(tagTxt)}">` +
              marker +
              `<rect x="${fmt(lx)}" y="${fmt(ly + 1.4)}" width="${bw}" height="${bh}" rx="9" fill="rgba(47,38,27,0.12)" pointer-events="none"/>` +
              `<rect x="${fmt(lx)}" y="${fmt(ly)}" width="${bw}" height="${bh}" rx="9" fill="#fff8f6" stroke="${M.pillWarm}" stroke-width="1"/>` +
              `<text class="no-stroke" x="${fmt(lx + 6)}" y="${fmt(ly + 12.2)}" fill="#9e2d1b" font-size="9.8" font-weight="650">${esc(tagTxt)}</text></g>`);
          } else if (dotFree) {
            influenceLayer.push(`<g class="event-marker" data-risk="${esc(rk.id)}" role="button" tabindex="0" aria-label="${esc(tagTxt)}" transform="translate(${fmt(rx)} ${fmt(ry)})">` +
              `<circle r="8.5" fill="${info.bg}" stroke="${info.color}" stroke-width="1.4"/>${eventGlyph(rt)}</g>`);
          } else {
            // 点位本身也与高优先级标牌冲突时放到底层，确保绝不压盖任何文字
            influenceLinesLayer.push(`<g class="event-marker" data-risk="${esc(rk.id)}" role="button" tabindex="0" aria-label="${esc(tagTxt)}" transform="translate(${fmt(rx)} ${fmt(ry)})">` +
              `<circle r="4.5" fill="${info.color}" stroke="#ffffff" stroke-width="1.4"/></g>`);
          }
        }
      }

      const terrainLabels = [];
      const terFs = +(10.2 * uiScale).toFixed(1);
      const terH = Math.ceil(terFs * 1.4);
      if (mf.terrain !== false && !(tilesActive && zoomRimTier === 2)) {
        for (const m of atlas.terrain.mountains) {
          if (k < m.minZoom) continue;
          const [mx, my] = pt(m.xy);
          const bw = textWidth(m.name, terFs) + 6;
          if (reserve(mx - bw / 2, my - terH / 2, bw, terH)) {
            terrainLabels.push(`<text x="${fmt(mx)}" y="${fmt(my + terFs * 0.35)}" text-anchor="middle" fill="${M.mountainLabel}" stroke="rgba(255,253,248,0.92)" stroke-width="3.2" stroke-linejoin="round" paint-order="stroke fill" font-size="${terFs}" font-weight="650" pointer-events="none">${esc(m.name)}</text>`);
          }
        }
        for (const wt of atlas.terrain.water) {
          if (k < wt.minZoom) continue;
          const [wx, wy] = pt(wt.xy);
          const bw = textWidth(wt.name, terFs) + 6;
          if (reserve(wx - bw / 2, wy - terH / 2, bw, terH)) {
            terrainLabels.push(`<text x="${fmt(wx)}" y="${fmt(wy + terFs * 0.35)}" text-anchor="middle" fill="${M.waterLabel}" stroke="rgba(255,253,248,0.88)" stroke-width="2.8" stroke-linejoin="round" paint-order="stroke fill" font-size="${terFs}" font-weight="650" pointer-events="none">${esc(wt.name)}</text>`);
          }
        }
      }

      // 办公园区 / 商圈商场 / 交通枢纽地标（受图层参照物分类开关控制，统一暖白描边光晕确保任意深色底块 ≥7:1 可读性）
      const lmLayer = [];
      const maxTier = k >= 3.8 ? 3 : k >= 2.2 ? 2 : 1;
      const lmFs = +(9.8 * uiScale).toFixed(1);
      const lmDia = +(3.8 * pinScale).toFixed(1);
      for (const lm of atlas.landmarks) {
        const active = state.selectedLandmarkId === lm.id;
        if (!active && mf[lm.kind] === false) continue;
        if (!active && lm.tier > maxTier) continue;
        if (lm.name === evalResult.dest1?.name || lm.name === evalResult.dest2?.name) continue;
        const [lx, ly] = pt(lm.xy);
        if (lx < 12 || lx > w - 12 || ly < 12 || ly > h - 12) continue;
        if (!active && destScreenPts.some(([dx, dy]) => Math.hypot(lx - dx, ly - dy) < 48 * pinScale)) continue;
        const bw = Math.ceil(textWidth(lm.label, lmFs) + lmDia * 2 + 12), bh = Math.ceil(lmFs * 1.65);
        if (!active && !reserve(lx - lmDia - 2, ly - bh / 2, bw, bh)) continue;
        if (active) forceReserve(lx - lmDia - 2, ly - bh / 2, bw, bh);
        const lmTxtW = Math.ceil(textWidth(lm.label, lmFs) + 10);
        const lmLabelMarkup = active
          ? `<rect x="${(lmDia + 2).toFixed(1)}" y="${(-bh / 2).toFixed(1)}" width="${lmTxtW}" height="${bh}" rx="${(bh / 2).toFixed(1)}" fill="${M.destColor}" stroke="#ffffff" stroke-width="1.2"/>` +
            `<text class="no-stroke" x="${(lmDia + 2 + lmTxtW / 2).toFixed(1)}" y="${(lmFs * 0.34).toFixed(1)}" text-anchor="middle" fill="${M.destInk}" font-size="${lmFs}" font-weight="750">${esc(lm.label)}</text>`
          : `<text x="${(lmDia + 3).toFixed(1)}" y="${(lmFs * 0.34).toFixed(1)}" fill="#332b20" stroke="rgba(255,253,248,0.94)" stroke-width="3.4" stroke-linejoin="round" paint-order="stroke fill" font-size="${lmFs}" font-weight="650">${esc(lm.label)}</text>`;
        lmLayer.push(`<g class="landmark-pin" data-landmark="${esc(lm.id)}" role="button" tabindex="0" aria-label="${esc(lm.name)}" transform="translate(${fmt(lx)} ${fmt(ly)})">` +
          `<path d="M0 ${(-lmDia).toFixed(1)}L${lmDia} 0L0 ${lmDia}L${(-lmDia).toFixed(1)} 0Z" fill="${active ? M.destColor : M.pillText}" stroke="#ffffff" stroke-width="1.2"/>` +
          `${lmLabelMarkup}</g>`);
      }

      const facLayer = [];
      if (L.facilities) {
        const catCol = { mall: '#005ec4', school: '#5e3ec0', park: M.walkColor, health: M.pillWarm, market: '#9a500c', supermarket: '#0f6e75', pharmacy: '#b53456' };
        const catLbl = { mall: '商场', school: '学校', park: '公园', health: '医疗', market: '菜市', supermarket: '超市', pharmacy: '药店' };
        for (const fac of atlas.facilities) {
          if (!fac.location?.gcj02) continue;
          if (state.facFilter && fac.category !== state.facFilter) continue;
          const [fx, fy] = pt(project(fac.location.gcj02));
          if (fx < -10 || fx > w + 10 || fy < -10 || fy > h + 10) continue;
          const col = catCol[fac.category] || '#005ec4';
          const fAria = `${catLbl[fac.category] || '周边配套'} · ${fac.name}`;
          facLayer.push(`<g data-fac="${esc(fac.id)}" role="button" tabindex="0" aria-label="${esc(fAria)}" transform="translate(${fmt(fx)} ${fmt(fy)})"><circle r="9" fill="transparent"/><circle r="4.5" fill="${col}" stroke="#ffffff" stroke-width="1.5"/></g>`);
        }
      }

      // 6 类公开负面/避坑矢量点位（支持按类别筛选 + 自动避让片区标牌）
      const riskLayer = [];
      const riskUnderLayer = [];
      if (L.risks) {
        const riskOffsets = [
          [0, 0], [0, 28], [0, -28], [0, 38], [0, -38],
          [26, 28], [-26, 28], [26, -28], [-26, -28],
          [0, 52], [0, -52], [48, 28], [-48, 28], [48, -28], [-48, -28],
          [72, 0], [-72, 0],
        ];
        for (const risk of atlas.publicEvents) {
          const rType = eventTypeFor(risk);
          if (state.riskFilter && state.riskFilter !== rType) continue;
          const [rx, ry] = pt(project(risk.coord));
          if (rx < -12 || rx > w + 12 || ry < -12 || ry > h + 12) continue;
          const active = state.selectedRiskId === risk.id;
          const info = EVENT_TYPES[rType];
          const off = active
            ? [0, 0]
            : riskOffsets.find(([ox, oy]) => reserve(rx + ox - 11.5, ry + oy - 11.5, 23, 23));
          if (off) {
            if (active) forceReserve(rx - 11.5, ry - 11.5, 23, 23);
            const [ox, oy] = off;
            if (ox || oy) {
              riskUnderLayer.push(
                `<line x1="${fmt(rx)}" y1="${fmt(ry)}" x2="${fmt(rx + ox)}" y2="${fmt(ry + oy)}" stroke="${info.color}" stroke-width="1.3" stroke-dasharray="2.5 2" opacity="0.82" pointer-events="none"/>` +
                `<circle cx="${fmt(rx)}" cy="${fmt(ry)}" r="3" fill="${info.color}" stroke="#ffffff" stroke-width="1.1" pointer-events="none"/>`
              );
            }
            riskLayer.push(`<g class="event-marker" data-risk="${esc(risk.id)}" role="button" tabindex="0" aria-label="${esc(info.label + ' · ' + risk.name)}" transform="translate(${fmt(rx + ox)} ${fmt(ry + oy)})">` +
              `<circle cy="1.4" r="10.5" fill="rgba(47,38,27,0.14)" pointer-events="none"/>` +
              `<circle r="10.5" fill="${active ? '#1d1d1f' : info.bg}" stroke="${active ? '#ffffff' : info.color}" stroke-width="${active ? 2 : 1.4}"/>` +
              `${eventGlyph(rType, active ? '#ffffff' : info.color)}</g>`);
          } else {
            riskUnderLayer.push(`<g class="event-marker" data-risk="${esc(risk.id)}" role="button" tabindex="0" aria-label="${esc(info.label + ' · ' + risk.name)}" transform="translate(${fmt(rx)} ${fmt(ry)})">` +
              `<circle r="5.5" fill="${info.bg}" stroke="${info.color}" stroke-width="1.4"/></g>`);
          }
        }
      }

      // 近景真实地铁站点浮现（放大到片区近景 k >= 4.4 时自动显示真实站点圆点与站名；选中态站点提升至片区胶囊之上渲染）
      const stationLayer = [];
      const selectedStationLayer = [];
      if ((mf.micro !== false && k >= 4.4 || selectedStation) && atlas.stations?.length) {
        const stFs = +(9.2 * pinScale).toFixed(1);
        for (const st of atlas.stations) {
          const [stName, sx0, sy0] = st;
          if (stName === '企鹅岛') continue;
          const isSelSt = Boolean(selectedStation && selectedStation === stName);
          if (!isSelSt && (mf.micro === false || k < 4.4)) continue;
          const [sx, sy] = pt([sx0, sy0]);
          if (sx < 8 || sx > w - 8 || sy < 8 || sy > h - 8) continue;
          if (!isSelSt && destScreenPts.some(([dx, dy]) => Math.hypot(sx - dx, sy - dy) < 26)) continue;
          const dotBlocked = !isSelSt && occupied.some(b => sx - 4 < b[2] && sx + 4 > b[0] && sy - 4 < b[3] && sy + 4 > b[1]);
          if (dotBlocked) continue;
          const col = stationColor(stName);
          let lbl = '';
          if (k >= 5.2 || isSelSt) {
            const bw = Math.ceil(textWidth(stName, stFs) + 10), bh = Math.ceil(stFs * 1.55);
            if (isSelSt) {
              const flipLeft = sx + 7 + bw > w - 8;
              const rx0 = flipLeft ? -(bw + 7) : 7;
              lbl = `<rect x="${rx0.toFixed(1)}" y="${(-bh / 2 + 1.2).toFixed(1)}" width="${bw}" height="${bh}" rx="5" fill="rgba(47,38,27,0.18)" pointer-events="none"/>` +
                `<rect x="${rx0.toFixed(1)}" y="${(-bh / 2).toFixed(1)}" width="${bw}" height="${bh}" rx="5" fill="#1d1d1f" stroke="#ffffff" stroke-width="1.2" pointer-events="none"/>` +
                `<text class="no-stroke" x="${(rx0 + bw / 2).toFixed(1)}" y="${(stFs * 0.35).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="${stFs}" font-weight="700" pointer-events="none">${esc(stName)}</text>`;
            } else if (reserve(sx + 6, sy - bh / 2, bw, bh)) {
              lbl = `<rect x="6" y="${(-bh / 2).toFixed(1)}" width="${bw}" height="${bh}" rx="4" fill="rgba(255,253,248,0.86)" stroke="rgba(89,72,52,0.18)" stroke-width="0.7" pointer-events="none"/>` +
                `<text class="no-stroke" x="${(6 + bw / 2).toFixed(1)}" y="${(stFs * 0.34).toFixed(1)}" text-anchor="middle" fill="#3e362c" font-size="${stFs}" font-weight="600" pointer-events="none">${esc(stName)}</text>`;
            }
          }
          const stMarkup = `<g class="metro-st-pin${isSelSt ? ' is-sel' : ''}" data-station="${esc(stName)}" role="button" tabindex="0" aria-label="${esc(stName + '地铁站')}" transform="translate(${fmt(sx)} ${fmt(sy)})">` +
            `${isSelSt ? `<circle r="9" fill="${col}" fill-opacity="0.24" pointer-events="none"/>` : ''}` +
            `<circle r="${isSelSt ? 4.8 : 3.4}" fill="${isSelSt ? col : '#ffffff'}" stroke="${isSelSt ? '#ffffff' : col}" stroke-width="1.8"/>${lbl}</g>`;
          if (isSelSt) selectedStationLayer.push(stMarkup);
          else stationLayer.push(stMarkup);
        }
      }

      const lineStationLayer = [];
      if (lineFocus) {
        const ml = (atlas.metro || []).find(m => m.id === lineFocus);
        const lcol = METRO_COLORS[lineFocus] || '#2c7ea8';
        const stXY = new Map((atlas.stations || []).map(s => [s[0], [s[1], s[2]]]));
        for (const stName of ml?.s || []) {
          const xy = stXY.get(stName);
          if (!xy) continue;
          const [sx, sy] = pt(xy);
          if (sx < -6 || sx > w + 6 || sy < -6 || sy > h + 6) continue;
          lineStationLayer.push(`<circle cx="${fmt(sx)}" cy="${fmt(sy)}" r="3.4" fill="#ffffff" stroke="${lcol}" stroke-width="2" pointer-events="none"/>`);
        }
      }

      ovParts.push(...influenceLinesLayer, ...terrainLabels, ...lineStationLayer, ...stationLayer, ...lmLayer, ...facLayer, ...riskUnderLayer, ...noiseLabelLayer, ...bannerLayer, ...affLayer, ...riskLayer, ...influenceLayer, ...selectedStationLayer, ...destLayer);
      if (reuseGeo) {
        existingGeo.dataset.zoomTier = String(tierForZoom(k));
        existingGeo.dataset.baseK = String(k);
        existingGeo.dataset.baseTx = String(tx);
        existingGeo.dataset.baseTy = String(ty);
        existingGeo.setAttribute('transform', `matrix(${k.toFixed(5)} 0 0 ${k.toFixed(5)} ${fmt(tx)} ${fmt(ty)})`);
        // 仅当缩放比例 k 变化时刷新底纹纹理缩放；纯平移跳过避免无意义纹理缓存失效
        if (Math.abs(k - lastPatternK) > 1e-4) {
          svg.querySelector('#nx-est')?.setAttribute('patternTransform', `rotate(45) scale(${(0.9 / k).toFixed(4)})`);
          svg.querySelector('#nx-mtn')?.setAttribute('patternTransform', `scale(${(1 / k).toFixed(4)})`);
          lastPatternK = k;
        }
        existingOv.removeAttribute('transform');
        existingOv.innerHTML = ovParts.join('');
        cachedGeoEl = existingGeo;
        cachedOvEl = existingOv;
      } else {
        svg.innerHTML = geoPrefixParts.join('') + ovParts.join('') + '</g>';
        lastGeoEval = evalResult;
        lastGeoKey = geoKey;
        cachedGeoEl = typeof svg.querySelector === 'function' ? svg.querySelector('.v3-geo') : null;
        cachedOvEl = typeof svg.querySelector === 'function' ? svg.querySelector('.v3-overlay') : null;
      }
      gpuBase = { k, tx, ty, w, h, pad };
    }

    // 方案 C：计算当前可视画布正中心命中的真实片区（精确射线法 + 上次命中 O(1) 热缓存，按分辨率无关的 camZoom >= 1.85 激活）
    function viewportCenterPlate(payload, optView) {
      if (!payload?.evalResult) return null;
      const { state, evalResult, leftInset = 0, topInset = 0, bottomInset = 0 } = payload;
      if (state.macroOpen || (state.layers?.commute && state.layout === 'radial' && evalResult.dest1)) return null;
      const view = optView || camera.viewport();
      const camZoom = camera.snapshot().zoom || 1;
      if (!view || camZoom < 1.85) return null;
      const sx = leftInset + (view.w - leftInset) / 2;
      const sy = topInset + (view.h - topInset - bottomInset) / 2;
      const wx = (sx - view.tx) / view.k;
      const wy = (sy - view.ty) / view.k;
      const M = (payload.theme || global.NEXT_THEME).map;
      const testRow = row => {
        if (!row) return null;
        const pl = row.plate;
        const b = pl.bounds;
        if (!b || wx < b[0] || wx > b[2] || wy < b[1] || wy > b[3]) return null;
        const rings = plateRings.get(pl.id);
        if (!rings?.length || !pointInRings(wx, wy, rings)) return null;
        if (pl.clipId) {
          const cRings = clipRings.get(pl.clipId);
          if (cRings?.length && !pointInRings(wx, wy, cRings)) return null;
        }
        lastHitPlateId = pl.id;
        return {
          row,
          color: plateFill(row, state, M, evalResult) || M.districtFill,
          k: view.k,
        };
      };
      if (lastHitPlateId) {
        const cachedRow = evalResult.plateRowById?.get(lastHitPlateId);
        const fastHit = testRow(cachedRow);
        if (fastHit) return fastHit;
      }
      for (const row of evalResult.plateRows || []) {
        if (row.plate.id === lastHitPlateId) continue;
        const hit = testRow(row);
        if (hit) return hit;
      }
      lastHitPlateId = '';
      return null;
    }

    function render(payload) {
      lastPayload = payload;
      const { state, evalResult, leftInset = 0, topInset = 0, bottomInset = 0, selectedStation = '', liveTiles = false } = payload;
      const M = (payload.theme || global.NEXT_THEME).map;
      if (state.macroOpen) { syncTileLayer(null, 0, false); renderMacro(state, M); }
      else if (state.layers?.commute && state.layout === 'radial' && evalResult.dest1) { syncTileLayer(null, 0, false); renderRadial(state, evalResult, M, leftInset); }
      else renderGeo(state, evalResult, M, leftInset, selectedStation, topInset, bottomInset, liveTiles);
      if (typeof viewportHook === 'function') viewportHook(viewportCenterPlate(payload));
      return legendMarkup(state, evalResult, M);
    }

    return {
      render, camera, project, world, effectiveFill, priceGrade, UNIT_CUTS,
      viewportCenterPlate,
      setViewportHook: fn => { viewportHook = typeof fn === 'function' ? fn : null; },
    };
  }

  global.createNextMap = createNextMap;
})(typeof window !== 'undefined' ? window : globalThis);
