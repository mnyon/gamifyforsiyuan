# 开发预览

此目录不进入正式插件依赖图。

- [NoteWorld](note-world/README.md) 包含思源数据采集、世界生成、Three.js 渲染与素材画廊。早期 Canvas 和方块实验都在 `note-world/legacy/`。
- `caret-playground/` 包含光标和奖励效果实验及其离线预览模板。
- `avatar-idle/` 包含角色待机呼吸动画的候选方案预览：复用插件场景与图层渲染，动画代码仅存在于预览，不进入插件。
- `equip-studio/` 包含装备穿戴交互的离线原型：虚构账户 + 模拟网关，演练穿戴/卸下、Avatar 即时重绘与"结果不确定→暂停→人工核对"安全语义，不请求真实 Habitica API。
- `reward-tint/` 包含光标余晖配色候选：旧文档（维护类）奖励紫色余晖、新进展金色余晖、编写与删除共用绿色，供核定后决定是否进入插件。
- `scene-feedback/` 包含场景反馈候选：奖励时角色欢呼、基座/轨道随进度发亮、持续写作后稀有流星/月晕彩蛋，供核定后决定是否进入插件。
- `reward-treatments/` 包含金币之外的奖励呈现候选：星辉纹章、环流收束、落印、光泉、战报、呼吸六种形态，均共用"金额 → 余额/折算专注/连携"的洞察契约，含 reduced-motion 退化路径，供核定后决定是否进入插件。
- `reward-shaders/` 包含原生 WebGL2 片元着色器候选：琥珀余烬、光丝收束、眩光绽放、光池回响四个 pass。零依赖（三个顶点、一个透明画布、四段 GLSL，合计约 7.7 KB），复用同一份洞察契约；WebGL2 缺失时退化为一行静态文字，reduced-motion 下只画单帧。
- `coin-skin/` 包含金币特效的换皮对照：左右两栏直接 `import` 插件的 `CoinEffect` 与 `COIN_TIMING`，弹道、错开、落点、计数器闪光、清理时机一行未改，只有钻石皮（`clip-path` 剪影、冷色渐变、`filter` 辉光、飘字配色）是新增的。用来验证"皮肤可以只靠 CSS 换掉，唯一必须回到 TypeScript 的是计数器闪光颜色"。
- `ice-cube/` 包含冰晶立方体材质探索：纯 CSS 3D（六面 + `backdrop-filter` 磨砂 + `drop-shadow` 冷光晕）的四种写法（磨砂实心、棱边冰晶、流彩内核、极简线框），不写 shader、不加依赖，以便金币特效能直接借用。页面给出 12/17/24/34px 四档真实尺寸（17px 是金币尺寸）、6× 放大检视、深/浅/棋盘三种底色、三条飞行跑道与 96 个磨砂面的帧时压力测试。
- `plugin-simulation/` 包含测试插件、模拟控件和浏览器验证的共享入口。测试插件通过 `npm run build:test` 构建。

在项目根目录执行 `npm run preview:build`，生成 `dist/previews/caret-playground.html`、`dist/previews/page-terrain.html`、`dist/previews/avatar-idle.html`、`dist/previews/equip-studio.html`、`dist/previews/reward-tint.html`、`dist/previews/scene-feedback.html`、`dist/previews/reward-treatments.html` 与 `dist/previews/reward-shaders.html`、`dist/previews/coin-skin.html` 与 `dist/previews/ice-cube.html`；生成后可直接用浏览器离线打开（角色素材需联网）。执行 `npm run verify:previews` 检查交互（着色器页在 headless Edge 下会真实计数 `drawArrays`，以防 DOM 断言自欺）。
