/* 深圳租房新版视觉系统：塞尔达旷野色块地图 × Apple Maps 原生毛玻璃极简 UI */
(function (global) {
  'use strict';

  const THEME = {
    id: 'hyrule-apple',
    name: '旷野色块 × Apple 极简',
    css: {
      '--bg': '#ebe0c5',
      '--surface': '#ffffff',
      '--surface-elevated': 'rgba(255, 255, 253, 0.86)',
      '--surface-solid': '#fbfbf9',
      '--fill-subtle': 'rgba(118, 118, 128, 0.10)',
      '--fill-hover': 'rgba(118, 118, 128, 0.14)',
      '--fg': '#1d1d1f',
      '--fg-secondary': '#4a4a4e',
      '--muted': '#636368',
      '--hairline': 'rgba(0, 0, 0, 0.09)',
      '--hairline-strong': 'rgba(0, 0, 0, 0.16)',
      '--accent': '#005ec4',
      '--accent-ink': '#ffffff',
      '--accent-soft': 'rgba(0, 94, 196, 0.10)',
      '--ink-btn': '#1d1d1f',
      '--ink-btn-fg': '#ffffff',
      '--good': '#176c3d',
      '--good-soft': 'rgba(23, 108, 61, 0.10)',
      '--warm': '#b8331e',
      '--warm-soft': 'rgba(184, 51, 30, 0.10)',
      '--gold': '#7f4e00',
      '--gold-soft': 'rgba(196, 132, 16, 0.14)',
      '--radius-sheet': '18px',
      '--radius-group': '12px',
      '--radius-ctrl': '9px',
      '--radius-pill': '999px',
      '--shadow-sheet': '0 14px 44px rgba(34, 26, 15, 0.14), 0 1px 3px rgba(34, 26, 15, 0.07)',
      '--shadow-float': '0 6px 22px rgba(34, 26, 15, 0.12), 0 1px 2px rgba(34, 26, 15, 0.06)',
      '--shadow-seg': '0 1px 3px rgba(0, 0, 0, 0.10), 0 0.5px 1px rgba(0, 0, 0, 0.06)',
      '--blur': 'blur(8px) saturate(130%)',
    },
    map: {
      // 保留塞尔达旷野色块地图：暖羊皮纸底 + 鲜明海拉鲁大色块 + 清晰墨褐边界
      bg: '#ebe0c5',
      districtFill: '#e4d6b5',
      districtStroke: '#bba982',
      plateStroke: '#594834',
      clipOuterStroke: '#463726',
      selectedStroke: '#1d1d1f',
      selectedGlow: '#f2b838',
      selectedTint: 'rgba(255, 232, 166, 0.30)',
      // 地形退为“底纹参照”：山体只画绿色细点阵 + 虚线轮廓（与“区均估算”的白色斜纹区分），不抢数据色；水库用低饱和浅灰蓝
      mountainFill: '#64995c',
      mountainHatch: 'rgba(46, 94, 40, 0.55)',
      mountainStroke: 'rgba(67, 109, 60, 0.62)',
      mountainLabel: '#23421e',
      waterFill: '#c4dadb',
      waterStroke: '#93b6ba',
      waterLabel: '#265058',
      // 区均估算斜纹（数据诚实度：只有区级均价的片区罩一层白色细斜纹）
      estHatch: 'rgba(255, 252, 244, 0.78)',
      airportFill: '#d3c5a6',
      airportStroke: '#8d7a58',
      metroStroke: 'rgba(70, 55, 38, 0.25)',
      hatchBg: '#e1d5b8',
      hatchLine: '#c3b28e',
      destColor: '#d99a1e',
      destInk: '#241a0d',
      dest2Color: '#005ec4',
      routeGlow: '#fcfaf4',
      routeColor: '#005ec4',
      walkColor: '#176c3d',
      // 单一色系顺序色阶：颜色越深 = 数值越“重”，三种主视角各占一个色相，切换时不会互相混淆
      // 推荐分：浅麦 → 森绿（越绿越推荐）
      scoreColors: ['#ece4bd', '#c4d796', '#86b872', '#3e8a54'],
      // 租金：清透浅青绿（低价）→ 暖米黄 → 杏橙 → 砖红 → 深酒红（高价），破除全图单一红橙观感且保持亮度单调阶梯
      unitColors: ['#bdd8be', '#ebe0a6', '#e3ad68', '#c66743', '#8b352f'],
      // 通勤：靛蓝（近）→ 灰白（远），远处自然“淡出”
      commuteColors: ['#45579a', '#7a8bc5', '#b4bddf', '#e3e1dc'],
      // 宜居环境（综合噪音/污染/密度/山海公园绿化）：暖沙 → 淡麦 → 青绿 → 翡翠森绿
      envColors: ['#d9b796', '#d8d7a6', '#8ec4a6', '#2e856e'],
      // 生活便利（地铁/商圈/医疗商超配套）：浅纸 → 淡天蓝 → 晴蓝 → 钴蓝
      convColors: ['#e2d8c5', '#b4cde0', '#6da3cf', '#2b6cb0'],
      // 综合品质（宜居 + 便利）：暖灰 → 雾青 → 海沫绿 → 深青碧
      livableColors: ['#ddd0ba', '#b7d4c8', '#5fa99c', '#1f7368'],
      trendColors: ['#5da4c4', '#9ac5d4', '#dfd3b6', '#e6a86e', '#d66d54'],
      densityColors: ['#7ec28b', '#73b7c4', '#e3b457', '#d9785f'],
      // 色盲友好型「捡漏与溢价」色轴（青蓝 vs 橘红，避免红绿色盲下绿红坍缩）
      radarColors: {
        opportunity: '#2b9eb3',
        premium: '#d9644a',
        tight: '#c7523a',
        mixed: '#e5b84b',
        watch: '#67b7c4',
        neutral: '#e1d5b8',
      },
      affColors: {
        active: '#3b9b74',
        recent: '#5b93b8',
        upcoming: '#8c76c8',
        mixed: '#4c8fb8',
        none: '#e5dac0',
      },
      // Apple 风格克制胶囊，与羊皮纸色块地图无缝融合
      pillBg: 'rgba(255, 255, 252, 0.95)',
      pillBorder: 'rgba(54, 44, 31, 0.26)',
      pillText: '#1d1d1f',
      pillSub: '#594426',
      pillGood: '#176c3d',
      pillWarm: '#b8331e',
      activePillBg: '#1d1d1f',
      activePillBorder: '#ffffff',
      activePillText: '#ffffff',
      activePillSub: '#f6d476',
      radialRing: '#8b7a59',
      radialAxis: '#a89977',
      radialText: '#4c4030',
    },
  };

  global.NEXT_THEME = THEME;
})(typeof window !== 'undefined' ? window : globalThis);
