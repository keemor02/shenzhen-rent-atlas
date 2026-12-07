/* V3 核心计算引擎：98 块无缝居住板块 + 529 处任意目的地双地通勤 + 每平米均价/分形态月租 + 议价与非必要溢价 + 四维适配评分 */
(function (global) {
  'use strict';

  const ALIASES = {
    '留仙洞总部基地': '留仙洞', '留仙洞总部': '留仙洞', '啤酒小镇': '兴东啤酒小镇',
    '腾讯企鹅岛': '企鹅岛', '腾讯岛': '企鹅岛', '腾讯': '企鹅岛', '前海': '前海金融峡谷',
    '深圳北': '深圳北站', '科兴': '科兴科学园', '华为总部': '坂田华为总部',
    '华为': '坂田华为总部', '大疆': '大疆天空之城', '大仟里': '宝安大仟里',
    '宝安机场': '宝安国际机场', '机场': '宝安国际机场', '大运': '大运中心',
  };

  const QUICK_DESTS = ['留仙洞', '科兴科学园', '企鹅岛', '前海金融峡谷', '壹方城', '深圳北站'];

  const HUB_NAMES = new Set([
    '企鹅岛', '科兴科学园', '腾讯滨海大厦', '大疆天空之城', '坂田华为总部',
    '深圳湾科技生态园', '前海金融峡谷', '兴东啤酒小镇', '软件产业基地', '留仙洞',
  ]);

  const GRAIN_LABELS = {
    project: '市场挂牌',
    official_affordable: '官方保租',
    band: '市场区间',
    market: '片区均价',
    personal: '我的记录',
  };

  const FIT_NAMES = { commute: '通勤便利', rent: '租金性价比', environment: '居住舒适', convenience: '生活便利' };
  const FIT_KEYS = ['commute', 'rent', 'environment', 'convenience'];

  function unpackMatrixBytes(bytes, n) {
    const rows = new Array(n);
    let p = 0;
    for (let i = 0; i < n; i++) {
      const row = new Int32Array(n);
      let prev = 0;
      for (let j = 0; j < n; j++) {
        let z = 0, shift = 0, b;
        do { b = bytes[p++]; z |= (b & 127) << shift; shift += 7; } while (b & 128);
        prev += (z & 1) ? -((z + 1) >>> 1) : (z >>> 1);
        row[j] = prev;
      }
      rows[i] = row;
    }
    return rows;
  }

  function unpackMatrix(b64, n) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return unpackMatrixBytes(bytes, n);
  }

  async function gunzipBase64ToBytes(b64) {
    if (typeof global.DecompressionStream !== 'function' || typeof global.Response !== 'function') {
      const err = new Error('no-gzip-stream');
      err.code = 'no-gzip-stream';
      throw err;
    }
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const ds = new global.DecompressionStream('gzip');
    const stream = new global.Response(u8).body.pipeThrough(ds);
    return new Uint8Array(await new global.Response(stream).arrayBuffer());
  }

  const bound = n => Math.max(0, Math.min(100, n));
  const money = n => Math.round(n).toLocaleString('zh-CN');
  const validCoord = p => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  const osmURL = item => /^https:\/\/www\.openstreetmap\.org\/(?:node|way|relation)\/[1-9]\d*$/.test(item?.osm?.source || '') ? item.osm.source : '';

  function createEngine(atlas, travel, timing) {
    // 非 gzip 的传统打包矩阵保持同步解压；gzip/chunk 交通数据按需懒加载，首屏解析提速 75%+！
    if (travel?.driving?.packed && !travel.driving.packed.gz) {
      const pk = travel.driving.packed;
      travel.driving.durations = unpackMatrix(pk.durations, pk.n);
      travel.driving.distances = unpackMatrix(pk.distances, pk.n);
      delete travel.driving.packed;
    }

    const pendingLoads = new Map();
    const modeErrors = new Map();
    function isModeReady(mode) {
      if (mode === 'drive') return Boolean(travel?.driving?.durations);
      if (mode === 'bus') return Boolean(travel?.bus?.stops);
      return true;
    }
    function needsGzipStream(mode) {
      if (mode === 'drive') return Boolean(travel?.driving?.packed?.gz && !travel?.driving?.chunk);
      if (mode === 'bus') return Boolean(travel?.bus?.gz && !travel?.bus?.chunk);
      return false;
    }
    function getModeError(mode) {
      if (isModeReady(mode)) return '';
      if (modeErrors.has(mode)) return modeErrors.get(mode);
      if (needsGzipStream(mode) && (typeof global.DecompressionStream !== 'function' || typeof global.Response !== 'function')) {
        return 'no-gzip-stream';
      }
      return '';
    }
    function ensureModeReady(mode) {
      if (isModeReady(mode)) {
        modeErrors.delete(mode);
        return Promise.resolve(true);
      }
      if (pendingLoads.has(mode)) return pendingLoads.get(mode);
      const task = (async () => {
        try {
          if (mode === 'drive') {
            if (travel?.driving?.chunk && typeof global.fetch === 'function') {
              const res = await global.fetch(travel.driving.chunk);
              if (!res.ok) { modeErrors.set(mode, 'load-failed'); return false; }
              const data = await res.json();
              if (data?.packed) {
                if (data.packed.gz) {
                  const [d1, d2] = await Promise.all([
                    gunzipBase64ToBytes(data.packed.durations),
                    gunzipBase64ToBytes(data.packed.distances),
                  ]);
                  data.durations = unpackMatrixBytes(d1, data.packed.n);
                  data.distances = unpackMatrixBytes(d2, data.packed.n);
                } else {
                  data.durations = unpackMatrix(data.packed.durations, data.packed.n);
                  data.distances = unpackMatrix(data.packed.distances, data.packed.n);
                }
                delete data.packed;
              }
              travel.driving = data;
              const ok = Boolean(travel.driving?.durations);
              if (ok) modeErrors.delete(mode);
              else modeErrors.set(mode, 'load-failed');
              return ok;
            }
            if (travel?.driving?.packed?.gz) {
              const pk = travel.driving.packed;
              const [d1, d2] = await Promise.all([
                gunzipBase64ToBytes(pk.durations),
                gunzipBase64ToBytes(pk.distances),
              ]);
              travel.driving.durations = unpackMatrixBytes(d1, pk.n);
              travel.driving.distances = unpackMatrixBytes(d2, pk.n);
              delete travel.driving.packed;
              modeErrors.delete(mode);
              return true;
            }
          }
          if (mode === 'bus') {
            if (travel?.bus?.chunk && typeof global.fetch === 'function') {
              const res = await global.fetch(travel.bus.chunk);
              if (!res.ok) { modeErrors.set(mode, 'load-failed'); return false; }
              travel.bus = await res.json();
              busCache.clear();
              const ok = Boolean(travel.bus?.stops);
              if (ok) modeErrors.delete(mode);
              else modeErrors.set(mode, 'load-failed');
              return ok;
            }
            if (travel?.bus?.gz) {
              const bytes = await gunzipBase64ToBytes(travel.bus.gz);
              const json = new global.TextDecoder('utf-8').decode(bytes);
              travel.bus = JSON.parse(json);
              busCache.clear();
              const ok = Boolean(travel.bus?.stops);
              if (ok) modeErrors.delete(mode);
              else modeErrors.set(mode, 'load-failed');
              return ok;
            }
          }
        } catch (err) {
          modeErrors.set(mode, err?.code === 'no-gzip-stream' ? 'no-gzip-stream' : 'load-failed');
          return false;
        } finally {
          pendingLoads.delete(mode);
        }
        const ok = isModeReady(mode);
        if (ok) modeErrors.delete(mode);
        else if (!modeErrors.has(mode)) modeErrors.set(mode, 'load-failed');
        return ok;
      })();
      pendingLoads.set(mode, task);
      return task;
    }

    const WORKPLACE_NODE_KINDS = new Set(['园区参考点', '公交站参照']);
    const nodes = new Map((travel.nodes || []).map((n, i) => [n.name, { ...n, i }]));
    const allNodes = [...nodes.values()];
    const railNames = new Set(Object.values(timing.lines || {}).flatMap(l => l.stations));
    const railNodes = allNodes.filter(n => railNames.has(n.name));
    const railLinesByName = new Map();
    for (const l of atlas.metro || []) {
      const lid = String(l.id);
      for (const s of l.s || []) {
        if (!railLinesByName.has(s)) railLinesByName.set(s, []);
        const arr = railLinesByName.get(s);
        if (!arr.includes(lid)) arr.push(lid);
      }
    }
    const hubNodes = (travel.workplaces || []).filter(name => HUB_NAMES.has(name) && nodes.has(name)).map(name => nodes.get(name));

    const rail = global.makeRailPlanner({ metro: atlas.metro }, timing);
    const railCache = new Map();
    const busCache = new Map();
    const islandCache = new Map();
    const railCosts = { access: 0, egress: 0, wait: 3, transfer: 5 };

    const meter = (a, b) => Math.hypot((a[0] - b[0]) * 102700, (a[1] - b[1]) * 110850);
    const walk = m => Math.ceil(m * 1.25 / 75);
    // Hundreds of homes can share the same destination. Keep rail and all-node lookups separate.
    function nearestIn(list) {
      const cache = new WeakMap();
      return coord => {
        const cached = cache.get(coord);
        if (cached && cached.lng === coord[0] && cached.lat === coord[1]) return cached.node;
        const node = list.reduce((a, b) => meter(a.coord, coord) <= meter(b.coord, coord) ? a : b);
        cache.set(coord, { lng: coord[0], lat: coord[1], node });
        return node;
      };
    }
    // 门到门多候选站检索：优先覆盖步行圈内不同地铁线，避免被单一最近站锁死而多绕 1–2 次换乘
    function nearbyRailsIn(maxExtraM, absCapM, maxCount) {
      const cache = new WeakMap();
      return coord => {
        const cached = cache.get(coord);
        if (cached && cached.lng === coord[0] && cached.lat === coord[1]) return cached.list;
        const ranked = [];
        let minD = Infinity;
        for (const n of railNodes) {
          const d = meter(n.coord, coord);
          if (d < minD) minD = d;
          ranked.push({ node: n, dist: d });
        }
        const cap = Math.max(minD + 1, Math.min(absCapM, minD + maxExtraM));
        const pool = ranked.filter(x => x.dist <= cap).sort((a, b) => a.dist - b.dist);
        const selected = [];
        const coveredLines = new Set();
        const pushSt = item => {
          selected.push(item);
          for (const lid of railLinesByName.get(item.node.name) || []) coveredLines.add(lid);
        };
        if (pool.length) pushSt(pool[0]);
        for (let i = 1; i < pool.length && selected.length < maxCount; i++) {
          const lines = railLinesByName.get(pool[i].node.name) || [];
          if (lines.some(lid => !coveredLines.has(lid))) pushSt(pool[i]);
        }
        for (let i = 1; i < pool.length && selected.length < maxCount; i++) {
          if (!selected.includes(pool[i]) && pool[i].dist <= 1250) pushSt(pool[i]);
        }
        cache.set(coord, { lng: coord[0], lat: coord[1], list: selected });
        return selected;
      };
    }
    const nearestRail = nearestIn(railNodes);
    const nearestNode = nearestIn(allNodes);
    const nearbyDestRails = nearbyRailsIn(950, 1300, 4);
    const nearbyOriginRails = nearbyRailsIn(650, 950, 3);

    const plateById = new Map(atlas.plates.map(p => [p.id, p]));
    const placeById = new Map(atlas.places.map(p => [p.id, p]));
    const landmarkById = new Map(atlas.landmarks.map(l => [l.id, l]));
    const eventById = new Map(atlas.events.map(e => [e.id, e]));
    const policyById = new Map(atlas.policies.map(p => [p.id, p]));
    const facById = new Map(atlas.facilities.map(f => [f.id, f]));
    const riskById = new Map(atlas.publicEvents.map(e => [e.id, e]));
    const affById = new Map((atlas.affordableProjects || []).map(a => [a.id, a]));
    const microById = new Map((atlas.microCommunities || []).map(m => [m.id, m]));
    const noiseById = new Map((atlas.noiseCorridors || []).map(c => [c.id, c]));
    const districtDensityByName = new Map((atlas.districts || []).map(d => [d.n, d.density]));
    const destByName = new Map(atlas.destinations.map(d => [d.name, d]));
    const locatedFacilities = (atlas.facilities || []).filter(f => validCoord(f.location?.gcj02) && osmURL(f));

    // 启动期一次性预计算 117 片区的五维「甜点区 + 边际递减」宜居环境分与三维生活便利分（evaluateAll 期 O(1) 查表零开销）
    const envMetaByPlateId = (() => {
      const map = new Map();
      const westSt = (atlas.stations || []).find(s => s[0] === '宝安中心');
      const eastSt = (atlas.stations || []).find(s => s[0] === '坪山围');
      const metersPerUnit = (westSt && eastSt && eastSt[3][0] !== westSt[3][0])
        ? 102700 / ((eastSt[1] - westSt[1]) / (eastSt[3][0] - westSt[3][0]))
        : 135.2;
      const parsePathPts = str => {
        const nums = (String(str || '').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
        const pts = [];
        for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
        return pts;
      };
      const polyDistM = (xy, pts) => {
        if (!xy || !pts || !pts.length) return Infinity;
        let best = Infinity;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
          const t = l2 > 0 ? Math.max(0, Math.min(1, ((xy[0] - a[0]) * dx + (xy[1] - a[1]) * dy) / l2)) : 0;
          const d = Math.hypot(xy[0] - (a[0] + t * dx), xy[1] - (a[1] + t * dy)) * metersPerUnit;
          if (d < best) best = d;
        }
        return best;
      };
      const ptSegM = (p, a0, b0) => {
        const ax = a0[0] * 102700, ay = a0[1] * 110850;
        const bx = b0[0] * 102700, by = b0[1] * 110850;
        const px = p[0] * 102700, py = p[1] * 110850;
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
        if (!l2) return Math.hypot(px - ax, py - ay);
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
        return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      };

      const URBAN_SCORE = {
        garden_prime: 92, modern_planned: 81, mature_mixed: 72,
        village_dense: 55, ind_town: 49, ind_village: 43,
      };
      const COMPACT_MULT = {
        garden_low: 0.56, spacious: 0.76, balanced: 1.0,
        semi_crowded: 1.28, crowded: 1.55, ultra_village: 2.15, sparse: 0.30,
      };
      const AMBIENT_QUIET = {
        garden_prime: 94, modern_planned: 89, mature_mixed: 84,
        village_dense: 73, ind_town: 71, ind_village: 70,
      };
      const DAILY_CONV_BASE = {
        mature_core: 87, mature_town: 81, planned_growing: 68, remote_sparse: 55,
      };

      // 甜点钟形曲线：约 0.8–1.55 万/km² 获最高舒适分；过疏远郊不额外暴利加分；偏密缓坡、极密软保底
      const calcSpaceScore = effD => {
        if (!Number.isFinite(effD) || effD <= 0) return 76;
        if (effD >= 8000 && effD <= 15500) {
          const r = Math.abs(effD - 11500) / 4000;
          return Math.round(92 - 4 * Math.min(1, r * r));
        }
        if (effD < 8000) return Math.round(68 + 20 * Math.pow(effD / 8000, 0.70));
        if (effD <= 26000) return Math.round(88 - 25 * Math.pow((effD - 15500) / 10500, 0.85));
        return Math.round(44 + 19 * Math.exp(-(effD - 26000) / 11000));
      };

      const aq = atlas.airQuality || {};
      const aqCoastal = new Set(aq.coastalPlateIds || []);
      const aqEcoCore = new Set(aq.ecoCorePlateIds || []);
      const aqUrbanCore = new Set(aq.urbanCorePlateIds || []);
      const aqPortTruck = new Set(aq.portTruckPlateIds || []);
      const calcAirBase = pl => {
        const dInfo = aq.districts?.[pl.district];
        if (!dInfo) return 82;
        if (aqPortTruck.has(pl.id)) return 83;
        if (aqCoastal.has(pl.id) && dInfo.coastalScore) return dInfo.coastalScore;
        if (aqEcoCore.has(pl.id) && dInfo.ecoCoreScore) return dInfo.ecoCoreScore;
        if (aqUrbanCore.has(pl.id) && dInfo.urbanCoreScore) return dInfo.urbanCoreScore;
        return dInfo.baseScore || 82;
      };

      const mtns = (atlas.terrain?.mountains || []).map(m => ({ name: m.name, pts: parsePathPts(m.p) })).filter(m => m.pts.length >= 3);
      const restrictedWaterIds = new Set(atlas.greenSpaces?.restrictedWaterIds || ['wtr-tiegang', 'wtr-xili', 'wtr-shiyan', 'wtr-shenzhen']);
      const wtrs = (atlas.terrain?.water || []).map(w => ({
        id: w.id, name: w.name, restricted: Boolean(w.restricted || restrictedWaterIds.has(w.id)), pts: parsePathPts(w.p),
      })).filter(w => w.pts.length >= 3);
      const waterfronts = atlas.greenSpaces?.waterfronts || [];
      const curatedParks = atlas.greenSpaces?.parks || [];
      const mallLandmarks = (atlas.landmarks || []).filter(l => l.kind === 'mall' && validCoord(l.coord));
      const corridors = (atlas.noiseCorridors || []).filter(nc => Array.isArray(nc.coords) && nc.coords.length >= 2);
      const asOfStr = String(atlas.asOf || '2026-11-25');

      for (const pl of atlas.plates || []) {
        const uTier = pl.urbanTier || 'mature_mixed';
        const cTier = pl.compactness || 'balanced';
        const dTier = pl.dailyTier || 'mature_town';
        const envPros = [], envCons = [];

        // 1) 城市面貌与居住纯粹度 (30%)
        const urbanSc = URBAN_SCORE[uTier] ?? 72;
        if (uTier === 'garden_prime') envPros.push('花园品质住区');
        else if (uTier === 'modern_planned') envPros.push('次新整洁街区');
        else if (uTier === 'ind_village') envCons.push('厂房城中村混杂');
        else if (uTier === 'ind_town') envCons.push('产城村镇混杂');
        else if (uTier === 'village_dense') envCons.push('城中村密集');

        // 2) 居住松紧度 / 建成生活区密度甜点曲线 (20%)
        const rawD = pl.builtDensity ?? pl.streetDensity ?? districtDensityByName.get(pl.district) ?? 14000;
        const effD = Math.round(rawD * (COMPACT_MULT[cTier] || 1));
        const spaceSc = calcSpaceScore(effD);
        if (spaceSc >= 86) envPros.push('居住松紧适中');
        else if (effD >= 26000 && uTier !== 'garden_prime' && uTier !== 'modern_planned') envCons.push('楼栋密度偏高');

        // 3) 可达公园与亲水绿道（强边际递减；一级水源封闭水库不加亲水分）(20%)
        let nearMountain = null, nearMtnM = Infinity;
        for (const m of mtns) {
          const dm = polyDistM(pl.xy, m.pts);
          if (dm < nearMtnM) { nearMtnM = dm; nearMountain = m.name; }
        }
        let nearWater = null, nearWtrM = Infinity, nearWaterRestricted = false;
        for (const w of wtrs) {
          const dw = polyDistM(pl.xy, w.pts);
          if (dw < nearWtrM) { nearWtrM = dw; nearWater = w.name; nearWaterRestricted = w.restricted; }
        }
        const gAssets = [];
        if (validCoord(pl.coord)) {
          for (const wf of waterfronts) {
            const dm = meter(pl.coord, wf.coord);
            if (dm <= 1850) {
              const u = dm <= 850 ? 1.0 : dm <= 1350 ? 0.82 : 0.60;
              gAssets.push({ u, name: wf.name, kind: 'waterfront', dm });
            }
          }
          for (const pk of curatedParks) {
            const dm = meter(pl.coord, pk.coord);
            if (dm <= 1850) {
              const u = dm <= 750 ? 0.94 : dm <= 1250 ? 0.72 : 0.48;
              gAssets.push({ u, name: pk.name, kind: 'park', dm });
            }
          }
        }
        if (!gAssets.length && (pl.facCats || []).includes('park')) {
          gAssets.push({ u: 0.68, name: '社区公园绿地', kind: 'park', dm: 900 });
        }
        if (nearWtrM <= 1300 && !nearWaterRestricted) {
          gAssets.push({ u: 0.55, name: `${nearWater}绿道`, kind: 'trail', dm: nearWtrM });
        }
        if (nearMtnM <= 1500 && uTier !== 'ind_village' && uTier !== 'ind_town') {
          gAssets.push({ u: 0.42, name: nearMountain, kind: 'mountain', dm: nearMtnM });
        }
        gAssets.sort((a, b) => b.u - a.u || a.dm - b.dm);
        const greenU = (gAssets[0]?.u || 0) + 0.25 * (gAssets[1]?.u || 0) + 0.10 * (gAssets[2]?.u || 0);
        const greenSc = Math.min(95, Math.round(48 + 40 * Math.min(1, greenU) + 7 * Math.max(0, Math.min(1, greenU - 0.9))));
        if (gAssets[0]) {
          envPros.push(gAssets[0].name.startsWith('近') ? gAssets[0].name : `近${gAssets[0].name.replace(/\(.*\)/, '')}`);
        }
        if (nearMtnM <= 1500 && uTier !== 'ind_village' && uTier !== 'ind_town' && !envPros.some(s => s.includes(nearMountain))) {
          envPros.push(`近${nearMountain}`);
        }

        // 4) 安静度（S型退距缓冲 + 分贝对数衰减，避免多高架线性叠死）(15%)
        const noises = [];
        const noiseDrops = [];
        let hasElevatedCorridor = false;
        if (validCoord(pl.coord)) {
          for (const nc of corridors) {
            let bestM = Infinity;
            for (let i = 0; i + 1 < nc.coords.length; i++) {
              const dm = ptSegM(pl.coord, nc.coords[i], nc.coords[i + 1]);
              if (dm < bestM) bestM = dm;
            }
            if (nc.kind === 'elevated_rail') {
              if (bestM <= 750) {
                hasElevatedCorridor = true;
                let p = bestM < 120
                  ? ((uTier === 'garden_prime' || uTier === 'modern_planned') ? 9 : (uTier === 'mature_mixed' ? 12 : 16))
                  : Math.round(12 * (1 - (bestM - 120) / 630));
                if (nc.severity !== 'high') p = Math.round(p * 0.78);
                if (p > 0) {
                  noises.push({ id: nc.id, short: nc.short, kind: nc.kind, meters: Math.round(bestM), penalty: p, label: bestM <= 500 ? nc.short : `邻${nc.short}` });
                  noiseDrops.push(p);
                }
              }
            } else if (bestM <= 850) {
              const sev = nc.severity === 'high' ? 1.0 : 0.72;
              let p = 0;
              if (bestM <= 180) p = Math.round(16 * sev);
              else if (bestM <= 450) p = Math.round((8 + 8 * (450 - bestM) / 270) * sev);
              else p = Math.round((3 + 5 * (850 - bestM) / 400) * sev);
              if (p > 0) {
                noises.push({ id: nc.id, short: nc.short, kind: nc.kind, meters: Math.round(bestM), penalty: p, label: bestM <= 500 ? nc.short : `邻${nc.short}` });
                noiseDrops.push(p);
              }
            }
          }
          noises.sort((a, b) => b.penalty - a.penalty || a.meters - b.meters);
        }
        for (const n of noises.slice(0, 2)) {
          if (n.penalty >= 6) envCons.push(`${n.label}噪声`);
        }

        const plateRiskObjs = (pl.riskIds || []).map(id => riskById.get(id)).filter(Boolean);
        let airEventDrop = 0;
        for (const rk of plateRiskObjs) {
          if (rk.until && String(rk.until) < asOfStr) continue; // 已过公示期的短期围挡不扣长期宜居分
          const kind = rk.kind || '';
          if (/废气|异味/.test(kind)) {
            const moved = /已搬离/.test(rk.status || '');
            airEventDrop += moved ? 8 : 15;
            envCons.push(`污染·${kind}`);
          } else if (/机场/.test(kind)) {
            const ad = validCoord(pl.coord) && validCoord(rk.coord) ? meter(pl.coord, rk.coord) : 2500;
            noiseDrops.push(ad <= 2600 ? 16 : 9);
            envCons.push('航空噪声');
          } else if (/轨道噪声/.test(kind)) {
            noiseDrops.push(hasElevatedCorridor ? 3 : 10);
            if (!hasElevatedCorridor) envCons.push('轨道噪声');
          } else if (/铁路枢纽/.test(kind)) {
            noiseDrops.push(6);
            envCons.push('高铁枢纽客流');
          } else if (/生活噪声/.test(kind)) {
            noiseDrops.push(4);
            envCons.push('晚间广场声响');
          } else if (/施工/.test(kind)) {
            noiseDrops.push(4);
            envCons.push('局部施工绕行');
          }
        }
        noiseDrops.sort((a, b) => b - a);
        const totalNoiseDrop = (noiseDrops[0] || 0) + 0.42 * (noiseDrops[1] || 0) + 0.18 * (noiseDrops[2] || 0);
        const quietSc = Math.max(40, Math.round((AMBIENT_QUIET[uTier] ?? 80) - totalNoiseDrop));

        // 5) 空气质量与微环境（市生态环境局公开监测底色 + 工业/货运扬尘/废气通报修正）(15%)
        let airSc = calcAirBase(pl);
        if (uTier === 'ind_village') airSc -= 9;
        else if (uTier === 'ind_town') airSc -= 5;
        if (noises.some(n => n.meters <= 550 && /107国道|广深高速|松白路|机荷高速|沿江高速|龙大高速/.test(n.short))) {
          airSc -= 4;
        }
        airSc = Math.max(46, Math.min(94, Math.round(airSc - airEventDrop)));
        if (airSc >= 88 && envPros.length < 3) envPros.push('空气优级');
        else if (airSc <= 65 && !envCons.some(c => c.startsWith('污染·'))) envCons.push('工业货车微环境');

        const estEnvScore = bound(Math.round(
          0.30 * urbanSc + 0.20 * spaceSc + 0.20 * greenSc + 0.15 * quietSc + 0.15 * airSc
        ));

        // 生活便利三维甜点模型：地铁通达(40%) + 日常烟火配套(35%) + 大型商圈(25%)
        const convPros = [], convCons = [];
        const lines = pl.lines || [];
        const lc = lines.length;
        const railConv = lc === 0 ? 38 : lc === 1 ? 76 : lc === 2 ? 88 : lc === 3 ? 93 : 96;
        if (lc >= 2) convPros.push(`${lc}条地铁`);
        else if (lc === 1) convPros.push('地铁直达');
        else convCons.push('暂无直达地铁');

        const fSet = new Set(pl.facCats || []);
        let verFac = 0;
        for (const fk of ['health', 'school', 'supermarket', 'market']) {
          if (fSet.has(fk)) verFac++;
        }
        const dailyConv = Math.min(94, (DAILY_CONV_BASE[dTier] ?? 80) + (lc >= 2 ? 2 : 0) + Math.min(4, verFac));
        if (dailyConv >= 84) convPros.push('日常配套成熟');
        else if (dailyConv <= 60) convCons.push('社区底商偏少');

        const nearMalls = validCoord(pl.coord)
          ? mallLandmarks.map(m => ({ name: m.name, meters: Math.round(meter(pl.coord, m.coord)) }))
              .filter(m => m.meters <= 2000)
              .sort((a, b) => a.meters - b.meters)
          : (pl.malls || []);
        const mallConv = nearMalls.length >= 2 ? 95 : nearMalls.length === 1 ? (nearMalls[0].meters <= 1200 ? 86 : 79) : (fSet.has('mall') ? 80 : 56);
        if (nearMalls.length >= 2) convPros.unshift(`多商圈(${nearMalls[0].name}等)`);
        else if (nearMalls.length === 1) convPros.unshift(`近${nearMalls[0].name}`);
        else if (fSet.has('mall')) convPros.unshift('近大型商场');
        else convCons.push('周边缺大商场');

        const estConvScore = bound(Math.round(0.40 * railConv + 0.35 * dailyConv + 0.25 * mallConv));

        map.set(pl.id, {
          nearMountain: nearMtnM <= 1800 ? { name: nearMountain, meters: Math.round(nearMtnM) } : null,
          nearWater: (nearWtrM <= 1500 && !nearWaterRestricted) ? { name: nearWater, meters: Math.round(nearWtrM) } : null,
          restrictedWater: (nearWtrM <= 1500 && nearWaterRestricted) ? nearWater : null,
          noises,
          estEnvScore,
          estConvScore,
          envPros,
          envCons,
          convPros,
          convCons,
          subScores: { urban: urbanSc, space: spaceSc, green: greenSc, quiet: quietSc, air: airSc },
        });
      }
      return map;
    })();

    // Pre-resolve nearest transit nodes & nearby multi-line rail candidates for every plate & place once
    const anchorCache = new Map();
    function getOriginNodes(id, coord, stationName) {
      if (anchorCache.has(id)) return anchorCache.get(id);
      const node = (stationName && nodes.get(stationName)) || nearestNode(coord);
      const station = (stationName && railNames.has(stationName) && nodes.get(stationName)) || nearestRail(coord);
      const nearList = nearbyOriginRails(coord);
      const stations = [];
      const seenSt = new Set();
      if (station) {
        stations.push({ node: station, dist: meter(coord, station.coord) });
        seenSt.add(station.name);
      }
      for (const item of nearList) {
        if (stations.length >= 3) break;
        if (!seenSt.has(item.node.name)) {
          stations.push(item);
          seenSt.add(item.node.name);
        }
      }
      const res = { node, station, stations };
      anchorCache.set(id, res);
      return res;
    }

    // 目的地交通节点几何校验：同名园区锚点免重复计末段步行，同名但远离的地铁站（如大运枢纽 vs 16号线大运中心站）回退最近站
    function resolveDestNode(destObj) {
      const named = nodes.get(destObj.name);
      if (named) {
        const dm = meter(destObj.coord, named.coord);
        if (WORKPLACE_NODE_KINDS.has(named.kind) && dm <= 1000) {
          return { node: named, dist: 0, sameCampus: true };
        }
        if (dm <= 350) {
          return { node: named, dist: dm, sameCampus: false };
        }
      }
      const near = nearestNode(destObj.coord);
      return { node: near, dist: meter(destObj.coord, near.coord), sameCampus: false };
    }

    // 任意目的地解析：支持 600+ 处知名写字楼、产业园、商圈、地铁站、公交枢纽、片区与小区，支持大小写无关与简称别名检索！
    function resolveDestination(raw) {
      const q = String(raw ?? '').trim();
      if (!q) return null;
      const ql = q.toLowerCase();
      const strip = q.replace(/(?:地铁站|公交站|站)$/u, '');
      const stripL = strip.toLowerCase();
      const tryExact = k => {
        if (destByName.has(k)) return destByName.get(k);
        if (Object.hasOwn(ALIASES, k) && destByName.has(ALIASES[k])) return destByName.get(ALIASES[k]);
        if (nodes.has(k)) {
          const n = nodes.get(k);
          return { name: n.name, kind: n.kind || '站点', coord: n.coord, district: '', refId: '' };
        }
        return null;
      };
      const exact = tryExact(q) || tryExact(strip);
      if (exact) return exact;
      // Match exact alias (case-insensitive)
      for (const d of atlas.destinations) {
        if (d.name.toLowerCase() === ql || (d.aliases || []).some(a => a.toLowerCase() === ql || a.toLowerCase() === stripL)) {
          return d;
        }
      }
      if (strip.length < 2) return null;
      const hits = [];
      for (const d of atlas.destinations) {
        if (d.name.toLowerCase().includes(stripL) || (d.aliases || []).some(a => a.toLowerCase().includes(stripL))) hits.push(d);
        if (hits.length > 3) break;
      }
      return hits.length === 1 ? hits[0] : null;
    }

    function searchDestinations(raw, limit = 10) {
      const q = String(raw ?? '').trim();
      if (!q) return [];
      const ql = q.toLowerCase();
      const aliasTarget = Object.entries(ALIASES).filter(([k]) => k.toLowerCase().includes(ql)).map(([, v]) => destByName.get(v)).filter(Boolean);
      const exact = [], starts = [], contains = [], noteHits = [];
      const seen = new Set();
      const pushUnique = (arr, item) => { if (!seen.has(item.name)) { seen.add(item.name); arr.push(item); } };
      aliasTarget.forEach(d => pushUnique(exact, d));
      for (const d of atlas.destinations) {
        const nl = d.name.toLowerCase();
        const als = (d.aliases || []).map(a => a.toLowerCase());
        if (nl === ql || als.includes(ql)) pushUnique(exact, d);
        else if (nl.startsWith(ql) || als.some(a => a.startsWith(ql))) pushUnique(starts, d);
        else if (nl.includes(ql) || als.some(a => a.includes(ql))) pushUnique(contains, d);
        else if (d.note && d.note.toLowerCase().includes(ql)) pushUnique(noteHits, d);
      }
      return [...exact, ...starts, ...contains, ...noteHits].slice(0, limit);
    }

    // 深圳早高峰（07:45–09:15）真实客流控制大站 & 潮汐拥堵估算参数（诚实标注估算，非实时 API）
    const PEAK_HEAVY_ORIGIN = new Set(['固戍', '坪洲', '西乡', '五和', '民治', '白石龙', '清湖', '龙华', '布吉', '大芬', '木棉湾', '沙井']);
    const PEAK_MOD_ORIGIN = new Set(['翻身', '灵芝', '宝安中心', '坂田', '上梅林', '长岭陂', '上塘', '红山', '龙胜', '下水径', '杨美', '福永', '后瑞', '松岗', '桃园', '南山', '茶光', '西丽']);
    const PEAK_BUSY_DEST = new Set(['高新园', '深大', '科苑', '后海', '粤海门', '留仙洞', '车公庙', '购物公园', '会展中心', '福田', '岗厦', '岗厦北', '前海湾', '桂湾', '华为', '雅宝']);
    const isCoreJobBelt = ll => ll && ll[0] >= 113.86 && ll[0] <= 114.14 && ll[1] >= 22.48 && ll[1] <= 22.63;

    // 任意起点 -> 任意目的地（地标/商圈/小区/公交/地铁）的真实门到门通勤估时（支持平峰 / 早高峰切换）
    function routeToDest(originId, originCoord, originStation, destObj, opt) {
      if (!destObj || !validCoord(originCoord) || !validCoord(destObj.coord)) return null;
      if (getModeError(opt.mode)) return null;
      const { node: from, stations: originStations } = getOriginNodes(originId, originCoord, originStation);
      const destNodeInfo = resolveDestNode(destObj);
      const toNode = destNodeInfo.node;
      const distDirect = meter(originCoord, destObj.coord);
      const walkDirect = walk(distDirect);
      const isPeak = opt.peak === true;
      const crossesWater = (from.name === '企鹅岛') !== (destObj.name === '企鹅岛');
      const directWalk = () => {
        const mins = Math.max(3, walkDirect);
        return { minutes: mins, walk: mins, legs: [], label: '直接步行', same: true, peak: isPeak, peakExtra: 0, peakDetail: '' };
      };
      const markExtreme = rt => (rt && rt.minutes > 180 ? { ...rt, extreme: true } : rt);

      // 距离在 1.1km 内（且不跨大铲湾海面）直接步行最快（不受高峰堵车影响）
      if (!crossesWater && distDirect <= 1100) {
        return directWalk();
      }

      const a = Math.max(opt.access, walk(meter(originCoord, from.coord)));
      const eNode = Math.max(opt.egress, walk(destNodeInfo.dist));

      if (opt.mode === 'rail') {
        const fromIsland = from.name === '企鹅岛';
        const toIsland = destObj.name === '企鹅岛';
        if (fromIsland && toIsland) return { minutes: a + eNode, walk: a + eNode, legs: [], label: '园区内步行', same: true, peak: isPeak, peakExtra: 0, peakDetail: '' };
        let destCandidates;
        if (toIsland) {
          destCandidates = [{ node: toNode, dist: 0 }];
        } else {
          const nearDest = nearbyDestRails(destObj.coord);
          const namedRail = railNames.has(destObj.name) ? nodes.get(destObj.name) : null;
          if (namedRail && meter(destObj.coord, namedRail.coord) <= 350 && !nearDest.some(x => x.node.name === namedRail.name)) {
            destCandidates = [{ node: namedRail, dist: meter(destObj.coord, namedRail.coord) }, ...nearDest];
          } else {
            destCandidates = nearDest;
          }
        }
        const origCandidates = fromIsland
          ? [{ node: from, dist: meter(originCoord, from.coord), island: true }]
          : originStations;

        let bestCand = null;
        for (const dItem of destCandidates) {
          const destRail = dItem.node;
          const destWalk = toIsland ? opt.egress : Math.max(opt.egress, walk(dItem.dist));
          if (!fromIsland && !railCache.has(destRail.name)) {
            railCache.set(destRail.name, rail.to(destRail.name, railCosts));
          }
          const railMap = fromIsland ? null : railCache.get(destRail.name);
          for (const oItem of origCandidates) {
            const fromRail = oItem.node;
            const fromWalk = oItem.island ? a : Math.max(opt.access, walk(oItem.dist));
            let r;
            if (oItem.island) {
              if (!islandCache.has(destRail.name)) islandCache.set(destRail.name, rail.fromIsland(destRail.name, railCosts));
              r = islandCache.get(destRail.name);
            } else {
              r = railMap.get(fromRail.name);
            }
            if (!r) continue;
            const w = fromWalk + destWalk;
            let peakExtra = 0, peakDetail = '';
            if (isPeak && !r.sameStation) {
              const origName = fromRail.name;
              const entryQ = PEAK_HEAVY_ORIGIN.has(origName) ? 7 : PEAK_MOD_ORIGIN.has(origName) ? 4 : 2;
              const xferQ = Math.max(0, (r.legs?.length || 1) - 1) * 2;
              const exitQ = PEAK_BUSY_DEST.has(destRail.name) ? 3 : 1;
              peakExtra = entryQ + xferQ + exitQ;
              const reasons = [];
              if (entryQ >= 7) reasons.push(`${origName}站早高峰限流排队`);
              else if (entryQ >= 4) reasons.push(`${origName}站进站较挤`);
              if (xferQ > 0) reasons.push('换乘拥挤');
              if (exitQ >= 3) reasons.push(`${destRail.name}站出站高峰`);
              peakDetail = `早高峰估算 +${peakExtra}分（${reasons.join('·') || '早高峰进出站缓冲'}）`;
            }
            const totalMin = r.minutes + w + peakExtra;
            const cand = {
              ...r, walk: w, minutes: totalMin,
              peak: isPeak, peakExtra, peakDetail,
              origin: fromRail.name,
              terminal: destRail.name,
              label: r.sameStation ? '同站步行' : r.legs.map(l => Object.hasOwn(timing.lines, l.line) ? l.line + '号线' : l.line).join('→'),
            };
            if (
              !bestCand ||
              cand.minutes < bestCand.minutes ||
              (cand.minutes === bestCand.minutes && (cand.transfers || 0) < (bestCand.transfers || 0)) ||
              (cand.minutes === bestCand.minutes && (cand.transfers || 0) === (bestCand.transfers || 0) && cand.walk < bestCand.walk)
            ) {
              bestCand = cand;
            }
          }
        }
        if (!bestCand) return null;
        if (!crossesWater && distDirect <= 3500 && walkDirect < bestCand.minutes) return directWalk();
        return markExtreme(bestCand);
      }

      if (opt.mode === 'drive') {
        const sec = travel.driving?.durations?.[from.i]?.[toNode.i];
        const dist = travel.driving?.distances?.[from.i]?.[toNode.i];
        if (sec == null || dist == null) return null;
        const dFromM = meter(originCoord, from.coord);
        const dToM = destNodeInfo.dist;
        let extraRoadM = 0;
        if (from.i === toNode.i) {
          extraRoadM = Math.round(distDirect * 1.25);
        } else {
          if (dFromM > 200) extraRoadM += Math.round(dFromM * 1.25);
          if (dToM > 200) extraRoadM += Math.round(dToM * 1.25);
        }
        // 起点/终点到最近路网锚点的接驳段按市区支路约 25 km/h 车行换算，不再误按步行速度叠加
        const extraSec = extraRoadM > 0 ? Math.round(extraRoadM / (25 * 1000 / 3600)) : 0;
        const totalSec = sec + extraSec;
        const totalDist = dist + extraRoadM;
        const baseDrive = Math.ceil(totalSec / 60);
        const driveWalk = Math.min(4, opt.access) + Math.min(4, opt.egress);
        let peakExtra = 0, peakDetail = '';
        if (isPeak) {
          const inbound = isCoreJobBelt(destObj.coord);
          const mult = inbound ? (totalDist >= 5000 ? 1.55 : 1.35) : 1.25;
          const parkQueue = inbound && totalDist >= 5000 ? 6 : 4;
          const peakDrive = Math.ceil((totalSec / 60) * mult) + parkQueue;
          peakExtra = Math.max(4, peakDrive - baseDrive);
          peakDetail = `早高峰估算 +${peakExtra}分（${inbound ? '进核心办公区潮汐拥堵' : '早高峰常规路况'}，点高德可核实测）`;
        }
        return markExtreme({
          minutes: baseDrive + driveWalk + peakExtra, seconds: totalSec, meters: totalDist, walk: driveWalk,
          legs: [], peak: isPeak, peakExtra, peakDetail,
          label: `${isPeak ? '早高峰驾车' : '驾车'} ${(totalDist / 1000).toFixed(1)}km`,
        });
      }

      // Bus
      if (!travel?.bus?.stops) return null;
      if (from.i === toNode.i) return { minutes: a + eNode, walk: a + eNode, legs: [], label: '同点步行', same: true, peak: isPeak, peakExtra: 0, peakDetail: '' };
      const key = `${from.name}|${toNode.name}`;
      if (!busCache.has(key)) {
        const possible = global.busOptions(travel, from.i, toNode.i);
        busCache.set(key, [possible.direct, possible.transfer].filter(Boolean));
      }
      const best = busCache.get(key).flatMap(r => {
        const w = Math.max(a, walk(r.fromMeters || 0)) + Math.max(eNode, walk(r.toMeters || 0)) + walk(r.transferMeters || 0);
        const shuttle = r.shuttle && (timing.shuttles || []).find(s => r.legs.some(l => l.line === s.line));
        if (r.shuttle && !shuttle) return [];
        const wait = shuttle ? shuttle.wait : 5 * r.legs.length;
        const ride = shuttle ? shuttle.ride : Math.ceil(r.estimatedRide);
        const peakExtra = isPeak ? Math.ceil(ride * 0.35) + 3 : 0;
        const peakDetail = isPeak ? `早高峰估算 +${peakExtra}分（路面拥堵与候车缓冲）` : '';
        return [{ ...r, ride, wait, walk: w, minutes: ride + wait + w + peakExtra, peak: isPeak, peakExtra, peakDetail, label: r.legs.map(l => l.line).join('→') }];
      }).sort((x, y) => x.minutes - y.minutes)[0];
      if (best && !crossesWater && distDirect <= 3500 && walkDirect < best.minutes) return directWalk();
      return markExtreme(best || null);
    }

    function nearbyFacilities(coord, category = '') {
      if (!validCoord(coord)) return [];
      return locatedFacilities
        .filter(item => !category || item.category === category)
        .map(item => ({ ...item, meters: meter(coord, item.location.gcj02), osmUrl: osmURL(item) }))
        .filter(item => Number.isFinite(item.meters) && item.meters >= 0 && item.meters <= 2500)
        .sort((a, b) => a.meters - b.meters || a.id.localeCompare(b.id))
        .slice(0, 5);
    }

    function filterRents(rawRents, housingTypesFallback, state, personalEntry, mergeByBucket = false) {
      const list = [];

      if (personalEntry?.monthly > 0) {
        list.push({
          type: housingTypesFallback?.[0] || 'modernEstate',
          room: personalEntry.rooms || 1,
          low: personalEntry.monthly, median: personalEntry.monthly, high: personalEntry.monthly,
          sqm: personalEntry.sqm ? [personalEntry.sqm, personalEntry.sqm] : null,
          grain: 'personal', period: personalEntry.observed || '我的记录',
          basis: '我实地看房记录的报价', source: '', sourceName: '我的看房笔记',
        });
      }

      for (const r of rawRents || []) {
        list.push(r);
      }

      const tier = { personal: 0, official_affordable: 1, project: 2, band: 3, market: 4 };
      let result;
      if (mergeByBucket) {
        // 片区级汇总：同类同居室自动合并为一个清晰区间，并剔除明显单床位低价噪点（如 ¥900 混入 ¥3200–8500）
        const buckets = new Map();
        for (const r of list) {
          if (r.grain === 'market' && r.median < 1100 && list.some(x => x.grain === 'market' && x.room === r.room && x.median >= 2000)) continue;
          const k = `${r.type}|${r.room}|${r.grain}`;
          const prev = buckets.get(k);
          if (!prev) {
            buckets.set(k, { ...r, count: 1, _meds: [r.median] });
          } else {
            prev.low = Math.min(prev.low, r.low);
            prev.high = Math.max(prev.high, r.high);
            prev._meds.push(r.median);
            prev.count++;
            if (r.sqm && prev.sqm) prev.sqm = [Math.min(prev.sqm[0], r.sqm[0]), Math.max(prev.sqm[1], r.sqm[1])];
          }
        }
        result = [...buckets.values()].map(b => {
          b._meds.sort((a, c) => a - c);
          b.median = b._meds[Math.floor(b._meds.length / 2)];
          delete b._meds;
          return b;
        });
        // 若片区已有更精准的分房型挂牌/行情，隐藏泛泛的 mixed 兜底行避免混杂
        if (result.some(r => r.type !== 'mixed')) {
          result = result.filter(r => r.type !== 'mixed');
        }
      } else {
        const dedup = new Map();
        for (const r of list) {
          const k = `${r.grain}|${r.type}|${r.room}|${r.low}|${r.high}|${r.basis}`;
          if (!dedup.has(k)) dedup.set(k, r);
        }
        result = [...dedup.values()];
      }

      const sorted = result.sort((a, b) => (tier[a.grain] ?? 9) - (tier[b.grain] ?? 9) || a.room - b.room || a.median - b.median);
      const best = sorted[0] || null;
      const withinBudget = !state.budget || (best ? best.low <= state.budget : true);
      return { best, all: sorted, withinBudget };
    }

    // 板块级「非必要溢价」模型（15分钟步行圈 + ±5分钟同程 + ≥3 处圈外同口径对比）
    function evaluatePlatePremiums(plateRows, dest1, dest2, state) {
      const WALK_LIMIT = 15, TIME_WINDOW = 5, MIN_PEERS = 3;
      const usedSet = new Set(state.usedHubs || []);

      const walkTo = (coord, targetCoord, name) => {
        if (!validCoord(coord) || !validCoord(targetCoord)) return null;
        return { name, walk: walk(meter(coord, targetCoord)) };
      };

      // 找出每个重点园区物理坐落所在的板块（距离 ≤ 1.6km 才归属，避免隔海的企鹅岛误判到宝中）
      const hubHomePlate = new Map();
      for (const h of hubNodes) {
        const home = plateRows.reduce((a, b) => meter(a.plate.coord, h.coord) <= meter(b.plate.coord, h.coord) ? a : b);
        if (meter(home.plate.coord, h.coord) <= 1600) hubHomePlate.set(h.name, home.plate.id);
      }

      const walkingSites = new Map();
      for (const row of plateRows) {
        row.premium = { status: 'no-work', reason: '先设目的地', hub: null, own: null, median: null, extra: null, count: 0, alternatives: [] };
        if (!dest1) continue;
        // 仅采样本板块锚点及 1.8km 内的真实居住子点，避免隔海的企鹅岛误计入坪洲步行 0 分！
        const sampleCoords = [
          row.plate.coord,
          ...row.childRows
            .filter(c => c.place.id !== 'e-island' && validCoord(c.place.coord) && meter(row.plate.coord, c.place.coord) <= 1800)
            .map(c => c.place.coord),
        ].filter(validCoord);
        const nearby = hubNodes.map(h => {
          const minWalk = Math.min(...sampleCoords.map(c => walk(meter(c, h.coord))));
          const insidePlate = hubHomePlate.get(h.name) === row.plate.id;
          return { name: h.name, walk: insidePlate ? Math.min(minWalk, 10) : minWalk, insidePlate };
        }).filter(x => x.insidePlate || x.walk <= WALK_LIMIT).sort((a, b) => a.walk - b.walk || a.name.localeCompare(b.name, 'zh'));
        walkingSites.set(row, nearby);
      }
      if (!dest1) return;

      const simCommute = (a, b) =>
        a.route && b.route && Math.abs(a.route.minutes - b.route.minutes) <= TIME_WINDOW &&
        (!dest2 || (a.route2 && b.route2 && Math.abs(a.route2.minutes - b.route2.minutes) <= TIME_WINDOW));
      const noSlower = (a, b) =>
        a.route && b.route && a.route.minutes <= b.route.minutes &&
        (!dest2 || (a.route2 && b.route2 && a.route2.minutes <= b.route2.minutes));

      const stdSqm = state.sqm > 0 ? state.sqm : (state.room === '2' ? 60 : state.room === '3' ? 85 : 35);

      // 辅助：检查「同通勤时长（±10分）全城高溢价」（与「↘可捡漏」的 -12% 逻辑对称，覆盖豪宅/学区/景观/核心商圈贵出 ≥20% 的片区）
      const checkCitywidePeerPremium = row => {
        const res = row.premium;
        const myUnit = row.plate.unitPrice;
        if (!myUnit || !row.route || (dest2 && !row.route2)) return false;
        const peers = plateRows.filter(other =>
          other !== row && other.plate.unitPrice > 0 && other.route &&
          Math.abs(other.route.minutes - row.route.minutes) <= 10 &&
          (!dest2 || (other.route2 && Math.abs(other.route2.minutes - row.route2.minutes) <= 10))
        );
        if (peers.length < 4) return false;
        const vals = peers.map(p => p.plate.unitPrice).sort((a, b) => a - b);
        const mid = Math.floor(vals.length / 2);
        const medUnit = Math.round(vals.length % 2 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2);
        const extraUnit = myUnit - medUnit;
        const pct = Math.round((extraUnit / medUnit) * 100);
        if (pct < 20 || extraUnit < 12) return false;
        const cheaperPeers = peers
          .filter(o => o.plate.unitPrice < myUnit && noSlower(o, row) && o.eligible)
          .sort((a, b) => a.plate.unitPrice - b.plate.unitPrice || a.route.minutes - b.route.minutes)
          .slice(0, 2);
        if (!cheaperPeers.length) return false;
        res.status = 'premium';
        res.kind = 'peer';
        res.pct = pct;
        res.count = peers.length;
        res.medianUnit = medUnit;
        res.median = medUnit * stdSqm;
        res.extraUnit = extraUnit;
        res.extra = Math.round(extraUnit * stdSqm);
        res.stdSqm = stdSqm;
        res.alternatives = cheaperPeers.map(o => ({
          id: o.plate.id, name: o.plate.name, unitPrice: o.plate.unitPrice,
          minutes: o.route.minutes, future: o.route2?.minutes ?? null,
        }));
        res.reason = `同通勤时长（±10分）其他片区均价中位 ${medUnit}元/㎡，本片区高出 ${extraUnit}元/㎡（+${pct}%），按 ${stdSqm}㎡ 折合每月多付约 ¥${money(res.extra)}（多为豪宅/学区/核心商圈溢价）`;
        return true;
      };

      for (const row of plateRows) {
        const res = row.premium;
        const prox = walkingSites.get(row) || [];
        const own1 = walkTo(row.plate.coord, dest1.coord, dest1.name);
        const own2 = dest2 ? walkTo(row.plate.coord, dest2.coord, dest2.name) : null;
        const ownList = [own1 && { ...own1, secondary: false }, own2 && { ...own2, secondary: true }].filter(Boolean).sort((a, b) => a.walk - b.walk);
        res.own = ownList[0] || null;

        if (res.own && res.own.walk <= WALK_LIMIT) {
          res.status = 'direct';
          res.reason = res.own.secondary ? '备选工作地在 15 分钟步行圈内' : '目的地在 15 分钟步行圈内';
          continue;
        }
        const usedHub = prox.find(h => usedSet.has(h.name));
        res.hub = usedHub || prox[0] || null;
        if (usedHub) {
          res.status = 'used';
          res.reason = `你标记了常去「${usedHub.name}」，不计入高溢价`;
          continue;
        }
        if (!res.hub) {
          if (!checkCitywidePeerPremium(row)) {
            res.status = 'no-hub';
            res.reason = '在 10 大园区 15 分钟步行圈外，且未明显高于同通勤时长中位';
          }
          continue;
        }

        res.status = 'unknown';
        if (!row.route || (dest2 && !row.route2)) {
          res.reason = '缺少到目的地的通勤估时';
          continue;
        }

        // 同程圈外板块单价（元/㎡·月）对比：全城 98 片区统一口径，统计更公平！
        const myUnit = row.plate.unitPrice;
        const peers = plateRows.filter(other =>
          other !== row && other.plate.unitPrice > 0 && simCommute(other, row) &&
          !(walkingSites.get(other) || []).some(h => h.name === res.hub.name)
        );
        res.count = peers.length;
        if (!myUnit || peers.length < MIN_PEERS) {
          if (!checkCitywidePeerPremium(row)) {
            res.reason = `同程圈外对照不足 3 处（当前 ${peers.length} 处）`;
          }
          continue;
        }
        const vals = peers.map(p => p.plate.unitPrice).sort((a, b) => a - b);
        const mid = Math.floor(vals.length / 2);
        const medUnit = Math.round(vals.length % 2 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2);
        const extraUnit = myUnit - medUnit;
        res.median = medUnit * stdSqm;
        res.medianUnit = medUnit;

        if (extraUnit <= 4) {
          if (!checkCitywidePeerPremium(row)) {
            res.status = 'no-extra';
            res.extra = 0;
            res.extraUnit = 0;
            res.reason = `本片区参考单价（${myUnit}元/㎡）未明显高于同程圈外中位（${medUnit}元/㎡）`;
          }
          continue;
        }

        const cheaperPeers = peers
          .filter(o => o.plate.unitPrice < myUnit && noSlower(o, row) && o.eligible)
          .sort((a, b) => a.plate.unitPrice - b.plate.unitPrice || a.route.minutes - b.route.minutes)
          .slice(0, 2);

        res.alternatives = cheaperPeers.map(o => ({
          id: o.plate.id, name: o.plate.name, unitPrice: o.plate.unitPrice,
          minutes: o.route.minutes, future: o.route2?.minutes ?? null,
        }));

        if (!cheaperPeers.length) {
          if (!checkCitywidePeerPremium(row)) {
            res.status = 'tradeoff';
            res.reason = `单价高于同通勤时长片区中位（${medUnit}元/㎡），但附近暂缺更便宜且不增时的替代片区`;
          }
          continue;
        }

        res.status = 'premium';
        res.kind = 'hub';
        res.extraUnit = extraUnit;
        res.extra = Math.round(extraUnit * stdSqm);
        res.stdSqm = stdSqm;
        res.reason = `邻近「${res.hub.name}」但你不到此上班，同通勤时长下比其他片区中位（${medUnit}元/㎡）贵 ${extraUnit} 元/㎡（按 ${stdSqm}㎡ 折合约 ¥${money(res.extra)}/月）`;
      }
    }

    function normalizedWeights(rawWeights) {
      const w = rawWeights || { commute: 30, rent: 30, environment: 20, convenience: 20 };
      const vals = FIT_KEYS.map(k => {
        const n = Number(w[k]);
        return Number.isFinite(n) && n >= 0 ? n : 20;
      });
      const sum = vals.reduce((s, n) => s + n, 0) || 100;
      return {
        commute: vals[0] / sum,
        rent: vals[1] / sum,
        environment: vals[2] / sum,
        convenience: vals[3] / sum,
      };
    }

    function commuteScoreFor(minutes, limit, lineCount, route2, limit2) {
      const lim = Math.max(15, Number(limit) || 50);
      const ratio = minutes / lim;
      let base = ratio <= 1 ? (100 - 44 * ratio) : (56 - 55 * (ratio - 1));
      if (lineCount >= 2) base += 4;
      if (route2 && limit2 > 0) {
        const r2 = route2.minutes / Math.max(15, limit2);
        const s2 = r2 <= 1 ? (100 - 44 * r2) : (56 - 55 * (r2 - 1));
        base = base * 0.72 + s2 * 0.28;
      }
      return bound(Math.round(base));
    }

    function assessFit(row, state, plateRooms = [], hasWork = false) {
      const nw = normalizedWeights(state.weights);
      const pl = row.plate;
      const entry = row.entry;
      const dims = {};
      const lines = pl.lines || [];
      const facCats = new Set(pl.facCats || []);

      // 1. 通勤便利分（设目的地后按真实路网精确计分；无路线/模式不支持时诚实标 0 分；未设时按地铁覆盖预估）
      if (row.route) {
        const sc = commuteScoreFor(row.route.minutes, state.limit, lines.length, row.route2, state.limit2);
        let why = `${row.route.minutes}分${state.peak ? '(早高峰)' : ''} / 上限${state.limit}分`;
        if (lines.length >= 2) why += ` · ${lines.length}线换乘+4`;
        if (state.work2 && state.limit2 > 0 && row.route2) why += ` · 备选地${row.route2.minutes}分`;
        dims.commute = { value: `${row.route.minutes}分`, why, score: sc, estimated: false, verified: false };
      } else if (hasWork) {
        const why = row.routeIssue === 'mode-unsupported'
          ? '当前浏览器暂不支持该模式离线解压'
          : (state.mode === 'bus' ? '暂无公交路线（可切地铁或驾车）' : '暂无可达路线');
        dims.commute = { value: '无路线', why, score: 0, estimated: false, verified: false };
      } else {
        const estSc = lines.length >= 3 ? 84 : lines.length === 2 ? 76 : lines.length === 1 ? 66 : 44;
        const why = lines.length ? `预估 · ${lines.length}条地铁覆盖（设工作地后精准算分）` : '预估 · 暂无地铁直达（设工作地后精准算分）';
        dims.commute = { value: lines.length ? `${lines.length}条地铁` : '无地铁', why, score: estSc, estimated: true, verified: false };
      }

      // 2. 租金性价比分（预算比对 / 全城单价性价比 + 市场捡漏/暴涨修正；非必要高溢价由 premiumPenalty 单独扣减不重复计）
      const stdSqm = state.sqm > 0 ? state.sqm : (state.room === '2' ? 60 : state.room === '3' ? 85 : 35);
      const estMonthly = row.estMonthly || (pl.unitPrice ? Math.round(pl.unitPrice * stdSqm) : (row.rent ? row.rent.low : null));
      let rentSc = 62;
      let rentWhy = '';
      if (state.budget > 0 && estMonthly) {
        const ratio = estMonthly / state.budget;
        rentSc = ratio <= 1 ? (100 - 38 * ratio) : (62 - 65 * (ratio - 1));
        const diff = state.budget - estMonthly;
        rentWhy = diff >= 0 ? `估约¥${money(estMonthly)} · 预算内余¥${money(diff)}` : `估约¥${money(estMonthly)} · 超预算¥${money(-diff)}`;
      } else if (pl.unitPrice) {
        rentSc = 118 - pl.unitPrice * 0.66;
        rentWhy = `${pl.unitPrice}元/㎡ · 全市性价比预估（填预算更精准）`;
      } else {
        rentWhy = '暂无租金参考';
      }
      if (row.arbitrage.status === 'opportunity') { rentSc += 8; rentWhy += ' · 可捡漏+8'; }
      else if (row.trend?.yoy != null && row.trend.yoy <= -5) { rentSc += 4; rentWhy += ' · 降租+4'; }
      if (row.trend?.yoy != null && row.trend.yoy >= 15) { rentSc -= 6; rentWhy += ' · 暴涨-6'; }
      dims.rent = {
        value: estMonthly && (state.sqm > 0 || state.budget > 0) ? `约¥${money(estMonthly)}` : `${pl.unitPrice}元/㎡`,
        why: rentWhy,
        score: bound(Math.round(rentSc)),
        estimated: !(state.budget > 0),
        verified: false,
      };

      // 3. 宜居环境分（实看房源星评 > 笔记星评 > 启动期预计算的五维甜点曲线客观分：城市面貌30% + 居住松紧20% + 可达公园亲水20% + 安静度15% + 空气微环境15%）
      const envMeta = envMetaByPlateId.get(pl.id) || {
        estEnvScore: 68, estConvScore: 68, envPros: [], envCons: [], convPros: [], convCons: [], subScores: null,
      };
      const envPros = envMeta.envPros;
      const envCons = envMeta.envCons;
      const estEnvScore = envMeta.estEnvScore;
      const envSummary = [...envPros.slice(0, 2), ...envCons.slice(0, 2)].join(' · ') || '看房后自动替换为实测分';

      const roomComfortStars = plateRooms.flatMap(r => [r.stars?.light, r.stars?.quiet, r.stars?.appliance]).filter(n => Number.isInteger(n));
      if (roomComfortStars.length) {
        const avg = roomComfortStars.reduce((s, n) => s + n, 0) / roomComfortStars.length;
        dims.environment = {
          value: `实看${avg.toFixed(1)}★`,
          why: `实看 ${plateRooms.length} 套房源均分（采光/隔音/水电）`,
          score: bound(Math.round(avg * 20)),
          estimated: false, verified: true, stars: Number(avg.toFixed(1)),
          pros: envPros, cons: envCons, subScores: envMeta.subScores,
        };
      } else if (Number.isInteger(entry?.environment)) {
        dims.environment = {
          value: `实看${entry.environment}★`,
          why: `看房笔记实评${entry.observed ? ' · ' + entry.observed : ''}`,
          score: bound(entry.environment * 20),
          estimated: false, verified: true, stars: entry.environment,
          pros: envPros, cons: envCons, subScores: envMeta.subScores,
        };
      } else {
        dims.environment = {
          value: `${estEnvScore}分`,
          why: `预估 · ${envSummary}`,
          score: estEnvScore,
          estimated: true, verified: false, stars: null,
          pros: envPros, cons: envCons, subScores: envMeta.subScores,
        };
      }

      // 4. 生活便利分（实看步行/生活星评 > 笔记星评 > 启动期预计算的三维边际递减分：地铁40% + 日常配套35% + 商圈25%）
      const convPros = envMeta.convPros;
      const convCons = envMeta.convCons;
      const estConvScore = envMeta.estConvScore;

      const roomConvStars = plateRooms.flatMap(r => [r.stars?.walk, r.stars?.life]).filter(n => Number.isInteger(n));
      if (roomConvStars.length) {
        const avg = roomConvStars.reduce((s, n) => s + n, 0) / roomConvStars.length;
        dims.convenience = {
          value: `实看${avg.toFixed(1)}★`,
          why: `实看 ${plateRooms.length} 套房源均分（步行/吃饭快递）`,
          score: bound(Math.round(avg * 20)),
          estimated: false, verified: true, stars: Number(avg.toFixed(1)),
          pros: convPros, cons: convCons,
        };
      } else if (Number.isInteger(entry?.convenience)) {
        dims.convenience = {
          value: `实看${entry.convenience}★`,
          why: `看房笔记实评${entry.observed ? ' · ' + entry.observed : ''}`,
          score: bound(entry.convenience * 20),
          estimated: false, verified: true, stars: entry.convenience,
          pros: convPros, cons: convCons,
        };
      } else {
        dims.convenience = {
          value: `${estConvScore}分`,
          why: `预估 · ${convPros.slice(0, 3).join(' · ') || '基础生活配套'}`,
          score: estConvScore,
          estimated: true, verified: false, stars: null,
          pros: convPros, cons: convCons,
        };
      }

      const livableScore = bound(Math.round((dims.environment.score + dims.convenience.score) / 2));

      const p = row.premium;
      const premiumPenalty = p?.status === 'premium' && p.extra > 0 && p.median > 0
        ? Math.min(10, Math.round(40 * p.extra / p.median))
        : 0;
      const weighted = FIT_KEYS.reduce((s, k) => s + nw[k] * dims[k].score, 0);
      const total = bound(Math.round(weighted) - premiumPenalty);
      const verified = dims.environment.verified || dims.convenience.verified;

      // 生成一句话亮点，直接用于悬浮推荐榜与悬停速览卡
      const highlights = [];
      if (row.route) highlights.push(`通勤${row.route.minutes}分`);
      if (row.arbitrage.status === 'opportunity') highlights.push('↘可捡漏');
      else if (dims.rent.score >= 80) highlights.push('租金友好');
      if (dims.environment.verified) highlights.push(`实看${dims.environment.stars}★`);
      else if (dims.environment.score >= 82) highlights.push(pl.urbanTier === 'garden_prime' ? '花园宜居' : '环境舒适');
      else if (facCats.has('park')) highlights.push('近公园');
      if (pl.malls?.length) highlights.push(`近${pl.malls[0].name}`);
      else if (lines.length >= 2) highlights.push(`${lines.length}线地铁`);
      const topReason = highlights.slice(0, 2).join(' · ') || `${pl.unitPrice}元/㎡`;

      const weakest = FIT_KEYS.map(k => ({ k, sc: dims[k].score })).sort((a, b) => a.sc - b.sc)[0];
      const topWeakness = weakest && weakest.sc < 62 ? `${FIT_NAMES[weakest.k]}偏弱(${weakest.sc}分)` : '';

      return {
        dimensions: dims,
        livable: { score: livableScore, envScore: dims.environment.score, convScore: dims.convenience.score },
        total,
        low: total,
        high: total,
        count: FIT_KEYS.length,
        verified,
        premiumPenalty,
        rangeText: `${total}分`,
        topReason,
        topWeakness,
      };
    }

    // V5 一房一卡真实全成本 + 红灯排雷 + 个性化权重打分器
    function scoreRoom(room, state, plateRow) {
      const nw = normalizedWeights(state.weights);
      const baseRent = Math.max(0, Number(room.rent) || 0);
      const mgmtFee = Math.max(0, Number(room.mgmtFee) || 0);
      const netFee = Math.max(0, Number(room.netFee) || 0);
      const utilityExtra = room.utilityMode === 'commercial' ? 220 : (room.utilityMode === 'custom' ? Math.max(0, Number(room.utilityExtra) || 0) : 0);
      const agencyFee = Math.max(0, Number(room.agencyFee) || 0);
      const agencyMonthly = Math.round(agencyFee / 12);
      const hiddenMonthly = mgmtFee + netFee + utilityExtra + agencyMonthly;
      const trueMonthly = baseRent + hiddenMonthly;

      // 通勤分：若填了实测步行时间，自动按 (实测步行 - 5) 修正片区通勤估时
      let commuteMin = plateRow?.route?.minutes ?? null;
      if (commuteMin != null && Number.isFinite(room.walkMin)) {
        commuteMin = Math.max(5, commuteMin + (room.walkMin - 5));
      }
      const commuteSc = commuteMin != null
        ? commuteScoreFor(commuteMin, state.limit, plateRow?.plate?.lines?.length || 0, plateRow?.route2, state.limit2)
        : (plateRow?.fit?.dimensions?.commute?.score ?? 72);

      // 性价比分：按【真实月全成本】对比预算（或对比该片区同面积参考月租）
      const refSqm = Number(room.areaSqm) || (state.sqm > 0 ? state.sqm : 35);
      const refMonthly = state.budget > 0
        ? state.budget
        : (plateRow?.plate?.unitPrice ? Math.round(plateRow.plate.unitPrice * refSqm) : 3200);
      const rentRatio = trueMonthly > 0 && refMonthly > 0 ? trueMonthly / refMonthly : 1;
      const rentSc = bound(Math.round(rentRatio <= 1 ? (100 - 38 * rentRatio) : (62 - 65 * (rentRatio - 1))));

      const s = room.stars || {};
      const envVals = [s.light, s.quiet, s.appliance, s.landlord].filter(n => Number.isInteger(n));
      const convVals = [s.walk, s.life].filter(n => Number.isInteger(n));
      const allStars = [...envVals, ...convVals];
      const starsAvg = allStars.length ? Number((allStars.reduce((a, b) => a + b, 0) / allStars.length).toFixed(1)) : null;
      const envSc = envVals.length ? bound(Math.round((envVals.reduce((a, b) => a + b, 0) / envVals.length) * 20)) : (plateRow?.fit?.dimensions?.environment?.score ?? 70);
      const convSc = convVals.length ? bound(Math.round((convVals.reduce((a, b) => a + b, 0) / convVals.length) * 20)) : (plateRow?.fit?.dimensions?.convenience?.score ?? 70);

      const redFlags = Array.isArray(room.redFlags) ? room.redFlags : [];
      const redFlagPenalty = redFlags.length * 12;
      const weighted = nw.commute * commuteSc + nw.rent * rentSc + nw.environment * envSc + nw.convenience * convSc;
      const total = bound(Math.round(weighted) - redFlagPenalty);

      return {
        ...room,
        baseRent, mgmtFee, netFee, utilityExtra, agencyFee, agencyMonthly,
        hiddenMonthly, trueMonthly, commuteMin,
        redFlagPenalty, starsAvg, total,
        dims: { commute: commuteSc, rent: rentSc, environment: envSc, convenience: convSc },
        plateRow: plateRow || null,
      };
    }

    function compareToRef(row, refRow) {
      if (!refRow || !row || refRow.plate.id === row.plate.id) return [];
      const out = [];
      if (row.route && refRow.route) {
        const d = refRow.route.minutes - row.route.minutes;
        if (d !== 0) out.push({ better: d > 0, text: `通勤${d > 0 ? '少' : '多'}${Math.abs(d)}分` });
      }
      if (row.plate.unitPrice && refRow.plate.unitPrice) {
        const d = refRow.plate.unitPrice - row.plate.unitPrice;
        if (Math.abs(d) >= 3) out.push({ better: d > 0, text: `单价${d > 0 ? '低' : '高'}${Math.abs(d)}元/㎡` });
      }
      return out;
    }

    function evaluateAll(state, store) {
      const dest1 = resolveDestination(state.work);
      const dest2 = resolveDestination(state.work2);
      const plateRows = [];

      // Evaluate child places first so plates aggregate exact rents & signals
      const placeRowById = new Map();
      for (const p of atlas.places) {
        const entry = store.getEntry(p.id);
        const route = dest1 ? routeToDest(p.id, p.coord, p.station, dest1, state) : null;
        const route2 = dest2 ? routeToDest(p.id, p.coord, p.station, dest2, state) : null;
        const rentInfo = filterRents(p.rents, p.housingTypes, state, entry);
        placeRowById.set(p.id, {
          place: p, entry, route, route2,
          rent: rentInfo.best, rentsMatched: rentInfo.all, withinBudget: rentInfo.withinBudget,
          nearbyFacs: nearbyFacilities(p.coord),
          events: p.eventIds.map(id => eventById.get(id)).filter(Boolean),
          policies: p.policyIds.map(id => policyById.get(id)).filter(Boolean),
          risks: p.riskEventIds.map(id => riskById.get(id)).filter(Boolean),
        });
      }

      const isAffordableEvent = ev => ev?.type === '住房供应' || /(保租|公租|安居|配租)/.test(`${ev?.title || ''}${ev?.signalLabel || ''}${ev?.summary || ''}`);
      const isMarketTrack = state.housingTrack !== 'affordable';

      const buildMajorAlerts = (pl, trend, evs) => {
        const alerts = [];
        if (trend) {
          if (Number.isFinite(trend.yoy) && trend.yoy >= 15) {
            const pctStr = `+${Number(trend.yoy.toFixed(1))}%`;
            alerts.push({
              level: 'surge',
              priority: trend.yoy >= 20 ? 3 : 2,
              short: `暴涨 ${pctStr}`,
              title: `${trend.marketName || pl.name}近一年租金暴涨 ${pctStr}`,
              detail: `${trend.period} 商圈同户型挂牌同比大幅走高（环比 ${trend.mom > 0 ? '+' : ''}${trend.mom ?? 0}%），看房留意虚高要价`,
              date: trend.period,
              source: trend.url || '',
              sourceLabel: '行情',
            });
          } else if (Number.isFinite(trend.mom) && trend.mom >= 10) {
            const pctStr = `+${Number(trend.mom.toFixed(1))}%`;
            alerts.push({
              level: 'surge',
              priority: 2,
              short: `单月急涨 ${pctStr}`,
              title: `${trend.marketName || pl.name}近一月租金急涨 ${pctStr}`,
              detail: `${trend.period} 商圈同户型挂牌环比明显跳升，短期议价难度增加`,
              date: trend.period,
              source: trend.url || '',
              sourceLabel: '行情',
            });
          }
          if (Number.isFinite(trend.yoy) && trend.yoy <= -12) {
            const pctStr = `${Number(trend.yoy.toFixed(1))}%`;
            alerts.push({
              level: 'drop',
              priority: 2,
              short: `大跌 ${pctStr}`,
              title: `${trend.marketName || pl.name}近一年租金大跌 ${pctStr}`,
              detail: `${trend.period} 商圈同户型挂牌同比显著回调，看房可重点往下谈价`,
              date: trend.period,
              source: trend.url || '',
              sourceLabel: '行情',
            });
          } else if (Number.isFinite(trend.mom) && trend.mom <= -10) {
            const pctStr = `${Number(trend.mom.toFixed(1))}%`;
            alerts.push({
              level: 'drop',
              priority: 2,
              short: `单月骤降 ${pctStr}`,
              title: `${trend.marketName || pl.name}近一月租金骤降 ${pctStr}`,
              detail: `${trend.period} 商圈同户型挂牌环比急跌，可现场核实最新成交底价`,
              date: trend.period,
              source: trend.url || '',
              sourceLabel: '行情',
            });
          }
        }
        // 纳入核验过的重大变化事件（市场房模式下不以保租/公租/安居房配租作为异动提示）
        for (const ev of evs) {
          if (!['地铁开通', '产业迁移', '住房供应'].includes(ev.type)) continue;
          if (isMarketTrack && isAffordableEvent(ev)) continue;
          const level = ev.dir === 'tight' ? 'surge' : ev.dir === 'opportunity' ? 'drop' : 'event';
          alerts.push({
            level,
            priority: 1,
            short: ev.type,
            title: ev.title,
            detail: ev.summary || ev.signalLabel || '',
            date: ev.date || '',
            source: ev.source || '',
            sourceLabel: '原文',
          });
        }
        return alerts.sort((a, b) => b.priority - a.priority);
      };

      const modeError = getModeError(state.mode);

      for (const pl of atlas.plates) {
        const entry = store.getEntry(pl.id);
        const route = dest1 ? routeToDest(pl.id, pl.coord, pl.station, dest1, state) : null;
        const route2 = dest2 ? routeToDest(pl.id, pl.coord, pl.station, dest2, state) : null;
        let routeIssue = '';
        if (dest1) {
          if (modeError) routeIssue = 'mode-unsupported';
          else if (!route) routeIssue = 'unreachable';
          else if (route.minutes > 180) routeIssue = 'extreme';
        }

        const childRows = pl.placeIds.map(id => placeRowById.get(id)).filter(Boolean);
        const allMemberRows = pl.allMemberIds.map(id => placeRowById.get(id)).filter(Boolean);
        const allRents = allMemberRows.flatMap(r => r.place.rents || []);
        const allTypes = [...new Set(allMemberRows.flatMap(r => r.place.housingTypes || []))];
        const rentInfo = filterRents(allRents, allTypes, state, entry, true);

        const trendRoom = state.room || '1';
        const trend = pl.trend?.[trendRoom] || pl.trend?.['1'] || null;
        const evs = pl.eventIds.map(id => eventById.get(id)).filter(Boolean);
        const pols = pl.policyIds.map(id => policyById.get(id)).filter(Boolean);
        const risks = pl.riskIds.map(id => riskById.get(id)).filter(Boolean);
        // 市场房模式下，捡漏/谈价线索仅采纳市场自身信号（同比下跌、同程低价、办公外迁、市场降租），不以保租/公租/安居房配租作为线索
        const oppEvents = evs.filter(e => e.dir === 'opportunity' && (!isMarketTrack || !isAffordableEvent(e)));
        const tightEvents = evs.filter(e => e.dir === 'tight');
        const mixedEvents = evs.filter(e => e.dir === 'mixed');

        // Arbitrage scoring
        const reasons = [];
        let arbScore = 0;
        for (const ev of oppEvents) { arbScore += 2; reasons.push(`${ev.signalLabel}：${ev.summary}`); }
        if (trend && Number.isFinite(trend.yoy) && trend.yoy <= -3) {
          arbScore += 1;
          reasons.push(`商圈 ${trend.period} 同户型同比 ${trend.yoy}%`);
        }
        if (tightEvents.length) arbScore -= 2;

        let arbStatus = 'neutral', arbLabel = '平稳';
        if (arbScore >= 2 && !tightEvents.length) { arbStatus = 'opportunity'; arbLabel = '可捡漏'; }
        else if ((oppEvents.length && tightEvents.length) || mixedEvents.length) { arbStatus = 'mixed'; arbLabel = '有涨有跌'; }
        else if (tightEvents.length) { arbStatus = 'tight'; arbLabel = '较紧俏'; }
        else if (arbScore === 1) { arbStatus = 'watch'; arbLabel = '可关注'; }

        // Exclusions
        const exclusions = [];
        if (dest1) {
          if (routeIssue === 'mode-unsupported') exclusions.push('暂不支持该模式');
          else if (!route) exclusions.push(state.mode === 'bus' ? '暂无公交路线' : '暂无可达路线');
          else if (route.minutes > state.limit) exclusions.push('通勤超上限');
        }
        if (dest2 && state.limit2 > 0) {
          if (modeError) exclusions.push('备选暂不支持该模式');
          else if (!route2) exclusions.push(state.mode === 'bus' ? '备选暂无公交路线' : '备选暂无可达路线');
          else if (route2.minutes > state.limit2) exclusions.push('备选通勤超上限');
        }
        const stdSqm = state.sqm > 0 ? state.sqm : (state.room === '2' ? 60 : state.room === '3' ? 85 : 35);
        const estMonthly = state.sqm > 0 && pl.unitPrice ? Math.round(pl.unitPrice * state.sqm) : null;
        if (state.budget > 0) {
          const budgetMonthly = estMonthly != null
            ? estMonthly
            : (pl.unitPrice ? Math.round(pl.unitPrice * stdSqm) : (rentInfo.best ? rentInfo.best.low : null));
          if (budgetMonthly != null && budgetMonthly > state.budget) exclusions.push('超预算');
        }
        if (state.housingTypes.length < 4 && allTypes.length > 0 && !allTypes.some(t => state.housingTypes.includes(t))) {
          exclusions.push('房型不符');
        }
        if (state.verifiedOnly && !rentInfo.best) exclusions.push('缺挂牌记录');
        if (state.oppOnly && arbStatus !== 'opportunity' && arbStatus !== 'watch') exclusions.push('无议价线索');

        plateRows.push({
          plate: pl, entry, route, route2, routeIssue, estMonthly,
          density: pl.streetDensity ?? districtDensityByName.get(pl.district) ?? null,
          densityScope: pl.streetDensity != null ? 'street' : 'district',
          alerts: buildMajorAlerts(pl, trend, evs),
          rent: rentInfo.best, rentsMatched: rentInfo.all,
          childRows, trend, events: evs, policies: pols, risks,
          nearbyFacs: nearbyFacilities(pl.coord),
          arbitrage: { status: arbStatus, label: arbLabel, score: arbScore, reasons },
          exclusions,
          eligible: exclusions.length === 0,
        });
      }

      // Dynamic Peer Unit-Price Gap (±10 min commute) -> boosts Arbitrage Radar!
      if (dest1) {
        for (const row of plateRows) {
          if (!row.route || !row.plate.unitPrice) continue;
          const peers = plateRows.filter(o => o !== row && o.route && o.plate.unitPrice > 0 && Math.abs(o.route.minutes - row.route.minutes) <= 10)
            .map(o => o.plate.unitPrice).sort((a, b) => a - b);
          if (peers.length >= 4) {
            const med = peers[Math.floor(peers.length / 2)];
            const diff = med - row.plate.unitPrice;
            const pct = Math.round((diff / med) * 100);
            if (pct >= 12) {
              row.arbitrage.score += 2;
              row.arbitrage.reasons.push(`同通勤圈（±10分）均价中位 ${med}元/㎡，本板块低 ${diff}元/㎡（-${pct}%）`);
              if (row.arbitrage.status === 'neutral' || row.arbitrage.status === 'watch') {
                row.arbitrage.status = 'opportunity';
                row.arbitrage.label = '可捡漏';
              }
            }
          }
        }
      }

      evaluatePlatePremiums(plateRows, dest1, dest2, state);
      const rawRooms = typeof store.listRooms === 'function' ? store.listRooms() : [];
      const roomsByPlate = new Map();
      for (const rm of rawRooms) {
        if (!roomsByPlate.has(rm.plateId)) roomsByPlate.set(rm.plateId, []);
        roomsByPlate.get(rm.plateId).push(rm);
      }

      for (const row of plateRows) {
        row.fit = assessFit(row, state, roomsByPlate.get(row.plate.id) || [], Boolean(dest1));
      }

      const plateRowById = new Map(plateRows.map(r => [r.plate.id, r]));
      const scoredRooms = rawRooms
        .map(rm => scoreRoom(rm, state, plateRowById.get(rm.plateId)))
        .sort((a, b) => (b.total - a.total) || (a.trueMonthly - b.trueMonthly));
      const scoredByPlate = new Map();
      for (const sr of scoredRooms) {
        if (!scoredByPlate.has(sr.plateId)) scoredByPlate.set(sr.plateId, []);
        scoredByPlate.get(sr.plateId).push(sr);
      }

      const refRow = state.referenceId ? (plateRowById.get(state.referenceId) || plateRowById.get(placeById.get(state.referenceId)?.plateId) || null) : null;
      for (const row of plateRows) {
        row.rooms = scoredByPlate.get(row.plate.id) || [];
        row.refDeltas = refRow ? compareToRef(row, refRow) : [];
      }

      // V5 主线排序：设工作地后按个性化 0–100 综合推荐分高低排列并颁发 #1–#3 标识；未设终点前严禁输出远郊霸榜皇冠
      const eligiblePlates = plateRows.filter(r => r.eligible).sort((a, b) =>
        (b.fit.total - a.fit.total) ||
        (b.arbitrage.score - a.arbitrage.score) ||
        ((a.route?.minutes ?? 999) - (b.route?.minutes ?? 999)) ||
        ((a.plate.unitPrice ?? 999) - (b.plate.unitPrice ?? 999))
      );
      const topPlates = dest1 ? eligiblePlates.slice(0, 5) : [];
      const topRankById = dest1 ? new Map(eligiblePlates.slice(0, 3).map((r, i) => [r.plate.id, i + 1])) : new Map();

      // Compute plate field-mastery status (saved / visited / avg stars across plate, child estates, or V5 inspected rooms)
      for (const row of plateRows) {
        const entries = [row.entry, ...row.childRows.map(c => c.entry)].filter(Boolean);
        const anySaved = entries.some(e => e.saved);
        const visited = row.rooms.length > 0 || entries.some(e => e.monthly || e.environment || e.convenience || e.note);
        const roomStarAvgs = row.rooms.map(r => r.starsAvg).filter(n => Number.isFinite(n));
        const entryStars = entries.flatMap(e => [e.environment, e.convenience]).filter(n => Number.isInteger(n));
        const avgStar = roomStarAvgs.length
          ? Number((roomStarAvgs.reduce((s, n) => s + n, 0) / roomStarAvgs.length).toFixed(1))
          : (entryStars.length ? Number((entryStars.reduce((s, n) => s + n, 0) / entryStars.length).toFixed(1)) : null);
        row.mastery = { saved: anySaved, visited, avgStar, roomCount: row.rooms.length };
      }

      // Evaluate affordable rental housing projects (existing + upcoming) with live commute & area estimate
      // 跨区分散配租项目（multiDistrict）不伪造单点通勤分钟，诚实留空并在界面注明多区分散
      const affordableRows = (atlas.affordableProjects || []).map(pr => ({
        project: pr,
        route: (dest1 && !pr.multiDistrict) ? routeToDest(pr.id, pr.coord, pr.station, dest1, state) : null,
        route2: (dest2 && !pr.multiDistrict) ? routeToDest(pr.id, pr.coord, pr.station, dest2, state) : null,
        estMonthly: state.sqm > 0 && pr.unitPrice ? Math.round(pr.unitPrice * state.sqm) : null,
      }));
      const affRowById = new Map(affordableRows.map(r => [r.project.id, r]));
      for (const row of plateRows) {
        row.affordable = (row.plate.affordableIds || []).map(id => affRowById.get(id)).filter(Boolean);
      }

      return {
        dest1, dest2, hasWork: Boolean(dest1), modeError, refRow,
        plateRows, plateRowById, placeRowById,
        affordableRows, affRowById,
        eligiblePlates, topPlates, topRankById, scoredRooms,
      };
    }

    // 《文明 6》地标辐射圈：默认 30 分钟轨交直达；若因接驳/长步行（如企鹅岛、科兴）不足 6 个板块，自动顺延至 40/50 分钟并如实标注阈值
    const auraCache = new Map();
    function landmarkAura(landmarkId) {
      if (!landmarkId) return null;
      if (auraCache.has(landmarkId)) return auraCache.get(landmarkId);
      const lm = landmarkById.get(landmarkId);
      if (!lm) return null;
      const destObj = { name: lm.name, kind: '地标', coord: lm.coord };
      const walk15 = new Set();
      const timed = [];
      for (const pl of atlas.plates) {
        if (walk(meter(pl.coord, lm.coord)) <= 15) walk15.add(pl.id);
        const rt = routeToDest(pl.id, pl.coord, pl.station, destObj, { mode: 'rail', access: 5, egress: 5 });
        if (rt) timed.push([pl.id, rt.minutes]);
      }
      let minutes = 30;
      let ids = timed.filter(([, m]) => m <= 30).map(([id]) => id);
      if (ids.length < 6) {
        minutes = 40;
        ids = timed.filter(([, m]) => m <= 40).map(([id]) => id);
      }
      if (ids.length < 4) {
        minutes = 50;
        ids = timed.filter(([, m]) => m <= 50).map(([id]) => id);
      }
      const rail30 = new Set(ids);
      const timeMap = new Map(timed);
      const res = { landmark: lm, walk15, rail30, minutes, timeMap };
      auraCache.set(landmarkId, res);
      return res;
    }

    function discoverNext(evalResult, seenSet) {
      const pool = evalResult.eligiblePlates.filter(r => !seenSet.has(r.plate.id) && r.plate.id !== evalResult.refRow?.plate.id);
      if (!pool.length) return null;
      if (evalResult.refRow) {
        const better = pool.find(r => r.refDeltas.length && r.refDeltas.every(d => d.better))
          || pool.find(r => r.refDeltas.some(d => d.better));
        if (better) return better;
      }
      return pool[0];
    }

    return {
      nodes, hubNodes, QUICK_DESTS, ALIASES, GRAIN_LABELS, FIT_NAMES, FIT_KEYS,
      resolveDestination, searchDestinations, nearbyFacilities, evaluateAll, landmarkAura, discoverNext,
      scoreRoom, normalizedWeights, isModeReady, ensureModeReady, getModeError,
      plateById, placeById, landmarkById, eventById, policyById, facById, riskById, affById,
      microById, noiseById,
    };
  }

  global.createV3Engine = createEngine;
})(typeof window !== 'undefined' ? window : globalThis);
