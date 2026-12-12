import type {
  ActionStatus,
  CompanionContent,
  CompanionUser,
} from '../features/companion/domain/types.js';
import type {
  AdventurePage,
  AdventureSnapshot,
} from '../features/companion/presentation/AdventureView.js';
import { calendarDay, type TodoProgress } from '../features/progress/domain/TodoProgress.js';
import type { ActivityLedgerSnapshot } from '../features/progress/domain/ActivityLedger.js';
import type { GuildType } from '../features/task/domain/GuildProgress.js';
import {
  guildTaskKey,
  taskRunFor,
  type TaskRewardProgress,
} from '../features/task/adapters/TaskRewardQueue.js';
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
  user: CompanionUser | null;
  content: CompanionContent | null;
  shops: AdventureSnapshot['shops'];
  guildBusy: boolean;
  active: boolean;
  writerReady: boolean;
  readonly guildRewardAccount: string | null;
  readonly savedGuildHistory: TaskRewardProgress['guildHistory'];
  readonly savedGuildCompletedTypes: readonly GuildType[];
  storageFailed: boolean;
  adventureBusy: boolean;
  sending: boolean;
  adventureUncertain: ActionStatus;
  reconcileButton?: HTMLButtonElement;
  switchingMode: boolean;
  refreshing: boolean;
  message: string;
  status: string;
  refreshHabitica(): Promise<void>;
  scan(): Promise<void>;
  loadAdventure(page: AdventurePage): Promise<void>;
  report(error: unknown, operation?: DiagnosticOperation): void;
}

const connectionNotices: Partial<Record<string, string>> = {
  unavailable: 'Habitica 暂时离线。重新连接后继续结算账号奖励。',
  'credentials-rejected': 'Habitica 凭据已失效，请在连接设置中更新。',
  'different-account': '此工作空间的账号奖励属于原 Habitica 账号，请在连接设置中检查。',
};

/** Main card rendering, opening and the manual refresh transaction. */
export class ViewFlow {
  constructor(private readonly host: ViewHost) {}

  open(entry?: HTMLElement): void {
    const host = this.host;
    const light = Number(globalThis.siyuan?.config?.appearance?.mode) === 0;
    host.view.host.dataset.theme = light ? 'light' : 'dark';
    host.view.open(entry);
    this.render();
    void host.activityLedgerFlow.refresh();
    if (!host.testMode && host.user)
      host.loadAdventure('home').catch((error) => host.report(error, 'adventure.load'));
  }

  render(): void {
    const host = this.host;
    if (!host.view || !host.engine || host.disposed) return;
    const state = host.engine.state as TaskRewardProgress;
    host.view.update({
      state,
      user: host.testMode ? null : host.user,
      testMode: host.testMode,
      message: (host.storageFailed ? '' : connectionNotices[host.status]) || host.message,
      activity: host.activityLedger,
      adventure: {
        content: host.content,
        shops: host.shops,
        guild: {
          day: calendarDay(),
          round: state.guildRound,
          run: taskRunFor(state, guildTaskKey),
          preferences: state.guildPreferences,
          history: host.savedGuildHistory?.map(({ type, completedAt }) => ({ type, completedAt })),
          completedTypes: host.savedGuildCompletedTypes,
          busy: host.guildBusy,
          enabled: host.active && host.writerReady && !host.storageFailed && !host.switchingMode,
          localOnly: host.guildRewardAccount === null,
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
    if (host.switchingMode || host.refreshing) return;
    if (host.testMode) {
      await host.scan();
      return;
    }
    host.refreshing = true;
    try {
      await host.scan();
      if (host.adventureBusy) return;
      await host.refreshHabitica();
      const page = host.view.adventure?.page;
      if (host.user) await host.loadAdventure(page === 'guild' ? 'home' : page);
    } catch (error) {
      host.report(error, 'view.refresh');
    } finally {
      host.refreshing = false;
      this.render();
    }
  }
}
