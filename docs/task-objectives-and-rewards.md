# 任务目标与奖励接口

## 任务目标

`TaskSource` 提供候选对象和当前快照。任务定义用选择条件圈定对象，用目标描述如何累计进度，再用 `all` 或 `any` 组合目标。每个任务实例在开始时保存匹配对象的 ID。页面选择器先查出页面 ID，开始之后在这些页面发生的编辑可以计入，包括在页面中新建的块。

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
  | { kind: 'all' | 'any'; items: readonly [Objective, ...Objective[]] };
```

| 目标 | 开始任务时 | 任务期间 |
| --- | --- | --- |
| 完成 Todo | `findTodos` 选择未完成候选 | 按块 ID 记录从未完成到完成的转换，每块计一次 |
| 编辑不同块 | 用 `findBlocks` 或 `findPages` 确定范围 | 消费现有可信编辑事件，每个被编辑的块计一次 |
| 新增或删除文字 | 用同一套块或页面选择器 | 按编辑事件分别累计新增和删除字符 |
| 页面净文本量变化 | `getPageTextStats` 保存字符数基线 | 再读页面字符数，按指定增减方向与基线比较 |

例如，完成最早的 10 条未完成 Todo 中的 3 条，并在指定页面新增 200 字，可以用 `all` 组合 `complete-todos` 和 `change-characters`。Todo 选择器用 `order: 'oldest'`、`limit: 10` 圈定候选。一次编辑可以同时推进「编辑一个块」和「新增 200 字」两个目标。同一事件重放时，同一目标只累计一次。`all` 等全部子项达成，`any` 等任一子项达成。整个任务实例只登记一次完成。

`startTask` 从 `TaskSource` 读取候选和页面基线，目标不可组成时返回 `null`。`all` 中任一子项不可用时，整个目标不可用。`any` 保留可用子项。`applyTaskObservation` 按顺序接收已确认的 Todo 状态变化和文字编辑，重放同一次编辑时须使用同一个事件 ID。`refreshTaskText` 给同一目标树中的每个页面采样一次。净文本量随快照变化，组合任务全部达成前仍可回落。任务完成后，返回的 `TaskRun.completion` 固定为第一次达成时的结果。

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

1. `stageTaskRewards` 接收当前账号进度、本次活动新入队的基础奖励 ID，以及可选的 `TaskRun.completion`。它返回包含额外打分和额度变动的新快照，调用方在启动结算前将其与任务进度一起持久化，并按活动发生顺序提交。完成奖励按账号和任务实例去重，额外打分按账号和原奖励 ID 去重。旧队列记录继续按每条一次处理。限时效果到期后，已登记的额外打分仍可补结算。
2. 每条打分记录独立走现有 `queued` → `sending` → `sent` / `uncertain` 流程。基础打分先处理，额外打分随后处理。每次请求前持久化该次打分的计数器及历史快照。若基础打分成功、额外打分超时，只核对额外打分。复用账号主窗口串行结算，结果不确定时沿用当前暂停与核对流程。专用习惯如果同时被用户或另一设备打分，计数器与历史变化只能作为核对证据。
3. 任务完成数、原有活动达标数和实际打分次数各自按来源统计。额外打分直接写队列，活动门槛和限时额度由原始活动达标事件更新。GP 差额沿用当前结算结果，只在有可靠数据时展示。

## 三选一玩法接口

[`TaskBoard`](../src/features/task/application/taskBoard.ts) 是面板和玩法用例之间的接口。面板根据 `TaskBoardState` 渲染并提交候选 ID。`TaskOfferSource` 提供当下可用且互不重复的三个候选。每张 `TaskOffer` 包含展示文案和一个已有的 `TaskDefinition`，奖励预览从 `definition.rewards` 读取。

| 阶段 | 对应关系 |
| --- | --- |
| 抽取 | `TaskBoard.draw` 调用 `TaskOfferSource.draw`。成功后保存包含三个候选的 `TaskOfferSet`，进入 `choosing`。可用候选不足时，来源返回 `null`。已有待选或进行中的任务时，面板继续展示当前状态。 |
| 选择 | 面板以 `accountId`、`offerSetId`、`offerId` 调用 `choose`。用例核对当前候选组并调用 `startTask`，只保存选中的一个 `TaskRun`。若候选过期，返回 `stale`。若候选引用的笔记已不满足条件，返回 `unavailable`。 |
| 推进 | 插件事件接入层将编辑、Todo 变更和页面快照转成 `TaskObservation`，以账号和当前 `runId` 调用 `observe`。用例通过 `applyTaskObservation` 更新进度。 |
| 完成 | `TaskRun.completion` 交给 `stageTaskRewards`。用例保存完成状态和奖励快照后，现有队列负责 Habitica 结算。`completed` 表示任务达成，实际收益以结算记录为准。 |

连接 Habitica 的角色面板可以通过「冒险家协会」打开任务委托预览，查看三张示例卡片。[独立 HTML 预览](../dev/task-board/index.html) 也可直接打开。随机抽取、任务领取、存储和插件事件接入由后续玩法实现。
