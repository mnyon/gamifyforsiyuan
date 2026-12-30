# AI 协作入口

Gamify for SiYuan 把 Habitica 角色、奖励、任务委托和笔记地图放进思源笔记侧栏。

涉及地图、角色、咖啡屋、记忆与创作工具时先读 [Vast Soul 设计原则](docs/vision/vast-soul.md)与[实施路线图](docs/roadmap.md)。保持无输入框、离线可用、用户作品与安装包分离。区分已交付功能和设计目标。

## 修改前按任务查阅

| 要改什么 | 先看哪里 |
| --- | --- |
| 分层、跨模块依赖、宿主接线与平台差异 | [架构与依赖规则](docs/architecture.md#依赖规则) |
| Todo、编辑进度与奖励结算（入队、持久化、核对） | [进度与奖励](docs/features/progress.md) |
| Habitica 认证、凭据与重连 | [连接与会话](docs/features/connection.md) |
| Habitica 请求、响应校验与缓存 | [Habitica 适配器](src/adapters/habitica/) |
| 思源文件、SQL 与 Todo／页面查询 | [思源适配器](src/adapters/siyuan/) |
| 角色面板、背包、商店、技能与宝箱 | [角色功能](docs/features/companion.md) |
| 冒险家协会、三选一委托与目标验收 | [任务目标与奖励](docs/task-objectives-and-rewards.md)、[思源任务适配](docs/siyuan-task-adapter.md) |
| 地图语义、布局锚点与地形 | 修改前先读[语义优先第 0 节](docs/world/semantic-first.md#0-设计理念先读)，再按[语义扩展指南](docs/world/semantic-extension.md)定位实现和兼容验证。 |
| 地图采集、生成与缓存 | [世界地图](docs/world/README.md) |
| 地图面板交互、筛选与导出 | [面板接入](docs/world/ui-integration.md) |
| 世界志事实、叙事配置、地貌命名与编辑器 | [世界志](docs/world/chronicle.md) |
| 故事相遇与咖啡屋运行逻辑 | [故事相遇与咖啡屋](docs/features/story.md) |
| 咖啡屋对话台词、分支、素材与试玩 | [剧情与内容创作指南](docs/story-authoring.md) |
| 阅读邀约、角色选择与冷却 | [阅读邀约](docs/features/reading-items.md) |
| 主面板布局、场景与样式装配 | [GamifyView](src/presentation/GamifyView.ts)、[CSS 装配](src/presentation/css.ts) |
| 金币动画与外观 | [CoinEffect](src/presentation/CoinEffect.ts)、[金币皮肤](src/presentation/coin-skins/) |
| 角色立绘、表情、配色与画风探索 | [代码像素角色画风 Skill](.codex/skills/pixel-character-art/SKILL.md)、[代码像素角色](docs/features/pixel-characters.md) |
| 构建、部署、专项验证与诊断 | [开发与发布](docs/development.md)、[维护清单](docs/maintenance.md)、[npm 脚本](package.json) |

领域术语见[术语表](docs/glossary.md)，其余文档见[文档索引](docs/README.md)。

## 实现约束

- 领域与应用层通过显式端口接入宿主能力。DOM、网络、存储和 Node 内置模块的调用放在宿主层。正式包使用 `src/` 入口，依赖边界见[架构](docs/architecture.md#依赖规则)和[地图架构](docs/world/architecture.md)。
- Habitica 写操作结果不确定时保持暂停，由用户在核对后决定是否重试。浏览器验证只用虚构账户和数据。
- 诊断日志记录结构化事件，排除凭据、笔记正文、块 ID 和原始错误文本。
- 通过源码和构建脚本更新安装包。提交时排除 `dist/`、`node_modules/` 和 `.local/`。
- 保留运行时校验，按约定处理或传播错误。

## 代码风格

- 一个文件只承担一个明确职责。新 TS 文件目标 ≤ 300 行，现有 TS 文件 ≤ 500 行，CSS 文件 ≤ 600 行。超过上限时说明拆分计划。
- 大文件顶部写 3–5 行模块说明，用分节注释标出生命周期、交互、导出和开发接口。
- 新增业务概念使用完整、稳定的英文名称，在领域或应用层实现业务规则。
- CSS 源码保持可读格式。
- 测试名称描述可观察行为。

## 日常维护

- 每个独立功能使用短期分支。工程维护、业务功能、美术资源分开提交，保留可回溯的历史。
- Node.js 使用 `.nvmrc` 指定的 22 系列，至少 22.15.0。优先用 `npm run test:unit -- tests/cafe-memory.test.ts` 一类的单文件选测。依赖插件的测试直接导入 `plugin-harness.js`，用 `npm test -- tests/plugin-lifecycle.test.ts`。
- `npm run check:size` 只提示规模问题，分层违规会阻断检查。超限文件的后续拆分按[维护清单](docs/maintenance.md)跟踪。
- 合并前运行 `npm run verify:all`，核对同一提交在 Linux 和 Windows 的基础与浏览器任务。发布前另做真机验收。

## 完成标准

- 每项可观察的行为变化都能指出对应测试，或给出浏览器复现步骤和观察结果。
- 在仓库根目录依次运行 `npm run check` 和 `npm run build`，两项均通过后提交。专项验证按[开发说明](docs/development.md#本地验证)和对应功能文档执行。
- 核对新增或修改的文档链接、路径和命令均可用。
