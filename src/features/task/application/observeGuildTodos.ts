import { applyTaskObservation, type TaskRun } from '../domain/objectives.js';
import { guildOffer, type GuildRound } from './guildRound.js';

export function widenGuildTodoRun(run: TaskRun, round: GuildRound): TaskRun {
  if (run.completion || run.objective.kind !== 'complete-todos' || run.objective.by !== 'block')
    return run;
  const objective = guildOffer(run.definitionId, round)?.definition.objective;
  if (objective?.kind !== 'complete-todos' || objective.target.kind !== 'eligible-todos')
    return run;
  return {
    ...run,
    objective: {
      ...run.objective,
      by: 'workspace',
      candidateIds: [],
      createdBefore: objective.target.createdBefore,
    },
  };
}

/** Confirm the observed transition independently of ordinary reward credits. */
export function observeGuildTodos(
  run: TaskRun,
  evidence: {
    todos: readonly { id: string; done: boolean | null; created?: string }[];
    local: ReadonlyMap<string, { done: boolean; at: number }>;
    previous: ReadonlyMap<string, boolean> | null;
    previousAt: number;
    at: number;
    confirmationMs: number;
    onRejected?: (reason: 'invalid-created' | 'too-new') => void;
  },
): TaskRun {
  if (run.completion || run.objective.kind !== 'complete-todos' || run.objective.by !== 'workspace')
    return run;
  const previousPending = run.pendingTodos ?? [];
  const pending = new Map(previousPending.map(({ id, since }) => [id, since]));
  const waiting = [];
  let next = run;
  for (const { id, done, created } of evidence.todos) {
    if (!done || run.objective.matchedIds.includes(id)) continue;
    const local = evidence.local.get(id);
    const since =
      local?.done && local.at >= run.startedAt
        ? Math.max(local.at, pending.get(id) ?? 0)
        : (pending.get(id) ??
          (evidence.previousAt >= run.startedAt && evidence.previous?.get(id) === false
            ? evidence.at
            : undefined));
    if (since === undefined) continue;
    if (evidence.at - since < evidence.confirmationMs) {
      waiting.push({ id, since });
      continue;
    }
    const advanced = applyTaskObservation(next, {
      kind: 'todo-change',
      at: evidence.at,
      blockId: id,
      before: 'open',
      after: 'done',
      created,
    });
    if (advanced.objective !== next.objective) next = advanced;
    else evidence.onRejected?.(created && /^\d{14}$/.test(created) ? 'too-new' : 'invalid-created');
    if (next.completion) return { ...next, pendingTodos: undefined };
  }
  if (
    next === run &&
    waiting.length === previousPending.length &&
    waiting.every(({ id, since }) => pending.get(id) === since)
  )
    return run;
  return { ...next, pendingTodos: waiting };
}
