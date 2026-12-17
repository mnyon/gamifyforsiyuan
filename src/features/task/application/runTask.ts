import { applyTaskObservation, isLocalTaskObjective } from '../domain/objectives.js';
import type {
  Objective,
  ObjectiveProgress,
  TaskDefinition,
  TaskRun,
} from '../domain/objectives.js';
import { validateRewardSpecs } from '../domain/rewards.js';
import type { TaskSource } from './ports.js';

type ObjectiveSource = Pick<
  TaskSource,
  'findTodos' | 'findBlocks' | 'findPages' | 'getPageTextStats'
>;

function validateObjective(objective: Objective): void {
  if ('items' in objective) {
    if (!objective.items.length) throw new Error('组合任务至少需要一个目标');
    objective.items.forEach(validateObjective);
    return;
  }
  if (!Number.isSafeInteger(objective.count) || objective.count <= 0)
    throw new Error('任务目标数量不正确');
  if (
    (objective.kind === 'page-text-delta' || objective.kind === 'page-block-delta') &&
    !objective.pageId
  )
    throw new Error('任务页面标识不能为空');
}

async function pageStats(source: Pick<TaskSource, 'getPageTextStats'>, id: string) {
  const stats = await source.getPageTextStats(id);
  if (stats === null) return null;
  const { characterCount, blockCount } = stats;
  if (!Number.isSafeInteger(characterCount) || characterCount < 0)
    throw new Error('页面字符数不正确');
  if (!Number.isSafeInteger(blockCount) || blockCount < 0) throw new Error('页面块数不正确');
  return { characterCount, blockCount };
}

async function prepareObjective(
  source: ObjectiveSource,
  objective: Objective,
  baselines: Map<string, Promise<{ characterCount: number; blockCount: number } | null>>,
): Promise<ObjectiveProgress | null> {
  if ('items' in objective) {
    const results = await Promise.all(
      objective.items.map((item) => prepareObjective(source, item, baselines)),
    );
    const items = results.filter((item) => item !== null);
    if (!items.length || (objective.kind === 'all' && items.length !== results.length)) return null;
    return { kind: objective.kind, items };
  }
  if (objective.kind === 'page-text-delta' || objective.kind === 'page-block-delta') {
    let sample = baselines.get(objective.pageId);
    if (!sample) {
      sample = pageStats(source, objective.pageId);
      baselines.set(objective.pageId, sample);
    }
    const stats = await sample;
    const baseline =
      stats === null
        ? null
        : objective.kind === 'page-text-delta'
          ? stats.characterCount
          : stats.blockCount;
    if (baseline === null || (objective.direction === 'decrease' && baseline < objective.count))
      return null;
    return { ...objective, baseline, value: 0 };
  }
  if (objective.target.kind === 'eligible-todos') {
    const { createdBefore } = objective.target;
    const todos = await source.findTodos({ status: 'open', createdBefore, limit: objective.count });
    const eligible = new Set(
      todos
        .filter(
          (todo) =>
            todo.status === 'open' &&
            (!createdBefore ||
              (!!todo.created && /^\d{14}$/.test(todo.created) && todo.created <= createdBefore)),
        )
        .map((todo) => todo.id),
    );
    if (eligible.size < objective.count) return null;
    return {
      kind: 'complete-todos',
      by: 'workspace',
      candidateIds: [],
      count: objective.count,
      matchedIds: [],
      createdBefore,
    };
  }
  if (objective.target.kind === 'workspace') {
    const progress = { by: 'workspace', candidateIds: [], count: objective.count } as const;
    return objective.kind === 'change-characters'
      ? { ...progress, kind: objective.kind, metric: objective.metric, value: 0 }
      : { ...progress, kind: 'edit-blocks', matchedIds: [] };
  }
  const { kind, scope } = objective.target;
  const rows =
    kind === 'todos'
      ? (await source.findTodos({ ...scope, status: 'open' })).filter(
          (todo) => todo.status === 'open',
        )
      : kind === 'blocks'
        ? await source.findBlocks(scope)
        : await source.findPages(scope);
  const candidateIds = [...new Set(rows.map((row) => row.id))];
  const by = kind === 'pages' ? 'page' : 'block';
  const minimum = by === 'block' && objective.kind !== 'change-characters' ? objective.count : 1;
  if (candidateIds.length < minimum) return null;
  const progress = { by, candidateIds, count: objective.count } as const;
  return objective.kind === 'change-characters'
    ? { ...progress, kind: objective.kind, metric: objective.metric, value: 0 }
    : { ...progress, kind: objective.kind, matchedIds: [] };
}

/** Return null when the current notes cannot support the objective. */
export async function startTask(
  source: ObjectiveSource,
  definition: TaskDefinition,
  start: { accountId: string | null; id: string; startedAt: number },
): Promise<TaskRun | null> {
  if (
    (start.accountId === null
      ? !isLocalTaskObjective(definition.objective) || definition.rewards.length > 0
      : !start.accountId) ||
    !start.id ||
    !definition.id ||
    !Number.isSafeInteger(start.startedAt) ||
    start.startedAt < 0
  )
    throw new Error('任务实例信息不正确');
  validateObjective(definition.objective);
  if (start.accountId !== null) validateRewardSpecs(definition.rewards);
  const rewards = structuredClone(definition.rewards);
  const objective = await prepareObjective(source, definition.objective, new Map());
  if (!objective) return null;
  return {
    ...start,
    definitionId: definition.id,
    observedAt: start.startedAt,
    objective,
    rewards,
    editEventIds: [],
  };
}

function collectPages(progress: ObjectiveProgress, ids: Set<string>): void {
  if ('items' in progress) progress.items.forEach((item) => collectPages(item, ids));
  if (progress.kind === 'page-text-delta' || progress.kind === 'page-block-delta')
    ids.add(progress.pageId);
}

/** Sample each page once for the entire objective tree. The caller serializes observations. */
export async function refreshTaskText(
  source: Pick<TaskSource, 'getPageTextStats'>,
  run: TaskRun,
  at: number,
): Promise<TaskRun> {
  if (run.completion || at < run.observedAt) return run;
  const ids = new Set<string>();
  collectPages(run.objective, ids);
  if (!ids.size) return run;
  const stats = await Promise.all(
    [...ids].map(async (id) => {
      const value = await pageStats(source, id);
      return [
        id,
        {
          characters: value?.characterCount ?? null,
          blocks: value?.blockCount ?? null,
        },
      ] as const;
    }),
  );
  return applyTaskObservation(run, { kind: 'page-stats', at, stats: new Map(stats) });
}
