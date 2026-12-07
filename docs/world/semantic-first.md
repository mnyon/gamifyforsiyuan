# 语义优先生成（Semantics-first, Seed-assisted）

> 状态：M6 功能已完成——语义图、确定性布局、约束地形、布局锚点持久化和正式
> MapPanel 接入均已落地；Seed-first 仅保留为开发者回退。发布前仍建议在真实
> 思源工作空间做一次安装验收。

## 0. 设计理念（先读）

这一节比后面的数据结构、算法和文件格式更重要。新增地图功能时，先判断它是否
符合这里的设计约束，再决定代码落在哪一层。

### 0.1 地图是笔记空间的投影，不是随机世界的装饰

地图上的主要结构必须有笔记来源：

- 笔记本提供区域；
- 页面提供聚落；
- 引用和父子关系提供道路与邻接；
- 标签提供地貌和地标倾向；
- 字符数、引用数、子页面数和活跃度提供权重。

如果某个元素无法追溯到笔记元数据，它只能是纸张纹理、海岸噪声之类的装饰，
不能冒充“语义元素”。

### 0.2 世界有层级，但层级不是笔记目录的复刻

```text
World
  → Continent
    → Region（通常对应一个笔记本）
      → Settlement（页面）
```

- 大陆是布局分组，不要求是一块连续陆地；
- 一个大陆可以包含多个笔记本，也可以只包含一个笔记本形成岛屿；
- 地图不是思维导图，不需要把每一条引用都画成线；
- 语义邻接经过地形平滑后才成为地图上的道路和距离。

### 0.3 Semantics-first, Seed-assisted

Seed 是细节工具，不是世界身份。

允许 Seed 决定：

- 高程噪声、海岸细节和局部抖动；
- 纹理颗粒和标签的细微位置；
- 确定性平局和未约束地形的细节；
- 世界志中的部分地名选择。

不允许 Seed 决定：

- 区域和大陆的数量；
- 区域之间的邻接；
- 哪些页面成为城市或城镇；
- 聚落的大致位置和所属区域；
- 哪个区域多山、哪个区域多水。

### 0.4 稳定来自身份和锚点，不来自“每次算得一样”

只保证算法确定是不够的。输入发生一点变化时，确定性算法仍可能输出完全不同的
布局。稳定性必须来自：

- `notebookId` / `pageId` 作为身份；
- 已存在锚点的持久化复用；
- 新节点局部插入；
- 删除节点只移除自己的锚点；
- 拓扑变化时明确让相关区域重排，而不是整图重掷。

### 0.5 语义必须可追溯

任何可见语义元素都应该能回答：

- 它来自哪个笔记本、页面、引用、标签或附件？
- 它为什么在这里？
- 它为什么是这个层级、这个大小、这个地貌？

如果答不上来，它就不应该被当作语义地图的一部分。

### 0.6 可读性优先于信息完整

地图不是关系图数据库的可视化。

- 不是所有引用都要画出来；
- 不是所有页面都要成为聚落；
- 区域、城市、道路和标签都有预算；
- 小画布上宁可少显示，也不要不可读。

### 0.7 演化优于重生成

编辑笔记应该像世界继续生长：

- 已有大陆、区域和聚落保持位置；
- 新页面在关联区域附近出现；
- 删除页面只影响相关局部；
- 引用和标签变化推动局部地形、道路和权重变化。

跨过大陆聚类阈值、新增/删除笔记本等结构变化可以产生较大变化，但必须是明确
可解释的结构变化，而不是随机重掷。

### 0.8 自动推断为主，人工覆盖只保留给开发者

大陆分组默认由跨笔记本引用和标签亲和度推断。人工 `world-topology.json` 是
开发调试和边界情况工具，不作为普通用户功能。普通用户不提供“手动合并大陆”的
界面，也不应该在日常编辑中要求用户维护分组。

### 0.9 分层契约

```text
NoteAtlas
  → SemanticWorldGraph
  → SemanticLayout
  → SemanticTerrainConstraints
  → WorldMap / MapDrawing
  → SVG
```

- `NoteAtlas` 只负责采集事实；
- `SemanticWorldGraph` 负责“笔记空间意味着什么”；
- `SemanticLayout` 负责“这些东西大致放在哪里”；
- `SemanticTerrainConstraints` 负责“地形如何响应语义”；
- 渲染器只消费绘制结果，不理解笔记。

### 0.10 设计不变量

1. 同一份语义图和布局状态得到同一布局。
2. 布局锚点不依赖 Seed；换 Seed 只改变细节，不改变大陆/区域/聚落锚点。
3. 新增一页或一条普通引用，不应移动所有已有锚点。
4. 每个可见语义元素都有数据来源。
5. 领域层和应用层不访问 DOM、网络、存储或 Node 内置模块。
6. 缓存是派生数据，世界种子和布局状态不是普通缓存。
7. 语义模式可以把 Seed-first 作为回退，但回退不能悄悄改变用户的世界身份。

### 0.11 常见反模式

- 把 Seed 当作世界身份；
- 用数组下标而不是稳定 ID 关联聚落；
- 每次编辑都从零重排布局；
- 把业务规则塞进 DOM 事件处理器；
- 把标签只做成图标，不影响地貌；
- 为了“完整”画出所有引用；
- 把 `NoteAtlas` 当作持久化主数据；
- 让渲染器直接读取思源 API 或笔记正文。

### 0.12 评审新设计时先问

1. 它的数据来源是什么？
2. 哪个 ID 负责稳定性？
3. 变化是局部的还是全局的？
4. 没有语义数据时如何回退？
5. 它对 640×400 可读性有什么影响？
6. 它是否越过 domain / application / adapter / presentation 边界？
7. 它会让缓存、布局状态或跨设备同步更复杂吗？

## 1. 结论

当前生成器把 `seed` 当作世界骨架，笔记语义主要在下游给地形贴名字、道路和纹理。
对于“把笔记空间变成一张地图”的产品目标，这不够。

目标架构改为：

```text
当前：Seed → Voronoi / 地形 → 选址 → 语义命名与叠加
目标：笔记语义 → 区域与聚落布局 → 地形约束 → Seed 只做局部扰动
```

一句话：**地图的宏观结构由笔记空间决定，Seed 只负责细节和可复现性。**

空间层级采用：

```text
World
  → Continent（一个或多个笔记本区域）
    → Region（通常对应一个笔记本）
      → Settlement（页面）
```

一个大陆可以聚合多个笔记本，也可以只包含一个笔记本形成岛屿；不会强制所有
笔记本属于同一大陆，也不会默认一个笔记本就是一个大陆。

## 2. 目标与非目标

### 目标

1. 笔记本、页面、引用、层级和标签决定地图的宏观地理。
2. 同一份语义图和布局状态生成稳定地图。
3. 日常编辑只造成局部演变，不整图重排。
4. Seed 只影响海岸细节、纹理、局部抖动等次要特征。
5. 保留现有羊皮纸 + 墨水、可读性预算和点击回笔记能力。
6. 新算法仍可在 Worker 中运行，不突破 1 万页规模门槛。

### 非目标

- 不把笔记空间画成精确的思维导图。
- 不追求真实地理学意义上的大陆、气候或板块模拟。
- 不在本阶段引入 AI 语义分析；输入仍只有 `NoteAtlas` 元数据。
- 不推翻 `WorldSemantics`、世界志或现有交互；它们继续作为下游契约。
- 不让种子变化自动产生全新的地区结构。

## 3. 核心原则

### 3.1 语义决定宏观

宏观结构包括：

- 有哪些区域；
- 区域之间如何相邻；
- 哪些页面成为城市或城镇；
- 聚落大致位于哪个区域、靠近哪些引用伙伴；
- 山地、森林、水域、农田等大地貌倾向；
- 主要道路和区域中心。

这些必须能追溯到 `NoteAtlas`，而不是由随机种子决定。

### 3.2 Seed 只做微调

Seed 保留在以下位置：

- 高程噪声和海岸线细节；
- 纹理颗粒、纸张颗粒和局部标签抖动；
- 未约束地形的微小起伏；
- 世界志中的地名选择（保持稳定）；
- 平局时的确定性打破。

Seed 不决定：

- 笔记本/区域的数量和位置；
- 页面/聚落的入选项和大致位置；
- 哪个区域靠海、哪个区域多山；
- 区域之间的邻接关系。

### 3.3 布局是持久状态，不是每次重算

语义图变化后，不应该从零重排整张图。布局锚点按稳定 ID 保存：

- 区域锚点：`notebookId`；
- 聚落锚点：`pageId`；
- 可选的城区锚点：父子页面 ID。

新节点插入到相关节点附近；已有节点只做局部、有限位移的松弛。布局状态与
`world-seed.json` 一样独立于派生缓存。

### 3.4 稳定 ID 优先于排序位次

现有语义投影按重要度排序，随后按数组下标分配名称和位置。只要排序变化，
后续聚落就可能整体错位。

新布局必须用 `pageId` / `notebookId` 作为身份：

- 同一页面在多次生成中保持同一锚点；
- 新页面不会把已有页面的位置整体挤动；
- 只有明确的局部约束变化才移动已有锚点。

### 3.5 可读性仍是硬约束

语义优先不等于把所有引用画成网络图。地图仍需：

- 限制区域、聚落、道路、地标和标签数量；
- 保持最小聚落间距；
- 允许语义邻接被地形平滑，而不是画出所有边；
- 在 640×400 下优先读得清，而不是信息最多。

## 4. 目标流水线

```text
NoteAtlas
  → SemanticWorldGraph
  → SemanticLayout
  → SemanticTerrainConstraints
  → WorldGraph / Elevation / Hydrology
  → Territories / Roads / Sites / Landforms
  → MapDrawing / SVG / ChronicleFacts
```

### 4.1 SemanticWorldGraph

纯应用层对象，从 `NoteAtlas` 构建，不包含坐标、DOM 或随机源。

建议结构：

```ts
interface SemanticWorldGraph {
  version: 1;
  continents: SemanticContinent[];
  regions: SemanticRegionNode[];
  settlements: SemanticSettlementNode[];
  regionEdges: SemanticRegionEdge[];
  settlementEdges: SemanticSettlementEdge[];
}
```

节点：

- `SemanticContinent`：一个或多个笔记本区域的布局分组；`source` 区分自动聚类与人工覆盖。
- `SemanticRegionNode`：笔记本、所属大陆、页面数、字符数、标签倾向、权重。
- `SemanticSettlementNode`：页面、区域、层级、重要度、父页面、标签、活动度。

边：

- `reference`：页面引用，保留次数和直接引用数。
- `hierarchy`：父子页面。
- `region`：跨笔记本引用 + 标签相似度形成的区域亲和度。

构建规则：

- 区域来自笔记本；没有页面的笔记本不进入地图。
- 聚落候选沿用现有 `ProjectNoteAtlas()` 的页面排名，但增加稳定 ID 平局规则。
- 区域亲和度由跨笔记本引用密度和标签向量相似度共同决定。
- 高于阈值的区域合并为一个大陆；没有足够亲和度的区域保留为单区域岛屿。
- 人工 `SemanticTopologyConfig` 优先于自动聚类，可把一个区域强制指定到某个大陆，
  也可以强制让一个笔记本成为独立岛屿。
- 图仍保持有界：聚落候选上限沿用 `worldScale()`，区域通常等于笔记本数。

### 4.2 SemanticLayout

布局输出归一化坐标，不依赖画布尺寸：

```ts
interface SemanticLayout {
  version: 1;
  continents: SemanticContinentAnchor[];
  regions: SemanticRegionAnchor[];
  settlements: SemanticSettlementAnchor[];
  graphDigest: string;
}
```

`SemanticContinentAnchor`：

- `continentId`
- `x`, `y`
- `weight`
- `radiusHint`

`SemanticRegionAnchor`：

- `regionId`
- `continentId`
- `x`, `y`
- `weight`
- `radiusHint`

`SemanticSettlementAnchor`：

- `pageId`
- `regionId`
- `x`, `y`
- `tier`
- `weight`
- `parentPageId?`

布局分两段：

1. **大陆布局**：把笔记本亲和图聚合后的大陆嵌入二维空间。
2. **区域布局**：在所属大陆的范围内放置笔记本区域。
3. **聚落布局**：在每个区域的范围内放置聚落，并让引用伙伴靠近。

推荐实现：

- 初始位置由排序后的稳定 ID 和低差异序列生成，不直接使用随机种子。
- 对大陆图和区域图运行固定迭代次数的力导向/弹簧松弛：
  - 引用边产生吸引力；
  - 同一层级的节点两两产生排斥力；
  - 中心引力和边界约束防止漂出画布。
- 用大陆/区域锚点生成加权 Voronoi 分区；面积受页面数/字符数影响，但设上下限。
- 在每个区域的 Voronoi 范围内，对入选聚落运行局部弹簧松弛：
  - 引用边吸引；
  - 聚落之间保持最小距离；
  - 父子关系提供轻量层级偏移；
  - 区域边界提供排斥。
- 没有布局状态时，使用固定迭代和排序保证确定性。
- 当前布局用例已支持传入上一版 `SemanticLayout`：已有大陆/区域/聚落锚点原样复用，新节点按当前图计算位置；拓扑变化导致区域换大陆时不复用旧锚点。文件持久化与局部松弛在阶段 D 接入。

图不能过度字面化：大陆/区域之间的引用只影响距离和邻接，不要求画成一条条直线。

### 4.3 SemanticTerrainConstraints

布局之后，把语义转换成地形约束，而不是直接画线：

```ts
interface SemanticTerrainConstraints {
  version: 1;
  landBias: Float32Array;
  elevationBias: Float32Array;
  roughnessBias: Float32Array;
  waterBias: Float32Array;
}
```

约束来源：

| 语义 | 地形倾向 |
| --- | --- |
| 聚落锚点 | 必须为陆地；附近地势平缓，避免城市落在水面或陡坡 |
| 港口/水域标签 | 聚落附近保留海岸、湖泊或河流 |
| 山地标签 | 区域高程提高，山脊和粗糙度增加 |
| 森林标签 | 中低高程、较多林地纹理 |
| 农田标签 | 低起伏、低高程 |
| 区域面积/页面数 | 区域尺度与海岸线复杂度 |
| 跨区域引用 | 区域之间保持可通行走廊，避免被高山/海洋完全切断 |

实现上建议：

- 在现有 Voronoi 图上对每个面采样最近的区域/聚落锚点。
- 用反距离权重生成低分辨率语义偏置场，再与 Seed 噪声混合。
- 先满足硬约束：聚落锚点必须在陆地上，且不在陡坡上。
- 再满足软约束：标签倾向、区域高程、海岸线形状。
- 最后运行现有侵蚀、水文和海岸提取；如果它们破坏硬约束，回退到约束修复步骤。

这样可以保留当前生成器的视觉质量，同时让“哪里是山、哪里是水、城市在哪”主要由笔记决定。

当前初版已经实现：

- `buildSemanticTerrainConstraints()` 从区域标签计算高程/陆地偏置，从聚落锚点计算陆地与平整约束。
- `SemanticElevationField` 在基础地形生成后应用区域和聚落偏置。
- `PlaceSettlementsUseCase` 在提供 `SemanticLayout` 时把聚落吸附到布局锚点附近的陆地。
- 开发预览的第三张图使用同一种子、语义布局和约束地形，可与当前 Seed-first 地图直接对照。

## 5. Seed 的新位置

`GenerateWorldMapCommand.seed` 可以保留，但语义改为 **detail seed**：

- 用于高程噪声、粗糙度噪声、纹理和局部抖动；
- 不参与区域锚点、聚落锚点或区域邻接计算；
- 不参与聚落入选和排序，除非所有稳定规则仍然平局；
- 同一个语义图和布局状态，换 Seed 应该只得到“同一个世界的不同笔触”，而不是另一个世界。

这需要在测试中明确断言：

- 区域中心不变；
- 城市/城镇的 `pageId → 区域` 映射不变；
- 主要道路端点不变；
- SVG 可以变化，但宏观统计和锚点不变化。

## 6. 布局持久化与增量演变

新增一个工作空间文件：

```text
data/storage/petal/<plugin>/world-layout.json
```

人工分组另存为：

```text
data/storage/petal/<plugin>/world-topology.json
```

内容只保存派生自笔记结构的稳定锚点，不保存正文：

```ts
interface WorldLayoutDocument {
  version: 1;
  graphDigest: string;
  regions: Array<{ regionId: string; x: number; y: number; radiusHint: number }>;
  continents: Array<{ continentId: string; x: number; y: number; radiusHint: number }>;
  settlements: Array<{
    pageId: string;
    regionId: string;
    x: number;
    y: number;
    tier: 'city' | 'town';
  }>;
}
```

更新规则：

1. 构建新的 `SemanticWorldGraph`。
2. 读取旧布局；删除已经不存在的 ID。
3. 已有节点保留锚点。
4. 新节点插入到最强引用邻居或父页面附近。
5. 只对发生变化的节点及其邻域做有限迭代松弛。
6. 单次生成的最大位移设上限，防止某个引用变化导致整片区域跳动。
7. 写回新布局。

布局文件缺失时，从语义图确定性地生成初始布局；因此同一份笔记在两个设备上
即使没有同步布局文件，也能得到相同结果。

`world-topology.json` 保存人工的 `notebookId → continentId` 分组。自动聚类只处理
没有被人工指定的区域；人工配置中的未知区域在下次采集时忽略。

当前已实现 `SiYuanWorldLayoutStore`、`parseSemanticLayout()` 和
`UpdateSemanticLayoutUseCase`：读取旧 `world-layout.json`、复用已有锚点、写回新布局；
写入失败不阻止本次生成，并返回 `persisted=false`。正式 MapPanel 默认使用这条路径；
开发者可在控制台运行 `window.__gamifyMapDev.setMapMode('seed')` 回退，再刷新地图。

## 7. 模块落点

建议新增：

```text
src/features/world/application/semantics/graph/
  SemanticWorldGraph.ts
  SemanticTopology.ts
  BuildSemanticWorldGraph.ts
  SemanticGraphDigest.ts

src/features/world/application/semantics/layout/
  SemanticLayout.ts
  ComputeSemanticLayout.ts
  SemanticLayoutRepository.ts

src/features/world/application/terrain/
  SemanticTerrainConstraints.ts
  BuildSemanticTerrainConstraints.ts

src/features/world/adapters/layout/
  DeterministicSemanticLayoutPlanner.ts

src/features/world/adapters/siyuan/
  SiYuanWorldTopologyStore.ts
  SiYuanWorldLayoutStore.ts
```

边界要求：

- `SemanticWorldGraph`、布局类型和约束投影保持纯应用层。
- 力导向、Voronoi 分区、约束场实现放 `adapters/`。
- `GenerateWorldMapUseCase` 只负责阶段顺序，不直接知道思源或 DOM。
- `MapPanel` 负责面板生命周期；`map/MapOpenFlow` 负责读取工作空间布局文件、缓存和 Worker 编排。
- `WorldSemantics` 不膨胀成布局对象；布局是单独的 `SemanticLayout`。

## 8. 缓存与版本

需要版本化的内容：

- `NoteAtlas` 采集格式；
- `SemanticWorldGraph.version`；
- `SemanticLayout.version`；
- `WorldLayoutDocument.version`；
- 生成命令/快照版本；
- 地图缓存 key 版本。

缓存 key 至少包含：

```text
semantic graph digest
+ layout version / graph digest
+ detail seed
+ canvas options
+ generator version
```

布局文件不是缓存，不随 30 天 TTL 删除。缓存只保存 SVG、timings 和快照。

## 9. 分阶段实施

### 阶段 A：契约与纯算法

- 已定义 `SemanticContinent`、`SemanticWorldGraph`、`SemanticLayout`。
- 已实现从 `NoteAtlas` 构建大陆/区域/聚落图和确定性分层布局。
- 已实现自动亲和度聚类、人工 topology 校验、graph digest、布局用例和已有锚点复用。
- 待接入 `SemanticTerrainConstraints`；单元测试已覆盖聚合、岛屿、人工覆盖、空数据和大规模投影。

### 阶段 B：布局可视化与对照

- 已提供 `npm run preview:semantic`：显示大陆、区域、聚落锚点和引用边，并并排显示当前 Seed-first 地图。
- `npm run verify:semantic` 使用 Playwright 检查页面并生成 `dist/dev/semantic-layout.png`。
- `npm run verify:map` 使用虚构思源 SQL 打开正式 MapPanel，验证布局写入、缓存写入和开发者模式切换。
- 用同一份 `NoteAtlas` 对比旧地图和语义布局。
- 调整区域面积、最小间距、标签预算。
- 正式用户地图已切换到语义优先；开发者可用控制台回退到 Seed-first。

### 阶段 C：地形约束接入

- 已把布局锚点转成区域和聚落地形约束。
- 已让聚落位置优先来自布局锚点，并吸附到附近陆地；地形评分只负责兜底。
- 保留现有侵蚀、水文、道路、地标和渲染。
- 已增加约束地形与聚落落地的测试；Seed 只影响细节的正式回归还要在接入正式地图后补齐。

### 阶段 D：增量布局与持久化

- 已增加 `world-layout.json` 契约、思源适配器和锚点读写用例。
- 已有锚点复用和新增节点计算已落地；局部弹簧松弛尚待视觉调优后接入。
- 把布局 digest 加入缓存 key 和快照。
- 迁移旧版地图缓存。

### 阶段 E：性能与产品化

- Worker 内生成；布局与约束在采集后计算。
- `benchmark:world` 已加入语义图、布局、约束和语义生成的 5,000 页基线。
- 浏览器验证：区域、城市、道路、标签和可读性。
- 更新用户文档和开发者文档。

## 10. 验收标准

### 语义正确性

- 每个区域来自一个笔记本；跨笔记本引用影响区域邻接。
- 每个城市/城镇都能追溯到页面 ID。
- 标签会影响地形倾向，而不只是地标图标。
- 区域和聚落的位置由布局决定，不由 Seed 重掷。

### 稳定性

- 同一份语义图和布局状态重复生成，锚点和主要图层一致。
- 只改 Seed，不改变区域中心、聚落锚点、聚落所属区域或主要道路端点。
- 新增一页或一条引用后，未受影响区域的锚点位移低于阈值。
- 新增笔记只在其关联区域内插入聚落，不整体重排所有城市。

### 性能

- 1 万页、100 个笔记本的语义图和布局投影在 Worker 预算内完成。
- 布局阶段不扫描全部正文，只使用已采集元数据。
- 缓存命中仍跳过完整采集和布局。

### 视觉

- 640×400 下区域名、城市名和主要道路仍可读。
- 语义布局不能导致大面积重叠、城市落水或道路穿过不可通行地形。
- 保留羊皮纸 + 墨水和现有图例。

## 11. 风险与应对

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| 力导向布局不稳定 | 地图抖动 | 固定迭代、稳定排序、持久化锚点、最大位移 |
| 语义图过于稀疏 | 区域挤在一起 | 共享标签弱边、边界斥力、最小区域间距 |
| 语义图过于密集 | 地图变成网络图 | 只布局入选聚落；边只影响距离，不全部绘制 |
| 地形约束产生伪影 | 海岸破碎、城市落水 | 硬约束修复、地形平滑、浏览器视觉验证 |
| 旧布局迁移 | 首次更新跳变 | 版本化一次性迁移；提供回退路径 |
| 跨设备布局不一致 | 多端地图不同 | 布局文件随工作空间同步；缺失时确定性重算 |
| 性能退化 | 打开地图变慢 | 只布局区域和入选聚落；Worker；基准门禁 |

## 12. 需要确认的产品决策

1. **笔记本与大陆**：已决定采用“笔记本构成区域，区域按亲和度聚合成大陆；单笔记本可以成为岛”。
2. **Seed 是否允许用户更换**：推荐保留为“细节风格种子”，更换时只改变笔触和纹理，
   不改变区域和城市位置。
   **已决定**：普通用户不提供切换；开发者用控制台 `setMapMode` 测试 Seed-first 回退。
3. **布局是否可见**：推荐不在用户界面暴露坐标，只在开发者预览中显示锚点和边。
4. **旧地图是否保留**：推荐首次升级时重建一次语义布局，之后稳定演进；旧快照仍可导入查看。
5. **布局锚点是否持久化**：推荐是。没有持久锚点，语义优先布局仍可能因为小改动整体漂移。

## 13. 下一步

正式路径已经接通。后续工作集中在：

- 调区域/聚落密度和标签预算；
- 检查 `world-layout.json` 在实际工作空间的增量表现；
- 把布局 digest 和模式完整纳入历史缓存迁移；
- 继续用 `npm run verify:semantic` 和虚构思源数据做视觉回归。
