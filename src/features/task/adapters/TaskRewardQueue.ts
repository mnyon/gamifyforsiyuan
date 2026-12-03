import type { ProgressState, Reward } from '../../progress/domain/types.js';
import { bonusActivities, validateRewardSpecs } from '../domain/rewards.js';
import type { BonusActivity, TaskCompletion } from '../domain/rewards.js';

interface BonusEffect {
  startsAt: number;
  expiresAt: number;
  appliesTo: readonly BonusActivity[];
  remaining: number;
}

interface TaskRewardLedger {
  completedRuns: string[];
  consideredRewards: string[];
  effects: BonusEffect[];
}

export type TaskRewardProgress = ProgressState & { taskRewards?: TaskRewardLedger };

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function ids(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((id) => typeof id === 'string' && id.length > 0) &&
    new Set(value).size === value.length
  );
}

function timestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function validateTaskRewardLedger(value: unknown): asserts value is TaskRewardLedger {
  if (
    !object(value) ||
    !ids(value.completedRuns) ||
    !ids(value.consideredRewards) ||
    !Array.isArray(value.effects) ||
    !value.effects.every(
      (effect: unknown) =>
        object(effect) &&
        timestamp(effect.startsAt) &&
        timestamp(effect.expiresAt) &&
        effect.expiresAt > effect.startsAt &&
        timestamp(effect.remaining) &&
        Array.isArray(effect.appliesTo) &&
        effect.appliesTo.length > 0 &&
        effect.appliesTo.every((activity) => bonusActivities.includes(activity)),
    )
  )
    throw new Error('进度文件格式不正确（taskRewards）');
}

function queueScore(
  rewards: Reward[],
  kind: 'task-completion' | 'task-bonus',
  source: string,
  at: number,
) {
  const id = `${kind}:${source}`;
  if (rewards.some((reward) => reward.id === id)) throw new Error('任务奖励标识已存在');
  rewards.push({ id, kind, status: 'queued', count: 1, created: at, sources: [source] });
}

function registerActivityReward(rewards: Reward[], ledger: TaskRewardLedger, id: string) {
  if (ledger.consideredRewards.includes(id)) return;
  const base = rewards.find((reward) => reward.id === id);
  if (
    !base ||
    base.status !== 'queued' ||
    base.kind === 'task-completion' ||
    base.kind === 'task-bonus'
  )
    throw new Error('需要刚入队的编辑或 TODO 奖励');
  const activity = base.kind === undefined ? 'todo-complete' : 'text-edit';
  let selected: BonusEffect | undefined;
  for (const effect of ledger.effects) {
    if (
      effect.remaining > 0 &&
      effect.startsAt <= base.created &&
      base.created < effect.expiresAt &&
      effect.appliesTo.includes(activity) &&
      (!selected || effect.expiresAt < selected.expiresAt)
    )
      selected = effect;
  }
  if (selected) {
    queueScore(rewards, 'task-bonus', base.id, base.created);
    selected.remaining--;
  }
  ledger.consideredRewards.push(id);
}

function registerCompletion(
  rewards: Reward[],
  ledger: TaskRewardLedger,
  completion: TaskCompletion,
) {
  if (ledger.completedRuns.includes(completion.taskRunId)) return;
  if (!completion.taskRunId || !timestamp(completion.completedAt))
    throw new Error('任务完成记录不正确');
  validateRewardSpecs(completion.rewards);
  for (const spec of completion.rewards) {
    if (spec.kind === 'habitica-score') {
      queueScore(rewards, 'task-completion', completion.taskRunId, completion.completedAt);
    } else {
      const expiresAt = completion.completedAt + spec.durationMs;
      if (!timestamp(expiresAt)) throw new Error('任务奖励有效期不正确');
      ledger.effects.push({
        startsAt: completion.completedAt,
        expiresAt,
        appliesTo: [...spec.appliesTo],
        remaining: spec.maxBonusScores,
      });
    }
  }
  ledger.completedRuns.push(completion.taskRunId);
}

/**
 * Stage one observation against the existing account queue. Add the observation's base
 * rewards to the input first, then persist the result and the run update before settlement.
 */
export function stageTaskRewards(
  state: TaskRewardProgress,
  update: { accountId: string; activityRewardIds?: readonly string[]; completion?: TaskCompletion },
): TaskRewardProgress {
  const { accountId, activityRewardIds = [], completion } = update;
  if (
    !accountId ||
    state.account !== accountId ||
    (completion && completion.accountId !== accountId)
  )
    throw new Error('任务奖励账号与当前进度不一致');
  if (!activityRewardIds.length && !completion) return state;
  const ledger = state.taskRewards
    ? structuredClone(state.taskRewards)
    : { completedRuns: [], consideredRewards: [], effects: [] };
  const rewards = [...state.rewards];
  for (const id of activityRewardIds) registerActivityReward(rewards, ledger, id);
  if (completion) registerCompletion(rewards, ledger, completion);
  return { ...state, rewards, taskRewards: ledger };
}
