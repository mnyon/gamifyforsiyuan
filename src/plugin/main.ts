/**
 * SiYuan plugin composition root.
 *
 * Owns host lifecycle, the single progress writer, connection/reward
 * orchestration, guild commands and view wiring. Business rules live in
 * `src/features/<feature>/domain` or `application`; this file only coordinates
 * them.
 */
import type { Credentials } from '../features/connection/domain/credentials.js';
import type {
  ActionStatus,
  CompanionUser,
  CompanionContent,
} from '../features/companion/domain/types.js';
import type {
  AdventurePage,
  AdventureSnapshot,
} from '../features/companion/presentation/AdventureView.js';
import type { BlockEdit, TaskRow } from '../features/progress/domain/types.js';
import type { ActivityLedgerSnapshot } from '../features/progress/domain/ActivityLedger.js';
import type { FeedbackContext, ViewOptions } from '../presentation/types.js';
import { required, errorMessage } from '../presentation/elements.js';
import { updatedRows } from '../adapters/siyuan/queryRows.js';
import { Plugin, toggleRightDock } from 'siyuan';
import * as siyuanApi from 'siyuan';
import { ProgressWriter } from '../features/progress/application/persistence.js';
import { LocalCredentialsRepository } from '../features/connection/adapters/LocalCredentialsRepository.js';
import { GamifyView } from '../presentation/GamifyView.js';
import { PLUGIN_CSS } from './styles.js';
import { isMobileFrontend, supportsWebLocks, applyMobileTaskQuirk } from './platform.js';
import { HABITICA_ICON } from '../presentation/icon.js';
import { CoinSkinPreferences } from '../presentation/coin-skins/CoinSkinPreferences.js';
import {
  TodoProgress,
  taskDone,
  progressPreview,
} from '../features/progress/domain/TodoProgress.js';
import { ActivityProgress } from '../features/progress/domain/ActivityProgress.js';
import { EditTracker } from '../features/progress/presentation/EditTracker.js';
import type { TaskRewardProgress } from '../features/task/adapters/TaskRewardQueue.js';
import { HabiticaClient } from '../adapters/habitica/HabiticaClient.js';
import { RewardAuditLog } from '../features/progress/adapters/RewardAuditLog.js';
import { Diagnostics } from './Diagnostics.js';
import { downloadDiagnostics } from './diagnosticsExport.js';
import { reportPluginError } from './errorReporting.js';
import { SiYuanProgressRepository as ProgressStorage } from '../features/progress/adapters/SiYuanProgressRepository.js';
import { SiYuanMapCacheStore } from '../features/world/adapters/siyuan/SiYuanMapCacheStore.js';
import { SiYuanWorldSeedStore } from '../features/world/adapters/siyuan/SiYuanWorldSeedStore.js';
import { SiYuanWorldLayoutStore } from '../features/world/adapters/siyuan/SiYuanWorldLayoutStore.js';
import { AdventureFlow } from './adventureFlow.js';
import { ConnectionFlow } from './connectionFlow.js';
import { GuildFlow } from './guildFlow.js';
import { ProgressFlow } from './progressFlow.js';
import { RewardFlow } from './rewardFlow.js';
import { ActivityLedgerFlow } from './activityLedgerFlow.js';
import { createEngine, readTestState as readPersistedTestState } from './testFlow.js';
import { ViewFlow } from './viewFlow.js';

export default class GamifyForSiYuan extends Plugin {
  disposed = false;
  storeKey = '';
  localCredentials?: LocalCredentialsRepository;
  credentials: Credentials = {};
  testMode = false;
  isMobile = false;
  view!: GamifyView;
  reconcileButton?: HTMLButtonElement;
  mobileTaskStyle?: HTMLStyleElement;
  message = '';
  status = 'offline';
  active = false;
  storageFailed = false;
  switchingMode = false;
  connecting = false;
  adventureBusy = false;
  guildBusy = false;
  sending = false;
  resolving = false;
  refreshing = false;
  scanning = false;
  localDirty = false;
  adventureUncertain: ActionStatus = '';
  engine!: TodoProgress;
  activity!: ActivityProgress;
  activityLedger?: ActivityLedgerSnapshot;
  progressStorage?: ProgressStorage;
  progressWriter?: ProgressWriter;
  audit?: RewardAuditLog;
  diagnostics?: Diagnostics;
  editing?: EditTracker;
  client: HabiticaClient | null = null;
  user: CompanionUser | null = null;
  content: CompanionContent | null = null;
  shops: AdventureSnapshot['shops'] = null;
  private readonly adventureFlow = new AdventureFlow(this);
  private readonly connectionFlow = new ConnectionFlow(this);
  readonly guildFlow = new GuildFlow(this);
  private readonly progressFlow = new ProgressFlow(this);
  private readonly rewardFlow = new RewardFlow(this);
  readonly activityLedgerFlow = new ActivityLedgerFlow(this);
  private readonly viewFlow = new ViewFlow(this);
  habit?: Awaited<ReturnType<HabiticaClient['ensureHabit']>>;
  lockAbort?: AbortController;
  releaseLock?: () => void;
  taskObserver?: MutationObserver;
  observedClicks = new Map<string, FeedbackContext & { at: number; feedbacked?: boolean }>();
  localTasks = new Map<string, { done: boolean; at: number }>();
  click?: (event: MouseEvent) => void;
  dockClick?: (event: MouseEvent) => void;
  ws?: (event: CustomEvent<{ cmd?: string }>) => void;
  timer?: ReturnType<typeof setInterval>;
  queueRetryAt = 0;
  queueAttempts = 0;
  autoRetryBlocked = false;
  lastReconcileMessage = '';
  scanTimer?: ReturnType<typeof setTimeout>;
  activitySaveTimer?: ReturnType<typeof setTimeout>;
  lastScan = 0;
  lastMaintenanceEffect = 0;
  retryAfter = 0;
  testRows: TaskRow[] = [];
  createView(options: ViewOptions): GamifyView {
    return new GamifyView(options);
  }
  openNote(pageId: string): boolean {
    const globalOpen = (globalThis as { openTabById?: (id: string) => void }).openTabById;
    if (typeof globalOpen === 'function') {
      globalOpen(pageId);
      return true;
    }
    if (typeof siyuanApi.openTabById === 'function') {
      siyuanApi.openTabById(pageId);
      return true;
    }
    return false;
  }
  // --- Host lifecycle and initialization ---------------------------------

  async onload() {
    this.disposed = false;
    if (
      globalThis.siyuan?.config?.readonly ||
      globalThis.siyuan?.isPublish ||
      document.body.classList.contains('body--settings')
    )
      return;
    this.storeKey = `gamify-for-siyuan:${globalThis.siyuan?.config?.system?.workspaceDir || location.origin}`;
    this.localCredentials = new LocalCredentialsRepository(this.storeKey);
    this.credentials = this.localCredentials.read();
    this.testMode = TEST_BUILD;
    this.isMobile = isMobileFrontend();
    const platform = this.isMobile ? 'mobile' : 'desktop';
    if (!this.testMode)
      this.diagnostics = new Diagnostics(
        localStorage,
        this.storeKey + ':diagnostics:' + platform,
        platform,
      );
    this.view = this.createView({
      css: PLUGIN_CSS,
      onConnect: (value) => this.connect(value),
      onSound: (value) => {
        this.credentials.sound = value;
        this.saveCredentials();
        this.view.soundEnabled = value;
      },
      onAdventureLoad: (page) => this.loadAdventure(page),
      onAdventureAction: (kind, key) => this.adventureAction(kind, key),
      onOpenNote: (pageId) => this.openNote(pageId),
      mapCache: new SiYuanMapCacheStore(this.name),
      worldSeed: new SiYuanWorldSeedStore(this.name),
      worldLayout: new SiYuanWorldLayoutStore(this.name),
      coinSkinPreferences: new CoinSkinPreferences(this.name, this.storeKey),
      onGuildCommand: (command) => this.guildFlow.guildCommand(command),
      onExportDiagnostics: this.diagnostics ? () => this.exportDiagnostics() : undefined,
    });
    this.view.credentials(this.credentials);
    const reconcile = document.createElement('button');
    reconcile.className = 'action-reconcile';
    reconcile.textContent = '已在 Habitica 核对，解除操作暂停';
    reconcile.hidden = true;
    reconcile.onclick = () => this.reconcileAdventure();
    required(this.view.root, '.dashboard').append(reconcile);
    this.reconcileButton = reconcile;
    this.view.host.classList.toggle('mobile', this.isMobile);
    if (this.isMobile) this.mobileTaskStyle = applyMobileTaskQuirk();
    this.message = '';
    this.status = 'offline';
    this.addIcons(
      HABITICA_ICON.replace('<svg ', '<symbol id="iconGamifyHabitica" ').replace(
        '</svg>',
        '</symbol>',
      ),
    );
    if (!this.isMobile) {
      this.dockClick = (event) => {
        const entry = (event.target instanceof Element ? event.target : null)?.closest<HTMLElement>(
          '.dock__item',
        );
        if (entry?.getAttribute('data-type') !== this.name + 'companion' || event.button > 0)
          return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (this.view.card.hidden) this.open(entry);
        else this.view.close();
      };
      document.addEventListener('click', this.dockClick, true);
      const plugin = this;
      this.addDock({
        type: 'companion',
        config: {
          position: 'RightBottom',
          size: { width: 0, height: 0 },
          icon: 'iconGamifyHabitica',
          title: 'Gamify for SiYuan',
          show: false,
        },
        data: {},
        init() {
          queueMicrotask(() => {
            if (!plugin.disposed) toggleRightDock(false);
          });
        },
      });
    } else {
      this.addTopBar({
        icon: 'iconGamifyHabitica',
        title: 'Gamify for SiYuan',
        position: 'right',
        callback: () => this.open(),
      });
    }
    this.setting = {
      open: () => {
        this.open();
        this.view.settings(true);
      },
    };
    // One writer per local workspace/browser profile. Other windows only display.
    this.lockAbort = new AbortController();
    if (supportsWebLocks()) {
      navigator.locks
        .request(this.storeKey + ':writer', { signal: this.lockAbort.signal }, async () => {
          if (this.disposed) return;
          this.active = true;
          try {
            await this.initializeWriter();
            await new Promise<void>((resolve) => {
              this.releaseLock = resolve;
              if (this.disposed) resolve();
            });
          } catch (error) {
            this.message = errorMessage(error);
            this.status = 'waiting';
            this.render();
          }
        })
        .catch((error) => {
          if (!(error instanceof Error && error.name === 'AbortError')) this.report(error);
        });
    } else {
      // Mobile SiYuan normally has one active app window and some WebViews do not
      // expose Web Locks. Keep the mobile plugin usable while retaining the lock
      // protection whenever the runtime provides it.
      this.active = true;
      this.initializeWriter().catch((error) => {
        this.message = errorMessage(error);
        this.status = 'waiting';
        this.render();
      });
    }
    this.engine = this.engine || new TodoProgress();
    this.render();
  }

  async initializeWriter() {
    this.progressStorage = new ProgressStorage(this.name);
    this.audit = new RewardAuditLog(this.name);
    this.diagnostics?.record({ event: 'writer.started' });
    if (!this.testMode) {
      await this.audit.load();
      try {
        await this.view.restoreCoinSkin();
      } catch {
        console.warn('[gamify] 无法读取共享金币外观，已使用本机设置');
      }
      try {
        await this.restoreSharedConnection();
      } catch (error) {
        this.audit?.record({
          at: Date.now(),
          kind: 'connection',
          action: 'shared-credentials-failed',
          message: errorMessage(error),
        });
      }
    }
    const state = this.testMode ? this.readTestState() : await this.progressStorage.read();
    if (this.disposed) return;
    this.engine = this.makeEngine(state);
    this.activity = new ActivityProgress(this.engine.state);
    this.activity.day();
    await this.activityLedgerFlow.initialize();
    this.editing = new EditTracker({
      lookup: (ids) =>
        this.requestSiYuan('/api/query/sql', {
          stmt: `SELECT id, updated FROM blocks WHERE id IN (${ids.map((id) => `'${id}'`).join(',')}) LIMIT 200`,
        }).then(updatedRows),
      onEdit: (edits, now) => this.recordEdits(edits, now),
      onError: (error) => this.report(error),
    });
    this.editing.start();
    this.observedClicks = new Map();
    this.localTasks = new Map();
    this.click = (event) => {
      if (!event.isTrusted) return;
      const action = (event.target instanceof Element ? event.target : null)?.closest<HTMLElement>(
        '.protyle-action--task',
      );
      const block = action?.closest<HTMLElement>('[data-node-id][data-subtype="t"]');
      if (!block?.dataset.nodeId) return;
      const context = {
        point: { x: event.clientX, y: event.clientY },
        at: Date.now(),
        element: block,
        blockId: block.dataset.nodeId,
      };
      this.observedClicks.set(block.dataset.nodeId, context);
      this.view.unlockSound();
      this.scheduleScan(180);
    };
    document.addEventListener('click', this.click, true);
    this.taskObserver = new MutationObserver((records) => {
      if (this.disposed || this.storageFailed || this.switchingMode) return;
      const changes = new Map<string, { block: HTMLElement; before: boolean }>();
      for (const record of records) {
        const block = record.target;
        if (!(block instanceof HTMLElement)) continue;
        if (!block.matches?.('.protyle-wysiwyg [data-type="NodeListItem"][data-subtype="t"]'))
          continue;
        const id = block.dataset.nodeId;
        if (!id) continue;
        if (!changes.has(id))
          changes.set(id, { block, before: String(record.oldValue || ' ').toUpperCase() === 'X' });
      }
      for (const [id, { block, before }] of changes) {
        const done = String(block.getAttribute('data-task') || ' ').toUpperCase() === 'X';
        if (done === before) continue;
        this.localTasks.set(id, { done, at: Date.now() });
        const added = this.engine.localChange(id, done);
        this.localDirty = true;
        if (added)
          this.view.completeTodo({
            blockId: id,
            element: block,
            ...progressPreview(this.engine.state),
          });
        else if (!done) this.view.cancelTodo(id);
      }
      if (changes.size) {
        this.render();
        this.scheduleScan(80);
      }
    });
    this.taskObserver.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-task'],
      attributeOldValue: true,
    });
    this.ws = (event) => {
      if (event.detail?.cmd === 'transactions') this.scheduleScan(250);
    };
    this.eventBus.on('ws-main', this.ws);
    await this.scan();
    this.timer = setInterval(() => {
      const elapsed = Date.now() - (this.lastScan || 0);
      this.editing?.prefetch();
      if (
        ((Object.keys(this.engine.state.pending).length ||
          (this.engine.state as TaskRewardProgress).taskRun?.pendingTodos?.length) &&
          elapsed >= (this.testMode ? 1000 : 5000)) ||
        elapsed > 60000
      )
        this.scan();
    }, 1000);
    this.startQueueTimer();
    if (!this.testMode && this.credentials.userId && this.credentials.token)
      await this.connect(this.credentials).catch((error) => this.report(error));
  }

  // --- Progress observation and persistence ------------------------------

  async requestSiYuan(path: string, body: object) {
    return this.progressFlow.requestSiYuan(path, body);
  }

  scheduleScan(delay: number) {
    this.progressFlow.scheduleScan(delay);
  }

  async scan() {
    return this.progressFlow.scan();
  }

  async persist() {
    return this.progressFlow.persist();
  }
  credentialsRepository() {
    return (this.localCredentials ||= new LocalCredentialsRepository(this.storeKey));
  }
  saveCredentials() {
    this.credentialsRepository().write(this.credentials);
  }
  recordEdits(edits: BlockEdit[], now: number) {
    this.progressFlow.recordEdits(edits, now);
  }
  // --- Adventurers Guild --------------------------------------------------
  // --- Connection and Habitica session -----------------------------------

  async restoreSharedConnection() {
    return this.connectionFlow.restoreSharedConnection();
  }

  async saveConnection(value: Credentials) {
    return this.connectionFlow.saveConnection(value);
  }

  updateCredentials(value: Credentials) {
    this.credentials = value;
    this.view.credentials(value);
  }

  async connect(value: Credentials) {
    return this.connectionFlow.connect(value);
  }
  // --- Reward queue and reconciliation -----------------------------------

  async flushRewards() {
    return this.rewardFlow.flushRewards();
  }

  async resolveRewards(retry = false) {
    return this.rewardFlow.resolveRewards(retry);
  }

  startQueueTimer() {
    this.rewardFlow.startQueueTimer();
  }

  async drainQueue() {
    return this.rewardFlow.drainQueue();
  }

  async refresh() {
    return this.viewFlow.refresh();
  }

  // --- Main view navigation ----------------------------------------------

  open(entry?: HTMLElement) {
    this.viewFlow.open(entry);
  }

  render() {
    this.viewFlow.render();
  }

  // --- Adventure panels ---------------------------------------------------

  async loadAdventure(page: AdventurePage = 'home') {
    return this.adventureFlow.loadAdventure(page);
  }

  /** Prefetch the catalog after connecting so the skill list is ready when opened. */
  warmAdventure() {
    this.adventureFlow.warmAdventure();
  }

  async adventureAction(
    kind: 'buy' | 'cast' | 'equip',
    key: string,
  ): Promise<Awaited<ReturnType<AdventureFlow['adventureAction']>>> {
    return this.adventureFlow.adventureAction(kind, key);
  }

  async reconcileAdventure() {
    return this.adventureFlow.reconcileAdventure();
  }

  // --- Diagnostics and test hooks ----------------------------------------

  private exportDiagnostics() {
    if (!this.diagnostics) return;
    downloadDiagnostics(this.diagnostics, this.isMobile);
  }

  report(error: unknown) {
    reportPluginError(this, error);
  }
  readTestState() {
    return readPersistedTestState(this.storeKey);
  }
  makeEngine(state: unknown) {
    const made = createEngine(state, this.testMode);
    this.testRows = made.testRows;
    return made.engine;
  }
  onDataChanged() {
    this.storageFailed = true;
    this.message = '收到其他设备更新的进度，自动奖励已暂停；请只保留一台主设备，并重新启用插件。';
    this.progressWriter?.stop(new Error(this.message));
    this.render();
  }
  onunload() {
    if (this.activitySaveTimer && !this.storageFailed) this.persist().catch(() => {});
    clearTimeout(this.activitySaveTimer);
    this.editing?.stop();
    this.activityLedgerFlow.stop();
    this.disposed = true;
    clearInterval(this.timer);
    this.rewardFlow.stopQueueTimer();
    clearTimeout(this.scanTimer);
    void this.audit?.flush();
    this.taskObserver?.disconnect();
    if (this.click) document.removeEventListener('click', this.click, true);
    if (this.dockClick) document.removeEventListener('click', this.dockClick, true);
    if (this.ws) this.eventBus.off('ws-main', this.ws);
    this.view?.destroy();
    this.lockAbort?.abort();
    this.releaseLock?.();
    this.mobileTaskStyle?.remove();
  }
}
