# 思源采集器与 NoteAtlas

## 1. 角色

`NoteAtlas` 是 NoteWorld 采集链的 Entity 化结果，也是世界地图生成器的唯一笔记输入。它只包含元数据，不包含笔记正文：

```ts
export interface NoteAtlas {
  notebooks: { id: string; name: string }[];
  pages: NotePage[];
  references: NoteLink[];
  referenceCount?: number;
  regionReferences?: NoteRegionReference[];
}
```

`NotePage` 带 `id`、`notebookId`、`title`、`characters`，以及可选的 `path`、`created`、`updated`、`parentPageId`、`bodyBlocks`、`blockCounts`、`tags`、`assets`、`incomingReferences`。`NoteLink` 记录 `sourceId`、`targetId`、`count`，以及可选的 `directCount`。

`NoteRegionReference` 记录 `sourceNotebookId`、`targetNotebookId` 和跨笔记本去重页面对数，只用于笔记本亲和度聚类，不包含正文；它与 `referenceCount` 一样按页面对计数，不按链接出现次数计数。

## 2. 采集链路

入口：`src/features/world/adapters/siyuan/NoteAtlasCollector.ts`

| 步骤 | API / 查询 | 产出 |
| --- | --- | --- |
| 列出笔记本 | `/api/notebook/lsNotebooks` | 过滤掉 closed 笔记本，得到 `notebooks` |
| 分页读取文档 | `/api/query/sql`，`blocks WHERE type='d'` | `NotePage` 基础字段，按 `id` 游标分块；在内存中按打开的笔记本过滤 |
| 分块补齐统计 | `/api/query/sql`，`blocks / spans / assets` | `characters`、`bodyBlocks`、`blockCounts`、`tags`、`assets`，按 `root_id` 游标分块 |
| 读取跨页引用 | `/api/query/sql`，`refs JOIN blocks` | `NoteLink[]`，两端都在采集范围内 |
| 过滤 | 内存集合 | 丢弃端点不在 `capturedPages` 中的引用 |

页面元数据每块 5,000 篇，页面统计每块 20,000 个 root。页面/统计查询不再使用
`box IN (…)` 过滤：在大型工作空间里该条件不会走有效索引，会让每个小批次重复扫描
整张 blocks 表。打开笔记本的范围改为查询后在内存中过滤。

SiYuan 的 SQL API 在没有显式 `LIMIT` 时最多返回 64 行。入链、引用分布和聚落边
查询都显式设置 `LIMIT`，并用稳定游标继续读取；否则大工作空间会静默丢失大部分
汇总。所有响应都做运行时校验：ID 必须匹配思源 ID 格式，计数值必须是非负安全
整数，游标必须严格前进，否则直接报错，不静默吞掉异常。实现拆分为
`NoteAtlasPageStats.ts`（页面元数据与统计）和 `NoteAtlasSql.ts`（共享校验/SQL 原语）。

主面板使用 **summary 模式**，不拉取全部引用边：

| 步骤 | 产出 |
| --- | --- |
| 汇总每页入链 | `NotePage.incomingReferences` |
| 汇总去重引用对数 | `NoteAtlas.referenceCount` |
| 汇总跨笔记本引用 | `NoteAtlas.regionReferences` |
| 投影出聚落后 | 只为入选页面读取边（通常 ≤30 页） |

`collectNoteAtlas(post, { references: 'full' })` 仍保留完整引用模式。summary 与 full 使用同一个 `referenceCount`，保证兼容回退种子一致；主面板运行时会优先使用持久化世界种子。`regionReferences` 让语义优先布局在 summary 模式下也能判断哪些笔记本应聚合为大陆。

`createSiYuanPost()` 使用同源相对路径 `fetch`，只发送 JSON，不走 Token：`redirect: 'error'`，15 秒超时，`code !== 0` 视为 API 错误。

## 3. 辅助读取

采集器还导出两个只读辅助函数，保留思源内核自身的计数语义：

- `readDocReferenceCount(post, pageId, notebookId?)`：调用 `/api/block/getDocInfo`，读取 `refCount`。
- `readBacklinkCounts(post, pageId, options)`：调用 `/api/ref/getBacklink2`，读取 `linkRefsCount` 与可选的 `mentionsCount`。

当前主面板预览不调用这两个函数；它们保留给后续更精细的引用可视化。

## 4. 引用索引

`src/features/world/application/ReferenceIndex.ts` 的 `buildReferenceIndex()` 把 `NoteLink[]` 转成按页面聚合的 `ReferenceView`。它是纯应用层计算，不访问网络或 DOM。

引用索引用于让生成器知道哪些页面互相关联；当前映射主要使用引用总数参与种子计算，见下一节。

## 5. 映射到生成命令

`src/features/world/application/NoteAtlasMapper.ts` 提供两个纯函数：

- `atlasSeed(atlas)`：把所有 `page.id` 用 `|` 连接，再附上 `#` 与引用数，做 FNV-1a 折叠为 32 位无符号整数。它只作为首次生成、旧缓存或没有种子存储时的兼容回退。
- `toWorldMapCommand(atlas, options)`：产出 `GenerateWorldMapCommand`。

主面板会优先使用 `data/storage/petal/<plugin>/world-seed.json` 中持久化的世界种子。种子只在第一次生成时创建，之后新增/删除笔记、改变引用或等待缓存过期都不会换世界；这些变化更新 `semantics`、道路、标签和世界志，但保留地形骨架。`worldSeedDocument()` / `parseWorldSeed()` 负责文件格式的写入与校验，`SiYuanWorldSeedStore` 是思源文件适配器。

当前推导规则：

| 输入 | 输出 | 范围 |
| --- | --- | --- |
| 不同 `notebookId` 数量 | `cityCount = round(n × 1.5)` | 1–6 |
| `pages.length` | `townCount = round(n / 40)` | 2–24 |
| 持久化世界种子（回退 `atlasSeed(atlas)`） | `seed` | 32 位无符号整数 |
| 固定 | `resolution = 0.16`，`width = 640`，`height = 400`，`erosionIterations = 2` | 低分辨率预览 |

`labels = true`，`areaLabels = true`：保留聚落标签，并显示按笔记本名去重的区域标签。

除了生成命令，`projectNoteAtlas()` 还会产出 `WorldSemantics.version = 1`：

| 字段 | 来源 | 用途 |
| --- | --- | --- |
| 区域 `traits` / `dominantTags` | 标签分类与词频 | 区域地貌倾向、后续生物群系 |
| 聚落 `parentPageId` / `childCount` / `depth` | 页面层级 | 父子道路、聚落深度、权重加成 |
| 聚落 `created` / `updated` / `age` / `activity` | 时间字段 | 聚落年龄与活跃度 |
| 聚落 `assetCount` | 附件 | 资源规模 |
| 路线 `kind` | 引用或父子关系 | 引用道路 vs 层级道路 |
| 资源 `path` / `count` | 附件 | 资源地标 |

端到端验证示例：4 个笔记本、120 篇笔记、18 条引用，使用显式 `atlasSeed` 作为种子的测试命令 → `seed=499705571`、`6 城 / 3 镇`、约 17,000 面、15 个标签、约 1–2 秒（含区域、道路与地标）。

## 6. 数据边界

- 采集器只读；插件不会修改思源笔记，也不会把正文发往 Habitica 或任何外部服务。
- `tags`、`assets`、`parentPageId`、`created`、`updated` 已进入语义投影：标签和附件变成地标，父页面变成层级道路，时间变成年龄/活跃度。`blockCounts` 仍只参与聚落权重计算。
- `NoteAtlas` 当前只存在于内存；关闭面板后由 `MapPanel` 释放相关 DOM，采集结果本身不落盘。世界种子是独立的少量主数据，不包含笔记正文。
