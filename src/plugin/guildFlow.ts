import { prepareGuildCommand } from '../features/task/application/guildCommands.js';
import type { TaskSource } from '../features/task/application/ports.js';
import type { GuildCommand } from '../features/task/application/guildRound.js';
import { guildTypes } from '../features/task/domain/GuildProgress.js';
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
  writerReady: boolean;
  guildBusy: boolean;
  engine: TodoProgress;
  readonly guildRewardAccount: string | null;
  diagnostics?: Diagnostics;
  persist(): Promise<void>;
  render(): void;
  scheduleScan(delay: number): void;
  report(error: unknown, operation?: DiagnosticOperation): void;
}

/** Adventurers Guild observation and command handling. */
export class GuildFlow {
  constructor(
    private readonly host: GuildHost,
    private readonly source: TaskSource,
  ) {}

  async sampleGuildPage() {
    const run = (this.host.engine.state as TaskRewardProgress).taskRun;
    if (!run || run.completion || run.objective.kind !== 'page-text-delta') return;
    const pageId = run.objective.pageId;
    try {
      const stats = await this.source.getPageTextStats(pageId);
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
    if (this.host.testMode || !state.guildRound) return;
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
    } else if (state.account && activityRewardIds.length) {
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
      !host.writerReady ||
      !state
    )
      throw new Error('请等待主窗口的进度载入后再操作');
    const storedAccount = state.account;
    const accountId =
      command.kind === 'draw' || command.kind === 'prefer'
        ? host.guildRewardAccount
        : (storedAccount ?? null);
    const round = state.guildRound;
    const run = state.taskRun;
    const day = calendarDay();
    host.guildBusy = true;
    host.render();
    try {
      if (command.kind === 'prefer') {
        if (accountId === null) throw new Error('本地协会会自动提供待办、续写和精简委托');
        if (!guildTypes.includes(command.type) || typeof command.enabled !== 'boolean')
          throw new Error('任务类型设置不正确');
        state.guildPreferences = { ...state.guildPreferences, [command.type]: command.enabled };
        await host.persist();
        host.diagnostics?.record({ event: 'guild.command', command: command.kind, ok: true });
        return;
      }
      const next = await prepareGuildCommand(
        this.source,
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
        host.switchingMode ||
        !host.writerReady ||
        !host.active ||
        host.engine.state !== state ||
        state.account !== storedAccount ||
        (command.kind === 'draw' && host.guildRewardAccount !== accountId) ||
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
