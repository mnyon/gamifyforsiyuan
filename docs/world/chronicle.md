# 世界志：事实、配置与编辑器

## 1. 数据流

```text
NoteAtlas → WorldSemantics → WorldMap
                                ├─ MapDrawing → SVG
                                └─ ChronicleFacts
                                       + defaultChronicle.json
                                       → WorldChronicle
```

世界志从已经生成的地图提取事实，不读取笔记正文。地图和文字共享同一份聚落、道路、区域与地貌数据。

## 2. 源码位置

| 路径 | 职责 |
| --- | --- |
| `src/features/world/application/chronicle/ChronicleConfig.ts` | 配置类型、占位符与条件校验 |
| `src/features/world/application/chronicle/defaultChronicle.json` | 默认叙事素材，编辑器直接写回此文件 |
| `src/features/world/application/chronicle/ChronicleFacts.ts` | 文字生成所需的稳定事实模型 |
| `src/features/world/application/chronicle/ExtractChronicleFacts.ts` | `WorldMap` + `WorldSemantics` → `ChronicleFacts` |
| `src/features/world/application/chronicle/RenderWorldChronicle.ts` | 事实 + 配置 → 摘要与正文 |
| `src/features/world/application/landforms/` | 山脉、河流实体与规划用例 |
| `src/features/world/adapters/landforms/TerrainLandformPlanner.ts` | 从高程、邻接与河流提取地貌 |
| `src/presentation/map/chronicle.ts` | 展示层统一渲染入口 |
| `tools/chronicle-editor-server.ts` | 开发者编辑器服务 |
| `tools/chronicle-editor/` | 编辑器页面、表单与预览 |

## 3. 配置结构

配置是严格 JSON，顶层字段为：

- `version`：当前固定为 `1`
- `locale`：当前为 `zh-CN`
- `templates`：`summary`、`overview`、`journey`、`range`、`river`、`landmark`、`closing`
- `nameBanks`：`range`、`river` 的前缀与后缀
- `atoms`：可组合的条件句

每条原子包含：

- `id`
- `scope`：`world`、`region`、`settlement`、`route`、`landform`、`landmark`
- `slot`：`overview`、`journey`、`landmark`、`closing`
- `when`：可选条件
- `weight`：正数权重
- `text`：文案

`when` 只接受固定字段：`roles`、`terrain`、`tier`、`age`、`activity`、`references`、`routeKind`、`landformKind`。不执行任意表达式。

允许的占位符：`{world}`、`{regions}`、`{anchor}`、`{terrain}`、`{terrainPhrase}`、`{from}`、`{to}`、`{route}`、`{name}`、`{region}`。

## 4. 命名

山脉和河流先由地形事实提取，再用稳定 fingerprint 从 `nameBanks` 选名。fingerprint 包含世界种子、地貌类型、区域、主要标签、锚点页面与序号。

同一份笔记、种子和配置得到同一组地名。修改相关元信息会改变 fingerprint，名字随之重掷；这只是源码级确定性，不依赖当前时间或随机环境。

## 5. 编辑器

```sh
npm run chronicle:editor
```

命令会：

1. 构建编辑器页面。
2. 启动仅监听 `127.0.0.1` 的临时 HTTP 服务。
3. 自动打开带一次性 token 的浏览器页面。
4. 直接读写 `src/features/world/application/chronicle/defaultChronicle.json`。

编辑后防抖自动保存，`Ctrl+S` 立即保存。保存前使用与插件相同的校验器，非法配置不会写入。服务不访问 SiYuan 工作区、不写 `dist`，也不提供任意路径写入。

保存源码后，运行 `npm run build` 或部署命令，改动才进入插件安装包。

## 6. 面板展示

从地图下方的「世界志」进入羊皮纸图册，卷首记展示摘要与最多三段正文。区域页可以直接回到地图探索。

- 图片和 SVG 导出保持纯地图，不包含世界志文字。
- 筛选、缓存和快照载入都会重新渲染同一份事实对应的文字。

## 7. 验证

- `tests/world-chronicle.test.ts`：配置校验、事实排序、确定性渲染、缓存事实校验。
- `npm run verify:chronicle`：用虚构快照检查图册开关、焦点恢复、摘要、正文和纯地图导出边界。
- `npm run typecheck`、`npm run typecheck:tools`、`npm run typecheck:tests`。
- `npm run check` 与 `npm run build`。

## 本机编年史

成功绘制完整工作空间地图后，按空闲时间分批统计现存笔记的创建年份、笔记本数、页数、引用与跨本引用总数。每批最多处理 384 项，不额外读取正文。仅当统计发生变化才追加一条观察，保留最近 96 条。无效年份不参与范围统计。变化是收录范围内的净差，不能推断新增、删除操作或用户读过哪些页。

在「世界志 → 编年史」暂停、继续或两步清空。记录按工作空间保存在本机，不包含笔记标题、标识或正文，不进入导出的图册。首轮只记起点，暂停时不补算中间事件。导入、缓存命中、筛选与区域预览不记录。取消或销毁时丢弃未完成的任务。测试见[历史统计](../../tests/world-history.test.ts)。
