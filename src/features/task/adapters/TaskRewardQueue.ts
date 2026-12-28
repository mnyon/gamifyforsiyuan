import type { ProgressState, Reward } from '../../progress/domain/types.js';
import type { ProgressWriter } from '../../progress/application/persistence.js';
import { isLocalTaskObjective, objectiveComplete } from '../domain/objectives.js';
import type { ObjectiveProgress, TaskRun } from '../domain/objectives.js';
import {
  guildHistoryEntry,
  type GuildPreferences,
  type GuildRound,
} from '../application/guildRound.js';
import {
  completedGuildTypes,
  guildHistoryLimit,
  type GuildProgress,
} from '../domain/GuildProgress.js';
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

export type TaskRewardProgress = ProgressState &
  GuildProgress & {
    taskRewards?: TaskRewardLedger;
    /** Legacy single guild run; new writes use taskRuns. */
    taskRun?: TaskRun;
    taskRuns?: Record<string, TaskRun>;
    guildRound?: GuildRound;
    guildPreferences?: GuildPreferences;
  };

export const guildTaskKey = 'guild';
// Retired story task sources must not be loaded as active task runs.
const taskRunKeyPattern = /^(?!story:)[a-z][a-z0-9:-]{0,80}$/;

export function taskRunFor(
  state: Pick<TaskRewardProgress, 'taskRun' | 'taskRuns'>,
  key: string,
): TaskRun | undefined {
  return state.taskRuns?.[key] ?? (key === guildTaskKey ? state.taskRun : undefined);
}

export function activeTaskRuns(
  state: Pick<TaskRewardProgress, 'taskRun' | 'taskRuns'>,
): readonly [string, TaskRun][] {
  const runs = new Map(Object.entries(state.taskRuns ?? {}));
  if (state.taskRun && !runs.has(guildTaskKey)) runs.set(guildTaskKey, state.taskRun);
  return [...runs];
}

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

function text(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function objective(value: unknown): value is ObjectiveProgress {
  if (!object(value)) return false;
  if (value.kind === 'all' || value.kind === 'any')
    return Array.isArray(value.items) && value.items.length > 0 && value.items.every(objective);
  if (!timestamp(value.count) || !value.count) return false;
  if (value.kind === 'page-text-delta' || value.kind === 'page-block-delta')
    return (
      text(value.pageId) &&
      (value.direction === 'increase' || value.direction === 'decrease') &&
      timestamp(value.baseline) &&
      timestamp(value.value)
    );
  if (
    !ids(value.candidateIds) ||
    (value.by !== 'page' && value.by !== 'block' && value.by !== 'workspace')
  )
    return false;
  if (value.kind === 'change-characters')
    return (
      (value.metric === 'inserted' || value.metric === 'deleted') &&
      timestamp(value.value) &&
      value.value <= value.count
    );
  return (
    (value.kind === 'edit-blocks' || (value.kind === 'complete-todos' && value.by !== 'page')) &&
    (value.createdBefore === undefined ||
      (value.kind === 'complete-todos' &&
        value.by === 'workspace' &&
        typeof value.createdBefore === 'string' &&
        /^\d{14}$/.test(value.createdBefore))) &&
    ids(value.matchedIds) &&
    value.matchedIds.length <= value.count
  );
}

export function validateStoredTaskRun(
  run: unknown,
  accountId: unknown,
  ledger: TaskRewardLedger | undefined,
): asserts run is TaskRun {
  const invalid = () => new Error('进度文件格式不正确（taskRun）');
  if (
    !object(run) ||
    (run.accountId !== null && (!text(accountId) || run.accountId !== accountId)) ||
    !text(run.id) ||
    !text(run.definitionId) ||
    !ids(run.editEventIds) ||
    !timestamp(run.startedAt) ||
    !timestamp(run.observedAt) ||
    run.observedAt < run.startedAt ||
    !objective(run.objective) ||
    !Array.isArray(run.rewards)
  )
    throw invalid();
  if (
    run.pendingTodos !== undefined &&
    (!Array.isArray(run.pendingTodos) ||
      !run.pendingTodos.every(
        (item: unknown) =>
          object(item) &&
          text(item.id) &&
          timestamp(item.since) &&
          item.since >= (run.startedAt as number),
      ))
  )
    throw invalid();
  const local = run.accountId === null;
  if (local) {
    if (!isLocalTaskObjective(run.objective) || run.rewards.length) throw invalid();
  } else {
    try {
      validateRewardSpecs(run.rewards as TaskRun['rewards']);
    } catch {
      throw invalid();
    }
  }
  const recorded = ledger?.completedRuns.includes(run.id) ?? false;
  if (!objectiveComplete(run.objective)) {
    if (run.completion !== undefined || recorded) throw invalid();
    return;
  }
  const completion = run.completion;
  if (
    !object(completion) ||
    completion.accountId !== run.accountId ||
    completion.taskRunId !== run.id ||
    completion.completedAt !== run.observedAt ||
    JSON.stringify(completion.rewards) !== JSON.stringify(run.rewards) ||
    recorded === local
  )
    throw invalid();
}

export function validateStoredTaskRuns(
  runs: unknown,
  accountId: unknown,
  ledger: TaskRewardLedger | undefined,
): asserts runs is Record<string, TaskRun> {
  const invalid = () => new Error('进度文件格式不正确（taskRuns）');
  if (!object(runs) || Array.isArray(runs)) throw invalid();
  const seen = new Set<string>();
  for (const [key, run] of Object.entries(runs)) {
    if (!taskRunKeyPattern.test(key)) throw invalid();
    validateStoredTaskRun(run, accountId, ledger);
    if (seen.has(run.id)) throw invalid();
    seen.add(run.id);
  }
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

export function stageTaskUpdate(
  state: TaskRewardProgress,
  update: { key: string; run: TaskRun; activityRewardIds?: readonly string[] },
): TaskRewardProgress {
  if (!taskRunKeyPattern.test(update.key)) throw new Error('任务来源标识不正确');
  const run = structuredClone(update.run);
  const current = taskRunFor(state, update.key);
  if (
    current &&
    (current.id === run.id
      ? run.startedAt !== current.startedAt ||
        run.definitionId !== current.definitionId ||
        run.accountId !== current.accountId ||
        run.observedAt < current.observedAt ||
        (current.completion !== undefined &&
          run.completion?.completedAt !== current.completion.completedAt)
      : !current.completion || !!run.completion)
  )
    throw new Error('任务进度已变更');
  const accountId = run.accountId ?? state.account;
  const next = accountId
    ? stageTaskRewards(state, {
        accountId,
        activityRewardIds: update.activityRewardIds,
        completion: run.accountId === null ? undefined : run.completion,
      })
    : state;
  validateStoredTaskRun(run, next.account, next.taskRewards);
  let { guildHistory, guildCompletedTypes } = next;
  if (update.key === guildTaskKey && run.completion && !current?.completion && next.guildRound) {
    const entry = guildHistoryEntry(next.guildRound, run.definitionId);
    if (entry) {
      guildCompletedTypes = completedGuildTypes(next, entry.type);
      guildHistory = [
        ...(guildHistory ?? []),
        { ...entry, completedAt: run.completion.completedAt },
      ].slice(-guildHistoryLimit);
    }
  }
  const { taskRun: legacy, ...rest } = next;
  return {
    ...rest,
    ...(update.key !== guildTaskKey && legacy ? { taskRun: legacy } : {}),
    taskRuns: { ...next.taskRuns, [update.key]: run },
    guildHistory,
    guildCompletedTypes,
  };
}

/** Save the run and its rewards before publishing the updated account state. */
export async function saveTaskUpdate(
  writer: Pick<ProgressWriter, 'save'>,
  state: TaskRewardProgress,
  update: { key: string; run: TaskRun; activityRewardIds?: readonly string[] },
): Promise<TaskRewardProgress> {
  const snapshot = stageTaskUpdate(state, update);
  await writer.save(snapshot);
  return snapshot;
}
