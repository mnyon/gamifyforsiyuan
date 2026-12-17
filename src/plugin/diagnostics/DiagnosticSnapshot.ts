import type { DiagnosticCurrent, WriterStage } from './DiagnosticTypes.js';
import type { RewardQueueSchedule } from '../rewardQueueSchedule.js';

export interface DiagnosticSnapshotSource {
  status: string;
  active: boolean;
  storageFailed: boolean;
  testMode: boolean;
  switchingMode: boolean;
  connecting: boolean;
  refreshing: boolean;
  scanning: boolean;
  sending: boolean;
  resolving: boolean;
  adventureBusy: boolean;
  guildBusy: boolean;
  rewardSchedule: Pick<RewardQueueSchedule, 'snapshot'>;
  writerReady: boolean;
  writerStage?: WriterStage;
  writerFailedStage?: WriterStage;
  writerFailureCode?: string;
  lastScan: number;
  lastScanOutcome: 'idle' | 'ok' | 'failed';
  lastScanDurationMs: number | null;
  lastScanRows: number | null;
  credentials: { userId?: string; token?: string; syncCredentials?: boolean };
  client?: unknown;
  editing?: unknown;
  view?: { caretFollower?: unknown };
  engine?: {
    state: {
      pending: Record<string, unknown>;
      rewards: readonly { status: string }[];
    };
  };
  activityLedger?: { days: Readonly<Record<string, unknown>> };
}

function documentState() {
  if (typeof document === 'undefined')
    return { focused: false, visibility: 'unknown', reducedMotion: false };
  return {
    focused: document.hasFocus(),
    visibility: document.visibilityState,
    reducedMotion: (() => {
      try {
        return matchMedia('(prefers-reduced-motion: reduce)').matches;
      } catch {
        return false;
      }
    })(),
  };
}

function rewardCounts(source: DiagnosticSnapshotSource) {
  const counts = { queued: 0, sending: 0, uncertain: 0, sent: 0, other: 0 };
  for (const reward of source.engine?.state.rewards ?? []) {
    if (reward.status === 'queued') counts.queued++;
    else if (reward.status === 'sending') counts.sending++;
    else if (reward.status === 'uncertain') counts.uncertain++;
    else if (reward.status === 'sent') counts.sent++;
    else counts.other++;
  }
  return counts;
}

export function diagnosticCurrent(
  source: DiagnosticSnapshotSource,
  now = Date.now(),
): DiagnosticCurrent {
  const document = documentState();
  const configured = !!(source.credentials.userId && source.credentials.token);
  const schedule = source.rewardSchedule.snapshot(now);
  return {
    plugin: {
      status: source.status,
      active: source.active,
      storageFailed: source.storageFailed,
      testMode: source.testMode,
      switchingMode: source.switchingMode,
      connecting: source.connecting,
      refreshing: source.refreshing,
      scanning: source.scanning,
      sending: source.sending,
      resolving: source.resolving,
      adventureBusy: source.adventureBusy,
      guildBusy: source.guildBusy,
    },
    writer: {
      ready: source.writerReady,
      ...(source.writerStage && { stage: source.writerStage }),
      ...(source.writerFailedStage && { failedStage: source.writerFailedStage }),
      ...(source.writerFailureCode && { failureCode: source.writerFailureCode }),
    },
    editor: {
      trackerReady: !!source.editing,
      documentFocused: document.focused,
      visibility: document.visibility,
      reducedMotion: document.reducedMotion,
      caretActive: !!source.view?.caretFollower,
    },
    scan: {
      lastAt: source.lastScan || null,
      lastOutcome: source.lastScanOutcome,
      lastDurationMs: source.lastScanDurationMs,
      lastRows: source.lastScanRows,
      ageMs: source.lastScan ? Math.max(0, now - source.lastScan) : null,
    },
    rewards: {
      ...rewardCounts(source),
      nextReconnectInMs: schedule.nextReconnectInMs,
      nextSettlementInMs: schedule.nextSettlementInMs,
      clientReady: !!source.client,
    },
    connection: {
      configured,
      syncEnabled: source.credentials.syncCredentials === true,
      online: source.status === 'online',
      autoRetryBlocked: schedule.autoRetryBlocked,
      queueAttempts: schedule.queueAttempts,
    },
    activity: {
      days: source.activityLedger ? Object.keys(source.activityLedger.days).length : null,
    },
  };
}
