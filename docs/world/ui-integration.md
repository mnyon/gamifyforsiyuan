# 主面板接入

## 1. 入口

`src/presentation/GamifyView.ts` 的 `header .tools` 中依次是：

1. `◈` 金币外观
2. `⚙` 连接设置
3. `×` 收起卡片

“旅人地图册”不再占用顶部工具栏，而是作为主面板角色场景左下角的一件冒险物件：

```html
<button type="button" class="scene-entry map-entry map-toggle"
        aria-label="展开旅人地图册" title="旅人地图册"
        aria-expanded="false" aria-controls="map-panel">
  <span class="scene-window">…地图卷轴图标…</span>
  <span class="scene-plaque">旅人地图册 ›</span>
</button>
```

它复用背包入口的窗口、铭牌和悬停手感，但位于场景左侧；打开地图后主面板隐藏，因此入口随场景一起收起。首次采集/生成期间按钮 `disabled`，避免重复触发。关闭面板不会取消已经在后台运行的采集或生成，再次打开会复用 5 分钟内的会话快照，或等待当前任务完成。

## 2. 面板

卡片内新增内联 section，默认 `hidden`：

```html
<section class="map-panel" id="map-panel" aria-labelledby="map-heading" hidden>
  <div class="map-head">
    <button type="button" data-close>返回</button>
    <h3 id="map-heading">旅人地图册</h3>
    <button type="button" data-fullscreen>全屏</button>
    <details class="map-actions">
      <summary>更多</summary>
      <div class="map-action-list">
        <button type="button" data-export-image>导出图片</button>
        <button type="button" data-compare-world>版本对照</button>
      </div>
    </details>
  </div>
  <div class="map-stage" role="group" tabindex="0">
    <div class="map-viewport"></div>
    <div class="map-zoom"><button data-zoom-out>−</button><button data-zoom-in>＋</button></div>
  </div>
  <div class="map-reference-actions"><button type="button" data-open-atlas>翻阅地图册</button></div>
  <div class="map-tooltip" role="tooltip" hidden></div>
  <div class="map-filters" hidden></div>
  <details class="map-chronicle" hidden>
    <summary>
      <span class="map-chronicle-kicker">世界志</span>
      <span class="map-chronicle-summary"></span>
    </summary>
    <div class="map-chronicle-body"></div>
  </details>
  <p class="map-status" role="status"></p>
</section>
```

`.map-stage` 固定 16:10 宽高比、羊皮纸底色、圆角边框和 `touch-action: none`；生成的 SVG 通过 `innerHTML` 注入 `.map-canvas` 容器，CSS 设为 `width:100%; height:100%`。全屏模式使用 `position: fixed`，桌面端顶部保留 52 px，避开 SiYuan 右上角窗口控制按钮；移动端铺满视口。

样式在 `src/presentation/map/styles.css`，由 `src/presentation/css.ts` 汇入 `PLUGIN_CSS`。移动端地图按钮、缩放按钮和返回按钮保持至少 44 px 点击尺寸。

## 3. MapPanel 生命周期

`src/presentation/MapPanel.ts` 负责面板生命周期；采集、缓存和生成编排位于
`src/presentation/map/MapOpenFlow.ts`；交互、导出和筛选分别位于
`src/presentation/map/MapViewport.ts`、`MapExporter.ts` 和 `MapFilterControls.ts`，
筛选重算与快照导入位于 `MapFilterRunner.ts`、`MapSnapshotImporter.ts`。

| 行为 | 实现 |
| --- | --- |
| 打开 | `open()`：5 分钟内直接显示会话快照；否则读取持久化世界种子和轻量指纹、尝试工作空间缓存 |
| 采集 | 缓存未命中时 `collectNoteAtlas(post, { references: 'summary' })`，只汇总入链和引用总数 |
| 聚落引用 | `readNoteLinksBetween()` 只为入选聚落读取引用边，通常 ≤30 个页面 |
| 生成 | 全图、筛选、区域、快照和导出通过 `WorldMapGeneration` 执行命令。Worker 不可用或执行失败时回退到主线程。请求取消后停止生成。 |
| 展示 | `MapViewport.show()` 写入 SVG；`MapPanel` 同步内存与工作空间缓存 |
| 世界志 | `ChronicleFacts → renderWorldChronicle()`，收起时一行摘要，展开最多三段 |
| 状态 | `say()` 写入 `.map-status`，同时作为 `role="status"` 播报 |
| 关闭 | `close(restoreFocus?)`：隐藏面板、清空 DOM、恢复按钮；后台任务继续完成并写缓存 |
| 卸载 | `destroy()`：中止采集、终止 Worker、清空内存缓存和全局开发接口 |
| 快捷键 | Escape 先退出全屏，再关闭地图面板，最后关闭金币外观设置 |

`busy` 标志防止重复发起任务；`run` 令牌和 `AbortController` 让旧任务不会覆盖新任务状态。`view.destroyed` 在每次异步等待后检查，避免插件卸载后写 DOM。

## 4. 地图交互

- 城市、城镇和聚落旁地标在 SVG 中带有 `data-page-id`、`data-title` 与 `data-meta`。
- 悬停显示原生 SVG `<title>` 与自定义浮层；点击通过 `onOpenNote(pageId)` 打开思源笔记。
- 滚轮以光标位置为中心缩放，拖拽平移；键盘 `+` / `-` / `0` 也可缩放和复位。大陆图可点「进入区域」或双击聚落进入笔记本区域，区域内双击地点仍可居中放大。
- 总览显示一组可点击的区域名。放大后会自动绘制附近区域的笔记和引用，绘制前后沿用当前视野，缩小可收起这些细节。自动绘制的结果保存在当前面板内存中。
- Tab 聚焦地图后，用方向键在当前可见的聚落与地标间移动，用回车或空格打开对应笔记。
- 「更多 → 导出图片」默认生成 1280×800 SVG；没有可用生成命令时回退导出当前 SVG。
- 「进入区域」按笔记本切换地方视图，沿用大陆图的地形和聚落坐标。「返回大陆总览」恢复进入前的缩放和位置。区域内的导出入口显示「导出大陆图」。
- 区域图从实际的父子文档关系生成目录建筑和「未分类笔记」地点。计数包含目录文档及所有后代。点击图章或从「区域目录」选择目录后，可继续查看子目录和打开原文。有聚落的目录在同一位置提供单独的目录入口。放大后，当前目录有空间的纸签也可直接打开笔记。
- Worker 生成区域图时仍最多补绘 12 篇笔记及其候选引用。「区域目录」独立提供该笔记本的完整目录和笔记入口，图面拥挤时也可访问。档案、档案馆及卷宗标签在区域图用档案图章表示。
- 区域探索只在工作空间地图中启用，区域绘制保存在当前面板内存，不写入工作空间缓存或快照。
- 「阅读路线」在大陆图和区域图中提供起点选择。点选起点后，只读取当前地图聚落之间的真实出链，串起最多四站。锈红虚线表示引用方向上的阅读顺序，编号标出沿途站点。点地图上的编号或下方列表即可打开原笔记。区域视图的选站限于当前笔记本。
- 路线更新时会聚焦沿途站点。路线使用当前会话的 SVG 叠层，退出后恢复原地图范围。路线不进入地图缓存或导出的 SVG，独立于角色的阅读邀约。
- 在地图头部的「更多」里打开「版本对照」，用「保存当前快照」记录旧版。改动笔记后点击「更新当前地图」，再保存新版。将两份 JSON 依次载入旧版和新版，再点击「对照地图」。对应快照应具有相同的世界种子、画布比例和网格分辨率，且至少保留一个共享区域。区域视图保存的是大陆图快照。
- 对照窗口以青墨标记新增和变化，以可关闭的旧版淡墨显示旧轮廓。清单依据两版实际绘出的地图，聚落移除也可能是其他笔记进入了聚落配额。快照在本地读取，对照结果只在窗口开启期间保留。
- 地图加载后，下方的「翻阅地图册」打开羊皮纸版式的大陆总览和世界志。可以用目录或前后翻页查看各区域，区域图沿用「探索区域」的生成逻辑，并按范围单独裁幅，配有区域附记和次级聚落目录。
- 「导出离线地图册」保存包含大陆总览和本次已经翻阅完成的区域页的单文件 HTML。文件内嵌 SVG，包含可点选的目录，支持浏览器打印。页边淡云默认关闭，导出沿用当前选择。单独导出的 SVG 和 PNG 仍是地图图面。
- 地图册以打开时的大陆图和生成命令为基础，在独立窗口内翻阅。返回地图后继续从原有缩放、区域或阅读路线查看。
- 「全屏」进入沉浸式查看。「还原」或 Esc 返回侧栏。若「更多」已经展开，Esc 先收起操作列表。
- 开发者控制台可使用 `window.__gamifyMapDev` 导出 PNG、大图、快照、打印以及切换筛选。
- 开发者可用 `window.__gamifyMapDev.setMapMode('seed' | 'semantic')` 切换正式地图路径；切换在下次刷新时生效。

## 5. 状态文案

| 阶段 | 文案 |
| --- | --- |
| 缓存检查 | `正在检查地图缓存……` |
| 采集中 | `正在采集思源笔记……` |
| 聚落引用 | `正在读取聚落之间的引用（N 个聚落）……` |
| 生成前 | `正在生成地图（N 篇笔记）……` |
| 成功 | `已生成 · N 篇笔记 · M 条引用 · XXX ms`，XXX 为 `timings.draw` |
| 失败 | 离线、连接失败、权限错误或原始错误信息，保留面板与重试入口 |

阶段日志（如 `[voronoi] 120 ms`）来自 `GenerateWorldMapUseCase` 的 `log` 回调，会覆盖当前状态行；最终成功文案覆盖全部中间日志。

## 6. 与现有交互的关系

- `GamifyView.settings(show)` 打开设置时会先关闭地图面板和金币外观设置，避免叠加。
- 金币外观与地图面板互斥；打开一个会关闭另一个。
- `ViewOptions` 新增 `onOpenNote` 与 `mapCache`；`main.ts` 注入思源 `openTabById` 和工作空间缓存适配器。
- 地图面板不直接依赖 `NoteAtlas` 渲染；生成器只返回 SVG、timings 和可序列化的 `MapDrawing`。

## 7. 已知体验问题

- 640×400 下字号按宽度缩放，标签相对偏大；见 [boundary-probe.md](boundary-probe.md)。
- 回退到主线程生成时，界面可能短暂停顿。
- 工作空间缓存当前只保存一份地图文档，开发筛选结果与主地图会互相覆盖缓存。
- 世界种子保存在 `world-seed.json`；删除它会让下一次生成本地重建新的世界骨架。
- 开发筛选会计算临时语义布局，但不会覆盖主地图的 `world-layout.json`。
- 侧栏中的地图舞台为 16:10。全屏舞台随可用高度伸展，图面保持原比例。
- 当前没有 3D；NoteWorld 的 Three.js 体素世界没有进入插件。
