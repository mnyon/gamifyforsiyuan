import type { TaskCompletion } from './rewards.js';
import type { TaskScope, TaskTodoStatus } from './types.js';

export type NoteSelector<K extends 'todos' | 'blocks' | 'pages'> = {
  kind: K;
  scope?: Omit<TaskScope, 'status'>;
};

type EditTarget = NoteSelector<'blocks'> | NoteSelector<'pages'> | { kind: 'workspace' };
type Group = 'all' | 'any';

export type Objective =
  | {
      kind: 'complete-todos';
      target: NoteSelector<'todos'> | { kind: 'eligible-todos'; createdBefore?: string };
      count: number;
    }
  | { kind: 'edit-blocks'; target: EditTarget; count: number }
  | { kind: 'change-characters'; target: EditTarget; metric: 'inserted' | 'deleted'; count: number }
  | { kind: 'page-text-delta'; pageId: string; direction: 'increase' | 'decrease'; count: number }
  | { kind: 'page-block-delta'; pageId: string; direction: 'increase' | 'decrease'; count: number }
  | { kind: Group; items: readonly [Objective, ...Objective[]] };

export interface TaskDefinition {
  id: string;
  objective: Objective;
  rewards: TaskCompletion['rewards'];
}

export type ObjectiveProgress =
  | { kind: Group; items: readonly ObjectiveProgress[] }
  | {
      kind: 'complete-todos' | 'edit-blocks';
      candidateIds: readonly string[];
      by: 'block' | 'page' | 'workspace';
      count: number;
      matchedIds: readonly string[];
      createdBefore?: string;
    }
  | {
      kind: 'change-characters';
      candidateIds: readonly string[];
      by: 'block' | 'page' | 'workspace';
      count: number;
      metric: 'inserted' | 'deleted';
      value: number;
    }
  | {
      kind: 'page-text-delta' | 'page-block-delta';
      pageId: string;
      direction: 'increase' | 'decrease';
      count: number;
      baseline: number;
      value: number;
    };

export interface TaskRun {
  accountId: string | null;
  id: string;
  definitionId: string;
  startedAt: number;
  observedAt: number;
  objective: ObjectiveProgress;
  rewards: TaskCompletion['rewards'];
  editEventIds: readonly string[];
  pendingTodos?: readonly { id: string; since: number }[];
  completion?: TaskCompletion;
}

export function isLocalTaskObjective(objective: Objective | ObjectiveProgress): boolean {
  if (objective.kind === 'page-text-delta' || objective.kind === 'page-block-delta') return true;
  if (objective.kind !== 'complete-todos') return false;
  return 'target' in objective
    ? objective.target.kind === 'eligible-todos'
    : objective.by === 'workspace';
}

export type TaskObservation =
  | {
      kind: 'todo-change';
      at: number;
      blockId: string;
      before: TaskTodoStatus;
      after: TaskTodoStatus;
      created?: string;
    }
  | {
      kind: 'text-edit';
      at: number;
      id: string;
      blockId: string;
      pageId?: string;
      inserted: number;
      deleted: number;
    }
  | {
      kind: 'page-stats';
      at: number;
      stats: ReadonlyMap<string, { characters: number | null; blocks: number | null }>;
    };

export function objectiveComplete(progress: ObjectiveProgress): boolean {
  switch (progress.kind) {
    case 'all':
      return progress.items.every(objectiveComplete);
    case 'any':
      return progress.items.some(objectiveComplete);
    case 'edit-blocks':
    case 'complete-todos':
      return progress.matchedIds.length >= progress.count;
    default:
      return progress.value >= progress.count;
  }
}

function recordBlock(
  progress: Extract<ObjectiveProgress, { matchedIds: readonly string[] }>,
  id: string,
): ObjectiveProgress {
  if (objectiveComplete(progress) || progress.matchedIds.includes(id)) return progress;
  return { ...progress, matchedIds: [...progress.matchedIds, id] };
}

function advance(progress: ObjectiveProgress, observation: TaskObservation): ObjectiveProgress {
  switch (progress.kind) {
    case 'all':
    case 'any': {
      const items = progress.items.map((item) => advance(item, observation));
      return items.some((item, index) => item !== progress.items[index])
        ? { ...progress, items }
        : progress;
    }
    case 'complete-todos':
      return observation.kind === 'todo-change' &&
        observation.before === 'open' &&
        observation.after === 'done' &&
        (progress.by === 'workspace'
          ? !progress.createdBefore ||
            (!!observation.created &&
              /^\d{14}$/.test(observation.created) &&
              observation.created <= progress.createdBefore)
          : progress.candidateIds.includes(observation.blockId))
        ? recordBlock(progress, observation.blockId)
        : progress;
    case 'edit-blocks':
    case 'change-characters': {
      if (observation.kind !== 'text-edit') return progress;
      const matchId = progress.by === 'page' ? observation.pageId : observation.blockId;
      if (progress.by !== 'workspace' && (!matchId || !progress.candidateIds.includes(matchId)))
        return progress;
      if ('matchedIds' in progress) return recordBlock(progress, observation.blockId);
      const value =
        progress.value + Math.min(progress.count - progress.value, observation[progress.metric]);
      return value === progress.value ? progress : { ...progress, value };
    }
    case 'page-text-delta':
    case 'page-block-delta': {
      const page =
        observation.kind === 'page-stats' ? observation.stats.get(progress.pageId) : undefined;
      const current =
        page === undefined
          ? undefined
          : progress.kind === 'page-text-delta'
            ? page.characters
            : page.blocks;
      if (current === undefined) return progress;
      const delta = current === null ? 0 : current - progress.baseline;
      const value = Math.max(0, progress.direction === 'increase' ? delta : -delta);
      return value === progress.value ? progress : { ...progress, value };
    }
  }
}

/** Feed verified observations in order. Use the same edit ID when replaying an edit. */
export function applyTaskObservation(run: TaskRun, observation: TaskObservation): TaskRun {
  if (!Number.isSafeInteger(observation.at) || observation.at < 0)
    throw new Error('任务观察时间不正确');
  if (run.completion || observation.at < run.observedAt) return run;
  if (observation.kind === 'text-edit') {
    const { id, blockId, inserted, deleted } = observation;
    if (
      !id ||
      !blockId ||
      !Number.isSafeInteger(inserted) ||
      inserted < 0 ||
      !Number.isSafeInteger(deleted) ||
      deleted < 0
    )
      throw new Error('任务编辑记录不正确');
    if ((!inserted && !deleted) || run.editEventIds.includes(id)) return run;
  }
  if (observation.kind === 'page-stats') {
    for (const { characters, blocks } of observation.stats.values())
      for (const count of [characters, blocks])
        if (count !== null && (!Number.isSafeInteger(count) || count < 0))
          throw new Error('页面统计不正确');
  }
  const objective = advance(run.objective, observation);
  const editEventIds =
    observation.kind === 'text-edit' && objective !== run.objective
      ? [...run.editEventIds, observation.id]
      : run.editEventIds;
  const completion = objectiveComplete(objective)
    ? {
        accountId: run.accountId,
        taskRunId: run.id,
        completedAt: observation.at,
        rewards: run.rewards,
      }
    : undefined;
  return { ...run, objective, editEventIds, observedAt: observation.at, completion };
}
