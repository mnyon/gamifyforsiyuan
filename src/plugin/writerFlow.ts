import type { BlockEdit } from '../features/progress/domain/types.js';
import type { FeedbackContext } from '../presentation/types.js';
import type { Credentials } from '../features/connection/domain/credentials.js';
import type { GamifyView } from '../presentation/GamifyView.js';
import {
  activeTaskRuns,
  type TaskRewardProgress,
} from '../features/task/adapters/TaskRewardQueue.js';
import { RewardAuditLog } from '../features/progress/adapters/RewardAuditLog.js';
import { SiYuanProgressRepository as ProgressStorage } from '../features/progress/adapters/SiYuanProgressRepository.js';
import type { ActivityLedgerFlow } from './activityLedgerFlow.js';
import type { DiagnosticErrorKind, Diagnostics } from './Diagnostics.js';
import type { DiagnosticFlow } from './diagnosticFlow.js';
import type { TodoProgress } from '../features/progress/domain/TodoProgress.js';
import { ActivityProgress } from '../features/progress/domain/ActivityProgress.js';
import { EditTracker } from '../features/progress/presentation/EditTracker.js';
import { updatedRows } from '../adapters/siyuan/queryRows.js';
import { retireStoryTaskRuns } from '../features/task/application/retireStoryTaskRuns.js';
import { errorMessage } from '../presentation/elements.js';
import { diagnosticErrorKind } from './errorReporting.js';
import { progressPreview } from '../features/progress/domain/TodoProgress.js';

export interface WriterFlowHost {
  name: string;
  testMode: boolean;
  disposed: boolean;
  switchingMode: boolean;
  storageFailed: boolean;
  localDirty: boolean;
  credentials: Credentials;
  view: GamifyView;
  audit?: RewardAuditLog;
  progressStorage?: ProgressStorage;
  engine: TodoProgress;
  activity: ActivityProgress;
  activityLedgerFlow: ActivityLedgerFlow;
  editing?: EditTracker;
  observedClicks: Map<string, FeedbackContext & { at: number; feedbacked?: boolean }>;
  localTasks: Map<string, { done: boolean; at: number }>;
  click?: (event: MouseEvent) => void;
  taskObserver?: MutationObserver;
  ws?: (event: CustomEvent<{ cmd?: string }>) => void;
  timer?: ReturnType<typeof setInterval>;
  diagnostics?: Diagnostics;
  diagnosticFlow: DiagnosticFlow;
  lastScanOutcome: 'idle' | 'ok' | 'failed';
  lastScanErrorKind?: DiagnosticErrorKind;
  lastScan: number;
  eventBus: {
    on(name: 'ws-main', listener: (event: CustomEvent<{ cmd?: string }>) => void): void;
  };
  readTestState(): unknown;
  makeEngine(state: unknown): TodoProgress;
  persist(): Promise<void>;
  requestSiYuan(path: string, body: object): Promise<unknown>;
  recordEdits(edits: BlockEdit[], now: number): void;
  scheduleScan(delay: number): void;
  scan(): Promise<void>;
  startQueueTimer(): void;
  restoreSharedConnection(): Promise<boolean>;
  connect(value: Credentials): Promise<void>;
  report(error: unknown, operation?: import('./Diagnostics.js').DiagnosticOperation): void;
  render(): void;
}

/** Initialization and editor observation setup for the single active writer. */
export class WriterFlow {
  constructor(private readonly host: WriterFlowHost) {}

  async initialize(): Promise<void> {
    const host = this.host;
    const trace = host.diagnosticFlow.writerStarted();
    try {
      host.progressStorage = new ProgressStorage(host.name);
      host.audit = new RewardAuditLog(host.name, undefined, (error, operation) =>
        host.diagnostics?.record({
          event: 'background.failure',
          operation: operation === 'load' ? 'audit.load' : 'audit.write',
          kind: diagnosticErrorKind(error),
          optional: true,
        }),
      );
      if (!host.testMode) {
        await host.audit.load();
        trace.complete('ok');
        trace.advance('appearance');
        try {
          await host.view.restoreCoinSkin();
          trace.complete('ok');
        } catch (error) {
          trace.complete('failed', diagnosticErrorKind(error), true);
          console.warn('[gamify] 无法读取共享金币外观，已使用本机设置');
        }
        trace.advance('connection');
        try {
          await host.restoreSharedConnection();
          trace.complete('ok');
        } catch (error) {
          trace.complete('failed', diagnosticErrorKind(error), true);
          host.audit?.record({
            at: Date.now(),
            kind: 'connection',
            action: 'shared-credentials-failed',
            message: errorMessage(error),
          });
        }
      } else {
        trace.complete('ok');
        trace.advance('appearance');
        trace.complete('ok');
        trace.advance('connection');
        trace.complete('ok');
      }
      trace.advance('progress');
      const state = host.testMode ? host.readTestState() : await host.progressStorage.read();
      trace.complete('ok');
      if (host.disposed) return;
      const migrated = state
        ? retireStoryTaskRuns(state as { taskRuns?: Record<string, unknown> })
        : { state, changed: false };
      host.engine = host.makeEngine(migrated.state);
      if (migrated.changed) {
        try {
          await host.persist();
        } catch (error) {
          host.report(error, 'progress.persist');
        }
      }
      host.activity = new ActivityProgress(host.engine.state);
      host.activity.day();
      trace.advance('activity');
      await host.activityLedgerFlow.initialize();
      trace.complete('ok');
      trace.advance('editor');
      host.editing = new EditTracker({
        lookup: (ids) =>
          host
            .requestSiYuan('/api/query/sql', {
              stmt: `SELECT id, updated FROM blocks WHERE id IN (${ids.map((id) => `'${id}'`).join(',')}) LIMIT 200`,
            })
            .then(updatedRows),
        onEdit: (edits, now) => host.recordEdits(edits, now),
        onError: (error) => host.report(error, 'editor.prefetch'),
      });
      host.editing.start();
      host.observedClicks = new Map();
      host.localTasks = new Map();
      host.click = (event) => {
        if (!event.isTrusted) return;
        const action = (
          event.target instanceof Element ? event.target : null
        )?.closest<HTMLElement>('.protyle-action--task');
        const block = action?.closest<HTMLElement>('[data-node-id][data-subtype="t"]');
        if (!block?.dataset.nodeId) return;
        const context = {
          point: { x: event.clientX, y: event.clientY },
          at: Date.now(),
          element: block,
          blockId: block.dataset.nodeId,
        };
        host.observedClicks.set(block.dataset.nodeId, context);
        host.view.unlockSound();
        host.scheduleScan(180);
      };
      document.addEventListener('click', host.click, true);
      host.taskObserver = new MutationObserver((records) => {
        if (host.disposed || host.storageFailed || host.switchingMode) return;
        const changes = new Map<string, { block: HTMLElement; before: boolean }>();
        for (const record of records) {
          const block = record.target;
          if (!(block instanceof HTMLElement)) continue;
          if (!block.matches?.('.protyle-wysiwyg [data-type="NodeListItem"][data-subtype="t"]'))
            continue;
          const id = block.dataset.nodeId;
          if (!id) continue;
          if (!changes.has(id))
            changes.set(id, {
              block,
              before: String(record.oldValue || ' ').toUpperCase() === 'X',
            });
        }
        for (const [id, { block, before }] of changes) {
          const done = String(block.getAttribute('data-task') || ' ').toUpperCase() === 'X';
          if (done === before) continue;
          host.localTasks.set(id, { done, at: Date.now() });
          const added = host.engine.localChange(id, done);
          host.localDirty = true;
          if (added)
            host.view.completeTodo({
              blockId: id,
              element: block,
              ...progressPreview(host.engine.state),
            });
          else if (!done) host.view.cancelTodo(id);
        }
        if (changes.size) {
          host.render();
          host.scheduleScan(80);
        }
      });
      host.taskObserver.observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ['data-task'],
        attributeOldValue: true,
      });
      host.ws = (event) => {
        if (event.detail?.cmd === 'transactions') host.scheduleScan(250);
      };
      host.eventBus.on('ws-main', host.ws);
      host.diagnostics?.record({ event: 'editor.ready' });
      trace.complete('ok');
      trace.advance('scan');
      await host.scan();
      trace.complete(
        host.lastScanOutcome === 'failed' ? 'failed' : 'ok',
        host.lastScanOutcome === 'failed' ? host.lastScanErrorKind : undefined,
      );
      host.timer = setInterval(() => {
        const elapsed = Date.now() - (host.lastScan || 0);
        const runs = activeTaskRuns(host.engine.state as TaskRewardProgress);
        const watchingPage = runs.some(
          ([, run]) =>
            !run.completion &&
            (run.objective.kind === 'page-text-delta' || run.objective.kind === 'page-block-delta'),
        );
        const watchingTodos = runs.some(([, run]) => run.pendingTodos?.length);
        host.editing?.prefetch();
        if (
          ((Object.keys(host.engine.state.pending).length || watchingTodos || watchingPage) &&
            elapsed >= (host.testMode ? 1000 : 5000)) ||
          elapsed > 60000
        )
          host.scan();
      }, 1000);
      host.startQueueTimer();
      trace.ready();
      host.render();
      if (!host.testMode && !host.disposed && host.credentials.userId && host.credentials.token)
        void host.connect(host.credentials).catch((error) => {
          if (!host.disposed) host.report(error, 'connection.connect');
        });
    } catch (error) {
      trace.fail(error);
      throw error;
    }
  }
}
