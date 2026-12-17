import { createUuid } from '../features/progress/domain/uuid.js';
import { parseProgress } from '../features/progress/adapters/progressSchema.js';
import {
  calendarDay,
  newProgress,
  TodoProgress,
} from '../features/progress/domain/TodoProgress.js';
import type { TaskRow } from '../features/progress/domain/types.js';
import { widenGuildTodoRun } from '../features/task/application/observeGuildTodos.js';
import {
  guildTaskKey,
  taskRunFor,
  type TaskRewardProgress,
} from '../features/task/adapters/TaskRewardQueue.js';

export function readTestState(storeKey: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(storeKey + ':testProgress') || 'null');
  } catch {
    return null;
  }
}

export function createEngine(
  state: unknown,
  testMode: boolean,
): { engine: TodoProgress; testRows: TaskRow[] } {
  const fresh: TaskRewardProgress = state ? parseProgress(state) : newProgress();
  if (!testMode) {
    const guildRun = taskRunFor(fresh, guildTaskKey);
    if (fresh.guildRound && guildRun) {
      fresh.taskRuns = {
        ...fresh.taskRuns,
        [guildTaskKey]: widenGuildTodoRun(guildRun, fresh.guildRound),
      };
      delete fresh.taskRun;
    }
    return { engine: new TodoProgress(fresh), testRows: [] };
  }
  fresh.target = 3;
  fresh.snapshot = { day: calendarDay(), backlog: 300, target: 3 };
  const testRows = [...new Set([...Object.keys(fresh.pending), ...fresh.credits.map((c) => c.id)])]
    .filter((id) => id.startsWith('test-'))
    .map((id) => ({ id, markdown: '* [X] test' }));
  return { engine: new TodoProgress(fresh, createUuid, 3000), testRows };
}
