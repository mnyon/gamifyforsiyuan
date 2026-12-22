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
import { required } from '../presentation/elements.js';
import { Plugin, toggleRightDock } from 'siyuan';
import { ProgressWriter } from '../features/progress/application/persistence.js';
import { LocalCredentialsRepository } from '../features/connection/adapters/LocalCredentialsRepository.js';
import { GamifyView } from '../presentation/GamifyView.js';
import { PLUGIN_CSS } from './styles.js';
import {
  frontendKind,
  isMobileFrontend,
  supportsWebLocks,
  applyMobileTaskQuirk,
  openSiYuanBlock,
} from './platform.js';
import { HABITICA_ICON } from '../presentation/icon.js';
import { CoinSkinPreferences } from '../presentation/coin-skins/CoinSkinPreferences.js';
import { TodoProgress } from '../features/progress/domain/TodoProgress.js';
import { ActivityProgress } from '../features/progress/domain/ActivityProgress.js';
import { EditTracker } from '../features/progress/presentation/EditTracker.js';
import { HabiticaClient } from '../adapters/habitica/HabiticaClient.js';
import { SiYuanTaskAdapter } from '../adapters/siyuan/SiYuanTaskAdapter.js';
import { RewardAuditLog } from '../features/progress/adapters/RewardAuditLog.js';
import {
  Diagnostics,
  collectDiagnosticRuntime,
  prefersReducedMotion,
  type DiagnosticErrorKind,
  type DiagnosticOperation,
  type WriterStage,
} from './Diagnostics.js';
import { reportPluginError } from './errorReporting.js';
import { beginPluginShutdown } from './pluginShutdown.js';
import { DiagnosticFlow } from './diagnosticFlow.js';
import { WriterFlow } from './writerFlow.js';
import { SiYuanProgressRepository as ProgressStorage } from '../features/progress/adapters/SiYuanProgressRepository.js';
import { SiYuanMapCacheStore } from '../features/world/adapters/siyuan/SiYuanMapCacheStore.js';
import { SiYuanWorldSeedStore } from '../features/world/adapters/siyuan/SiYuanWorldSeedStore.js';
import { SiYuanWorldLayoutStore } from '../features/world/adapters/siyuan/SiYuanWorldLayoutStore.js';
import { AdventureFlow } from './adventureFlow.js';
import { ConnectionFlow } from './connectionFlow.js';
import { GuildFlow } from './guildFlow.js';
import { TaskRunFlow } from './taskRunFlow.js';
import { ProgressFlow } from './progressFlow.js';
import { RewardFlow } from './rewardFlow.js';
import { RewardQueueSchedule } from './rewardQueueSchedule.js';
import { ActivityLedgerFlow } from './activityLedgerFlow.js';
import { createEngine, readTestState as readPersistedTestState } from './testFlow.js';
import { ViewFlow } from './viewFlow.js';
import { Story } from '../features/story/application/Story.js';
import { DEFAULT_STORY_CONTENT } from '../features/story/application/DefaultStoryContent.js';
import { LocalStoryStore } from '../features/story/adapters/LocalStoryStore.js';
import { LocalCafeJournal } from '../features/story/adapters/LocalCafeJournal.js';
import { SiYuanCafeJournal } from '../features/story/adapters/SiYuanCafeJournal.js';
import { SiYuanStoryStore } from '../features/story/adapters/SiYuanStoryStore.js';
import { SiYuanCafeReply } from '../adapters/siyuan/SiYuanCafeReply.js';
import { LocalReadingStateStore } from '../features/story/adapters/LocalReadingStateStore.js';
import { ReadingFlow } from './readingFlow.js';
import { ReadingDirector } from '../features/story/application/ReadingDirector.js';
import { productionReadingCharacterIds } from '../features/story/domain/ReadingTypes.js';
import { SiYuanReadingSignalReader } from '../adapters/siyuan/SiYuanReadingSignalReader.js';
import { SiYuanKernelClient } from '../adapters/siyuan/SiYuanKernelClient.js';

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
  readingFlow?: ReadingFlow;
  readingStore?: LocalReadingStateStore;
  readingDirector?: ReadingDirector;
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
  readonly rewardSchedule = new RewardQueueSchedule();
  private readonly connectionFlow = new ConnectionFlow(this, this.rewardSchedule);
  readonly guildFlow = new GuildFlow(this, new SiYuanTaskAdapter());
  readonly taskRunFlow = new TaskRunFlow(this, new SiYuanTaskAdapter());
  private readonly progressFlow = new ProgressFlow(this);
  private readonly rewardFlow = new RewardFlow(this, this.rewardSchedule);
  readonly activityLedgerFlow = new ActivityLedgerFlow(this);
  private readonly viewFlow = new ViewFlow(this);
  readonly diagnosticFlow = new DiagnosticFlow(this);
  private readonly writerFlow = new WriterFlow(this);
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
  scanTimer?: ReturnType<typeof setTimeout>;
  activitySaveTimer?: ReturnType<typeof setTimeout>;
  persistenceInFlight?: Promise<void>;
  unloadPersistence?: Promise<void>;
  lastScan = 0;
  lastScanOutcome: 'idle' | 'ok' | 'failed' = 'idle';
  lastScanDurationMs: number | null = null;
  lastScanRows: number | null = null;
  lastScanErrorKind?: DiagnosticErrorKind;
  lastMaintenanceEffect = 0;
  testRows: TaskRow[] = [];
  writerReady = false;
  writerStage?: WriterStage;
  writerFailedStage?: WriterStage;
  writerFailureCode?: string;
  get guildRewardAccount(): string | null {
    return this.client ? (this.engine?.state.account ?? null) : null;
  }

  get savedGuildCommissionCompleted(): boolean {
    return this.progressFlow.savedGuildCommissionCompleted;
  }

  get savedGuildHistory() {
    return this.progressFlow.savedGuildHistory;
  }

  get savedGuildCompletedTypes() {
    return this.progressFlow.savedGuildCompletedTypes;
  }

  createView(options: ViewOptions): GamifyView {
    return new GamifyView(options);
  }
  openNote(pageId: string): boolean {
    return openSiYuanBlock(this.app, pageId);
  }
  now(): number {
    return Date.now();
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
    this.testMode = TEST_BUILD;
    this.readingStore = new LocalReadingStateStore(
      this.testMode ? this.storeKey + ':test' : this.storeKey,
      localStorage,
      supportsWebLocks() ? navigator.locks : undefined,
    );
    this.readingFlow = new ReadingFlow(this, this.readingStore);
    this.readingDirector = new ReadingDirector(
      this.readingStore,
      new SiYuanReadingSignalReader(new SiYuanKernelClient()),
      { now: () => this.now() },
      { next: () => Math.random() },
      productionReadingCharacterIds,
    );
    this.readingFlow.start();
    this.localCredentials = new LocalCredentialsRepository(this.storeKey);
    this.credentials = this.localCredentials.read();
    this.isMobile = isMobileFrontend();
    const platform = this.isMobile ? 'mobile' : 'desktop';
    if (!this.testMode) {
      let localStorageAvailable = true;
      try {
        localStorage.setItem(this.storeKey + ':diagnostics-probe', '1');
        localStorage.removeItem(this.storeKey + ':diagnostics-probe');
      } catch {
        localStorageAvailable = false;
      }
      this.diagnostics = new Diagnostics(
        localStorage,
        this.storeKey + ':diagnostics:' + platform,
        platform,
        collectDiagnosticRuntime({
          frontend: frontendKind(),
          secureContext: globalThis.isSecureContext === true,
          webLocks: supportsWebLocks(),
          randomUUID: typeof crypto.randomUUID === 'function',
          worker: typeof Worker === 'function',
          localStorage: localStorageAvailable,
          reducedMotion: prefersReducedMotion(),
          pluginVersion: PLUGIN_VERSION,
          testMode: this.testMode,
        }),
      );
      this.diagnosticFlow.start();
    }
    const cafeReply = this.testMode ? undefined : new SiYuanCafeReply();
    const storyStore = this.testMode
      ? new LocalStoryStore(
          this.storeKey + ':test',
          localStorage,
          supportsWebLocks() ? navigator.locks : undefined,
        )
      : new SiYuanStoryStore(
          this.name,
          this.storeKey,
          localStorage,
          supportsWebLocks() ? navigator.locks : undefined,
        );
    const cafeJournal = this.testMode
      ? new LocalCafeJournal(
          this.storeKey + ':test',
          localStorage,
          supportsWebLocks() ? navigator.locks : undefined,
        )
      : new SiYuanCafeJournal(
          this.name,
          this.storeKey,
          localStorage,
          supportsWebLocks() ? navigator.locks : undefined,
        );
    if (storyStore instanceof SiYuanStoryStore) await storyStore.initialize();
    if (cafeJournal instanceof SiYuanCafeJournal) await cafeJournal.initialize();
    if (
      cafeJournal instanceof SiYuanCafeJournal &&
      cafeJournal.hasLocalConflict() &&
      globalThis.confirm(
        '发现本机旧咖啡屋记录和工作空间记录。确定导入本机记录吗？取消将保留工作空间记录。',
      )
    )
      await cafeJournal.importLocalRecord();
    this.view = this.createView({
      css: PLUGIN_CSS,
      onConnect: async (value) => {
        await this.connect(value);
        return this.user?.profile?.name || undefined;
      },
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
      resolveCafe: () => this.readingDirector?.resolveCafe() ?? Promise.resolve(undefined),
      readingDirector: this.readingDirector,
      story: new Story(storyStore, DEFAULT_STORY_CONTENT, () => ({
        guildCommissionCompleted: this.savedGuildCommissionCompleted,
        guildCompletedTypes: this.savedGuildCompletedTypes,
      })),
      cafeJournal,
      cafeReply: cafeReply ? (turn) => cafeReply.reply(turn) : undefined,
      coinSkinPreferences: new CoinSkinPreferences(this.name, this.storeKey),
      onGuildCommand: (command) => this.guildFlow.guildCommand(command),
      onExportDiagnostics: this.diagnostics ? () => this.exportDiagnostics() : undefined,
      onDiagnostic: (event) => this.diagnostics?.record(event),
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
      this.diagnosticFlow.waiting();
      navigator.locks
        .request(this.storeKey + ':writer', { signal: this.lockAbort.signal }, async () => {
          if (this.disposed) return;
          this.active = true;
          this.diagnosticFlow.acquired('web-locks');
          try {
            await this.initializeWriter();
            await new Promise<void>((resolve) => {
              this.releaseLock = resolve;
              if (this.disposed) resolve();
            });
          } catch (error) {
            this.message = this.diagnosticFlow.failureMessage(error);
            this.status = 'waiting';
            this.render();
          }
        })
        .catch((error) => {
          if (!(error instanceof Error && error.name === 'AbortError'))
            this.report(error, 'writer.lock');
        });
    } else {
      // Mobile SiYuan normally has one active app window and some WebViews do not
      // expose Web Locks. Keep the mobile plugin usable while retaining the lock
      // protection whenever the runtime provides it.
      this.active = true;
      this.diagnosticFlow.acquired('single-window');
      this.initializeWriter().catch((error) => {
        this.message = this.diagnosticFlow.failureMessage(error);
        this.status = 'waiting';
        this.render();
      });
    }
    this.engine = this.engine || new TodoProgress();
    this.render();
  }

  async initializeWriter() {
    return this.writerFlow.initialize();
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
    const pending = this.progressFlow.persist();
    this.persistenceInFlight = pending;
    try {
      await pending;
    } finally {
      if (this.persistenceInFlight === pending) this.persistenceInFlight = undefined;
    }
  }
  credentialsRepository() {
    return (this.localCredentials ||= new LocalCredentialsRepository(this.storeKey));
  }
  saveCredentials() {
    this.credentialsRepository().write(this.credentials);
  }
  recordEdits(edits: BlockEdit[], now: number) {
    this.readingFlow?.recordEdit();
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

  async refreshHabitica() {
    return this.connectionFlow.refresh();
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

  stopQueueTimer() {
    this.rewardFlow.stopQueueTimer();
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
    this.diagnosticFlow.download();
  }

  report(error: unknown, operation?: DiagnosticOperation) {
    reportPluginError(this, error, operation);
  }
  readTestState() {
    return readPersistedTestState(this.storeKey);
  }
  makeEngine(state: unknown) {
    const made = createEngine(state, this.testMode);
    this.progressFlow.acceptSavedProgress(made.engine.state);
    this.testRows = made.testRows;
    return made.engine;
  }
  onDataChanged() {
    return this.progressFlow.verifyExternalProgressChange();
  }
  onunload() {
    beginPluginShutdown(this);
  }
}
