# M4 · 交互与产品化

## 1. 目标

地图不再只是静态预览，而是可以从地图回到笔记、可以缩放查看、可以导出。

## 2. 已落地

### 2.1 可点击地标

- 城市、城镇和聚落旁地标在 SVG 中带有 `data-page-id`
- 城市/城镇/地标都有透明命中圆，圆环内部与符号周围都可悬停和点击
- 悬停显示原生 SVG `<title>` 与自定义浮层：聚落名、区域、入链数、字数、标签、最近更新时间
- 点击通过 `onOpenNote(pageId)` 回调打开对应思源笔记
- 若宿主没有 `openTabById` 能力，面板内显示错误提示

### 2.2 缩放与平移

- 鼠标滚轮以光标位置为中心缩放
- 拖拽平移
- 缩放通过 SVG `viewBox` 完成，保持矢量清晰，不使用 CSS 位图放大
- 缩放范围 1–4 倍
- 缩小/放大按钮位于地图右下角
- 支持键盘 `+` / `-` / `0`
- 重置不提供可见按钮，可通过控制台 `resetView()` 或键盘 `0`
- 双击聚落/地标会居中并放大到 2.5 倍
- 单击打开笔记延迟 220ms，避免双击时误触发
- 关闭面板或重新生成时自动重置视图
- 拖拽后不会误触发笔记打开

### 2.3 导出图片与全屏

- 顶部 Tile 右侧只保留：导出图片 / 全屏 / 返回
- “导出图片”默认导出 1280×800 SVG：矢量、可编辑、缩放不糊，最适合地图
- 如果没有可用生成命令，则回退导出当前 SVG
- “全屏”进入沉浸式查看，Esc 先退出全屏，再按一次才关闭面板
- 当前尺寸 SVG、PNG、大图、快照和打印仍可通过开发者控制台触发

### 2.4 加载状态

- 采集/生成期间显示纸张风格旋转指示器
- 出错、空数据、关闭面板时正确清理
- 关闭面板不会取消正在进行的采集/生成；任务会继续后台完成并写入缓存
- 5 分钟内的会话结果直接复用，不重新检查指纹
- 超过 5 分钟后先检查轻量指纹；笔记未变化时仍从缓存加载，变化后才重新采集
- 开发者可用 `refresh()` 强制绕过缓存并重新生成

### 2.5 移动端

- 地图阶段使用 `touch-action: none`
- 按钮在移动端保持 44px 最小点击高度
- 操作区允许换行，避免按钮溢出

### 2.6 会话缓存与后台任务

- 关闭面板不取消正在进行的采集/生成
- 结果在会话内缓存；5 分钟内免检查，之后由指纹判断是否复用
- 缓存包含 SVG、timings、笔记数和引用数
- 开发者可用控制台 `refresh()` 绕过缓存

### 2.7 交互调试日志

- 在浏览器控制台查看 `[gamify-map]` 日志
- 最近 200 条同时保存在 `window.__gamifyMapLog`
- 记录点击目标、命中元素、页面 ID、标题、详情、打开结果和缓存命中

### 2.8 笔记本与标签筛选

- 筛选 UI 默认隐藏，不暴露给普通用户
- 通过控制台 `showFilters()` / `setFilters()` 使用
- 笔记本多选：只保留选中笔记本的页面
- 标签多选：保留包含任一选中标签的页面
- 筛选只重新投影与生成地图，不重新采集思源笔记
- 筛选结果进入同一套会话/工作空间缓存
- 标签列表取当前笔记中出现频率最高的 10 个

### 2.9 开发者控制台命令

地图打开时提供：

```js
window.__gamifyMapDev.refresh();
window.__gamifyMapDev.resetView();
window.__gamifyMapDev.exportSvg();
window.__gamifyMapDev.exportPng();
window.__gamifyMapDev.exportLarge();
window.__gamifyMapDev.exportSnapshot();
window.__gamifyMapDev.importSnapshot(jsonOrObject);
window.__gamifyMapDev.print();
window.__gamifyMapDev.toggleFullscreen();
window.__gamifyMapDev.filters();
window.__gamifyMapDev.showFilters(true);
window.__gamifyMapDev.setFilters(['notebook-id'], ['tag']);
```

- `filters()` 返回当前可用笔记本和标签
- `setFilters()` 默认显示筛选界面并立即应用
- 快照与打印只用于开发测试，不出现在用户操作区

## 3. 后续可选

- 分享链接与历史地图（转入 M5）

## 4. 完成标准

- 用户能从地图进入笔记，再返回地图。
- 缩放和平移不破坏点击。
- 导出可用且内容完整。
- 加载、空状态、错误状态都可恢复。
