import { createUuid } from '../features/progress/domain/uuid.js';
import { HabiticaClient } from '../adapters/habitica/HabiticaClient.js';
import { HabiticaError, type HabiticaConnectionIssue } from '../adapters/habitica/HabiticaError.js';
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
import type { Diagnostics } from './Diagnostics.js';

function sameAccountCredentials(left: Credentials, right: Credentials): boolean {
  return left.userId === right.userId && left.token === right.token;
}

export interface ConnectionHost {
  credentials: Credentials;
  testMode: boolean;
  switchingMode: boolean;
  connecting: boolean;
  disposed: boolean;
  refreshing: boolean;
  adventureBusy: boolean;
  sending: boolean;
  resolving: boolean;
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
  retryAfter: number;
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

  private clearSession(): void {
    const host = this.host;
    host.client = null;
    host.user = null;
    host.habit = undefined;
    host.content = null;
    host.shops = null;
    host.adventureUncertain = '';
  }

  private sessionFailed(
    issue: HabiticaConnectionIssue | 'different-account',
    blockedUntil = 0,
  ): void {
    const host = this.host;
    this.clearSession();
    host.status = issue;
    host.queueRetryAt = Math.max(host.queueRetryAt, blockedUntil);
    host.autoRetryBlocked = issue !== 'unavailable';
    host.diagnostics?.record({
      event: 'connection.state',
      status: issue,
      online: false,
      configured: true,
      autoRetryBlocked: host.autoRetryBlocked,
    });
    host.render();
  }

  async restoreSharedConnection(): Promise<boolean> {
    const host = this.host;
    if (host.testMode) return false;
    const previous = host.credentials;
    const result = await restoreConnection({
      current: previous,
      shared: new ConnectionStorage(host.name),
      local: host.credentialsRepository(),
    });
    if (result.credentials !== previous) {
      if (!sameAccountCredentials(result.credentials, previous)) {
        this.clearSession();
        host.status = 'offline';
        host.autoRetryBlocked = false;
        host.queueAttempts = 0;
        host.queueRetryAt = 0;
      }
      host.updateCredentials(result.credentials);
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

  async refresh(): Promise<void> {
    const host = this.host;
    if (
      host.testMode ||
      !host.active ||
      host.disposed ||
      host.connecting ||
      host.sending ||
      host.resolving
    )
      return;
    await this.restoreSharedConnection();
    if (host.disposed || host.storageFailed) return;
    const client = host.client;
    if (client) {
      const user = await client.user({ refresh: true });
      if (host.disposed || host.client !== client) return;
      host.user = user;
      await host.resolveRewards();
      await host.flushRewards();
    } else if (
      host.credentials.userId &&
      host.credentials.token &&
      !host.autoRetryBlocked &&
      Date.now() >= host.queueRetryAt
    ) {
      await this.connect(host.credentials, true);
    }
  }

  async connect(value: Credentials, fromRefresh = false): Promise<void> {
    const host = this.host;
    if (
      host.disposed ||
      host.switchingMode ||
      host.connecting ||
      host.adventureBusy ||
      host.sending ||
      host.resolving ||
      (host.refreshing && !fromRefresh)
    )
      throw new Error('正在处理连接，请稍后再试');
    if (host.testMode) throw new Error('测试模式不会连接 Habitica，请先关闭测试模式');
    if (!host.active) throw new Error('请在主窗口连接 Habitica');
    if (!host.progressStorage || host.engine.state.target === null)
      throw new Error(host.message || 'TODO 进度尚未初始化，请稍后重试');
    if (host.storageFailed) throw new Error(host.message || '进度保存已暂停，请重新启用插件');
    requireCredentials(value);
    const state = host.engine.state;
    const usingStoredCredentials = sameAccountCredentials(value, host.credentials);
    if (state.account && state.account !== value.userId) {
      if (usingStoredCredentials) this.sessionFailed('different-account');
      throw new Error('当前进度属于另一个 Habitica 账号；请先完成原账号结算');
    }
    if (
      usingStoredCredentials &&
      !host.autoRetryBlocked &&
      Date.now() < (host.client?.blockedUntil ?? host.queueRetryAt)
    )
      throw new Error('Habitica 连接暂缓，请稍后重试');
    const previousStatus = host.status;
    const client = new HabiticaClient(value);
    host.connecting = true;
    try {
      host.status = 'checking';
      host.render();
      const user = await client.user();
      const assertCurrent = () => {
        if (host.disposed || host.storageFailed || host.engine.state !== state)
          throw new Error('工作空间进度已变更，请重新连接');
      };
      assertCurrent();
      // The alias is persistent and scoped to this SiYuan installation.
      state.alias ||= 'gamify-siyuan-' + createUuid();
      state.account = value.userId;
      await host.persist();
      assertCurrent();
      const habit = await client.ensureHabit(state.alias);
      assertCurrent();
      await this.saveConnection(value);
      assertCurrent();
      client.onConnectionIssue = (issue) => {
        if (!host.disposed && host.client === client)
          this.sessionFailed(issue, client.blockedUntil);
      };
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
      host.retryAfter = 0;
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
      if (usingStoredCredentials)
        host.queueRetryAt = Math.max(host.queueRetryAt, client.blockedUntil);
      if (
        !host.disposed &&
        usingStoredCredentials &&
        error instanceof HabiticaError &&
        error.connectionIssue
      )
        this.sessionFailed(error.connectionIssue, client.blockedUntil);
      else if (host.status === 'checking') host.status = host.client ? 'online' : previousStatus;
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
      });
      host.render();
      throw error;
    } finally {
      host.connecting = false;
    }
  }
}
