import { HabiticaError } from '../adapters/habitica/HabiticaError.js';
import type { RewardAuditLog } from '../features/progress/adapters/RewardAuditLog.js';
import { errorMessage } from '../presentation/elements.js';
import type { DiagnosticErrorKind, DiagnosticOperation, Diagnostics } from './Diagnostics.js';

export interface ErrorHost {
  diagnostics?: Diagnostics;
  audit?: RewardAuditLog;
  message: string;
  render(): void;
}

export function diagnosticErrorKind(error: unknown): DiagnosticErrorKind {
  if (error instanceof HabiticaError) return 'habitica';
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : '';
  if (name === 'TimeoutError' || /signal timed out/i.test(message)) return 'timeout';
  if (name === 'AbortError') return 'abort';
  if (
    name === 'TypeError' &&
    /is not a function|Cannot read properties|undefined is not|not supported/i.test(message)
  )
    return 'capability';
  if (name === 'TypeError' && /Failed to fetch|NetworkError|Load failed/i.test(message))
    return 'network';
  if (/\bHTTP\s+\d{3}\b/i.test(message)) return 'http';
  if (/SiYuan API error|code \d+/i.test(message)) return 'api';
  if (/格式|不正确|Invalid|Unexpected/i.test(message)) return 'schema';
  return 'unknown';
}

export function diagnosticSupportCode(scope: string, kind: DiagnosticErrorKind): string {
  const stable = scope
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .toUpperCase();
  return `GM-${stable}-${kind.toUpperCase()}`;
}

export function reportPluginError(
  host: ErrorHost,
  error: unknown,
  operation?: DiagnosticOperation,
): void {
  const name =
    error instanceof Error && /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(error.name)
      ? error.name
      : undefined;
  host.diagnostics?.record({
    event: 'plugin.error',
    source: error instanceof HabiticaError ? 'habitica' : 'plugin',
    kind: diagnosticErrorKind(error),
    ...(operation && { operation }),
    ...(name && { name }),
  });
  const message = errorMessage(error);
  host.audit?.record({
    at: Date.now(),
    kind: error instanceof HabiticaError ? 'connection' : 'reward',
    action: 'error',
    message,
  });
  if (!(error instanceof HabiticaError)) host.message = message;
  host.render();
}
