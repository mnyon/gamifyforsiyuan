import type { TaskSource } from '../features/task/application/ports.js';
import { refreshTaskText, startTask } from '../features/task/application/runTask.js';
import {
  stageTaskUpdate,
  taskRunFor,
  type TaskRewardProgress,
} from '../features/task/adapters/TaskRewardQueue.js';
import type { Objective, TaskRun } from '../features/task/domain/objectives.js';
import type { StoryTaskPort, StoryTaskProgress } from '../features/story/application/Story.js';
import type { StoryTask } from '../features/story/application/StoryContent.js';
import type { TodoProgress } from '../features/progress/domain/TodoProgress.js';

export interface StoryTaskHost {
  disposed: boolean;
  storageFailed: boolean;
  switchingMode: boolean;
  active: boolean;
  writerReady: boolean;
  engine: TodoProgress;
  persist(): Promise<void>;
  render(): void;
}

function objective(task: StoryTask, pageId: string): Objective {
  return task.kind === 'reduce-text'
    ? { kind: 'page-text-delta', pageId, direction: 'decrease', count: task.count }
    : { kind: 'page-block-delta', pageId, direction: 'decrease', count: task.count };
}

function current(run: TaskRun): number {
  const objective = run.objective;
  return objective.kind === 'page-text-delta' || objective.kind === 'page-block-delta'
    ? objective.value
    : 0;
}

function target(run: TaskRun): number {
  const objective = run.objective;
  return objective.kind === 'page-text-delta' || objective.kind === 'page-block-delta'
    ? objective.count
    : 0;
}

/** Map-story tasks reuse the shared task engine without granting Habitica rewards. */
export class StoryTaskFlow implements StoryTaskPort {
  constructor(
    private readonly host: StoryTaskHost,
    private readonly source: TaskSource,
  ) {}

  async start(input: { key: string; pageId: string; task: StoryTask }): Promise<void> {
    this.ready();
    const state = this.host.engine.state as TaskRewardProgress;
    const existing = taskRunFor(state, input.key);
    if (existing) {
      const same =
        (existing.objective.kind === 'page-text-delta' ||
          existing.objective.kind === 'page-block-delta') &&
        existing.objective.pageId === input.pageId &&
        existing.objective.count === input.task.count &&
        existing.objective.kind ===
          (input.task.kind === 'reduce-text' ? 'page-text-delta' : 'page-block-delta');
      if (same) return;
      throw new Error('这项页面对应的任务已经存在。');
    }
    const run = await startTask(
      this.source,
      { id: input.key, objective: objective(input.task, input.pageId), rewards: [] },
      { accountId: null, id: crypto.randomUUID(), startedAt: Date.now() },
    );
    if (!run) throw new Error('这篇笔记暂时不能开始这项整理。');
    Object.assign(state, stageTaskUpdate(state, { key: input.key, run }));
    await this.host.persist();
  }

  async cancel(key: string): Promise<void> {
    const state = this.host.engine.state as TaskRewardProgress;
    const run = taskRunFor(state, key);
    if (!run || run.completion) return;
    const taskRuns = { ...state.taskRuns };
    delete taskRuns[key];
    Object.assign(state, { taskRuns });
    await this.host.persist();
  }

  async refresh(key: string): Promise<StoryTaskProgress | undefined> {
    const state = this.host.engine.state as TaskRewardProgress;
    const run = taskRunFor(state, key);
    if (!run) return undefined;
    const next = await refreshTaskText(this.source, run, Date.now());
    if (next !== run) {
      Object.assign(state, stageTaskUpdate(state, { key, run: next }));
      await this.host.persist();
    }
    return this.progress(next);
  }

  status(key: string): StoryTaskProgress | undefined {
    const run = taskRunFor(this.host.engine.state as TaskRewardProgress, key);
    return run && this.progress(run);
  }

  private progress(run: TaskRun): StoryTaskProgress {
    return {
      current: current(run),
      target: target(run),
      completed: !!run.completion,
    };
  }

  private ready(): void {
    if (
      this.host.disposed ||
      this.host.storageFailed ||
      this.host.switchingMode ||
      !this.host.active ||
      !this.host.writerReady
    )
      throw new Error('请等待主窗口的进度载入后再操作');
  }
}
