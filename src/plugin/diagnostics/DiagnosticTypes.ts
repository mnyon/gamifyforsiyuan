import type {
  TransportName,
  TransportOperation,
  TransportOutcome,
} from '../../adapters/TransportObserver.js';
import type { MapDiagnosticEvent } from '../../presentation/types.js';

export type DiagnosticErrorKind =
  | 'timeout'
  | 'abort'
  | 'network'
  | 'http'
  | 'api'
  | 'schema'
  | 'capability'
  | 'habitica'
  | 'unknown';

export type DiagnosticOperation =
  | 'writer.initialize'
  | 'writer.lock'
  | 'connection.connect'
  | 'connection.restore'
  | 'appearance.load'
  | 'audit.load'
  | 'audit.write'
  | 'todo.scan'
  | 'editor.prefetch'
  | 'progress.persist'
  | 'progress.verify'
  | 'guild.sample'
  | 'reward.resolve'
  | 'reward.flush'
  | 'reward.reconnect'
  | 'activity.refresh'
  | 'activity.flush'
  | 'adventure.load'
  | 'adventure.reconcile'
  | 'view.refresh';

export type WriterStage =
  'audit' | 'appearance' | 'connection' | 'progress' | 'activity' | 'editor' | 'scan' | 'connect';

export type DiagnosticRole = 'starting' | 'standby' | 'writer';

export type ScanStage = 'query' | 'guild.sample' | 'observe' | 'persist' | 'flush' | 'render';

export type CaretSuppressionReason =
  | 'no-focus'
  | 'no-selection'
  | 'not-collapsed'
  | 'outside-editor'
  | 'contenteditable-false'
  | 'rect-missing'
  | 'outside-viewport'
  | 'outside-block'
  | 'clipped'
  | 'reduced-motion'
  | 'hidden';

export type EditSkipReason = 'disposed' | 'storage-failed' | 'inactive';

export type ProgressBlockReason = 'persist-failed' | 'external-change';

export interface DiagnosticRuntime {
  frontend: string;
  secureContext: boolean;
  webLocks: boolean;
  randomUUID: boolean;
  worker: boolean;
  localStorage: boolean;
  reducedMotion: boolean;
  originKind: 'localhost' | 'lan-http' | 'https' | 'unknown';
  pluginVersion: string;
  testMode: boolean;
}

export interface DiagnosticSession {
  id: string;
  startedAt: number;
  role: DiagnosticRole;
}

type DiagnosticEventBase =
  | { event: 'session.started' }
  | { event: 'session.unloaded'; durationMs: number }
  | { event: 'writer.started' }
  | { event: 'writer.waiting' }
  | { event: 'writer.acquired'; mode: 'web-locks' | 'single-window' }
  | { event: 'writer.released' }
  | {
      event: 'writer.stage';
      stage: WriterStage;
      outcome: 'ok' | 'failed';
      durationMs: number;
      kind?: DiagnosticErrorKind;
      optional?: boolean;
    }
  | { event: 'writer.ready'; durationMs: number }
  | {
      event: 'writer.failed';
      stage: WriterStage;
      kind: DiagnosticErrorKind;
      durationMs: number;
      code: string;
    }
  | { event: 'editor.ready' }
  | { event: 'edit.tracked' }
  | { event: 'edit.skipped'; reason: EditSkipReason }
  | { event: 'progress.blocked'; reason: ProgressBlockReason }
  | { event: 'caret.suppressed'; reason: CaretSuppressionReason }
  | {
      event: 'reward.effect';
      effect: 'coin' | 'caret' | 'toast';
      shown: boolean;
      reason?: 'reduced-motion';
    }
  | MapDiagnosticEvent
  | {
      event: 'transport';
      transport: TransportName;
      operation: TransportOperation;
      endpoint: string;
      method: string;
      timeoutMs: number;
      durationMs: number;
      outcome: TransportOutcome;
      status?: number;
      code?: number;
    }
  | {
      event: 'guild.command';
      command: 'draw' | 'reroll' | 'choose' | 'abandon' | 'prefer';
      ok: boolean;
    }
  | {
      event: 'todo.scan';
      outcome: 'ok';
      durationMs: number;
      pages: number;
      rows: number;
      localChanges: number;
      ordinaryConfirmed: number;
      invalidCreated: number;
      tooNew: number;
      guildPending: number;
      guildMatched: number;
      guildRequired: number;
      guildCutoff?: string;
    }
  | {
      event: 'todo.scanFailed';
      stage: ScanStage;
      kind: DiagnosticErrorKind;
      durationMs: number;
      rows: number;
    }
  | { event: 'guild.completed'; rewardEntries: number }
  | { event: 'reward.status'; status: string; count: number }
  | {
      event: 'reward.flush';
      outcome: 'ok' | 'failed';
      durationMs: number;
      count: number;
      kind?: DiagnosticErrorKind;
    }
  | {
      event: 'reward.resolve';
      outcome: 'ok' | 'failed';
      durationMs: number;
      count: number;
      kind?: DiagnosticErrorKind;
    }
  | {
      event: 'reward.reconnect';
      kind: DiagnosticErrorKind;
      attempt: number;
      backoffMs: number;
    }
  | {
      event: 'activity.refresh';
      outcome: 'ok' | 'failed';
      durationMs: number;
      kind?: DiagnosticErrorKind;
    }
  | {
      event: 'activity.flush';
      outcome: 'ok' | 'failed';
      durationMs: number;
      kind?: DiagnosticErrorKind;
    }
  | {
      event: 'cafe.richReplyFailed';
      moment: 'first-visit' | 'reunion' | 'recall' | 'opened-page' | 'recent-writing';
      kind: DiagnosticErrorKind;
      durationMs: number;
      status?: number;
    }
  | {
      event: 'connection.state';
      status: string;
      online: boolean;
      configured: boolean;
      autoRetryBlocked: boolean;
    }
  | {
      event: 'background.failure';
      operation: DiagnosticOperation;
      kind: DiagnosticErrorKind;
      optional: true;
    }
  | {
      event: 'plugin.error';
      source: 'habitica' | 'plugin';
      kind: DiagnosticErrorKind;
      operation?: DiagnosticOperation;
      name?: string;
    };

export type DiagnosticEvent = DiagnosticEventBase;

export type DiagnosticEntry = DiagnosticEvent & {
  at: number;
  seq: number;
  session: string;
  role: DiagnosticRole;
  lastAt?: number;
  count?: number;
};

export interface DiagnosticCurrent {
  plugin: {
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
  };
  writer: {
    ready: boolean;
    stage?: WriterStage;
    failedStage?: WriterStage;
    failureCode?: string;
  };
  editor: {
    trackerReady: boolean;
    documentFocused: boolean;
    visibility: string;
    reducedMotion: boolean;
    caretActive: boolean;
  };
  scan: {
    lastAt: number | null;
    lastOutcome: 'idle' | 'ok' | 'failed';
    lastDurationMs: number | null;
    lastRows: number | null;
    ageMs: number | null;
  };
  rewards: {
    queued: number;
    sending: number;
    uncertain: number;
    sent: number;
    other: number;
    nextReconnectInMs: number;
    nextSettlementInMs: number;
    clientReady: boolean;
  };
  connection: {
    configured: boolean;
    syncEnabled: boolean;
    online: boolean;
    autoRetryBlocked: boolean;
    queueAttempts: number;
  };
  activity: {
    days: number | null;
  };
}

export interface DiagnosticPluginInfo {
  version: string;
  build: 'production' | 'test';
}

export interface DiagnosticReportContext {
  current?: DiagnosticCurrent;
  plugin?: DiagnosticPluginInfo;
}
