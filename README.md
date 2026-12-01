# 深圳租房板块探索地图

单文件可离线运行的深圳租房探索工具，直接双击根目录 [index.html](index.html) 即可在浏览器中使用。

## 核心设计

- **全城 117 块无缝居住片区拼图**：将深圳各街道按真实站区无缝切分，叠加山体水库底纹、机场与地铁骨架，点击整块拼图探索。
- **先问「你在哪上班？」**：设好上班地后按早高峰算通勤，切入个性化 0–100 推荐分与 Top 3；未设时以全城租金浏览为辅。
- **单色顺序色阶**：推荐（绿）、租金（赭→酒红，五分位均衡分档）、通勤（靛蓝）各占一个色相，地形只做底纹，不抢数据色。
- **数据诚实度**：价格区分「片区样本 / 街道参考价 / 区均估算」。区均估算的片区在地图上罩白色斜纹，列表与详情标「区均」；同街道共用一个参考价的片区在列表里合并展示。
- **沿地铁线探索**：选一条线，地图只亮沿线片区，左栏按站序列出每站片区、估月租与通勤，方便发现陌生住区。
- **探索印记**：点开过的片区留墨色点状描边，收藏为金色描边，实地看过房为森绿描边；右上角显示探索进度。
- **议价雷达与非必要溢价**：园区 15 分钟步行圈、办公外迁走廊、`↑贵¥X` 溢价提示与「可捡漏」筛选。
- **看房清单与兼容备份**：收藏与实地踩点记录保存在本机浏览器（兼容 `shenzhen-rent-atlas.journal.v1` 历史手记），支持导出/导入 JSON 备份。

## 目录结构（修改入口）

- `app/next/`：现行前端（`template.html` 页面骨架、`next.css` 样式、`themes.js` 色彩 Token、`next-map.js` 地图渲染、`next-ui.js` 交互与面板）
- `app/`：共用模块（`store.js` 状态与本地持久化、`engine.js` 评分与通勤、`rail.js`、`bus.js`、`map-camera.js`）；`app/template.html`、`app.css`、`map.js`、`ui.js` 为旧版保留
- `sources/v3/`：片区切分（`plates.json`）、地形与地标（`geography.json`）、公开避坑事件、保租房、代表住区、噪声走廊
- `sources/v2/`：核心走廊分形态租金与保租房样本（`corridor-rents.json`）、补充核验设施（`facilities-extra.json`）
- `tools/`：构建脚本
  - `node tools/build_data.cjs`：合并原始输入，生成 `data/atlas-v3.json`
  - `node tools/build.cjs`：打包生成离线单文件 `index.html`
  - `node tools/build.cjs --check`：校验 `index.html` 与源码是否一致
  - `node tools/build_web.cjs`：生成 `dist/` 网页部署包（PWA）
  - `node --test`：运行全部自动化测试
- 视觉与交互规范见 [DESIGN.md](DESIGN.md)，产品边界见 [PRODUCT.md](PRODUCT.md)。
