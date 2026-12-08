import {
  diagnosticCurrent,
  type DiagnosticErrorKind,
  type DiagnosticReportContext,
  type DiagnosticSnapshotSource,
  type Diagnostics,
  type WriterStage,
} from './Diagnostics.js';
import { downloadDiagnostics } from './diagnosticsExport.js';
import { errorMessage } from '../presentation/elements.js';
import { diagnosticErrorKind, diagnosticSupportCode } from './errorReporting.js';
import { setTransportObserver } from '../adapters/TransportObserver.js';

export interface DiagnosticFlowHost extends DiagnosticSnapshotSource {
  diagnostics?: Diagnostics;
  testMode: boolean;
  isMobile: boolean;
}

type DiagnosticApi = {
  summary(): unknown;
  export(): string;
  download(): void;
};

export class WriterTrace {
  private stage: WriterStage = 'audit';
  private stageStartedAt = Date.now();
  private readonly startedAt = this.stageStartedAt;

  constructor(private readonly host: DiagnosticFlowHost) {
    this.host.writerReady = false;
    this.host.writerStage = this.stage;
    this.host.writerFailedStage = undefined;
    this.host.writerFailureCode = undefined;
    this.host.diagnostics?.record({ event: 'writer.started' });
  }

  advance(stage: WriterStage): void {
    this.stage = stage;
    this.host.writerStage = stage;
  }

  complete(outcome: 'ok' | 'failed', kind?: DiagnosticErrorKind, optional = false): void {
    const now = Date.now();
    this.host.diagnostics?.record({
      event: 'writer.stage',
      stage: this.stage,
      outcome,
      durationMs: now - this.stageStartedAt,
      ...(kind && { kind }),
      ...(optional && { optional: true }),
    });
    this.stageStartedAt = now;
  }

  ready(): void {
    this.host.writerReady = true;
    this.host.writerStage = undefined;
    this.host.diagnostics?.record({
      event: 'writer.ready',
      durationMs: Date.now() - this.startedAt,
    });
  }

  fail(error: unknown): void {
    const kind = diagnosticErrorKind(error);
    const code = diagnosticSupportCode(`writer-${this.stage}`, kind);
    this.host.writerReady = false;
    this.host.writerFailedStage = this.stage;
    this.host.writerFailureCode = code;
    this.host.diagnostics?.record({
      event: 'writer.stage',
      stage: this.stage,
      outcome: 'failed',
      durationMs: Date.now() - this.stageStartedAt,
      kind,
    });
    this.host.diagnostics?.record({
      event: 'writer.failed',
      stage: this.stage,
      kind,
      durationMs: Date.now() - this.startedAt,
      code,
    });
  }
}

/** Session, transport and support-report lifecycle for diagnostics. */
export class DiagnosticFlow {
  private cleanup?: () => void;
  private api?: DiagnosticApi;

  constructor(private readonly host: DiagnosticFlowHost) {}

  start(): void {
    if (!this.host.diagnostics) return;
    this.host.diagnostics.record({ event: 'session.started' });
    this.cleanup = setTransportObserver((event) =>
      this.host.diagnostics?.record({ event: 'transport', ...event }),
    );
    const api = {
      summary: () => this.host.diagnostics?.summary(),
      export: () => this.host.diagnostics?.export(this.context()) ?? '',
      download: () => this.download(),
    };
    this.api = api;
    (globalThis as { __gamifyDiagnostics?: DiagnosticApi }).__gamifyDiagnostics = api;
  }

  waiting(): void {
    this.host.diagnostics?.setRole('standby');
    this.host.diagnostics?.record({ event: 'writer.waiting' });
  }

  acquired(mode: 'web-locks' | 'single-window'): void {
    this.host.diagnostics?.setRole('writer');
    this.host.diagnostics?.record({ event: 'writer.acquired', mode });
  }

  writerStarted(): WriterTrace {
    return new WriterTrace(this.host);
  }

  context(): DiagnosticReportContext {
    return {
      current: diagnosticCurrent(this.host),
      plugin: {
        version: PLUGIN_VERSION,
        build: this.host.testMode ? 'test' : 'production',
      },
    };
  }

  download(): void {
    if (!this.host.diagnostics) return;
    downloadDiagnostics(this.host.diagnostics, this.context(), this.host.isMobile);
  }

  failureMessage(error: unknown): string {
    const message = errorMessage(error);
    return this.host.writerFailureCode
      ? `${message}（诊断码 ${this.host.writerFailureCode}）`
      : message;
  }

  dispose(): void {
    if (this.host.diagnostics) {
      this.host.diagnostics.record({
        event: 'session.unloaded',
        durationMs: Date.now() - this.host.diagnostics.session.startedAt,
      });
      if (this.host.active) this.host.diagnostics.record({ event: 'writer.released' });
    }
    this.cleanup?.();
    if (
      this.api &&
      (globalThis as { __gamifyDiagnostics?: DiagnosticApi }).__gamifyDiagnostics === this.api
    )
      delete (globalThis as { __gamifyDiagnostics?: DiagnosticApi }).__gamifyDiagnostics;
  }
}
