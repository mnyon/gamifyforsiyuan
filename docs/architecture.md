# 架构与维护

## 当前状态

自有运行时、测试、构建和开发工具已统一为 TypeScript，启用 strict，关闭 allowJs。领域和应用层按功能划分，浏览器与思源、Habitica 的实现位于适配器或展示层。安装包和独立 HTML 中的 JavaScript 由构建生成。

```text
src/
  features/progress/
    domain/           # TodoProgress、ActivityProgress、ActivityLedger、奖励收据与 v1 类型
    application/      # 奖励结算、人工核对、仓储契约与有序写入
    adapters/         # Habitica 奖励网关、思源进度仓储、格式校验
    presentation/     # EditTracker：可信输入、中文输入法、编辑差分
  features/companion/
    domain/           # 购买与施法资格、角色与目录类型
    application/      # 操作用例、人工核对、展示投影与接口
    adapters/         # Habitica 网关、本机操作记录
    presentation/     # AdventureView 壳层（导航、共享快照、对话框）+ SkillPanel/ShopPanel/BagPanel/ChestOverlay
  features/connection/
    domain/           # 凭据类型与格式规则
    application/      # 本机与共享连接的恢复、保存、同步选择
    adapters/         # 本机偏好、思源连接文件、格式校验
  features/world/
    domain/           # 几何、RNG、Voronoi、高程场与 NoteAtlas 类型
    application/      # Entity、端口、生成用例与笔记到命令的映射
    adapters/         # 思源采集、算法适配器、SVG 渲染
    createWorldMapGenerator.ts  # 浏览器装配根
  features/story/
    domain/           # 故事进展、阅读窗口、ReadingItem、时段与冷却
    application/      # 故事投影、ReadingDirector、端口
    adapters/         # 本机/思源故事记录与本机阅读状态
    presentation/     # StoryRoom、阅读文案和素材
  adapters/
    habitica/         # HTTP 客户端、缓存、限流、所用响应字段校验
    siyuan/           # JSON 文件传输、TODO/更新时间查询、阅读信号读取
    TransportObserver.ts # 思源与 Habitica 的脱敏传输观测类型
  presentation/       # GamifyView 壳层、CaretLight 编辑光、RewardEffects 奖励反馈、SceneFeedback 场景反馈、flow 活动丝绸带、avatar 图层构建、DOM 访问与图标；基础/活动/反馈/冒险/布局 CSS 由 css.ts 装配
  plugin/
    main.ts           # 思源组合根、生命周期、主写窗口、操作互斥
    activityLedgerFlow.ts # 每设备活动分片、跨设备合并与本地回退
    adventureFlow.ts  # 角色、商店、技能、背包和宝箱流程
    connectionFlow.ts # 共享/本机凭据与 Habitica 会话
    guildFlow.ts      # 冒险家协会观察与命令
    readingFlow.ts    # 页面打开/编辑事件写入本机阅读窗口
    progressFlow.ts   # Todo 扫描、编辑记录、持久化与本地点击校正
    rewardFlow.ts     # 奖励结算、核对、队列计时与重连退避
    viewFlow.ts       # 主视图渲染、打开和手动刷新
    testFlow.ts       # 测试进度读取与测试引擎构造
    diagnostics/      # 事件 schema、会话、运行时、当前状态与报告导出
    diagnosticFlow.ts # 会话、传输观察器、写窗口支持和诊断导出生命周期
    writerFlow.ts     # 单一写窗口初始化、编辑器监听和扫描启动
    diagnosticsExport.ts / errorReporting.ts
    platform.ts       # 平台知识唯一登记处：前端检测、能力探测、WebView 怪癖
    siyuan.d.ts       # 仅声明实际使用的宿主接口
    styles.ts         # 样式资源入口（再导出 presentation/css.ts 的装配结果）
tools/                # 构建、开发服务、浏览器验证、示意图生成
tests/                # 单元、集成、架构测试与虚构数据
dist/                 # 生成的安装包、离线预览与调试文件（不提交）
```

## 依赖规则

- Domain 依赖领域自身；不访问网络、DOM、存储和宿主 SDK。
- Application 依赖自身 ports 和 Domain；通过参数接收仓储、时钟、远端接口及通知。
- Adapters 实现应用契约；Application 不导入 Adapters。
- Presentation 负责 DOM、三维场景和界面生命周期，调用领域规则与展示投影。
- plugin/main.ts 是组合根，负责结算、购买、核对、刷新之间的互斥和宿主事件；各 `*Flow.ts` 通过显式宿主接口读写插件状态。
- 只在需要身份和生命周期时使用实体；不为纯函数额外引入基类、事件总线或仓储。
- 平台差异集中登记在 plugin/platform.ts（按能力探测，不做 UA 嗅探）；展示层读取组合根施加的 .mobile 投影，不反向依赖 plugin。移动视觉独立于 presentation/mobile.css。

tests/architecture.test.ts 检查实际构建依赖图与源码导入，包括所有功能的子目录与类型导入。独立打包的地图 Worker 与浏览器地图入口共享依赖白名单。正式插件不能导入 dev、tools 或 tests；领域与应用层不能通过适配器绕过分层。`features/world/` 的 Entity 映射、端口表和浏览器装配见 [world/architecture.md](world/architecture.md)，其思源采集链见 [world/note-atlas.md](world/note-atlas.md)。

## 数据与行为边界

progress.json 保持 version 1、原有字段与奖励规则。奖励收据允许历史记录省略 activity、kind 和可选收据字段；未知扩展字段原样保留。读写边界拒绝损坏或未知版本，只有思源明确返回文件不存在（202）才初始化，不自动清空旧进度。

协会通过 `TaskSource` 读取待办与笔记数据。组合根提供当前可用的奖励账号，协会按抽取时的轮次归属领取委托。本地待办、续写、精简和账号委托共用目标推进与持久化，只有账号委托的完成记录会登记到 Habitica 奖励队列。协会印记按已完成类型写入同一份进度快照，展示读取已保存的状态。

咖啡屋和地图角色由 `ReadingDirector` 从本机阅读窗口、页面结构信号和时段/冷却规则
解析为冻结的 cafe presence 与 map presence。展示层只消费这些冻结结果；页面打开和
编辑由 `readingFlow.ts` 记录，正文和情感词不进入进度文件。协会印记仍由故事配置
投影为咖啡馆话题。

正式阅读模式的少女咖啡屋使用本机记忆日志（`CafeMemory`）、本地统计表达
（`CafeReaction`）和可选的模型端口。来访记录随工作空间同步；结构化记忆、反应轨迹
和未读修订提醒保存在当前设备。它们都独立于 `progress.json`。
`window.__gamifyCafe` 是仅 Console 可用的开发导出接口。

故事进展只登记已完成的少女交谈，保存为独立的 v1 咖啡屋剧情记录。
共享 `progress.json` 中仍含已退役的 `story:*` 任务条目时，读取会进入现有进度恢复流程。

连接层持有可选的 Habitica 会话，并处理认证失败、临时断线与恢复。协会使用已有账号委托的归属继续本地记录，远端结算要求当前会话可用。手动刷新优先落地思源进度，再刷新可用的账号能力。

发奖前先保存 sending 状态与计数收据；保存失败不得加分。结果不确定时保留暂停；成功后的保存或视觉反馈失败不能把奖励改回 queued。核对使用累计历史证据；缺少证据不表示未到账，重试保留人工确认和等待时间。

奖励与连接的核对历史写入 `data/storage/petal/gamify-for-siyuan/reward-audit.json`（最近 200 条，不含 User ID、Token 或笔记正文）。`RewardQueueSchedule` 分别记录重连、在线核对和结算的等待时间。后台补齐队列按 1/2/5/10 分钟退避重连。凭据被拒绝后停止自动重连，等待用户重新连接。

金币外观写入 `data/storage/petal/gamify-for-siyuan/appearance.json`，并保存带时间戳的本机缓存；启动时选择较新的副本，写入失败时保留较新的本机选择。

咖啡屋对白流水与故事进展分别写入
`data/storage/petal/gamify-for-siyuan/cafe-journal.json` 和 `cafe-story.json`，
随思源工作空间同步；删除对白时保留同步删除标记。首次没有工作空间咖啡屋文件时
自动导入本机记录，已有不同记录时由用户选择是否替换。初始化失败时当次会话
使用本机存储。

阅读窗口、咖啡馆在场状态和地图冷却保存在当前设备的本机存储中，不写入
`progress.json`，也不随工作空间同步。其中只保存页面 ID、时间、选择结果和冷却状态。损坏的本机阅读缓存会从空状态恢复，后续阅读操作重新写入；未识别的版本和存储访问错误保留原数据并报告失败。

世界地图的世界种子写入 `data/storage/petal/gamify-for-siyuan/world-seed.json`。种子首次生成时创建，之后笔记和引用变化只更新地图语义与世界志，不重新随机地形；删除该文件会主动建立新的世界骨架。

语义优先布局的锚点和人工大陆分组分别写入 `world-layout.json` 与 `world-topology.json`。布局锚点按稳定 ID 复用，用于让编辑笔记后的地图保持局部演变；这些文件不包含笔记正文。

ProgressWriter 在调用时复制状态，按顺序保存。每次写入先保存
`data/storage/petal/gamify-for-siyuan/progress.backup.json`，再替换 `progress.json`。主文件与备份不一致、
任一文件损坏或主文件缺失时，启动暂停并展示显式恢复面板，让用户选择仍可用的主文件或备份。
恢复前先把两份原始文本归档到 `progress.recovery-<timestamp>-<token>.json` 并读回校验，再重建两份文件；
归档失败时原文件不会被覆盖；重建失败后仍可从归档查看原始副本。两份都不可用时不构造新进度。
从备份恢复会把已进入 `sending` 的奖励改为 `uncertain`，并保持 `queued` 不变；不会自动重试 Habitica，
恢复成功后继续正常初始化和连接流程。保存备份后会重新核对主文件和新备份，再写入主文件；完成时核对两份文件是否都符合预期。只有确认主文件仍是原版、备份仍是本次尝试的版本时，才尝试回滚备份。发现冲突或保存失败会暂停后续写入。思源文件接口的校验与写入是独立请求，跨设备同步仍有并发窗口。
思源的 `onDataChanged` 是插件私有存储的变更通知，也会覆盖同步、非进度文件和本机写入；插件会重新读取
主文件与备份并对比启动或上次本地写入时观察到的校验值，只有进度内容确实变化或需要恢复时才暂停。

活动丝绸使用独立的 `data/storage/petal/gamify-for-siyuan/activity/<设备标识>.json` 分片。每台设备只写自己的日汇总，读取时按设备去重、按天合并；分片包含编辑量、维护量、Todo 完成数和涉及块数。目录不可读或分片损坏时退回本机活动数据，不影响奖励进度。

购买与施法在提交前读取新账户快照，重新检查余额、等级、生命、法力、持有状态及目录资格。操作标记沿用 `工作空间:action:账号` 与 `{kind,key,at}`；任何无法解析的非空标记仍暂停，不自动清除或重发。成功但清除标记失败仍保持暂停。人工解除暂停只读账户并清除标记，不重复执行。

连接同步由用户主动选择。关闭同步先写原有禁用标记，再保存本机偏好；共享保存失败不更新本机。共享文件和本机存储不是原子事务。

思源查询与 Habitica 响应在进入业务状态前校验实际使用字段。TypeScript 不代替运行时校验，不宣称所有扩展字段都有完整 schema。

## 构建与验证

开发需要 Node.js 22.15+，使用 npm ci 安装锁定依赖。

```sh
npm run check              # 规模提示、strict 运行时 + 工具 + 测试、全部测试与格式检查
npm run build              # dist/package.zip
npm run build:test         # dist/package-test.zip
npm run verify:activity    # 桌面/手机输入、IME、光标、金币与清理
npm run verify:adventure   # 桌面/手机技能、背包、商店、宝箱
npm run verify:map         # 地图、咖啡馆 ReadingItem 与窄屏
npm run verify:story       # 剧情编辑器路由、试玩、保存冲突
npm run verify:character   # 代码像素角色预览：SVG 部件、表情、调色板与动效开关
npm run verify:semantic    # 语义布局预览
npm run verify:chronicle   # 世界志配置与渲染
```

check 分别使用 tsconfig.json、tsconfig.tools.json、tsconfig.tests.json，全部继承 strict。测试中的损坏 JSON 通过 unknown 或显式 invalidFixture 输入，不用 any、ts-ignore 或 ts-nocheck 隐藏错误；局部宿主替身只实现该场景实际使用的接口。

[测试与构建流程](development.md#本地验证)区分选测、全量检查与专项验收。测试安装目录与发布目录隔离。构建通过 esbuild 的显式模块图打包，仅 siyuan 由宿主提供，CSS 作为文本资源。正式入口为 src/plugin/main.ts。模拟入口为 tests/fixtures/plugin-simulation/TestPlugin.ts，继承宿主装配并提供 TestGamifyView 和模拟动作。构建保持思源要求的 CommonJS 类导出。

浏览器验证依赖 Chrome 和 Playwright，可用 GAMIFY_RENDER_NODE_MODULES 指向已有依赖目录；playwright-core 提供浏览器自动化接口与类型。验证使用虚构账户，不请求真实 Habitica 账户接口。

## 验证范围

浏览器检查使用虚构数据，不执行真实购买、施法或奖励请求。发布前仍需在思源中安装试用；浏览器中的手机布局检查不能代替 Android / iOS 实际输入法验证。
