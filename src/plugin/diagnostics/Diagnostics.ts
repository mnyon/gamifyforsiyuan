import type {
  DiagnosticEntry,
  DiagnosticEvent,
  DiagnosticReportContext,
  DiagnosticRole,
  DiagnosticRuntime,
  DiagnosticSession,
} from './DiagnosticTypes.js';
import { createDiagnosticSessionId } from './DiagnosticRuntime.js';

const MAX_ENTRIES = 5000;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const REPEAT_WINDOW_MS = 60000;
const REPEAT_SEARCH_LIMIT = 50;

/** Local, bounded diagnostic history. Event payloads contain only operational metadata. */
export class Diagnostics {
  private fallback: Entry[] | undefined;
  private role: DiagnosticRole = 'starting';
  private sequence = 0;
  private truncated = false;
  private storageErrorKind: 'quota' | 'unavailable' | 'corrupt' | undefined;
  private readonly sessionId: string;
  private readonly startedAt: number;

  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly key: string,
    private readonly platform: 'mobile' | 'desktop',
    private readonly runtime: Partial<DiagnosticRuntime> = {},
    private readonly now: () => number = Date.now,
    sessionId = createDiagnosticSessionId(),
  ) {
    this.sessionId = sessionId;
    this.startedAt = now();
  }

  get session(): DiagnosticSession {
    return { id: this.sessionId, startedAt: this.startedAt, role: this.role };
  }

  setRole(role: DiagnosticRole): void {
    this.role = role;
  }

  private read(): Entry[] {
    if (this.fallback) return this.fallback;
    try {
      const raw: unknown = JSON.parse(this.storage.getItem(this.key) ?? '[]');
      if (!Array.isArray(raw)) {
        this.storageErrorKind = 'corrupt';
        return [];
      }
      const now = this.now();
      const recent = raw.filter(
        (entry): entry is Entry =>
          !!entry &&
          typeof entry === 'object' &&
          typeof (entry as { at?: unknown }).at === 'number' &&
          now - (entry as { at: number }).at <= MAX_AGE_MS,
      );
      if (recent.length !== raw.length || recent.length > MAX_ENTRIES) this.truncated = true;
      return recent.slice(-MAX_ENTRIES);
    } catch {
      this.storageErrorKind = 'corrupt';
      return [];
    }
  }

  record(event: DiagnosticEvent): void {
    const at = this.now();
    const entries = this.read();
    const key = this.repeatKey(event);
    if (key) {
      const window = this.repeatWindow(event);
      for (
        let index = entries.length - 1;
        index >= Math.max(0, entries.length - REPEAT_SEARCH_LIMIT);
        index--
      ) {
        const previous = entries[index];
        if (previous.event !== event.event || this.repeatKey(previous) !== key) continue;
        if (at - (previous.lastAt ?? previous.at) >= window) break;
        const repeated = { ...previous, lastAt: at, count: (previous.count ?? 1) + 1 };
        const next = [...entries.slice(0, index), repeated, ...entries.slice(index + 1)];
        console.debug('[gamify] diagnostic', repeated);
        this.save(next);
        return;
      }
    }
    const entry: Entry = {
      ...event,
      at,
      seq: ++this.sequence,
      session: this.sessionId,
      role: this.role,
    };
    const next = [...entries, entry].slice(-MAX_ENTRIES);
    if (next.length < entries.length + 1) this.truncated = true;
    console.debug('[gamify] diagnostic', entry);
    this.save(next);
  }

  private repeatKey(event: DiagnosticEvent): string | null {
    switch (event.event) {
      case 'plugin.error':
        return `plugin.error:${event.source}:${event.kind}:${event.operation ?? ''}:${event.name ?? ''}`;
      case 'todo.scanFailed':
        return `todo.scanFailed:${event.stage}:${event.kind}`;
      case 'transport':
        return `transport:${event.transport}:${event.operation}:${event.endpoint}:${event.outcome}:${event.status ?? ''}:${event.code ?? ''}`;
      case 'edit.skipped':
        return `edit.skipped:${event.reason}`;
      case 'edit.tracked':
        return 'edit.tracked';
      case 'progress.blocked':
        return `progress.blocked:${event.reason}`;
      case 'caret.suppressed':
        return `caret.suppressed:${event.reason}`;
      case 'reward.effect':
        return `reward.effect:${event.effect}:${event.shown}:${event.reason ?? ''}`;
      case 'map':
        return event.outcome === 'failed' ? `map:${event.phase}:${event.kind ?? 'unknown'}` : null;
      case 'background.failure':
        return `background.failure:${event.operation}:${event.kind}`;
      case 'activity.refresh':
      case 'activity.flush':
      case 'reward.flush':
      case 'reward.resolve':
        return event.outcome === 'failed'
          ? `${event.event}:failed:${event.kind ?? 'unknown'}`
          : null;
      case 'writer.stage':
        return event.outcome === 'failed'
          ? `writer.stage:${event.stage}:${event.kind ?? 'unknown'}:${event.optional ? 'optional' : 'required'}`
          : null;
      default:
        return null;
    }
  }

  private repeatWindow(event: DiagnosticEvent): number {
    return event.event === 'caret.suppressed' ? 30000 : REPEAT_WINDOW_MS;
  }

  private save(entries: Entry[]): void {
    try {
      this.storage.setItem(this.key, JSON.stringify(entries));
      this.fallback = undefined;
      this.storageErrorKind = undefined;
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      const message = error instanceof Error ? error.message : '';
      this.storageErrorKind = /quota/i.test(name + ' ' + message) ? 'quota' : 'unavailable';
      this.fallback = entries;
    }
  }

  summary(entries = this.read()) {
    const effectiveAt = (entry: Entry) => entry.lastAt ?? entry.at;
    const latest = (filter: (entry: Entry) => boolean) =>
      entries.reduce<Entry | undefined>((found, entry) => {
        if (!filter(entry)) return found;
        return !found || effectiveAt(entry) >= effectiveAt(found) ? entry : found;
      }, undefined);
    const lastStartup = latest(
      (entry) => entry.event === 'writer.ready' || entry.event === 'writer.failed',
    );
    const lastError = latest(
      (entry) =>
        entry.event === 'plugin.error' ||
        entry.event === 'writer.failed' ||
        entry.event === 'todo.scanFailed',
    );
    const errorCount = entries.reduce(
      (total, entry) =>
        total +
        (entry.event === 'plugin.error' || entry.event === 'writer.failed'
          ? (entry.count ?? 1)
          : 0),
      0,
    );
    const scanFailures = entries.reduce(
      (total, entry) => total + (entry.event === 'todo.scanFailed' ? (entry.count ?? 1) : 0),
      0,
    );
    const rewardTransitions = entries.reduce(
      (total, entry) => total + (entry.event === 'reward.status' ? (entry.count ?? 1) : 0),
      0,
    );
    return {
      timeRange: {
        firstAt: entries[0]?.at ?? null,
        lastAt: entries.at(-1)?.lastAt ?? entries.at(-1)?.at ?? null,
      },
      counts: { entries: entries.length, errors: errorCount, scanFailures, rewardTransitions },
      lastStartup:
        lastStartup?.event === 'writer.failed'
          ? {
              outcome: 'failed',
              stage: lastStartup.stage,
              kind: lastStartup.kind,
              durationMs: lastStartup.durationMs,
              at: lastStartup.at,
            }
          : lastStartup?.event === 'writer.ready'
            ? {
                outcome: 'ok',
                stage: 'ready',
                durationMs: lastStartup.durationMs,
                at: lastStartup.at,
              }
            : null,
      lastError:
        lastError?.event === 'plugin.error'
          ? {
              event: 'plugin.error',
              kind: lastError.kind,
              operation: lastError.operation,
              at: effectiveAt(lastError),
              count: lastError.count ?? 1,
            }
          : lastError?.event === 'writer.failed'
            ? {
                event: 'plugin.error',
                kind: lastError.kind,
                operation: 'writer.initialize',
                at: effectiveAt(lastError),
                count: lastError.count ?? 1,
              }
            : lastError?.event === 'todo.scanFailed'
              ? {
                  event: 'plugin.error',
                  kind: lastError.kind,
                  operation: 'todo.scan',
                  at: effectiveAt(lastError),
                  count: lastError.count ?? 1,
                }
              : null,
      retention: {
        maxEntries: MAX_ENTRIES,
        maxAgeDays: MAX_AGE_MS / 86400000,
        truncated: this.truncated,
      },
    };
  }

  export(context: DiagnosticReportContext = {}): string {
    const entries = this.read();
    return JSON.stringify(
      {
        version: 3,
        generatedAt: new Date(this.now()).toISOString(),
        plugin: context.plugin ?? {
          version: this.runtime.pluginVersion ?? 'unknown',
          build: this.runtime.testMode ? 'test' : 'production',
        },
        platform: this.platform,
        storage: this.fallback ? 'memory' : 'local',
        storageErrorKind: this.storageErrorKind,
        runtime: this.runtime,
        session: this.session,
        summary: this.summary(entries),
        ...(context.current && { current: context.current }),
        entries,
      },
      null,
      2,
    );
  }

  filename(): string {
    const stamp = new Date(this.now())
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z')
      .replace('T', '-');
    const frontend = (this.runtime.frontend || this.platform).replace(/[^a-z0-9-]/gi, '-');
    return `gamify-diagnostics-${stamp}-${frontend}.json`;
  }
}

type Entry = DiagnosticEntry;
