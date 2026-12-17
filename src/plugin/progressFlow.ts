import { createUuid } from '../features/progress/domain/uuid.js';
import { queryRows, taskRows } from '../adapters/siyuan/queryRows.js';
import { ProgressWriter } from '../features/progress/application/persistence.js';
import { editingApproach } from '../features/progress/domain/ActivityProgress.js';
import type { ActivityProgress } from '../features/progress/domain/ActivityProgress.js';
import {
  calendarDay,
  taskDone,
  type TodoProgress,
} from '../features/progress/domain/TodoProgress.js';
import type { BlockEdit, TaskRow } from '../features/progress/domain/types.js';
import type { SiYuanProgressRepository as ProgressStorage } from '../features/progress/adapters/SiYuanProgressRepository.js';
import { observeGuildTodos } from '../features/task/application/observeGuildTodos.js';
import { completedGuildTypes, type GuildType } from '../features/task/domain/GuildProgress.js';
import type { TaskObservation } from '../features/task/domain/objectives.js';
import {
  guildTaskKey,
  taskRunFor,
  type TaskRewardProgress,
} from '../features/task/adapters/TaskRewardQueue.js';
import type { FeedbackContext } from '../presentation/types.js';
import type { GamifyView } from '../presentation/GamifyView.js';
import type {
  DiagnosticErrorKind,
  DiagnosticOperation,
  Diagnostics,
  EditSkipReason,
  ScanStage,
} from './Diagnostics.js';
import { diagnosticErrorKind } from './errorReporting.js';
import type { GuildFlow } from './guildFlow.js';
import type { TaskRunFlow } from './taskRunFlow.js';
import type { ActivityLedgerFlow } from './activityLedgerFlow.js';

export interface ProgressHost {
  disposed: boolean;
  storageFailed: boolean;
  switchingMode: boolean;
  connecting: boolean;
  refreshing: boolean;
  testMode: boolean;
  active: boolean;
  scanning: boolean;
  localDirty: boolean;
  engine: TodoProgress;
  activity: ActivityProgress;
  lastScan: number;
  lastScanOutcome: 'idle' | 'ok' | 'failed';
  lastScanDurationMs: number | null;
  lastScanRows: number | null;
  lastScanErrorKind?: DiagnosticErrorKind;
  localTasks: Map<string, { done: boolean; at: number }>;
  observedClicks: Map<string, FeedbackContext & { at: number; feedbacked?: boolean }>;
  testRows: TaskRow[];
  scanTimer?: ReturnType<typeof setTimeout>;
  activitySaveTimer?: ReturnType<typeof setTimeout>;
  lastMaintenanceEffect: number;
  progressStorage?: ProgressStorage;
  progressWriter?: ProgressWriter;
  persistenceInFlight?: Promise<void>;
  message: string;
  diagnostics?: Diagnostics;
  view: GamifyView;
  storeKey: string;
  guildFlow: GuildFlow;
  taskRunFlow: TaskRunFlow;
  activityLedgerFlow: ActivityLedgerFlow;
  persist(): Promise<void>;
  scan(): Promise<void>;
  render(): void;
  report(error: unknown, operation?: DiagnosticOperation): void;
  flushRewards(): Promise<void>;
}

/** Todo scanning, local click reconciliation and durable progress writes. */
export class ProgressFlow {
  private guildCompletionSaved = false;
  private guildHistorySaved: TaskRewardProgress['guildHistory'];
  private guildCompletedTypesSaved: readonly GuildType[] = [];
  private lastEditSkipReason?: EditSkipReason;
  private editTracked = false;

  constructor(private readonly host: ProgressHost) {}

  get savedGuildCommissionCompleted(): boolean {
    return this.guildCompletionSaved;
  }

  get savedGuildHistory(): TaskRewardProgress['guildHistory'] {
    return this.guildHistorySaved;
  }

  get savedGuildCompletedTypes(): readonly GuildType[] {
    return this.guildCompletedTypesSaved;
  }

  acceptSavedProgress(state: TaskRewardProgress): void {
    this.guildHistorySaved = state.guildHistory;
    this.guildCompletedTypesSaved = completedGuildTypes(state);
    this.guildCompletionSaved = !!(
      this.guildCompletedTypesSaved.length || taskRunFor(state, guildTaskKey)?.completion
    );
  }

  async requestSiYuan(path: string, body: object) {
    return queryRows(path, body);
  }

  scheduleScan(delay: number): void {
    clearTimeout(this.host.scanTimer);
    this.host.scanTimer = setTimeout(() => this.host.scan(), delay);
  }

  async scan(): Promise<void> {
    const host = this.host;
    if (host.scanning || host.switchingMode || host.disposed || !host.active || host.storageFailed)
      return;
    const startedAt = Date.now();
    let stage: ScanStage = 'query';
    let rowsRead = 0;
    let pages = 0;
    host.scanning = true;
    try {
      // Keyset pagination avoids SiYuan's default SQL result cap.
      let last = '';
      const rows: TaskRow[] = [];
      for (;;) {
        pages++;
        const page = taskRows(
          await this.requestSiYuan('/api/query/sql', {
            stmt: `SELECT id, created, substr(markdown, 1, instr(markdown || char(10), char(10))-1) AS markdown FROM blocks WHERE type = 'i' AND subtype = 't' AND id > '${last}' ORDER BY id LIMIT 1000`,
          }),
        );
        if (!Array.isArray(page)) throw new Error('TODO 查询结果不正确');
        rows.push(...page);
        rowsRead += page.length;
        if (!page.length) break;
        last = page.at(-1)!.id;
        if (!/^\d{14}-[a-z0-9]{7}$/.test(last)) throw new Error('TODO 标识不正确');
      }
      if (host.disposed) return;
      stage = 'guild.sample';
      const pageSamples = await host.taskRunFlow.samplePageStats();
      if (host.disposed || host.storageFailed || !host.active) return;
      stage = 'observe';
      if (host.testMode) rows.push(...(host.testRows || []));
      // The editor is current; SQL indexing may still contain the previous toggle.
      const localChanges = new Map(host.localTasks);
      const byId = new Map(rows.map((row) => [row.id, row]));
      for (const [id, local] of host.localTasks || []) {
        const row = byId.get(id);
        if (row && taskDone(row.markdown) === local.done) {
          host.localTasks.delete(id);
          continue;
        }
        if (Date.now() - local.at > 30000) {
          host.localTasks.delete(id);
          continue;
        }
        if (row) row.markdown = local.done ? '* [X]' : '* [ ]';
        else rows.push({ id, markdown: local.done ? '* [X]' : '* [ ]' });
      }
      for (const block of document.querySelectorAll<HTMLElement>(
        '.protyle-wysiwyg [data-type="NodeListItem"][data-subtype="t"][data-task]',
      )) {
        const row = byId.get(block.dataset.nodeId || '');
        if (row)
          row.markdown =
            String(block.getAttribute('data-task')).toUpperCase() === 'X' ? '* [X]' : '* [ ]';
      }
      const previousAt = host.lastScan;
      const previous = host.engine.previous;
      host.lastScan = Date.now();
      const before = JSON.stringify(host.engine.state);
      if (host.testMode)
        host.engine.state.snapshot = { day: calendarDay(), backlog: 300, target: 3 };
      const state = host.engine.state as TaskRewardProgress;
      const rewardOffset = state.rewards.length;
      const result = host.engine.observe(rows, host.lastScan);
      if (result.confirmed.length) {
        host.activity.recordTodos(result.confirmed.length, host.lastScan);
        host.activityLedgerFlow.noteLocalActivity();
      }
      const currentRun = taskRunFor(state, guildTaskKey);
      let invalidCreated = 0;
      let tooNew = 0;
      const observedRun =
        currentRun?.objective.kind === 'complete-todos' && currentRun.objective.by === 'workspace'
          ? observeGuildTodos(currentRun, {
              todos: rows.map((row) => ({
                id: row.id,
                done: taskDone(row.markdown),
                created: row.created,
              })),
              local: localChanges,
              previous,
              previousAt,
              at: host.lastScan,
              confirmationMs: host.engine.confirmationMs,
              onRejected: (reason) => {
                if (reason === 'invalid-created') invalidCreated++;
                else tooNew++;
              },
            })
          : undefined;
      const observations: TaskObservation[] = result.confirmed
        .filter(({ since }) => since >= (currentRun?.startedAt ?? Infinity))
        .map(({ id }) => ({
          kind: 'todo-change',
          at: host.lastScan,
          blockId: id,
          before: 'open',
          after: 'done',
        }));
      if (pageSamples.length)
        observations.push({
          kind: 'page-stats',
          at: host.lastScan,
          stats: new Map(pageSamples.map(({ pageId, stats }) => [pageId, stats])),
        });
      if (
        observedRun?.objective.kind === 'complete-todos' &&
        (observedRun !== currentRun ||
          localChanges.size ||
          result.confirmed.length ||
          invalidCreated ||
          tooNew)
      ) {
        host.diagnostics?.record({
          event: 'todo.scan',
          outcome: 'ok',
          durationMs: Date.now() - startedAt,
          pages,
          rows: rows.length,
          localChanges: localChanges.size,
          ordinaryConfirmed: result.confirmed.length,
          invalidCreated,
          tooNew,
          guildPending: observedRun.pendingTodos?.length ?? 0,
          guildMatched: observedRun.objective.matchedIds.length,
          guildRequired: observedRun.objective.count,
          guildCutoff: observedRun.objective.createdBefore,
        });
      }
      const replacements = new Map<string, NonNullable<TaskRewardProgress['taskRun']>>();
      if (observedRun && currentRun) replacements.set(guildTaskKey, observedRun);
      host.taskRunFlow.recordEvidence(observations, rewardOffset, replacements);
      stage = 'persist';
      if (before !== JSON.stringify(host.engine.state) || host.localDirty) await host.persist();
      host.localDirty = false;
      for (const id of result.completed) {
        const context = host.observedClicks.get(id);
        if (!context?.feedbacked)
          host.view.completeTodo(
            context && Date.now() - context.at < 15000 ? context : { blockId: id },
          );
        host.observedClicks.delete(id);
      }
      for (const [id, context] of host.observedClicks)
        if (Date.now() - context.at > 15000) host.observedClicks.delete(id);
      stage = 'render';
      host.render();
      stage = 'flush';
      if (!host.connecting && !host.refreshing) await host.flushRewards();
      host.lastScanOutcome = 'ok';
      host.lastScanDurationMs = Date.now() - startedAt;
      host.lastScanRows = rows.length;
      host.lastScanErrorKind = undefined;
    } catch (error) {
      const kind = diagnosticErrorKind(error);
      host.lastScanOutcome = 'failed';
      host.lastScanDurationMs = Date.now() - startedAt;
      host.lastScanRows = rowsRead;
      host.lastScanErrorKind = kind;
      host.diagnostics?.record({
        event: 'todo.scanFailed',
        stage,
        kind,
        durationMs: Date.now() - startedAt,
        rows: rowsRead,
      });
      host.report(error, 'todo.scan');
    } finally {
      host.scanning = false;
    }
  }

  async persist(): Promise<void> {
    const host = this.host;
    if (host.testMode) {
      localStorage.setItem(host.storeKey + ':testProgress', JSON.stringify(host.engine.state));
      this.acceptSavedProgress(host.engine.state);
      return;
    }
    host.progressWriter ||= new ProgressWriter({
      write: async (snapshot) => {
        if (!host.progressStorage) throw new Error('进度尚未初始化');
        await host.progressStorage.write(snapshot);
        this.acceptSavedProgress(snapshot);
      },
    });
    if (host.storageFailed) host.progressWriter.stop();
    try {
      await host.progressWriter.save(host.engine.state);
    } catch (error) {
      if (!host.storageFailed)
        host.diagnostics?.record({ event: 'progress.blocked', reason: 'persist-failed' });
      host.storageFailed = true;
      throw error;
    }
  }

  async verifyExternalProgressChange(): Promise<void> {
    const host = this.host;
    if (host.disposed || host.storageFailed || !host.progressStorage) return;
    const pending = host.persistenceInFlight;
    if (pending) await pending.catch(() => {});
    if (host.disposed || host.storageFailed || !host.progressStorage) return;
    let changed: boolean;
    try {
      changed = await host.progressStorage.hasExternalProgressChange();
    } catch (error) {
      if (!host.disposed)
        host.diagnostics?.record({
          event: 'plugin.error',
          source: 'plugin',
          kind: diagnosticErrorKind(error),
          operation: 'progress.verify',
        });
      return;
    }
    if (!changed || host.disposed || host.storageFailed) return;
    host.storageFailed = true;
    host.message =
      '收到其他设备或窗口更新的进度，自动奖励已暂停。请关闭其他打开此工作空间的思源窗口，再重新打开当前工作空间。';
    host.progressWriter?.stop(new Error(host.message));
    host.diagnostics?.record({ event: 'progress.blocked', reason: 'external-change' });
    host.render();
  }

  recordEdits(edits: BlockEdit[], now: number): void {
    const host = this.host;
    const skipReason: EditSkipReason | undefined = host.disposed
      ? 'disposed'
      : host.storageFailed
        ? 'storage-failed'
        : !host.active
          ? 'inactive'
          : undefined;
    if (skipReason) {
      if (this.lastEditSkipReason !== skipReason) {
        this.lastEditSkipReason = skipReason;
        host.diagnostics?.record({ event: 'edit.skipped', reason: skipReason });
      }
      return;
    }
    this.lastEditSkipReason = undefined;
    if (!this.editTracked) {
      this.editTracked = true;
      host.diagnostics?.record({ event: 'edit.tracked' });
    }
    for (const edit of edits) {
      const rewardOffset = host.engine.state.rewards.length;
      const result = host.activity.record(edit, now);
      const hasActiveRun = host.taskRunFlow
        .active()
        .some(([, run]) => !run.completion && now >= run.startedAt);
      const observations: TaskObservation[] = hasActiveRun
        ? [
            {
              kind: 'text-edit',
              at: now,
              id: createUuid(),
              blockId: edit.id,
              inserted: edit.inserted ?? 0,
              deleted: edit.deleted ?? 0,
            },
          ]
        : [];
      host.taskRunFlow.recordEvidence(observations, rewardOffset);
      if (result.maintenance > 0 && now - (host.lastMaintenanceEffect || 0) > 1500) {
        host.lastMaintenanceEffect = now;
        host.view.maintainBlock({ blockId: edit.id, weight: result.weight });
      }
    }
    if (edits.some((edit) => (edit.inserted || 0) + (edit.deleted || 0) > 0)) {
      host.view.editingFeedback({
        blockId: edits.at(-1)!.id,
        progress: editingApproach(host.engine.state, now),
      });
    }
    host.view.unlockSound();
    if (edits.some((edit) => (edit.inserted || 0) + (edit.deleted || 0) > 0))
      host.activityLedgerFlow.noteLocalActivity();
    if (!host.activitySaveTimer) {
      host.activitySaveTimer = setTimeout(async () => {
        host.activitySaveTimer = undefined;
        try {
          await host.persist();
          await host.flushRewards();
          host.render();
        } catch (error) {
          host.report(error, 'progress.persist');
        }
      }, 10_000);
    }
  }
}
