import type { HabiticaClient } from '../adapters/habitica/HabiticaClient.js';
import { SiYuanTaskAdapter } from '../adapters/siyuan/SiYuanTaskAdapter.js';
import { prepareGuildCommand } from '../features/task/application/guildCommands.js';
import { guildTypes, type GuildCommand } from '../features/task/application/guildRound.js';
import {
  stageTaskRewards,
  stageTaskUpdate,
  type TaskRewardProgress,
} from '../features/task/adapters/TaskRewardQueue.js';
import { applyTaskObservation, type TaskObservation } from '../features/task/domain/objectives.js';
import { calendarDay } from '../features/progress/domain/TodoProgress.js';
import type { TodoProgress } from '../features/progress/domain/TodoProgress.js';
import type { DiagnosticOperation, Diagnostics } from './Diagnostics.js';

export interface GuildHost {
  testMode: boolean;
  storageFailed: boolean;
  disposed: boolean;
  active: boolean;
  switchingMode: boolean;
  guildBusy: boolean;
  engine: TodoProgress;
  client: HabiticaClient | null;
  diagnostics?: Diagnostics;
  persist(): Promise<void>;
  render(): void;
  scheduleScan(delay: number): void;
  report(error: unknown, operation?: DiagnosticOperation): void;
}

/** Adventurers Guild observation and command handling. */
export class GuildFlow {
  constructor(private readonly host: GuildHost) {}

  async sampleGuildPage() {
    const run = (this.host.engine.state as TaskRewardProgress).taskRun;
    if (!run || run.completion || run.objective.kind !== 'page-text-delta') return;
    const pageId = run.objective.pageId;
    try {
      const stats = await new SiYuanTaskAdapter().getPageTextStats(pageId);
      return { runId: run.id, pageId, count: stats?.characterCount ?? null };
    } catch (error) {
      this.host.report(error, 'guild.sample');
    }
  }

  recordGuildEvidence(
    observations: TaskObservation[],
    rewardOffset: number,
    observedRun?: TaskRewardProgress['taskRun'],
  ): void {
    const state = this.host.engine.state as TaskRewardProgress;
    if (this.host.testMode || !state.account || !state.guildRound) return;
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
    const current = state.taskRun;
    const run = observedRun ?? (current && observations.reduce(applyTaskObservation, current));
    if (
      run &&
      (run.objective !== current?.objective || run.pendingTodos !== current?.pendingTodos)
    ) {
      const beforeRewards = state.rewards.length;
      Object.assign(state, stageTaskUpdate(state, { run, activityRewardIds }));
      if (run.completion && !current?.completion)
        this.host.diagnostics?.record({
          event: 'guild.completed',
          rewardEntries: state.rewards.length - beforeRewards,
        });
    } else if (activityRewardIds.length) {
      Object.assign(
        state,
        stageTaskRewards(state, { accountId: state.account, activityRewardIds }),
      );
    }
  }

  async guildCommand(command: GuildCommand): Promise<void> {
    const host = this.host;
    const state = host.engine?.state as TaskRewardProgress | undefined;
    if (
      host.guildBusy ||
      host.storageFailed ||
      host.disposed ||
      !host.active ||
      host.switchingMode ||
      host.testMode ||
      !host.client ||
      !state?.account
    )
      throw new Error('请在已连接的主窗口操作');
    const accountId = state.account;
    const round = state.guildRound;
    const run = state.taskRun;
    const day = calendarDay();
    host.guildBusy = true;
    host.render();
    try {
      if (command.kind === 'prefer') {
        if (!guildTypes.includes(command.type) || typeof command.enabled !== 'boolean')
          throw new Error('任务类型设置不正确');
        state.guildPreferences = { ...state.guildPreferences, [command.type]: command.enabled };
        await host.persist();
        host.diagnostics?.record({ event: 'guild.command', command: command.kind, ok: true });
        return;
      }
      const next = await prepareGuildCommand(
        new SiYuanTaskAdapter(),
        {
          round,
          run,
          preferences: state.guildPreferences,
          history: state.guildHistory,
        },
        command,
        {
          accountId,
          day,
          now: Date.now,
          id: () => crypto.randomUUID(),
          random: Math.random,
        },
      );
      if (
        host.disposed ||
        host.storageFailed ||
        !host.active ||
        host.engine.state !== state ||
        state.account !== accountId ||
        state.guildRound !== round ||
        state.taskRun !== run ||
        (command.kind !== 'abandon' && calendarDay() !== day)
      )
        throw new Error('委托已变更，请重新查看');
      Object.assign(state, { guildRound: next.round, taskRun: next.run });
      await host.persist();
      host.diagnostics?.record({ event: 'guild.command', command: command.kind, ok: true });
      if (command.kind === 'choose' && next.run?.objective.kind === 'complete-todos')
        host.scheduleScan(80);
    } catch (error) {
      host.diagnostics?.record({ event: 'guild.command', command: command.kind, ok: false });
      throw error;
    } finally {
      host.guildBusy = false;
      host.render();
    }
  }
}
