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

### 2026-12-04 · 公交通勤按目的地复用计算（Codex）

基于 `main@2604332`。切换公交目的地时，全图约 150 个不同起点各自重算了同一个终点的可达站。现按终点复用反向可达站，最多保留两个终点以支持双地通勤。第一程只为能直达终点、同站换乘或经已知步行连接换乘的站点计算方案。地标的最近轨交站和最近交通节点也分别复用，坐标变化时重新定位。

**引擎实测**　Windows、Node v24.15.0。同机先测基线，再测优化分支。每版预热 3 轮，测 11 轮，每轮使用新引擎，先选地铁，再按表内顺序交互。计时从进入 `evaluateAll` 到返回全部路线、筛选和评分，公交数据已载入。表内单位为毫秒。

| 操作 | 基线 P50 | 优化 P50 | 基线 P90 | 优化 P90 |
|---|---:|---:|---:|---:|
| 首次切公交，留仙洞 | 78.5 | 17.4 | 90.5 | 25.8 |
| 更换目的地为科兴科学园 | 119.3 | 23.0 | 128.9 | 25.4 |
| 设置壹方城和深圳北站两个新目的地 | 200.2 | 32.7 | 231.0 | 35.6 |
| 保留双目的地，只调预算 | 5.6 | 2.8 | 6.8 | 3.2 |

**实际操作**　桌面 Chrome 158 断网打开离线 HTML，选留仙洞，再点「公交」。两版交替运行，各预热 2 次、测 5 次。从点击到公交数据就绪并经过一次绘制机会（连续两次动画帧回调），中位耗时由 **128 ms 降至 78 ms**，均显示 11 个推荐片区。本机网页入口也得到 11 个推荐片区，只请求一次同源公交分包。

**等价性与体积**　覆盖 382 × 382 共 **145,924** 个有向起终点组合，对直达、换乘、无路线及其完整明细逐对序列化。两版的 SHA-256 均为 `6d9cbdbc52ee612918f8a377cf483668af4226ac65fd35bff44fb2e92c0e0203`。表内四组场景的路线、候选排序与分数摘要也一致。离线与网页两个入口内嵌的数据及 CSP 均与基线相同。新增索引逻辑使离线单文件增加 1,355 字节，网页首屏 gzip 增加 437 字节。

**复测**　在本分支运行 `node tools/bench_bus.cjs` 可重测耗时，运行 `node tools/bench_bus.cjs --all-pairs` 可重算全网摘要。两种命令均可附加另一个检出目录作为参数，使用同一脚本测基线。已通过离线构建校验、网页构建校验、27 项 Node 测试和 4 项 Python 启动器测试。新增用例覆盖双终点切换、跨站步行换乘、同名线备选、公交快照替换，以及目的地坐标变动后的重新定位。

### 2026-12-04 · 审核合入与 `v2.4` 体验/维度升级（Antigravity）

- **Codex 合入验收**：已审阅 `codex/map-performance`（`f6b3853`）全量 diff 并 fast-forward 合入 `main`，本地独立复测 `node tools/bench_bus.cjs` 与 `node --test` 全绿。
- **`v2.4` 交互与维度升级**：
  - `app/engine.js`：启动时预计算 `envMetaByPlateId`（山体/水库绿地加分、高架/主干道/机场噪声走廊距离、工业污染/噪音/其他公关事件分级扣分、七普人口密度），`evaluateAll` 保持零额外计算开销（复测 `bench_bus.cjs` 4 项 P50 为 `21.0 / 23.6 / 32.7 / 3.0 ms`）；新增合并维度 `fit.livable`（宜居 + 便利综合）并输出 `pros` / `cons` 依据标签。
  - `app/next/themes.js` & `app/next/next-map.js`：同步修复 `themes.js` 中遗留的 `--blur: 14px` 为 `8px`；默认租金改为青绿→米黄→琥珀→赤陶→酒红五档色带，并为宜居（翠绿）、便利（天蓝）、品质（青碧）配备独立色带；沿线探索非沿线片区压暗为中性米底 + 沿线片区叠加白边与线路色外框。
  - `app/next/template.html` & `app/next/next.css` & `app/next/next-ui.js`：桌面端地铁切换器改为自动换行（全 16 条线直接可见）并为紧凑滚动条补充左右翻页按钮与鼠标滚轮横向滚动；底栏新增「更多 ▾」弹层（品质/宜居/便利/涨跌/捡漏/密度）且免设上班地即可浏览，侧栏新增「品质优先 / 宜居优先」排序与悬停卡优缺点摘要。
  - 交付门禁：`node tools/build.cjs --check`、`node tools/build_web.cjs --check`、`node --test`（28 项）全绿，Chrome 2x 高分屏 5 场景截图视觉核验通过。

### 2026-12-04 · `v2.4.1` 全城通勤精准度全面排查与修复（Antigravity）

- **排查与修复内容**（[app/engine.js](app/engine.js) & [app/next/next-ui.js](app/next/next-ui.js)）：
  1. **同名节点碰撞修复 (`resolveDestNode`)**：`lm-dayun`（大运中心，坐标在 3/14/16 号线大运站旁 192m）此前因同名强绑 1,182m 外的 16 号线大运中心站，导致全城到「大运中心」在地铁/公交/驾车均多算 25–31 分钟（如龙岗中心城 44 分 vs 高德 18 分）；现增加几何距离校验（同名地铁站 >350m 自动回退最近站）。
  2. **多候选站门到门轨交寻优 (`nearbyRailsIn`)**：起点最多覆盖 3 站（≤950m）、终点最多覆盖 4 站（≤1300m，优先不同线路），按真实门到门耗时取最优。对比 10 大核心工作地 × 117 片区：轨交 **416 组路线优化、0 组退化**（卓悦中心 94 片区、前海金融峡谷 75 片区、壹方城 50 片区、罗湖万象城 49 片区、市民中心 36 片区、腾讯滨海 26 片区消除多余换乘，最高省 16–31 分钟）。
  3. **大型园区同址锚点 & 驾车接驳段修复**：`园区参考点`/`公交站参照` 同址不再重复计末段步行（企鹅岛公交接驳由 49 分回正至 39 分）；驾车模式接驳段由误按步行速度改为 25 km/h 支路车速换算，驾车 **1,156 组路线优化、0 组退化**（白芒→科兴 40→23 分、南澳→科兴 162→84 分）。
  4. **详情卡透明拆分**：展示 `3号线 · 吉祥→大运（乘6分·步10分）` 等起止站与乘步明细；`node tools/bench_bus.cjs` 复测 `20.7 / 23.7 / 34.8 / 3.1 ms` 零性能退化；新增回归测试至 29 项全绿。

### 2026-12-04 · `v2.5` 全城 10 区代表住区/目的地/高速噪声带大扩充（Antigravity）

- **数据扩充与自动化距离校验**（[sources/v3/micro-communities.json](sources/v3/micro-communities.json)、[sources/v3/workplaces.json](sources/v3/workplaces.json)、[sources/v3/noise-corridors.json](sources/v3/noise-corridors.json)、[tools/build_data.cjs](tools/build_data.cjs)）：
  - 代表住区参考由 `78 → 262` 处，实现全深圳 **112/112 个轨交片区（100%）覆盖**，全部通过锚点地铁站 `≤1.8km` 真值距离校验，并同步写入统一目的地目录（全城可搜目的地 `625 → 891` 处）。
  - 东/北/西部重点办公园区、高校、三甲医院与商圈新增 26 处（固定地标 `44 → 66` 处）；高速噪声带新增机荷/水官/龙大/沿江/清平 5 条（总计 `21` 条）。
- **搜索与看房流打通**（[app/next/next-ui.js](app/next/next-ui.js)、[app/next/next.css](app/next/next.css)）：顶栏统一搜索支持按小区/城中村名直达所属片区；代表住区列表新增「记这套」按钮一键预填小区名、住宅形态与地铁步行时长；同步修复 `app/map.js` 中 Top 3 皇冠密集聚拢时的避让兜底逻辑。
- **交付门禁**：`build_data.cjs` → `build.cjs --check` → `build_web.cjs --check` → `node --test`（30 项）全绿。

### 2026-12-04 · `v2.5` 宜居/便利「甜点区 + 边际递减」评分校准与官方空气质量接入（Antigravity）

- **问题根因与算法升级**（[sources/v3/air-quality.json](sources/v3/air-quality.json)、[sources/v3/parks-waterfronts.json](sources/v3/parks-waterfronts.json)、[sources/v3/plate-profiles.json](sources/v3/plate-profiles.json)、[tools/build_data.cjs](tools/build_data.cjs)、[app/engine.js](app/engine.js)）：
  1. **五维宜居甜点曲线（`urban 30% + space 20% + green 20% + quiet 15% + air 15%`）**：替代旧版 `66 ± 硬阈值台阶`，消除大面积山林/水库/机场稀释七普分母造成的远郊假低密暴利（原 `<8000` 档均分 `80.0` vs `≥22000` 档 `49.3`，现校准后四档均分收敛至 `68.4 / 71.1 / 69.7 / 69.3`，以 `0.8–1.55 万/km²` 为舒适甜点峰值）。
  2. **真亲水绿道 vs 封闭水源水库区分 + 全城公园对齐**：铁岗/西丽/石岩/深圳水库标 `restricted: true`（一级饮用水源保护区不计亲水加分）；补齐全市 10 区 76 处开放滨水长廊与市政公园坐标，并修复 `build_data.cjs` 中无坐标街道设施跨子片区广播及 `!pl.clipId` 恒真引发的提醒跨区误绑问题。
  3. **S 型退距噪音缓冲 + 分贝对数衰减 + 官方空气质量底色**：高架与干道噪声按 `p1 + 0.42*p2 + 0.18*p3` 对数合成并去除重复轨道事件叠扣；空气质量严格按深圳市生态环境局公开公报/月报梯队静态接入（未单列精确小数的区保持 `null` 不编造），叠加周边制造业/货运走廊与督察记录微调。
- **实测性能与门禁**：`envMetaByPlateId` 在引擎冷启动期一次性完成全部 117 片区预计算（总冷启动仅 `~33 ms`），运行期 `evaluateAll` 改为 O(1) 查表；复测 `node tools/bench_bus.cjs` 纯重算预算/评分 P50 为 `2.8 ms`（零退化），`build.cjs --check`、`build_web.cjs --check` 与 `node --test`（31 项）全绿。
