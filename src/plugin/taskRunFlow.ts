import type { TaskSource } from '../features/task/application/ports.js';
import {
  activeTaskRuns,
  guildTaskKey,
  stageTaskRewards,
  stageTaskUpdate,
  type TaskRewardProgress,
} from '../features/task/adapters/TaskRewardQueue.js';
import {
  applyTaskObservation,
  type ObjectiveProgress,
  type TaskObservation,
  type TaskRun,
} from '../features/task/domain/objectives.js';
import type { TodoProgress } from '../features/progress/domain/TodoProgress.js';
import type { Diagnostics } from './Diagnostics.js';

export interface TaskRunHost {
  testMode: boolean;
  engine: TodoProgress;
  diagnostics?: Diagnostics;
}

export interface PageTaskObservation {
  key: string;
  runId: string;
  pageId: string;
  stats: { characters: number | null; blocks: number | null };
}

/** Apply verified note observations to every active task source. */
export class TaskRunFlow {
  constructor(
    private readonly host: TaskRunHost,
    private readonly source: Pick<TaskSource, 'getPageTextStats'>,
  ) {}

  active(keys?: (key: string) => boolean): readonly [string, TaskRun][] {
    return activeTaskRuns(this.host.engine.state as TaskRewardProgress).filter(
      ([key]) => !keys || keys(key),
    );
  }

  run(key: string): TaskRun | undefined {
    return activeTaskRuns(this.host.engine.state as TaskRewardProgress).find(
      ([id]) => id === key,
    )?.[1];
  }

  async samplePageStats(): Promise<PageTaskObservation[]> {
    const sample = await Promise.all(
      this.active()
        .filter(([, run]) => !run.completion)
        .map(async ([key, run]) => {
          const pageId = pageIdOf(run.objective);
          if (!pageId) return undefined;
          try {
            const stats = await this.source.getPageTextStats(pageId);
            return {
              key,
              runId: run.id,
              pageId,
              stats: {
                characters: stats?.characterCount ?? null,
                blocks: stats?.blockCount ?? null,
              },
            };
          } catch {
            return undefined;
          }
        }),
    );
    return sample.filter((item): item is PageTaskObservation => item !== undefined);
  }

  recordEvidence(
    observations: readonly TaskObservation[],
    rewardOffset: number,
    replacements: ReadonlyMap<string, TaskRun> = new Map(),
  ): void {
    if (this.host.testMode) return;
    const state = this.host.engine.state as TaskRewardProgress;
    if (!activeTaskRuns(state).length && !(state.account && state.rewards.length > rewardOffset))
      return;
    const activityRewardIds = state.rewards
      .slice(rewardOffset)
      .filter((reward) =>
        state.taskRewards?.effects.some(
          (effect) =>
            effect.remaining > 0 &&
            effect.startsAt <= reward.created &&
            reward.created < effect.expiresAt,
        ),
      )
      .map((reward) => reward.id);
    let next = state;
    let changed = false;
    for (const [key, current] of activeTaskRuns(state)) {
      const run = replacements.get(key) ?? observations.reduce(applyTaskObservation, current);
      if (run === current) continue;
      const beforeRewards = state.rewards.length;
      next = stageTaskUpdate(next, { key, run, activityRewardIds });
      if (key === guildTaskKey && run.completion && !current.completion)
        this.host.diagnostics?.record({
          event: 'guild.completed',
          rewardEntries: next.rewards.length - beforeRewards,
        });
      changed = true;
    }
    if (!changed && state.account && activityRewardIds.length)
      next = stageTaskRewards(state, { accountId: state.account, activityRewardIds });
    if (next !== state) Object.assign(state, next);
  }
}

function pageIdOf(objective: ObjectiveProgress): string | undefined {
  if ('items' in objective) {
    for (const item of objective.items) {
      const pageId = pageIdOf(item);
      if (pageId) return pageId;
    }
  }
  return objective.kind === 'page-text-delta' || objective.kind === 'page-block-delta'
    ? objective.pageId
    : undefined;
}
