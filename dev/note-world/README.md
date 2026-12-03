# NoteWorld Demo

在仓库根目录运行以下命令。Key 由本地服务进程读取。思源地址默认是
`http://127.0.0.1:6806`，可用 `NOTE_WORLD_SIYUAN_URL` 修改。

```powershell
$env:NOTE_WORLD_SIYUAN_TOKEN = Read-Host '思源 API Key' -MaskInput
npm run preview:note-world
```

打开 [地图](http://127.0.0.1:4181/) 并点击「从思源刷新」。下次打开时会读取
`.local/note-world-cache/snapshot.json`。缓存由服务写入，已加入 Git 忽略规则。使用 Live Share 时转发
NoteWorld 服务监听的 4181 端口。浏览器通过这个服务采集和写缓存。

[素材画廊](http://127.0.0.1:4181/dev/note-world/presentation/asset-gallery.html)
仍可独立打开。早期 Canvas 和体素实验放在 `legacy/`。

```mermaid
flowchart TD
    A["思源 API 和只读 SQL"] --> B["Collector · 笔记本、页面元数据、有向引用"]
    B --> C["本地采集缓存"]
    C --> D["Adapter · WorldInput"]
    D --> E["世界算法：地形、气候、落点、引用"]
    E --> F["World 数据"]
    F --> G["体素预览投影：方块、装饰、路线像素"]
    G --> H["Three.js 渲染和点选"]
```

修改生成规则从 `domain/world.ts`、`domain/terrain.ts` 和 `domain/cities.ts` 入手。
`generateWorld` 只输出可结构化克隆的数据。算法层提供连续数值的采样高度，
体素预览用 `presentation/voxel-scene-plan.ts` 将其量化，并选择房屋、植被和标签。
预览的引用路线栅格在 `presentation/voxel-routes.ts`，Three.js 渲染和素材在
`presentation/voxel-renderer.ts` 和 `presentation/assets.ts`。验证 SQL 和生成流程可运行
`npm run verify:note-world`。Three.js 0.160.1 与 OrbitControls 随本项目保存在 `vendor/`，许可证见该目录。

## 采集接口与计数口径

| 接口 | 返回 |
| --- | --- |
| `collectSiYuan` | 已打开笔记本、页面标题和路径、创建和更新时间、父页 ID、块类型分布、标签、附件引用及有向引用。时间保留思源的原始 14 位值，缺失时省略。 |
| `readSiYuanPageReferences` | 对指定笔记本范围读取只读 SQL。以来源页和目标页聚合显式索引引用，保留总次数和直接指向文档块的次数，指向子块的引用归到所在页。 |
| `indexPageReferences` | 从本地快照得到每页的入链、出链、引用次数、去重的对端页数和互链页 ID。旧缓存仍可读取，缺少直接引用明细时返回 `null`。 |
| `readSiYuanDocReferenceCount` | 按需读取 `/api/block/getDocInfo` 的原生 `refCount`，用于对照思源文档角标。 |
| `readSiYuanBacklinkCounts` | 按需读取 `/api/ref/getBacklink2` 的原生 `linkRefsCount`，可指定是否包含子块。开启提及时，另返回 `mentionsCount`。 |

NoteWorld 的边仅包含采集范围内两端都存在的跨页引用。同页引用和缺失端点不进入图，文本提及独立统计。互链要求 A 引用 B 且 B 引用 A。文档角标及反链面板由内核按各自的规则计算，快照不逐页调用这两个接口，也不把它们合并成图权重。多次分页请求期间，思源索引可能变化。需要复现同一次实验时，请使用同一份采集缓存。

`bodyBlocks` 统计页面内所有非文档索引块，包含容器块。`characters` 沿用世界生成已有的索引文本长度总和，包含文档标题，不做容器文本去重。

父页 ID 从思源的 ID 路径读取，笔记本顶层页面为 `null`，路径未知时省略。块类型沿用 `blocks.type` 的原始代码，分布排除文档块。标签从 `spans` 的 `tag` 类型标记读取，同页同名标签去重。附件按 `assets.path` 聚合，`count` 是该页对应的索引记录条数，采集过程只读取路径和计数。新快照中无标签或附件的页面返回空数组，旧快照可缺少这些字段。世界算法目前仍使用原有的标题、字符数和引用输入。[思源索引表说明](https://github.com/siyuan-note/siyuan/blob/master/kernel/mcp/tools/sql_schema.go)

官方依据：[只读 SQL 约定](https://github.com/siyuan-note/siyuan/blob/master/docs/API.zh-CN.md) · [文档计数字段](https://github.com/siyuan-note/siyuan/blob/master/kernel/apicontract/block_document.go) · [文档角标计算](https://github.com/siyuan-note/siyuan/blob/master/kernel/model/blockinfo.go) · [反链请求与响应](https://github.com/siyuan-note/siyuan/blob/master/kernel/apicontract/ref_list.go)

下一步可先用真实工作区对照附件引用、标签和跨笔记本链接，再决定哪些字段要进入世界生成的输入。
