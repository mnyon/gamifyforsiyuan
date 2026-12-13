# 世界地图（笔记地图）

## 定位

世界地图功能把两条独立路线合并进插件：

- **NoteWorld 的思源采集器**：读取笔记本、页面元数据和引用关系，产出 `NoteAtlas`。
- **FancyWorld 的程序化地图生成器**：把 `NoteAtlas` 投影为生成参数，运行二维羊皮纸与墨水风格地图管线，输出 SVG。

NoteWorld 原有的 Three.js 体素世界没有迁移；FancyWorld 的 CLI、PNG 渲染和约 661 KB 的地名/字体数据也没有进入正式包。当前实现是「思源笔记驱动的真实地图生成」，不是静态示例图。

修改语义、布局或地形前，先读 [semantic-first.md](semantic-first.md) 的
「设计理念」一节。那里定义了比当前实现更重要的长期约束：笔记决定宏观结构，
Seed 只负责细节，稳定性来自稳定 ID 和持久锚点。

## 当前状态

| 环节 | 状态 | 入口 |
| --- | --- | --- |
| 思源采集 | 已接入 | `src/features/world/adapters/siyuan/NoteAtlasCollector.ts` |
| 笔记语义投影（v1） | 已接入 | `src/features/world/application/semantics/ProjectNoteAtlas.ts` |
| 笔记到生成参数 | 已接入 | `src/features/world/application/NoteAtlasMapper.ts` |
| 地图生成管线 | 已接入 | `src/features/world/application/generation/GenerateWorldMap.ts` |
| 区域、道路、地标渲染 | 已接入 | `src/features/world/application/{territories,roads,sites}/` |
| 山脉、河流提取 | 已接入 | `src/features/world/application/landforms/` |
| 世界志配置与渲染 | 已接入 | `src/features/world/application/chronicle/` |
| 浏览器装配 | 已接入 | `src/features/world/createWorldMapGenerator.ts` |
| 主面板按钮与面板 | 已接入 | `src/presentation/MapPanel.ts` |
| Worker 生成 | 已接入 | `src/features/world/worker/` |
| 工作空间缓存 | 已接入 | `world-map-cache.json` |
| 彩色渲染 | 不做，保持羊皮纸 + 墨水单色 | 见 [project-overview.md](project-overview.md) |

## 打开方式

主面板角色场景左下角的「旅人地图册」即地图入口。点击后：

1. 打开面板时先立即显示 `world-map-cache.json` 中的上次 SVG；
2. 再读取持久化世界种子和轻量指纹；
3. 按结构/内容变化决定是否刷新：正文小改不立即重算，结构小变延后，结构大变空闲后刷新；
4. 需要刷新时才采集当前思源工作空间的笔记本、页面和引用；
5. 使用工作空间持久化的世界种子和当前笔记推导聚落数量；
6. 在 Worker 中生成一张 640×400 的 SVG 与世界志事实；
7. 在卡片内展示地图，并在下方折叠显示由同一份事实生成的世界志。

正式路径默认使用语义优先布局与约束地形。开发者可在控制台用
`window.__gamifyMapDev.setMapMode('seed')` 临时回退到 Seed-first，再刷新地图。

低分辨率生成约 1–2 秒（含区域、道路和地标寻路；Worker 不可用时回退主线程）。重复打开先读取并显示上次地图（本机 500 KB 缓存约 20–70 ms），再在后台完成约半秒的指纹检查；正文小改不会立即重算，结构变化按延迟刷新，旧地图保留到新图生成完成。开发者可用 `window.__gamifyMapDev.refresh()` 强制立即刷新。完整交互与生命周期见 [ui-integration.md](ui-integration.md)。

## 数据边界

- 采集只读页面元数据与引用，不修改笔记，不把正文发送到外部。
- 不持久化 `NoteAtlas`；生成地图的 SVG 与 `seed + semantics + options` 会写入工作空间缓存，关闭面板后释放 DOM，但缓存仍可复用。
- 世界种子单独保存在 `data/storage/petal/<plugin>/world-seed.json`，不会因为新增笔记、修改引用或缓存过期而改变；笔记变化只推动语义层演变。
- 语义布局锚点保存在 `world-layout.json`，正式接入后可让已有大陆、区域和聚落位置在编辑笔记后保持连续。
- 地名优先使用页面标题，字体度量在内存中生成，不加载 GeoNames `countrycities.json` 或 `fontdata.json`。

## 文档索引

| 文档 | 内容 |
| --- | --- |
| [project-overview.md](project-overview.md) | 能力、设计目标、已知边界 |
| [roadmap.md](roadmap.md) | 全局里程碑、运行时门槛与风险 |
| [m2-runtime.md](m2-runtime.md) | M2 采集、Worker、缓存与取消设计 |
| [m3-visual.md](m3-visual.md) | M3 羊皮纸/墨水视觉语言与地貌计划 |
| [m4-interaction.md](m4-interaction.md) | M4 点击、缩放、导出与移动端交互 |
| [m5-platform.md](m5-platform.md) | M5 主题契约、扩展点、快照与国际化 |
| [architecture.md](architecture.md) | Entity 分层、依赖规则、端口与替换点 |
| [note-atlas.md](note-atlas.md) | NoteWorld 采集器与 `NoteAtlas` 数据模型 |
| [generation.md](generation.md) | FancyWorld 生成管线、浏览器装配与当前参数 |
| [feature-assets.md](feature-assets.md) | 山川/河流符号、素材包格式、读取与缓存规则 |
| [semantic-first.md](semantic-first.md) | 先读：语义设计理念、大陆/区域布局、地形约束与 Seed 的新角色 |
| [semantic-extension.md](semantic-extension.md) | 语义扩展入口、当前接线与兼容验证 |
| [chronicle.md](chronicle.md) | 世界志事实、配置、地貌命名与开发者编辑器 |
| [ui-integration.md](ui-integration.md) | 主面板按钮、`MapPanel` 与样式 |
| [boundary-probe.md](boundary-probe.md) | 上游参数边界实测结论（时效性说明） |
| [LICENSE.md](LICENSE.md) | 上游 zlib 声明及第三方说明 |

开发期的 NoteWorld 与 FancyWorld 参考代码已从仓库移除；插件只维护 `src/features/world/` 下的正式实现。
