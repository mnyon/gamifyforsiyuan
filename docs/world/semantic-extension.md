# 旅人地图册语义扩展指南

先读[语义优先设计原则](semantic-first.md#0-设计理念先读)。这份指南用于判断一个扩展应该改哪一层，以及它会影响哪些已有地图。

## 现有数据流

```text
思源笔记本、页面元数据、标签、引用、附件计数
  → NoteAtlas
      ├─ projectNoteAtlas → WorldSemantics → 聚落、道路、地标、区域纹理
      └─ buildSemanticWorldGraph → SemanticLayout → SemanticTerrainConstraints
                ↓
             WorldMap
                ├─ MapDrawing → SVG → 面板、图片导出
                └─ ChronicleFacts + 叙事配置 → 世界志
```

正式面板分别构建生成命令与语义图，两条路径共用投影逻辑。语义图决定大陆、邻接和锚点，生成命令携带绘图所需的聚落、道路、地标与资源。Worker 消费已投影的数据；标签解释在生成命令进入 Worker 前完成。更多模块边界见[地图架构](architecture.md)。

| 笔记信号 | 当前作用 | 应保持的边界 |
| --- | --- | --- |
| 笔记本、跨本引用、标签亲和度 | 区域和大陆分组 | 使用稳定身份复用已有锚点 |
| 页面及其字符数、入链、层级与活动等元数据 | 候选聚落、命名与权重 | 只选部分页面，名称变化与页面身份分开 |
| 引用和父子关系 | 道路，以及用于布局的邻接 | 区分直接引用、间接引用与层级，按重要度控制数量 |
| 标签 | 区域特征计数、地貌倾向、地标 | 标签规则按顺序首条匹配；区域地貌由分类计数与地貌优先序决定 |
| 附件路径与计数 | 已选聚落附近的资源地标 | 资源符号指回所属笔记；图片附件不作为地图纹理加载 |

## 按改动选择入口

| 想增加什么 | 从哪里改 | 顺手核对 |
| --- | --- | --- |
| 已有概念的同义标签，例如「藏书阁」映射书库 | [SemanticRules.ts](../../src/features/world/application/semantics/SemanticRules.ts) 的默认规则 | 中英文、复合标签和规则优先级。例如「港口档案馆」可能同时匹配港口和书库 |
| 给已有地标换图章，例如给塔楼加城垛 | [MapLandmarkSymbols.ts](../../src/features/world/adapters/rendering/MapLandmarkSymbols.ts) 与[素材层](feature-assets.md) | 实际地图和图例同时对照，检查小尺寸轮廓、地名避让和点击跳转 |
| 新增一种有来源的地标，例如由明确的「遗迹」标签生成遗迹 | 先确定现有标签类别是否适用，再扩展 [SiteKind](../../src/features/world/application/sites/MapSite.ts)、规则、图章、文字标签和绘制回退 | 只有入选聚落附近才会生成地标；当前上限是全图 80 个、每聚落 4 个，并按类型去重。若世界志也要识别它，再检查事实、解析与叙事配置 |
| 增加区域纹理或改变海岸、山脊、陆海分布 | 纹理从区域特征和纹理规划器着手；地形从 [BuildSemanticTerrainConstraints.ts](../../src/features/world/application/terrain/BuildSemanticTerrainConstraints.ts) 着手 | 把纹理与地形约束当成两个不同的效果验证，检查未标注区域、聚落落在陆地及锚点复用 |
| 让地图使用新的笔记信号，或改变大陆、聚落和道路 | 从 [NoteAtlas](../../src/features/world/domain/NoteAtlas.ts) 的可选事实，到采集、过滤、投影、图摘要和布局逐层接入 | 明确缺失值、采集成本、稳定身份及新信号影响的范围；同时覆盖正式面板全图和筛选 |
| 丰富世界志的讲述 | 优先编辑 [defaultChronicle.json](../../src/features/world/application/chronicle/defaultChronicle.json) 中的原子、模板与命名素材 | 文案复用已有事实；需要新事实时同步检查提取器、解析器和模板条件。详见[世界志](chronicle.md) |

## 扩展接口的实际覆盖

- **自定义语义规则是代码接口。** `toWorldMapCommand` 和 `buildSemanticWorldGraph` 都可以接收 `SemanticProfile`。正式面板和筛选目前未传入自定义配置。将来开放工作空间自定义时，需让两个入口使用同一份已校验配置，并将其版本或内容纳入缓存键。当前 `TagRule.terrain` 已声明，区域纹理实际仍由分类计数和 `terrainOrder` 选择；单独填写该字段不会新增地形。
- **手工大陆分组是已有契约。** 图构建器可以接收拓扑配置，`SiYuanWorldTopologyStore` 也已存在；正式面板当前未将该存储接到 `SemanticMapFlow`。改分组规则前先决定哪些大陆和区域允许移动。
- **符号包与世界志各有入口。** 符号包可在生成器装配时从代码注入；正式地图默认走内置包。世界志配置有开发者编辑器，写回源码 JSON。两者当前都没有工作空间自动加载入口。

## 兼容与验证

| 持久边界 | 扩展时检查 |
| --- | --- |
| 世界种子与布局锚点 | 种子持续用于细节。沿用 notebook ID、page ID 和已有锚点，筛选地图可以复用锚点，但其临时结果不会覆盖全图布局。 |
| 可重建 SVG 缓存 | 符号、绘制或内置规则改变时，检查 [MapCache.ts](../../src/features/world/application/cache/MapCache.ts) 的快速键和完整键。新增输入时同时检查采集指纹；缓存失效独立于布局迁移。 |
| 布局摘要 | [SemanticGraphDigest.ts](../../src/features/world/application/semantics/graph/SemanticGraphDigest.ts) 记录与布局有关的结构和权重。新字段影响锚点计算时应纳入摘要并覆盖增量更新；换一枚图章只需刷新渲染缓存。 |
| 快照与世界志事实 | 快照保存生成命令，导入时用当前生成器绘制。需要保存当时外观时导出 SVG 或 PNG。变更数据形状时验证旧快照、布局和世界志缓存的读取，按每个格式确定兼容默认值、迁移或版本更新。 |

每个扩展用一份虚构笔记样例回答三个问题：地图上看到了什么，它来自哪条笔记事实，编辑一条无关笔记后它是否还在原处。渲染改动看侧栏、全屏与导出；新增采集、邻接或生成逻辑时，增加稀疏和密集样例并运行地图基准。运行入口见[开发说明](../development.md)：`npm run check`、`npm run build`、`npm run verify:semantic`、`npm run verify:map`、`npm run verify:chronicle` 和 `npm run benchmark:world -- --assert`。

## 建议的扩展顺序

1. 用已有信号丰富表意。先扩展明确的标签别名、图章和世界志原子，用小样本确认这些词能准确指回笔记。例如可以先区分书库、档案馆和塔楼需要的是别名、图章变体还是新地标。
2. 对经过样例验证的新概念，先接入影响范围小的地标或叙事。若需要工作空间自定义，再为语义规则接入统一、可校验的配置与缓存标识。
3. 对会改变大陆归属、区域邻接或地形的信号，单独验证有历史布局的工作空间，再决定引入哪个信号。验收重点是局部演变、原因可追溯与大工作空间的生成成本。
