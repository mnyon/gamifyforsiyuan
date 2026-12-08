import { HabiticaClient } from '../adapters/habitica/HabiticaClient.js';
import { LocalActionJournal } from '../features/companion/adapters/LocalActionJournal.js';
import type {
  ActionStatus,
  CompanionContent,
  CompanionUser,
} from '../features/companion/domain/types.js';
import type { AdventureSnapshot } from '../features/companion/presentation/AdventureView.js';
import { LocalCredentialsRepository } from '../features/connection/adapters/LocalCredentialsRepository.js';
import { SiYuanConnectionRepository as ConnectionStorage } from '../features/connection/adapters/SiYuanConnectionRepository.js';
import {
  restoreConnection,
  saveConnection,
} from '../features/connection/application/manageConnection.js';
import { requireCredentials, type Credentials } from '../features/connection/domain/credentials.js';
import type { RewardAuditLog } from '../features/progress/adapters/RewardAuditLog.js';
import { SiYuanProgressRepository as ProgressStorage } from '../features/progress/adapters/SiYuanProgressRepository.js';
import type { TodoProgress } from '../features/progress/domain/TodoProgress.js';
import { errorMessage } from '../presentation/elements.js';
import type { Diagnostics } from './Diagnostics.js';

export interface ConnectionHost {
  credentials: Credentials;
  testMode: boolean;
  switchingMode: boolean;
  connecting: boolean;
  adventureBusy: boolean;
  active: boolean;
  storageFailed: boolean;
  progressStorage?: ProgressStorage;
  engine: TodoProgress;
  name: string;
  storeKey: string;
  message: string;
  status: string;
  client: HabiticaClient | null;
  habit?: Awaited<ReturnType<HabiticaClient['ensureHabit']>>;
  user: CompanionUser | null;
  content: CompanionContent | null;
  shops: AdventureSnapshot['shops'];
  adventureUncertain: ActionStatus;
  queueAttempts: number;
  queueRetryAt: number;
  autoRetryBlocked: boolean;
  audit?: RewardAuditLog;
  diagnostics?: Diagnostics;
  credentialsRepository(): LocalCredentialsRepository;
  updateCredentials(value: Credentials): void;
  persist(): Promise<void>;
  render(): void;
  warmAdventure(): void;
  resolveRewards(): Promise<void>;
  flushRewards(): Promise<void>;
}

/** Shared/local credentials and the Habitica session lifecycle. */
export class ConnectionFlow {
  constructor(private readonly host: ConnectionHost) {}

  async restoreSharedConnection(): Promise<boolean> {
    if (this.host.testMode) return false;
    const result = await restoreConnection({
      current: this.host.credentials,
      shared: new ConnectionStorage(this.host.name),
      local: this.host.credentialsRepository(),
    });
    if (result.credentials !== this.host.credentials) {
      this.host.updateCredentials(result.credentials);
    }
    return result.restored;
  }

  async saveConnection(value: Credentials): Promise<void> {
    if (this.host.testMode) return;
    this.host.updateCredentials(
      await saveConnection(
        {
          current: this.host.credentials,
          shared: new ConnectionStorage(this.host.name),
          local: this.host.credentialsRepository(),
        },
        value,
      ),
    );
  }

  async connect(value: Credentials): Promise<void> {
    const host = this.host;
    if (host.switchingMode || host.connecting || host.adventureBusy)
      throw new Error('正在处理连接，请稍后再试');
    if (host.testMode) throw new Error('测试模式不会连接 Habitica，请先关闭测试模式');
    if (!host.active) throw new Error('请在主窗口连接 Habitica');
    if (!host.progressStorage || host.engine.state.target === null)
      throw new Error(host.message || 'TODO 进度尚未初始化，请稍后重试');
    if (host.storageFailed) throw new Error(host.message || '进度保存已暂停，请重新启用插件');
    requireCredentials(value);
    if (host.engine.state.account && host.engine.state.account !== value.userId)
      throw new Error('当前进度属于另一个 Habitica 账号；请先完成原账号结算');
    host.connecting = true;
    try {
      host.status = 'checking';
      host.render();
      const client = new HabiticaClient(value),
        user = await client.user();
      // The alias is persistent and scoped to this SiYuan installation.
      host.engine.state.alias ||= 'gamify-siyuan-' + crypto.randomUUID();
      host.engine.state.account = value.userId;
      await host.persist();
      const habit = await client.ensureHabit(host.engine.state.alias);
      await this.saveConnection(value);
      host.client = client;
      host.habit = habit;
      host.user = user;
      host.content = null;
      host.shops = null;
      host.warmAdventure();
      host.adventureUncertain = new LocalActionJournal(host.storeKey, value.userId).hasPending()
        ? 'pending'
        : '';
      host.client.rememberUser(user);
      host.status = 'online';
      host.message = '';
      host.queueAttempts = 0;
      host.queueRetryAt = 0;
      host.autoRetryBlocked = false;
      host.audit?.record({ at: Date.now(), kind: 'connection', action: 'connected' });
      host.diagnostics?.record({
        event: 'connection.state',
        status: host.status,
        online: true,
        configured: true,
        autoRetryBlocked: host.autoRetryBlocked,
      });
      await host.resolveRewards();
      host.render();
      await host.flushRewards();
    } catch (error) {
      host.status = host.client ? 'online' : 'offline';
      host.diagnostics?.record({
        event: 'connection.state',
        status: host.status,
        online: host.status === 'online',
        configured: !!(host.credentials.userId && host.credentials.token),
        autoRetryBlocked: host.autoRetryBlocked,
      });
      host.audit?.record({
        at: Date.now(),
        kind: 'connection',
        action: 'connect-failed',
        message: errorMessage(error),
      });
      host.render();
      throw error;
    } finally {
      host.connecting = false;
    }
  }
}
