# 主面板接入

## 1. 按钮

`src/presentation/GamifyView.ts` 的 `header .tools` 中依次是：

1. `◈` 金币外观
2. `▦` 查看笔记地图
3. `⚙` 连接设置
4. `×` 收起卡片

地图按钮的标记：

```html
<button type="button" class="icon map-toggle"
        aria-label="查看笔记地图" title="查看笔记地图"
        aria-expanded="false" aria-controls="map-panel">▦</button>
```

展开时 `aria-expanded="true"`，CSS 用 `var(--mint)` 高亮；采集/生成期间按钮 `disabled`，避免重复触发。

## 2. 面板

卡片内新增内联 section，默认 `hidden`：

```html
<section class="map-panel" id="map-panel" aria-labelledby="map-heading" hidden>
  <h3 id="map-heading">笔记地图</h3>
  <div class="map-stage" role="img" aria-label="由思源笔记生成的奇幻地图"></div>
  <p class="map-status" role="status"></p>
  <div class="map-actions"><button type="button" class="secondary" data-close>返回</button></div>
</section>
```

`.map-stage` 固定 16:10 宽高比、白底、圆角边框；生成的 SVG 通过 `innerHTML` 注入 `.map-canvas` 容器，CSS 设为 `width:100%; height:100%`。

样式在 `src/presentation/map/styles.css`，由 `src/presentation/css.ts` 汇入 `PLUGIN_CSS`。移动端按钮与「返回」最小高度 44 px。

## 3. MapPanel 生命周期

`src/presentation/MapPanel.ts`：

| 行为 | 实现 |
| --- | --- |
| 打开 | `open()`：设 `hidden=false`、`aria-expanded=true`、禁用按钮，调用 `onToggle(true)` |
| 采集 | `collectNoteAtlas(createSiYuanPost())` |
| 让出主线程 | `await new Promise(resolve => view.later(resolve, 0))` |
| 生成 | `generator.generate(command, message => say(message))` |
| 展示 | `stage.replaceChildren(holder)`，holder 内为 SVG |
| 状态 | `say()` 写入 `.map-status`，同时作为 `role="status"` 播报 |
| 关闭 | `close(restoreFocus?)`：隐藏面板、清空 stage、恢复按钮、调用 `onToggle(false)` |
| 快捷键 | Escape 优先关闭地图面板，其次关闭金币外观设置 |
| 卡片收起 | `renderCardSection()` 同时隐藏地图面板 |
| 插件卸载 | `GamifyView.destroy()` 调用 `mapPanel.destroy()`，清空 `onclick` |

`busy` 标志防止重复点击；`view.destroyed` 在每次异步等待后检查，避免卸载后写 DOM。

## 4. 状态文案

| 阶段 | 文案 |
| --- | --- |
| 采集中 | `正在采集思源笔记……` |
| 无笔记 | `没有采集到笔记，无法生成地图。` |
| 生成前 | `正在生成地图（N 篇笔记）……` |
| 成功 | `已生成 · N 篇笔记 · M 条引用 · XXX ms`，XXX 为 `timings.draw` |
| 失败 | 显示 `Error.message` 或字符串化错误 |

阶段日志（如 `[voronoi] 120 ms`）来自 `GenerateWorldMapUseCase` 的 `log` 回调，会覆盖当前状态行；最终成功文案覆盖全部中间日志。

## 5. 与现有交互的关系

- `GamifyView.settings(show)` 打开设置时会先关闭地图面板和金币外观设置，避免叠加。
- `ViewOptions` 与 `main.ts` 没有为地图新增回调：`MapPanel` 自己组合 world feature 的公共函数。
- 正式插件入口已经引用 world 模块，构建输入约 92 个文件，全部在 `src/` 内，没有 `node_modules` 输入。

## 6. 已知体验问题

- 生成仍是同步的，约 0.9 秒内 UI 不响应；需要 Worker 化。
- 640×400 下字号按宽度缩放，标签相对偏大；见 [boundary-probe.md](boundary-probe.md)。
- 地名是内存生成的虚构名，不反映真实笔记标题；当前只有数量维度参与映射，见 [note-atlas.md](note-atlas.md)。
- 当前没有缩放、拖拽、导出、锚点定位或点击聚落跳转到笔记的交互。
