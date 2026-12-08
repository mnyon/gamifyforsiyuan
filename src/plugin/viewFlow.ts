import type { HabiticaClient } from '../adapters/habitica/HabiticaClient.js';
import type {
  ActionStatus,
  CompanionContent,
  CompanionUser,
} from '../features/companion/domain/types.js';
import type {
  AdventurePage,
  AdventureSnapshot,
} from '../features/companion/presentation/AdventureView.js';
import type { Credentials } from '../features/connection/domain/credentials.js';
import { calendarDay, type TodoProgress } from '../features/progress/domain/TodoProgress.js';
import type { ActivityLedgerSnapshot } from '../features/progress/domain/ActivityLedger.js';
import type { TaskRewardProgress } from '../features/task/adapters/TaskRewardQueue.js';
import type { GamifyView } from '../presentation/GamifyView.js';
import type { ActivityLedgerFlow } from './activityLedgerFlow.js';
import type { DiagnosticOperation } from './Diagnostics.js';

export interface ViewHost {
  name: string;
  disposed: boolean;
  testMode: boolean;
  view: GamifyView;
  engine: TodoProgress;
  activityLedger?: ActivityLedgerSnapshot;
  activityLedgerFlow: ActivityLedgerFlow;
  client: HabiticaClient | null;
  user: CompanionUser | null;
  content: CompanionContent | null;
  shops: AdventureSnapshot['shops'];
  guildBusy: boolean;
  active: boolean;
  storageFailed: boolean;
  adventureBusy: boolean;
  sending: boolean;
  adventureUncertain: ActionStatus;
  reconcileButton?: HTMLButtonElement;
  credentials: Credentials;
  switchingMode: boolean;
  refreshing: boolean;
  message: string;
  connect(value: Credentials): Promise<void>;
  restoreSharedConnection(): Promise<boolean>;
  resolveRewards(retry?: boolean): Promise<void>;
  scan(): Promise<void>;
  loadAdventure(page: AdventurePage): Promise<void>;
  report(error: unknown, operation?: DiagnosticOperation): void;
}

/** Main card rendering, opening and the manual refresh transaction. */
export class ViewFlow {
  constructor(private readonly host: ViewHost) {}

  open(entry?: HTMLElement): void {
    const host = this.host;
    const light = Number(globalThis.siyuan?.config?.appearance?.mode) === 0;
    host.view.host.dataset.theme = light ? 'light' : 'dark';
    host.view.open(entry);
    if (!host.testMode && !host.credentials.token) host.view.settings(true);
    this.render();
    void host.activityLedgerFlow.refresh();
    if (!host.testMode && host.client)
      host.loadAdventure('home').catch((error) => host.report(error, 'adventure.load'));
  }

  render(): void {
    const host = this.host;
    if (!host.view || !host.engine || host.disposed) return;
    host.view.update({
      state: host.engine.state,
      user: host.testMode ? null : host.user,
      testMode: host.testMode,
      message: host.message,
      activity: host.activityLedger,
      adventure: {
        content: host.content,
        shops: host.shops,
        guild: {
          day: calendarDay(),
          round: (host.engine.state as TaskRewardProgress).guildRound,
          run: (host.engine.state as TaskRewardProgress).taskRun,
          preferences: (host.engine.state as TaskRewardProgress).guildPreferences,
          busy: host.guildBusy,
          enabled: !!host.client && host.active && !host.storageFailed,
        },
        busy: !!host.adventureBusy || !!host.sending,
        blocked: host.adventureUncertain
          ? '上次操作结果尚未确认，请在 Habitica 核对后解除暂停。'
          : !host.active
            ? '请在主窗口操作'
            : '',
      },
    });
    if (host.reconcileButton) {
      host.reconcileButton.hidden = !host.adventureUncertain;
      host.reconcileButton.disabled = !!host.adventureBusy || !host.active;
    }
    const entry = document.querySelector<HTMLElement>(`[data-type="${host.name}companion"]`);
    if (entry) {
      entry.setAttribute('aria-label', 'Gamify for SiYuan');
      entry.style.backgroundImage = '';
      entry.style.backgroundSize = '100% 2px';
      entry.style.backgroundPosition = 'bottom';
      entry.style.backgroundRepeat = 'no-repeat';
    }
  }

  async refresh(): Promise<void> {
    const host = this.host;
    if (host.switchingMode || host.refreshing || host.adventureBusy) return;
    if (host.testMode) {
      await host.scan();
      return;
    }
    host.refreshing = true;
    try {
      const previousAccount = host.credentials.userId,
        previousToken = host.credentials.token;
      await host.restoreSharedConnection();
      if (
        host.client &&
        (previousAccount !== host.credentials.userId || previousToken !== host.credentials.token)
      ) {
        host.client = null;
        host.user = null;
      }
      if (host.client) {
        host.user = await host.client.user({ refresh: true });
        await host.resolveRewards();
      } else if (host.credentials.userId) await host.connect(host.credentials);
      await host.scan();
      const page = host.view.adventure?.page;
      await host.loadAdventure(page === 'guild' ? 'home' : page);
      this.render();
    } catch (error) {
      host.report(error, 'view.refresh');
    } finally {
      host.refreshing = false;
    }
  }
}
