# AI 协作入口

Gamify for SiYuan 是一个思源笔记插件：把 Habitica 角色、奖励、任务委托和笔记地图放进同一个侧栏面板。

先读这几份文档，再改代码：

1. `docs/architecture.md`：全局分层和依赖规则。
2. `docs/development.md`：构建、部署、验证和调试方式。
3. `docs/world/README.md`：世界地图的数据流和边界。
4. `docs/world/semantic-first.md`：语义优先的设计理念、大陆/区域模型和稳定性约束。改地图语义、布局或地形前先读第 0 节。
5. `docs/features/`：角色、进度和连接的功能边界。
6. `docs/glossary.md`：领域术语。
7. 本文件：入口、常用命令和修改落点。

## 常用命令

```sh
npm run check        # 三套 strict typecheck + 全部测试 + 格式检查
npm run build        # 生成 dist/package.zip
npm run build:test   # 生成测试包
npm run verify:adventure
npm run verify:activity
npm run verify:chronicle
npm run verify:semantic
npm run verify:map
npm run preview:semantic
npm run benchmark:world -- --assert
npm run chronicle:editor   # 本地编辑世界志源码配置，自动写回 src
```

提交前至少运行 `npm run check` 和 `npm run build`。浏览器验证使用虚构账户，不要请求真实 Habitica 数据。

## 目录地图

| 路径 | 职责 |
| --- | --- |
| `src/plugin/main.ts` | 组合根：宿主生命周期、事件接线和少量协调逻辑。 |
| `src/plugin/*Flow.ts` | 进度、视图、冒险、连接、协会和奖励队列的独立流程模块。 |
| `src/plugin/platform.ts` | 平台能力探测和宿主差异的唯一登记处。 |
| `src/presentation/` | 主面板、角色场景、金币效果、样式和地图面板。 |
| `src/features/progress/` | Todo / 编辑进度、奖励结算、持久化和核对。 |
| `src/features/connection/` | Habitica 凭据、共享连接和本机保存。 |
| `src/features/companion/` | 角色、背包、商店、技能和宝箱。 |
| `src/features/task/` | 冒险家协会、三选一委托、目标推进和奖励规则。 |
| `src/features/world/` | 笔记采集、语义投影、地图生成、SVG 渲染和 Worker。 |
| `docs/world/chronicle.md` | 世界志事实、配置、地貌命名和开发者编辑器。 |
| `src/adapters/habitica/` | Habitica HTTP 客户端、响应校验和缓存。 |
| `src/adapters/siyuan/` | 思源 SQL / 文件 API、Todo 和编辑查询。 |
| `tests/` | 单元、集成和架构测试。 |
| `tools/` | 构建、部署、浏览器验证和地图基准。 |
| `docs/` | 架构、功能和使用说明。 |

`src/features/*/domain` 与 `src/features/*/application` 不访问 DOM、网络、存储或 Node 内置模块。它们只依赖自身领域和显式端口；`world/domain` 额外允许纯计算依赖，目前只有 `delaunator`。宿主代码放在 `adapters`、`presentation` 或 `plugin`。

正式构建只从 `src/` 入口打包，不能导入 `tools/`、`tests/` 或开发目录。世界地图构建只额外允许 `delaunator` 和 `robust-predicates` 两个 npm 依赖；安装包运行时不需要 `node_modules`。

## 修改落点

| 要改什么 | 先看哪里 |
| --- | --- |
| Habitica 请求、字段校验、缓存 | `src/adapters/habitica/` |
| 思源 Todo / 页面 / 编辑查询 | `src/adapters/siyuan/` |
| 奖励入队、结算、核对、持久化 | `src/features/progress/`、`src/plugin/rewardFlow.ts` |
| Habitica 连接和凭据 | `src/features/connection/`、`src/plugin/connectionFlow.ts` |
| 角色面板、背包、商店、技能、宝箱 | `src/features/companion/`、`src/plugin/adventureFlow.ts` |
| 冒险家协会、每日委托、任务目标 | `src/features/task/`、`src/plugin/guildFlow.ts` |
| 笔记地图采集、生成、交互 | `src/features/world/`、`src/presentation/MapPanel.ts` |
| 世界志配置、叙事原子、地貌命名 | `src/features/world/application/chronicle/`、`tools/chronicle-editor/` |
| 主面板布局和场景 | `src/presentation/GamifyView.ts`、`src/presentation/styles.*.css` |
| 金币动画和外观 | `src/presentation/CoinEffect.ts`、`src/presentation/coin-skins/` |
| 构建、部署、验证 | `tools/`、`package.json` |

## 代码风格

- 一个文件只承担一个明确职责；新 TS 文件目标 ≤ 300 行，现有 TS 文件 ≤ 500 行，CSS 文件 ≤ 600 行；超过上限需要说明拆分计划。
- 大文件顶部写 3–5 行模块说明；用分节注释标出生命周期、交互、导出和开发接口。
- 新增业务概念使用完整、稳定的英文名称；不要把业务规则塞进 DOM 事件处理器。
- CSS 保持可读格式；压缩只属于构建产物。
- 测试名称描述可观察行为，避免只写 `works.` 或 `test1`。

`src/presentation/MapPanel.ts` 已拆分为编排层，交互、导出和筛选分别在
`src/presentation/map/MapViewport.ts`、`MapExporter.ts`、`MapFilterControls.ts`，
筛选重算和快照导入分别在 `MapFilterRunner.ts`、`MapSnapshotImporter.ts`。

主样式已拆分为 `styles.shell.css`、`styles.controls.css`、`styles.scene.css`、
`styles.avatar.css`、`styles.adventure.css`、`styles.adventure.details.css` 和
`styles.layout.css`，由 `css.ts` 按原顺序装配。

## 禁止事项

- 不提交 `dist/`、`node_modules/` 或 `.local/`。
- 不手动编辑生成的安装包；源码和构建脚本才是事实来源。
- 不把凭据、笔记正文、块 ID 或原始错误文本写入诊断日志。
- 不自动重试可能已经成功的 Habitica 写操作；先核对，再决定。
- 不为了让测试通过而放宽运行时校验或吞掉错误。

## 完成标准

- 行为变化有对应测试或浏览器验证。
- `npm run check` 通过。
- `npm run build` 通过。
- 文档中指向的文件、命令和路径真实存在。
