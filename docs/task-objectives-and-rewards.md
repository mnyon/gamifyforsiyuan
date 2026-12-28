# 任务目标与奖励接口

## 任务目标

`TaskSource` 提供候选对象和当前快照。任务定义用选择条件圈定对象，用目标描述如何累计进度，再用 `all` 或 `any` 组合目标。指定范围的任务实例在开始时保存匹配对象的 ID，按条件验收的 Todo 任务保存筛选条件。页面选择器先查出页面 ID，开始之后在这些页面发生的编辑可以计入，包括在页面中新建的块。

```ts
type NoteSelector<K extends 'todos' | 'blocks' | 'pages'> = {
  kind: K;
  scope?: Omit<TaskScope, 'status'>;
};

type EditTarget = NoteSelector<'blocks'> | NoteSelector<'pages'>;

type Objective =
  | { kind: 'complete-todos'; target: NoteSelector<'todos'>; count: number }
  | { kind: 'edit-blocks'; target: EditTarget; count: number }
  | { kind: 'change-characters'; target: EditTarget; metric: 'inserted' | 'deleted'; count: number }
  | { kind: 'page-text-delta'; pageId: string; direction: 'increase' | 'decrease'; count: number }
  | { kind: 'page-block-delta'; pageId: string; direction: 'increase' | 'decrease'; count: number }
  | { kind: 'all' | 'any'; items: readonly [Objective, ...Objective[]] };
```

| 目标 | 开始任务时 | 任务期间 |
| --- | --- | --- |
| 完成 Todo | `findTodos` 选择未完成候选 | 按块 ID 记录从未完成到完成的转换，每块计一次 |
| 编辑不同块 | 用 `findBlocks` 或 `findPages` 确定范围 | 消费现有可信编辑事件，每个被编辑的块计一次 |
| 新增或删除文字 | 用同一套块或页面选择器 | 按编辑事件分别累计新增和删除字符 |
| 页面净文本量变化 | `getPageTextStats` 保存字符数基线 | 再读页面字符数，按指定增减方向与基线比较。页面不存在时该目标进度归零 |
| 页面块数量变化 | `getPageTextStats` 保存块数基线 | 再读页面块数，按指定增减方向与基线比较。页面不存在时该目标进度归零 |

例如，完成最早的 10 条未完成 Todo 中的 3 条，并在指定页面新增 200 字，可以用 `all` 组合 `complete-todos` 和 `change-characters`。Todo 选择器用 `order: 'oldest'`、`limit: 10` 圈定候选。一次编辑可以同时推进「编辑一个块」和「新增 200 字」两个目标。同一事件重放时，同一目标只累计一次。`all` 等全部子项达成，`any` 等任一子项达成。整个任务实例只登记一次完成。

`startTask` 从 `TaskSource` 读取候选和页面基线，目标不可组成时返回 `null`。`all` 中任一子项不可用时，整个目标不可用。`any` 保留可用子项。`applyTaskObservation` 按顺序接收已确认的 Todo 状态变化、文字编辑和页面统计，重放同一次编辑时须使用同一个事件 ID。`refreshTaskText` 给同一目标树中的每个页面采样一次。净文本量和块数随快照变化，组合任务全部达成前仍可回落。任务完成后，返回的 `TaskRun.completion` 固定为第一次达成时的结果。

## Habitica 原生奖励

插件决定何时发放一次 Habitica 专用习惯的正向打分。Habitica 决定每次打分带来的 GP、经验和其他角色变化。当前插件已经创建最低难度、仅正向的专用习惯，并通过 `POST /api/v3/tasks/{alias}/score/up` 结算原有编辑和 Todo 奖励。

```ts
type BonusActivity = 'text-edit' | 'todo-complete';

type RewardSpec =
  | { kind: 'habitica-score'; count: 1 }
  | {
      kind: 'timed-bonus-score';
      durationMs: number;
      appliesTo: readonly [BonusActivity, ...BonusActivity[]];
      maxBonusScores: number;
    };

interface TaskDefinition {
  id: string;
  objective: Objective;
  rewards: readonly [RewardSpec, ...RewardSpec[]];
}

interface TaskCompletion {
  accountId: string;
  taskRunId: string;
  completedAt: number;
  rewards: TaskDefinition['rewards'];
}

```

- **任务完成奖励**。首版每项 `habitica-score` 奖励登记一次专用习惯打分，单个任务最多配置一项。界面显示「完成后获得 1 次 Habitica 奖励」，结算后显示此次已确认的收益。
- **限时额外奖励**。例如「接下来的 30 分钟内，前 3 次编辑或 Todo 奖励各额外获得 1 次 Habitica 打分」。每次达到原有奖励门槛，最多加一次打分。`text-edit` 涵盖新增和删除文字产生的编辑及维护奖励。`todo-complete` 按完成 Todo 的现有发奖门槛结算。`maxBonusScores` 限制每个效果最多发放的额外打分次数。
- **有效期和重叠**。以任务完成时间为起点，按活动奖励达标时刻匹配，区间左闭右开。触发任务完成的那笔活动先按当时已生效的效果计算，再激活新效果。重叠时消耗最早到期且尚有额度的一个效果，同一到期时间按发放顺序。界面用「额外打分」描述，实际 GP 和经验由两次各自的结算得出。

### 与现有结算的衔接

1. `stageTaskUpdate` 将某个来源的任务实例、待打分记录和限时效果合入同一份进度快照，由插件现有的 `ProgressWriter` 保存。任务按稳定来源键保存在 `taskRuns` 中，目前协会使用 `guild`；共享进度仍含已退役的 `story:*` 任务条目时，读取会进入现有进度恢复流程。旧存档的单个 `taskRun` 仍可读取并视作 `guild`。独立调用方也可以用 `saveTaskUpdate` 在同一步准备并保存快照。活动刚入队的基础奖励 ID 一并传入。完成奖励按账号和任务实例去重，额外打分按账号和原奖励 ID 去重。旧队列记录继续按每条一次处理。限时效果到期后，已登记的额外打分仍可补结算。
2. 每条打分记录独立走现有 `queued` → `sending` → `sent` / `uncertain` 流程。基础打分先处理，额外打分随后处理。每次请求前持久化该次打分的计数器及历史快照。若基础打分成功、额外打分超时，只核对额外打分。复用账号主窗口串行结算，结果不确定时沿用当前暂停与核对流程。专用习惯如果同时被用户或另一设备打分，计数器与历史变化只能作为核对证据。
3. 任务完成数、原有活动达标数和实际打分次数各自按来源统计。额外打分直接写队列，活动门槛和限时额度由原始活动达标事件更新。GP 差额沿用当前结算结果，只在有可靠数据时展示。

## 三选一玩法接口

面板发出 [`GuildCommand`](../src/features/task/application/guildRound.ts)，由 [`prepareGuildCommand`](../src/features/task/application/guildCommands.ts) 核对当前轮次与任务。每张 `TaskOffer` 包含展示文案和一个 `TaskDefinition`，奖励预览从 `definition.rewards` 读取。

| 阶段 | 对应关系 |
| --- | --- |
| 抽取 | `draw` 保存本轮的三个候选 ID，`reroll` 核对轮次并排除当前三个候选。 |
| 选择 | `choose` 校验轮次及候选 ID，再通过 `startTask` 检查条件并保存任务实例。 |
| 放弃 | `abandon` 核对当前任务 ID，清空运行状态，并把该卡记为本轮已跳过。 |
| 推进和完成 | 插件把文字编辑与已确认的 Todo 转为 `TaskObservation`。任务进度与奖励队列一并写入进度文件，实际到账以 Habitica 结算为准。 |

从主面板的「冒险家协会」抽取今日委托。未连接 Habitica 时，一条未完成待办或一篇普通笔记就能抽到本地委托。抽卡优先覆盖可用的不同委托类型，同一篇笔记可同时提供续写和精简。续写要求指定页正文净增 40 字。正文至少 400 字的纯文本笔记可提供精简委托，要求指定页正文净减 40 字。两类目标均以领取时的字数为基准，删除整篇笔记不算完成。抽取时确定整轮归属，本地委托完成后只记入思源工作空间的进度。

连接 Habitica 后，新轮次可按偏好提供待办、写作、整理。候选足够时每轮有一张轻量、一张挑战、一张偏好卡。偏好卡适度增加近期经常完成的类型的权重，最近完成的具体委托会降权。关闭某类任务后，下次抽取和重抽使用新设置。候选不足时显示可用的卡片数量。

积压奖励有 60 天和 180 天两档。Todo 按创建时间，页面按思源记录的更新时间计算。挑战与积压可以叠加到 30 分钟内最多 3 次额外打分。每张卡抽出时固定门槛与奖励。

Todo 类委托会在卡片上列出至少一条本轮门槛内的候选 Todo，并直接链接到对应块。列出的条目最多与任务要求条数相同，方便领取前查看具体内容并决定是否放弃。

领取积压 Todo 委托后，工作空间内任何符合该卡创建时间门槛的 Todo 都能推进进度。插件观察到领取后的勾选变化并确认 Todo 保持完成至少 60 秒后计入，每条在同一项委托中计一次。委托进度和日常 Todo 奖励分别确认。

大量正文块且字数较多的笔记可出现「精简」委托；正文很少的纯文本页可出现「补全」委托。模板、索引和归档路径排除在候选之外。页面委托按正文净字数变化验收，删除整个页面不会完成任务。

放弃会回到本轮并跳过该卡，整组可以免费重抽一次。任务可以跨日继续；完成当前委托后可立即抽取下一轮，同一天可以反复进行。放弃不会直接开启新一轮，仍需使用本轮的重抽或从现有卡片中再选。领取时核对目标是否可用，途中不自动判定失效或补位。

插件用现有的编辑记录和经过确认的 Todo 推进任务。任务运行、奖励和限时效果使用同一份进度文件。

协会的「近期已完成的委托」可展开查看最近 12 次已保存的委托，最新的完成记录在最上方。领取新一轮或重新打开插件后仍可查看，未连接 Habitica 时也可使用。每条显示委托类型，新记录同时显示完成日期。这里的完成状态来自思源进度，账号奖励的到账情况仍以 Habitica 结算为准。

「协会印记」记录至少完成过一次的委托类型，包括待办、写作和整理。本地与账号委托均可获得对应印记。印记与完成记录一起保存，超过最近 12 条的展示范围后依然保留。旧存档以其中还保留的完成记录为准。
