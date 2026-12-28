# 架构：Entity 与依赖边界

## 1. 依赖规则

```text
src/features/world/domain/       纯领域：几何、RNG、Voronoi、高程场、NoteAtlas 类型
  ↑
src/features/world/application/  业务规则：Entity、端口、用例、笔记映射
  ↑
src/features/world/adapters/    端口实现：思源采集、算法适配器、浏览器渲染
  ↑
src/presentation/MapPanel.ts    展示层：面板生命周期
src/presentation/map/MapOpenFlow.ts  采集、缓存与生成编排
src/presentation/map/MapDevApiController.ts  开发者控制台接口
src/presentation/map/           展示子模块：视口、导出、筛选
```

- `domain` 与 `application` 不访问 `window`、`document`、`fetch`、`localStorage` 或 Node 内置模块；`world/domain` 的唯一外部纯计算依赖是 `delaunator`。
- `adapters` 实现应用端口；思源采集与 DOM 相关代码只在这里出现。
- `src/features/world/index.ts` 是浏览器安全导出面，排除 CLI、Node I/O 和原生 PNG。
- 插件的架构测试会检查正式构建输入：除 `delaunator` 及其 `robust-predicates` 依赖外，不能出现其他 `node_modules` 包；正式入口不能引用 `tools/`、`tests/` 或其他开发期目录；`world/domain` 与 `world/application` 的依赖方向也会单独校验。

`delaunator` 与 `robust-predicates` 通过 npm 依赖引入，并在构建时打包进插件；安装包运行时不需要 `node_modules`。

## 2. 目录

```text
src/features/world/
  domain/                  Extent2d、DeterministicRng、WorldGraph、ElevationField、
                           PoissonSampler、NoteAtlas
  application/
    generation/            GenerateWorldMapCommand / Result、GenerateWorldMapUseCase
    map/                   WorldMap、ChartSpec、图初始化用例
    terrain/               ElevationFieldRepository、语义地形约束、高程场用例
    hydrology/             Watershed、填洼 / 流向 / 坡度 / 侵蚀用例
    settlements/           City / Town / SettlementPlan、选址与语义锚点吸附
    territories/           Dominion、领地计算用例
    roads/                 Road、道路规划用例与端口
    sites/                 MapSite、标签地标规划用例与端口
    features/              LandmarkSet、要素提取用例
    landforms/             Landform、山脉 / 河流提取用例与端口
    chronicle/             ChronicleFacts、配置校验与世界志渲染
    labels/                MapLabel、字体 / 标签端口、退火布局用例
    rendering/             MapDrawing、投影器与绘制结果
    texture/               区域标签倾向 → 地貌纹理
    cache/                 指纹 / 内容缓存与工作空间文档校验
    snapshot/              seed + semantics + options 快照
    shared/                RNG / Clock 端口、计时与日志
    semantics/             笔记语义模型、标签分类、世界尺度与 NoteAtlas 投影
      graph/               大陆、区域、聚落语义图、亲和度聚类与人工 topology
      layout/              语义布局契约与确定性布局用例
    NoteAtlasMapper.ts     思源笔记 → 生成命令
    ReferenceIndex.ts      引用索引
    WorldPorts.ts          端口汇总导出
  adapters/
    siyuan/                NoteAtlasCollector、SiYuanMapCacheStore、SiYuanWorldSeedStore、SiYuanWorldTopologyStore、SiYuanWorldLayoutStore
    random/                DeterministicRngFactory
    map/                   WorldGraphAdapter（Poisson + Voronoi）
    terrain/               高程原语、随机高程场与语义约束包装
    hydrology/             默认水文算法
    settlements/           贪心选址 + 内存命名器
    territories/           Dijkstra 领地与边界
    roads/                 语义引用 → 地形感知道路
    sites/                 标签 → 聚落旁的小型地标符号
    layout/                确定性大陆 / 区域 / 聚落锚点布局
    texture/               区域地貌纹理标记
    features/              海岸线 / 河流 / 坡面提取
    landforms/             高程高地与主要河流 → 地貌实体
    labels/                退火标签布局 + 近似字体度量
    rendering/             绘制投影、山川/河流特征层、符号素材库与 SVG 渲染
    time/                  SystemClock
  worker/                  Blob Worker 入口与消息客户端
  createWorldMapGenerator.ts  浏览器装配根
  index.ts                    公共导出面
```

## 3. Entity 命名映射

| 上游名称 | 当前 Entity | 说明 |
| --- | --- | --- |
| `MapModel` | `WorldMap` | 单次世界生成的聚合根 |
| `MapSpec` | `ChartSpec` | 世界范围与分辨率 |
| `GenerateMapCommand` | `GenerateWorldMapCommand` | 生成入口命令 |
| `PlanarGraph` | `WorldGraph` | 顶点 / 边 / 面图 |
| `FaceMap` | `ElevationField` | 高程标量场 |
| `LandMask` / `FlowResult` / `SlopeResult` | `Watershed` | 陆地、流量、坡度结果 |
| `TerritoryModel` | `Dominion` | 领地归属 |
| `FeatureSet` | `LandmarkSet` | 海岸、河流、坡面要素 |
| 地貌 | `Landform` | 由高程与河流提取、由配置命名的山脉 / 河流 |
| 世界志事实 | `ChronicleFacts` | 从地图投影出的稳定叙事数据 |
| 世界志 | `WorldChronicle` | 摘要与最多三段正文 |
| `LabelDraw` | `MapLabel` | 标签绘制项 |
| `DrawData` | `MapDrawing` | 归一化绘制契约 |
| `City` / `Town` / `SettlementPlan` | `Settlement` / `SettlementPlan` | 聚落与规划 |
| `CollectorSnapshot` | `NoteAtlas` | 思源采集快照 |
| `CollectedPage` | `NotePage` | 单篇笔记 |
| `PageReference` | `NoteLink` | 笔记间引用 |
| `SemanticGraph` | `SemanticWorldGraph` | 大陆、区域、聚落和语义边 |
| `SemanticPlacement` | `SemanticLayout` | 归一化的大陆 / 区域 / 聚落锚点 |
| `indexPageReferences` | `buildReferenceIndex` | 引用索引构建 |
| `collectSiYuan` | `collectNoteAtlas` | 思源采集入口 |
| `toWorldInput` | `toWorldMapCommand` | 笔记到生成命令的映射 |

## 4. 关键 Entity

- `WorldMap`：各阶段结果以显式可空字段承载，强制阶段顺序；`requireGraph()`、`requireHeight()`、`requireHydrology()` 等在顺序错误时给出明确失败。
- `MapDrawing`：展示契约，包含线、点、文本、标签框与 `feature` 山脊/河流特征；由 `DefaultMapDrawingProjector` 从 `WorldMap` 投影得到。
- `GenerateWorldMapUseCase`：只掌握流水线顺序与策略默认值，每个阶段通过 `GenerateWorldMapDependencies` 注入。
- `NoteAtlas`：上游采集结果，只含笔记本、页面元数据与引用；不含笔记正文。
- `NoteAtlasMapper`：把 `NoteAtlas` 收敛为最小生成命令，详见 [note-atlas.md](note-atlas.md)。
- `ChronicleFacts`：地图与文字之间的稳定契约，只有值对象和稳定排序，不包含 DOM 或配置文本。
- `WorldChronicle`：由 `ChronicleFacts + defaultChronicle.json` 确定性渲染，不从笔记正文猜测。

## 5. 端口与浏览器适配器

| 模块 | 端口 | 当前实现 |
| --- | --- | --- |
| siyuan | `SiYuanPost` | `createSiYuanPost`（同源 fetch，15 秒超时） |
| map | `WorldGraphRepository.build` | `WorldGraphAdapter` |
| terrain | `ElevationFieldRepository.generate` | `SemanticElevationField` + `RandomElevationField` |
| hydrology | land / fill / flow / slope / erosion | `DefaultWatershed` 系列 |
| settlements | 选址与命名 | `GreedySettlementPlanner` + `GeneratedSettlementNamer` |
| territories | 领地计算 | `DijkstraDominionPlanner` |
| features | 要素提取 | `PolylineLandmarkExtractor` |
| landforms | 高地 / 河流 → 地貌 | `TerrainLandformPlanner` |
| labels | 标签放置与字体 | `AnnealingMapLabelPlacer` + `ApproxFontMetricsRepository` |
| rendering | 投影与 SVG | `DefaultMapDrawingProjector` + `renderMapSvg` |
| roads | 语义路线 → 道路 | `SemanticRoadPlanner` |
| sites | 标签 / 附件 → 地标 | `SettlementSitePlanner` |
| texture | 区域标签 → 地貌纹理 | `RegionTraitTexturePlanner` |
| layout | 语义图 → 大陆 / 区域 / 聚落锚点 | `DeterministicSemanticLayoutPlanner` |
| random / time | `RandomFactory` / `Clock` | `DeterministicRngFactory` / `SystemClock` |

上游的 `FileMapOutputRepository`、`JsonNameRepository`、`JsonFontRepository`、`ResvgPngRenderer` 与 CLI 适配器不在插件中。

世界志不是地图算法端口：它消费生成后的 `ChronicleFacts`，由主线程按源码配置渲染。详细契约见 [chronicle.md](chronicle.md)。

## 6. 替换一个算法

应用层只认端口。例如要换掉地形生成：

1. 实现 `ElevationFieldRepository` 接口，放到 `adapters/terrain/`。
2. 在 `createWorldMapGenerator.ts` 里替换 `terrain:` 下传给 `GenerateElevationFieldUseCase` 的实现。
3. 其余用例、Entity 和展示层不需要改动。

如果要跳过高分辨率预览的重计算，可在 `NoteAtlasMapper.ts` 调整 `resolution`、画布和聚落上限；当前配置见 [generation.md](generation.md)。

## 7. 验证

- `npm run typecheck`：三套 tsconfig 全部 strict。
- `npm run check`：单元测试、架构测试、格式检查。
- 架构测试禁止正式入口导入 `tools/`、`tests/` 或其他开发期目录；打包输入只允许 `src/features/world/` 与 `delaunator` / `robust-predicates`。
- 浏览器装配的端到端验证用样例 `NoteAtlas` 驱动 `NoteAtlasMapper → createWorldMapGenerator`，检查 SVG 输出、面数、标签数和耗时。
