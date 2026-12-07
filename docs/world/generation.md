# 生成管线与浏览器装配

> 本文描述当前运行时。目标是转为“语义优先、Seed 辅助”的架构，见
> [semantic-first.md](semantic-first.md)；在此之前，宏观地形仍由 Seed 主导。

`GenerateWorldMapCommand` 的 `layout` 和 `terrainConstraints` 已由正式主面板传入。主面板默认生成语义优先地图，并把布局锚点写入 `world-layout.json`；开发者可用控制台 `setMapMode('seed')` 回退到 Seed-first。

## 1. 入口

浏览器装配根：`src/features/world/createWorldMapGenerator.ts`

```ts
export interface WorldMapGenerator {
  generate(command: GenerateWorldMapCommand, log?: LogSink): GeneratedWorldMap;
  generateAsync(
    command: GenerateWorldMapCommand,
    options?: { signal?: AbortSignal; onProgress?: LogSink },
  ): Promise<GeneratedWorldMap>;
}
```

`createWorldMapGenerator()` 把 `GenerateWorldMapUseCase`、`SvgMapDrawingRenderer` 与所有浏览器安全适配器装配好；调用方只需提供 `GenerateWorldMapCommand`。返回的 `svg` 由注入 `PARCHMENT_INK` 主题的渲染器生成，`chronicleFacts` 供世界志渲染使用。主面板优先把同一装配根放进 Blob Worker，Worker 不可用时回退 `generateAsync()`。

这里没有 Node I/O、原生 PNG 模块或 661 KB 的 JSON 数据；地名由 `GeneratedSettlementNamer` 在内存生成，字体度量由 `ApproxFontMetricsRepository` 近似计算。

## 2. 流水线

`GenerateWorldMapUseCase.execute()` 按顺序执行：

1. 按 `width / height` 推导世界范围（高度固定 20，宽度按宽高比），建立 `Extent2d`。
2. Poisson 采样并用 Delaunay / Voronoi 建立 `WorldGraph`。
3. 生成随机山丘、锥形山与斜坡，得到 `ElevationField`。
4. 侵蚀、重置海平面、填洼。
5. D8 流向、流量累积、坡度计算。
6. 按陆地 / 海岸 / 河流 / 边缘评分放置城市与城镇。
7. 把入选聚落的标签分类成港口、水域、山地、森林、图书馆、农田、市场、塔楼等小型地标。
8. 先按笔记本区域选首都并划分区域，再让同一区域内的城市竞争城市领地，最后清理两层边界。
9. 根据区域标签倾向放置单色地貌纹理。
10. 把语义引用转成聚落之间的地形感知道路。
11. 提取海岸线、河流、坡面多边形。
12. 从连续高地与主要河流中提取山脉、河流实体。
13. 生成聚落与区域标签候选，用模拟退火减少碰撞，并避让地标符号。
14. 投影为 `MapDrawing`，再渲染为 SVG。
15. 把完成后的地图投影为 `ChronicleFacts`；主线程再用 `defaultChronicle.json` 生成世界志。

`GenerateWorldMapDependencies` 让每一阶段都可替换；用例本身只掌握顺序与策略默认值。

## 3. 当前参数

`NoteAtlasMapper.toWorldMapCommand()` 给出的预览参数：

| 字段 | 值 | 说明 |
| --- | --- | --- |
| `seed` | `world-seed.json` 中的持久化世界种子 | 首次创建；无存储时回退 `atlasSeed(atlas)` |
| `resolution` | `0.16` | 约 17k 面；低于上游 0.12 预览档的细节量 |
| `width` / `height` | `640` / `400` | 卡片内 16:10 预览 |
| `erosionIterations` | `2` | 温和侵蚀 |
| `cityCount` | 1–6 | 由笔记本数推导 |
| `townCount` | 2–24 | 由笔记数推导 |
| `labels` | `true` | 保留聚落标签 |
| `areaLabels` | `true` | 显示去重后的笔记本区域名 |
| `roads` | `true` | 绘制语义引用生成的道路 |
| `regionBorders` | `true` | 绘制笔记本区域边界（粗虚线） |
| `sites` | `true` | 绘制标签分类后的小型地标 |
| `textures` | `true` | 绘制区域标签倾向形成的地貌纹理 |
| `slopes` / `rivers` / `contours` / `borders` | 默认 `true` | 完整线稿 |
| `semantics` | `projectNoteAtlas(atlas)` | `version=1` 的区域、聚落、层级、时间、路线、地标与资源 |

`erosionAmount` 未显式给出时由随机源在 `0.2–0.35` 之间取值；当前命令里没有覆盖它，因此同种子结果可复现。

世界种子与笔记内容分开持久化。新增或删除页面、引用变化、缓存过期都不会重掷地形；它们只改变 `semantics` 以及依赖语义的聚落命名、道路、地标、纹理和世界志。这样，日常编辑表现为局部演变，而不是整张地图重排。只有首次生成（没有 `world-seed.json`）或开发者主动移除该文件时，才会建立新的世界骨架。

`semantics` 由 `application/semantics/` 生成：笔记本成为区域，页面按引用、字符数、块数、子页面数和活跃度排序后成为城市或城镇，标题直接作为聚落名，权重影响聚落标记和标签字号。在城市数量上限内，优先为每个有页面的笔记本保留一个城市种子；城市先按笔记本区域竞争，再在区域内划分城市领地。区域标签倾向会经 `RegionTraitTexturePlanner` 转成山地、森林、水域或农田纹理。聚落之间的引用会经 `SemanticRoadPlanner` 寻路成道路；直接引用绘制为实线，间接引用和小权重路线绘制为虚线，父子关系绘制为点状层级道路。入选聚落的标签会经 `SettlementSitePlanner` 分类并绘制成小型地标，附件会绘制成资源地标，每个聚落最多 4 个、全局最多 80 个。当前聚落位置仍由地形评分决定。

SVG 使用 `MapTheme`，默认主题为羊皮纸底色 `#f4ecd8` 与墨水色 `#2b241c`，保持单色线稿；不引入彩色地貌。渲染器还附加确定性纸张颗粒、边缘暗角、标题、指北针、比例尺和当前图层图例。主题通过 `createWorldMapGenerator()` 注入。

山地和河流现在通过 `MapFeatureRenderer + MapSymbolLibrary` 使用内联 SVG 符号表达。素材格式、替换方式和缓存规则见 [feature-assets.md](feature-assets.md)。

## 4. 实测口径

样例 `NoteAtlas`：4 个笔记本、120 篇笔记、18 条引用。

| 指标 | 结果 |
| --- | --- |
| `seed` | 499705571 |
| 聚落 | 6 城 / 3 镇 |
| 面数 | 16,984 |
| 标签数 | 15 |
| SVG 大小 | 约 339 KB |
| 墙钟耗时 | 约 1–2 秒 |

这一耗时是 Node 实测，浏览器 WebView 会有差异。主面板优先在 Worker 中执行；Worker、Blob 或 CSP 不可用时回退主线程，仍可能短暂占用界面。

## 5. 阶段计时

`log` 回调接收每阶段累计耗时（相对开始时间），并写入 `GenerateWorldMapResult.timings`：

- `voronoi`
- `terrain`
- `erosion`
- `settlements`
- `sites`
- `territories`
- `textures`
- `roads`
- `features`
- `landforms`
- `labels`
- `draw`

主面板把 `timings.draw` 四舍五入后显示在状态行；完整分阶段数据暂不在 UI 展开。

## 6. 与上游的差异

| 上游 FancyWorld | 插件内 |
| --- | --- |
| Node CLI、npm 包 | 插件 feature + 浏览器装配根 |
| `fs` 读取 `countrycities.json` / `fontdata.json` | 内存命名器与近似字体度量 |
| `@resvg/resvg-js` 输出 PNG | `renderMapSvg` 输出 SVG |
| 文件输出端口 | 无主数据文件；结果在内存、DOM 与工作空间派生缓存中 |
| 默认 1920×1080 / `r=0.08` | 640×400 / `r=0.16` |
| 1920 宽度下城市名 35 px | 当前小画布按宽度缩放，字号相对偏大，见 [boundary-probe.md](boundary-probe.md) |
| `delaunator` 为 npm 依赖 | 同样使用 npm 依赖，并在构建时打包 |

世界志从地图事实反写，不从笔记正文猜测；配置与编辑器见 [chronicle.md](chronicle.md)。

## 7. 后续落点

- **主题包**：继续通过 `MapTheme` 注入纸张、墨水、字体和框架开关。
- **比较与分享**：基于 `WorldSnapshot` 做历史地图和只读分享。
- **导出**：当前 1280×800 SVG 为主，PNG 与打印保留在开发者控制台。
