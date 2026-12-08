import type { HabiticaClient } from '../adapters/habitica/HabiticaClient.js';
import { HabiticaError } from '../adapters/habitica/HabiticaError.js';
import { HabiticaRewardGateway as RewardGateway } from '../features/progress/adapters/HabiticaRewardGateway.js';
import type { RewardAuditLog } from '../features/progress/adapters/RewardAuditLog.js';
import { reconcileRewards } from '../features/progress/application/reconcileRewards.js';
import { settleRewards } from '../features/progress/application/settleRewards.js';
import type { TodoProgress } from '../features/progress/domain/TodoProgress.js';
import type { CompanionUser } from '../features/companion/domain/types.js';
import type { Credentials } from '../features/connection/domain/credentials.js';
import type { GamifyView } from '../presentation/GamifyView.js';
import { errorMessage } from '../presentation/elements.js';
import type { DiagnosticOperation, Diagnostics } from './Diagnostics.js';
import { diagnosticErrorKind } from './errorReporting.js';

export interface RewardHost {
  disposed: boolean;
  storageFailed: boolean;
  switchingMode: boolean;
  testMode: boolean;
  active: boolean;
  adventureBusy: boolean;
  sending: boolean;
  resolving: boolean;
  connecting: boolean;
  refreshing: boolean;
  client: HabiticaClient | null;
  engine: TodoProgress;
  view: GamifyView;
  user: CompanionUser | null;
  message: string;
  status: string;
  retryAfter: number;
  lastReconcileMessage: string;
  credentials: Credentials;
  queueAttempts: number;
  queueRetryAt: number;
  autoRetryBlocked: boolean;
  audit?: RewardAuditLog;
  diagnostics?: Diagnostics;
  persist(): Promise<void>;
  render(): void;
  connect(value: Credentials): Promise<void>;
  resolveRewards(retry?: boolean): Promise<void>;
  flushRewards(): Promise<void>;
  report(error: unknown, operation?: DiagnosticOperation): void;
}

/** Durable Habitica reward settlement, reconciliation and reconnect backoff. */
export class RewardFlow {
  private queueTimer?: ReturnType<typeof setInterval>;

  constructor(private readonly host: RewardHost) {}

  async flushRewards(): Promise<void> {
    const host = this.host;
    if (host.disposed || host.storageFailed || host.switchingMode) return;
    if (host.testMode) {
      for (const reward of host.engine.state.rewards.filter((r) => r.status === 'queued')) {
        reward.status = 'sent';
        host.engine.state.total++;
        host.view.rewardFeedback(1, {
          blockId: reward.sources?.at(-1),
          caret: ['editing', 'maintenance'].includes(reward.kind || ''),
          maintenance: reward.kind === 'maintenance',
        });
      }
      await host.persist();
      host.render();
      return;
    }
    if (
      host.adventureBusy ||
      host.sending ||
      !host.client ||
      host.disposed ||
      host.storageFailed ||
      Date.now() < (host.retryAfter || 0)
    )
      return;
    if (host.engine.state.rewards.some((r) => ['sending', 'uncertain'].includes(r.status))) return;
    const startedAt = Date.now();
    const queued = host.engine.state.rewards.filter((reward) => reward.status === 'queued').length;
    host.sending = true;
    const before = this.rewardStatuses();
    let failure: unknown;
    try {
      await settleRewards({
        state: host.engine.state,
        gateway: new RewardGateway(host.client),
        save: () => host.persist(),
        now: () => Date.now(),
        shouldStop: () => host.disposed,
        onSettled: (reward, stats) => {
          if (host.user) {
            host.user.stats = { ...host.user.stats, ...stats };
            host.client?.rememberUser?.(host.user);
          }
          host.message = '';
          host.status = 'online';
          host.render();
          host.view.rewardFeedback(reward.gold, {
            blockId: reward.sources?.at(-1),
            caret: ['editing', 'maintenance'].includes(reward.kind || ''),
            maintenance: reward.kind === 'maintenance',
          });
        },
      });
      if (queued)
        host.diagnostics?.record({
          event: 'reward.flush',
          outcome: 'ok',
          durationMs: Date.now() - startedAt,
          count: queued,
        });
    } catch (error) {
      failure = error;
      host.retryAfter = Date.now() + 60000;
      host.status = 'waiting';
      host.diagnostics?.record({
        event: 'reward.flush',
        outcome: 'failed',
        durationMs: Date.now() - startedAt,
        count: queued,
        kind: diagnosticErrorKind(error),
      });
      if (!(error instanceof HabiticaError)) {
        host.message = `${errorMessage(error)}；进度已保留`;
      }
    } finally {
      this.auditTransitions(before, failure);
      host.sending = false;
      host.render();
    }
  }

  async resolveRewards(retry = false): Promise<void> {
    const host = this.host;
    if (host.testMode || host.switchingMode) return;
    if (!host.client || host.resolving || host.sending || host.adventureBusy) return;
    const startedAt = Date.now();
    const unresolved = host.engine.state.rewards.filter((reward) =>
      ['sending', 'uncertain'].includes(reward.status),
    ).length;
    host.resolving = true;
    const before = this.rewardStatuses();
    let failure: unknown;
    try {
      await reconcileRewards({
        state: host.engine.state,
        gateway: new RewardGateway(host.client),
        save: () => host.persist(),
        now: () => Date.now(),
        requestRetry: retry,
        confirmRetry: () =>
          globalThis.confirm(
            '请先确认 Habitica 的「在思源完成任务」没有收到这次加分。只有确认未到账才重试；误判可能重复发奖。确定重新领取？',
          ),
        onMessage: (message) => {
          if (message === host.lastReconcileMessage) return;
          host.lastReconcileMessage = message;
          host.audit?.record({
            at: Date.now(),
            kind: 'reward',
            action: 'reconcile',
            message,
          });
        },
        onRetryQueued: () => {
          host.retryAfter = 0;
        },
      });
    } catch (error) {
      failure = error;
      host.report(error, 'reward.resolve');
    } finally {
      this.auditTransitions(before, failure);
      host.resolving = false;
      if (unresolved || failure !== undefined)
        host.diagnostics?.record({
          event: 'reward.resolve',
          outcome: failure === undefined ? 'ok' : 'failed',
          durationMs: Date.now() - startedAt,
          count: unresolved,
          ...(failure !== undefined && { kind: diagnosticErrorKind(failure) }),
        });
      host.render();
    }
  }

  startQueueTimer(): void {
    clearInterval(this.queueTimer);
    this.queueTimer = setInterval(() => {
      void this.drainQueue();
    }, 60000);
  }

  stopQueueTimer(): void {
    clearInterval(this.queueTimer);
    this.queueTimer = undefined;
  }

  async drainQueue(): Promise<void> {
    const host = this.host;
    if (
      host.disposed ||
      !host.active ||
      !host.engine ||
      host.testMode ||
      host.storageFailed ||
      host.switchingMode ||
      host.connecting ||
      host.sending ||
      host.resolving ||
      host.refreshing ||
      host.adventureBusy
    )
      return;
    if (!host.engine.state.rewards.some((reward) => reward.status !== 'sent')) {
      host.queueAttempts = 0;
      host.queueRetryAt = 0;
      return;
    }
    try {
      if (host.client) {
        const unresolved = host.engine.state.rewards.some(
          (reward) => reward.status === 'sending' || reward.status === 'uncertain',
        );
        if (unresolved && Date.now() < host.queueRetryAt) return;
        await host.resolveRewards();
        if (unresolved) {
          host.queueRetryAt = Date.now() + 10 * 60000;
        }
        await host.flushRewards();
        return;
      }
      if (host.autoRetryBlocked) return;
      if (!host.credentials.userId || !host.credentials.token) return;
      if (Date.now() < host.queueRetryAt) return;
      await host.connect(host.credentials);
    } catch (error) {
      const message =
        typeof error === 'object' &&
        error !== null &&
        typeof (error as { message?: unknown }).message === 'string'
          ? (error as { message: string }).message
          : '暂时无法完成操作';
      if (/User ID 或 API Token/.test(message)) {
        host.autoRetryBlocked = true;
        return;
      }
      host.queueAttempts++;
      const delay = [60, 120, 300, 600][Math.min(host.queueAttempts - 1, 3)] ?? 600;
      host.queueRetryAt = Date.now() + delay * 1000;
      host.diagnostics?.record({
        event: 'reward.reconnect',
        kind: diagnosticErrorKind(error),
        attempt: host.queueAttempts,
        backoffMs: delay * 1000,
      });
      host.audit?.record({
        at: Date.now(),
        kind: 'connection',
        action: 'reconnect-backoff',
        message,
      });
    }
  }

  private rewardStatuses(): Map<string, string> {
    return new Map(this.host.engine.state.rewards.map((reward) => [reward.id, reward.status]));
  }

  private auditTransitions(before: Map<string, string>, failure?: unknown): void {
    const host = this.host;
    if (!host.audit || !host.engine) return;
    const message = failure === undefined ? undefined : errorMessage(failure);
    for (const reward of host.engine.state.rewards) {
      const from = before.get(reward.id);
      if (from === reward.status) continue;
      host.diagnostics?.record({
        event: 'reward.status',
        status: reward.status,
        count: reward.count,
      });
      host.audit.record({
        at: Date.now(),
        kind: 'reward',
        action:
          reward.status === 'sent'
            ? 'sent'
            : reward.status === 'uncertain'
              ? 'uncertain'
              : 'status',
        rewardId: reward.id,
        from,
        to: reward.status,
        count: reward.count,
        gold: reward.gold ?? null,
        message,
      });
    }
  }
}
