const RECONNECT_DELAYS_MS = [60_000, 120_000, 300_000, 600_000] as const;
const RECONCILIATION_DELAY_MS = 600_000;
const SETTLEMENT_DELAY_MS = 60_000;

/** Timing for connection recovery, reward reconciliation, and settlement. */
export class RewardQueueSchedule {
  private reconnectAt = 0;
  private reconcileAt = 0;
  private settleAt = 0;
  private reconnectAttempts = 0;
  private reconnectBlocked = false;

  canReconnect(): boolean {
    return !this.reconnectBlocked && Date.now() >= this.reconnectAt;
  }

  storedConnectionIsWaiting(clientBlockedUntil?: number): boolean {
    return !this.reconnectBlocked && Date.now() < (clientBlockedUntil ?? this.reconnectAt);
  }

  recordConnectionIssue(blockedUntil: number, blockAutomaticReconnect: boolean): void {
    this.deferReconnectUntil(blockedUntil);
    this.reconnectBlocked = blockAutomaticReconnect;
  }

  deferReconnectUntil(deadline: number): void {
    this.reconnectAt = Math.max(this.reconnectAt, deadline);
  }

  recordReconnectFailure(): { attempt: number; backoffMs: number } | undefined {
    if (this.reconnectBlocked) return;
    const attempt = ++this.reconnectAttempts;
    const index = Math.min(attempt - 1, RECONNECT_DELAYS_MS.length - 1);
    const backoffMs = RECONNECT_DELAYS_MS[index];
    this.deferReconnectUntil(Date.now() + backoffMs);
    return { attempt, backoffMs };
  }

  canReconcile(): boolean {
    return Date.now() >= this.reconcileAt;
  }

  deferReconciliation(): void {
    this.reconcileAt = Date.now() + RECONCILIATION_DELAY_MS;
  }

  canSettle(): boolean {
    return Date.now() >= this.settleAt;
  }

  deferSettlement(): void {
    this.settleAt = Date.now() + SETTLEMENT_DELAY_MS;
  }

  resumeSettlement(): void {
    this.settleAt = 0;
  }

  clearBackoff(): void {
    this.reconnectAttempts = 0;
    this.reconnectAt = 0;
    this.reconcileAt = 0;
  }

  resetConnection(): void {
    this.clearBackoff();
    this.reconnectBlocked = false;
  }

  connected(): void {
    this.resetConnection();
    this.resumeSettlement();
  }

  snapshot(now = Date.now()) {
    return {
      nextReconnectInMs: Math.max(0, this.reconnectAt - now),
      nextSettlementInMs: Math.max(0, this.settleAt - now),
      autoRetryBlocked: this.reconnectBlocked,
      queueAttempts: this.reconnectAttempts,
    };
  }
}
