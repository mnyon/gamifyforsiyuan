# 生成管线与浏览器装配

## 1. 入口

浏览器装配根：`src/features/world/createWorldMapGenerator.ts`

```ts
export interface WorldMapGenerator {
  generate(command: GenerateWorldMapCommand, log?: LogSink): GenerateWorldMapResult & { svg: string };
}
```

`createWorldMapGenerator()` 把 `GenerateWorldMapUseCase` 与所有浏览器安全适配器装配好；调用方只需提供 `GenerateWorldMapCommand`。返回的 `svg` 由 `renderMapSvg(result.draw)` 生成。

这里没有 Node I/O、原生 PNG 模块或 661 KB 的 JSON 数据；地名由 `GeneratedSettlementNamer` 在内存生成，字体度量由 `ApproxFontMetricsRepository` 近似计算。

## 2. 流水线

`GenerateWorldMapUseCase.execute()` 按顺序执行：

1. 按 `width / height` 推导世界范围（高度固定 20，宽度按宽高比），建立 `Extent2d`。
2. Poisson 采样并用 Delaunay / Voronoi 建立 `WorldGraph`。
3. 生成随机山丘、锥形山与斜坡，得到 `ElevationField`。
4. 侵蚀、重置海平面、填洼。
5. D8 流向、流量累积、坡度计算。
6. 按陆地 / 海岸 / 河流 / 边缘评分放置城市与城镇。
7. 用 Dijkstra 计算领地归属并清理边界。
8. 提取海岸线、河流、坡面多边形。
9. 生成聚落与区域标签候选，用模拟退火减少碰撞。
10. 投影为 `MapDrawing`，再渲染为 SVG。

`GenerateWorldMapDependencies` 让每一阶段都可替换；用例本身只掌握顺序与策略默认值。

## 3. 当前参数

`NoteAtlasMapper.toWorldMapCommand()` 给出的预览参数：

| 字段 | 值 | 说明 |
| --- | --- | --- |
| `seed` | `atlasSeed(atlas)` | 由笔记 id 与引用数决定 |
| `resolution` | `0.16` | 约 17k 面；低于上游 0.12 预览档的细节量 |
| `width` / `height` | `640` / `400` | 卡片内 16:10 预览 |
| `erosionIterations` | `2` | 温和侵蚀 |
| `cityCount` | 1–6 | 由笔记本数推导 |
| `townCount` | 2–24 | 由笔记数推导 |
| `labels` | `true` | 保留聚落标签 |
| `areaLabels` | `false` | 关闭区域标签 |
| `slopes` / `rivers` / `contours` / `borders` | 默认 `true` | 完整线稿 |

`erosionAmount` 未显式给出时由随机源在 `0.2–0.35` 之间取值；当前命令里没有覆盖它，因此同种子结果可复现。

## 4. 实测口径

样例 `NoteAtlas`：4 个笔记本、120 篇笔记、18 条引用。

| 指标 | 结果 |
| --- | --- |
| `seed` | 499705571 |
| 聚落 | 6 城 / 3 镇 |
| 面数 | 16,984 |
| 标签数 | 15 |
| SVG 大小 | 约 339 KB |
| 墙钟耗时 | 约 850 ms |

这一耗时是 Node 实测，浏览器 WebView 会有差异。生成是同步的，主线程会被占用；这是后续 Worker 化的直接原因。

## 5. 阶段计时

`log` 回调接收每阶段累计耗时（相对开始时间），并写入 `GenerateWorldMapResult.timings`：

- `voronoi`
- `terrain`
- `erosion`
- `settlements`
- `territories`
- `features`
- `labels`
- `draw`

主面板把 `timings.draw` 四舍五入后显示在状态行；完整分阶段数据暂不在 UI 展开。

## 6. 与上游的差异

| 上游 FancyWorld | 插件内 |
| --- | --- |
| Node CLI、npm 包 | 插件 feature + 浏览器装配根 |
| `fs` 读取 `countrycities.json` / `fontdata.json` | 内存命名器与近似字体度量 |
| `@resvg/resvg-js` 输出 PNG | `renderMapSvg` 输出 SVG |
| 文件输出端口 | 无；结果只在内存与 DOM 中 |
| 默认 1920×1080 / `r=0.08` | 640×400 / `r=0.16` |
| 1920 宽度下城市名 35 px | 当前小画布按宽度缩放，字号相对偏大，见 [boundary-probe.md](boundary-probe.md) |
| `delaunator` 为 npm 依赖 | 预打包为 `domain/DelaunatorBundle.ts` |

## 7. 后续落点

- **Worker 化**：把 `GenerateWorldMapUseCase.execute()` 搬到 Worker，主线程只接收 SVG 字符串或 `MapDrawing`。
- **更丰富的笔记映射**：用 `tags` 生成地标、用 `parentPageId` 影响领地或道路、用 `characters` 调整聚落权重。
- **持久化**：只保存 `seed + options`，不要保存生成的 SVG 或整个 `NoteAtlas`。
- **导出**：在浏览器里把 SVG 转 PNG，替代上游 resvg。
