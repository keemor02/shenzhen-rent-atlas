# 工程优化与多 Agent 协作日志（DEVLOG）

> 本文档面向 Antigravity / Codex / Claude 等协作者，用于记录已完成的深度优化基线、实测瓶颈数据、开放探索方向与不可突破的工程底线。
> **阅读原则**：下文中的「观察线索与开放方向」仅用于对齐已知事实、避免重复踩坑，**不限定具体技术路线**——欢迎先自行 profiling，用更彻底或完全不同的架构思路来解题，只要拿**优化前后的实测数据**说话即可。

---

## 2026-12-04 · 基线快照（`v2.3` @ `665aa6a`）

### 一、前端渲染层已完成（避免重复投入）
- `app/map-camera.js` + `app/next/next-map.js` + `app/next/next-ui.js` + `app/next/next.css` 已完成首轮 GPU 合成层重构：
  - `#nx-svg` 已升级为带四周过扫缓冲（`120–220px`）的 CSS `matrix()` GPU 合成层平移/缩放；Chrome 2x/3x 高分屏实测 5x 近景纯拖动 GPU 栅格由 `1,156 ms` 降至 `1.7 ms`（手机端降至 `0.8 ms`）。
  - 近景 `<clipPath>` / `.plate-rim` / 区均斜纹已按当前视野动态裁剪（15x 深缩放下裁剪节点 `117 → 20`），并移除放大多边形的 `stroke-dasharray`。
  - 拖动期不再误触发 `150 ms` 中途重绘；移动端视野胶囊改读缓存 `topInset`，桌面悬停卡改为 `translate3d`。
- 对应护栏测试已固化在 `tests/next.test.cjs`（当前全套 `node --test` 共 25 项全绿）。

---

### 二、底层引擎 / 数据管线 / 本机后端的实测体量与开放优化空间

本项目线上为静态站（Cloudflare Pages + GitHub Pages），没有云端数据库；但**计算引擎、构建与数据编码、本机联网后端（`launcher.py`）和自动数据巡检**构成了实质的“底层/后端层”，目前仍有明显可深挖的空间：

| 模块 | 当前实测基线 | 已观察到的瓶颈线索（仅供参考，不限解法） |
|---|---|---|
| **首屏与分包体积** (`tools/build_data.cjs`, `tools/build.cjs`, `tools/build_web.cjs`) | `index.html` 离线单文件 `2,087.5 KB`；`dist/index.html` `1,223.2 KB`（gzip `296.9 KB`）；`data/atlas-v3.json` `666.0 KB`；`chunk-bus.json` `1,061.9 KB`；`chunk-drive.json` `702.6 KB` | 1. 117 个片区共 `6,336` 个多边形顶点 + 10 个行政区 `1,992` 个顶点，是否存在无损视觉精度下的几何简化/坐标精度收敛，可同时减小包体积与停稳后 GPU 栅格耗时？<br>2. JSON 字段结构与公交/驾车矩阵编码是否还能进一步压缩或增量按需加载？<br>3. 首屏 `dist/index.html` 是否能进一步瘦身，缩短弱网/手机端 TTI？ |
| **评分与通勤计算核** (`app/engine.js`, `app/rail.js`, `app/bus.js`, `app/store.js`) | `engine.js` `62.4 KB`；切换目的地/模式或首次解压公交/驾车 chunk 时主线程同步计算 | 1. 调面积/预算/时长滑块、切换排序或图层时，哪些计算可以做**颗粒度更细的缓存或增量重算**，避免整套 `evaluateAll` 重复跑路线求解？<br>2. 首次切公交/驾车解压与大图遍历是否值得异步化/分片或改用更紧凑的 TypedArray 结构？ |
| **本机联网后端** (`launcher.py`) | `16.0 KB`，纯 Python 3.8+ 标准库，含高德接口代理与 `/api/tile/{z}/{x}/{y}.png` 样式 D 街景瓦片代理 | 1. 当前 `TILE_CACHE` 仅存内存、进程退出即清空，且 `urllib.request` 每次请求新建 TLS 连接、无并发请求合并（singleflight）；近景首次缩放易出现瓦片瀑布式慢加载。<br>2. 是否可引入轻量本地磁盘缓存、连接复用、优雅超时/降级或更清晰的诊断日志？ |
| **自动化数据巡检** (`tools/update_data.cjs`, `.github/workflows/auto-update-data.yml`) | 定时刷新保租房状态与月度租金快照 | 外部数据源容错、异常降级、增量 diff 清晰度及单测覆盖仍可加固。 |
| **前端停稳重绘尾刺（可选联动）** (`app/next/next-map.js`) | 5x 近景松手停稳单次 GPU Flush 约 `38–48 ms`，连续滚轮缩放在跨过缩放阈值时仍会触发重绘 | 若从几何顶点数（上游 `build_data.cjs`）或图层拆分/Canvas 混合渲染等更激进的思路切入，可能进一步把停稳尾刺压进 1 帧（`<16 ms`）——完全欢迎尝试与对比。 |

---

### 三、硬性约束（不可突破的红线，其余尽情发挥）

1. **离线单文件与安全边界**：
   - 根目录 `index.html` 必须保持**单个 HTML 双击即可完全离线运行**，严格保留离线 CSP（零外链、`img-src data:;`）；`dist/` 网页版维持同源 PWA 约束，禁止引入第三方 CDN、统计脚本或外链字体。
2. **数据诚实与合规红线**：
   - 严禁在构建产物（`index.html` / `dist/index.html`）中引入商业租房平台域名、品牌名或单套挂牌报价；未知或缺失口径必须保持 `null`/留空，不得编造插值。
3. **用户数据向后兼容**：
   - 必须 100% 保持既有 `localStorage` 键名与数据结构（含 `shenzhen-rent-atlas.journal.v1` 历史手记）以及 JSON 备份导出/导入的无损可读性。
4. **零额外运行依赖与密钥安全**：
   - `launcher.py` 维持纯 Python 3.8+ 标准库零第三方包依赖；`tools/` 与 `tests/` 维持原生 Node.js 零外部依赖；严禁提交 `AMAP_WEB_KEY`、Cloudflare Token、个人工作地、看房备份 JSON 或 `dist/` 目录。
5. **可验证的交付门禁**：
   - 合并或推送 `main` 前必须全部通过：`node tools/build.cjs --check`、`node tools/build_web.cjs --check`、`node --test`（含既有性能与 WCAG 2.1 AA 回归护栏，且新优化建议附带实测前后量化对比）。
   - 修改 `sources/` 或 `tools/build_data.cjs` 时须先运行 `node tools/build_data.cjs` 再构建。
   - **公开文案边界**：`sources/changelog.json` 与 `CHANGELOG.md` 面向真实租客展示，只写清晰克制的产品更新，不要把内部开发提示词或协作讨论写入公开版本文案。

---

## 协作者记录区（后续优化请在此追加实测前后数据）

- `2026-12-04`（Antigravity）：完成 `v2.3` GPU 合成层过扫平移缩放 + 近景 `clipPath` 视口裁剪 + 移除近景虚线描边 + 零强制重排优化，CI 双端（Cloudflare Pages + GitHub Pages）已自动上线 `bb6894b52a`。
