# 世界地图（笔记地图）

## 定位

世界地图功能把两条独立路线合并进插件：

- **NoteWorld 的思源采集器**：读取笔记本、页面元数据和引用关系，产出 `NoteAtlas`。
- **FancyWorld 的程序化地图生成器**：把 `NoteAtlas` 投影为生成参数，运行二维黑白奇幻地图管线，输出 SVG。

NoteWorld 原有的 Three.js 体素世界没有迁移；FancyWorld 的 CLI、PNG 渲染和约 661 KB 的地名/字体数据也没有进入正式包。当前实现是「思源笔记驱动的真实地图生成」，不是静态示例图。

## 当前状态

| 环节 | 状态 | 入口 |
| --- | --- | --- |
| 思源采集 | 已接入 | `src/features/world/adapters/siyuan/NoteAtlasCollector.ts` |
| 笔记到生成参数 | 已接入 | `src/features/world/application/NoteAtlasMapper.ts` |
| 地图生成管线 | 已接入 | `src/features/world/application/generation/GenerateWorldMap.ts` |
| 浏览器装配 | 已接入 | `src/features/world/createWorldMapGenerator.ts` |
| 主面板按钮与面板 | 已接入 | `src/presentation/MapPanel.ts` |
| 持久化 / Worker / 彩色渲染 | 未实现 | 见 [project-overview.md](project-overview.md) |

## 打开方式

主面板顶部工具栏中，金币外观按钮 `◈` 与连接设置按钮 `⚙` 之间的 `▦` 即「查看笔记地图」。点击后：

1. 采集当前思源工作空间的笔记本、页面和引用；
2. 按笔记本数、笔记数、引用数推导种子和聚落数量；
3. 现场生成一张 640×400 的 SVG，并在卡片内展示。

生成是同步的，低分辨率下约 0.9 秒。完整交互与生命周期见 [ui-integration.md](ui-integration.md)。

## 数据边界

- 采集只读页面元数据与引用，不修改笔记，不把正文发送到外部。
- 当前不落盘生成的地图，也不持久化 `NoteAtlas`；关闭面板即释放 SVG DOM。
- 地名和字体度量在内存中生成，不加载 GeoNames `countrycities.json` 或 `fontdata.json`。

## 文档索引

| 文档 | 内容 |
| --- | --- |
| [project-overview.md](project-overview.md) | 能力、设计目标、已知边界 |
| [architecture.md](architecture.md) | Entity 分层、依赖规则、端口与替换点 |
| [note-atlas.md](note-atlas.md) | NoteWorld 采集器与 `NoteAtlas` 数据模型 |
| [generation.md](generation.md) | FancyWorld 生成管线、浏览器装配与当前参数 |
| [ui-integration.md](ui-integration.md) | 主面板按钮、`MapPanel` 与样式 |
| [boundary-probe.md](boundary-probe.md) | 上游参数边界实测结论（时效性说明） |
| [LICENSE.md](LICENSE.md) | 上游 zlib 声明及第三方说明 |

上游参考仓库仍保留在 `dev/FancyWorld/` 与 `dev/note-world/`，不参与正式构建。
