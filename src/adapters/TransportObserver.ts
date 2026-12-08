const SLOW_REQUEST_MS = 750;

export type TransportName = 'siyuan' | 'habitica';
export type TransportOperation =
  | 'api.request'
  | 'file.read'
  | 'file.write'
  | 'dir.list'
  | 'dir.ensure'
  | 'sql.query'
  | 'http.request';
export type TransportOutcome =
  'ok' | 'http' | 'api' | 'timeout' | 'network' | 'abort' | 'schema' | 'unknown';

export interface TransportObservation {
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

export type TransportObserver = (event: TransportObservation) => void;

let current: TransportObserver | undefined;
const clock = () =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

export function setTransportObserver(observer?: TransportObserver): () => void {
  const previous = current;
  current = observer;
  return () => {
    if (current === observer) current = previous;
  };
}

export function beginTransport(
  base: Omit<TransportObservation, 'durationMs' | 'outcome'>,
  always = false,
): (outcome: TransportOutcome, extra?: Pick<TransportObservation, 'status' | 'code'>) => void {
  const started = clock();
  return (outcome, extra = {}) => {
    const event = { ...base, ...extra, outcome, durationMs: Math.max(0, clock() - started) };
    if (always || outcome !== 'ok' || event.durationMs >= SLOW_REQUEST_MS) current?.(event);
  };
}

export function transportOutcome(error: unknown): TransportOutcome {
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : '';
  if (name === 'TimeoutError' || /signal timed out/i.test(message)) return 'timeout';
  if (name === 'AbortError') return 'abort';
  if (name === 'TypeError' && /Failed to fetch|NetworkError|Load failed/i.test(message))
    return 'network';
  if (/格式|不正确|Invalid|Unexpected|JSON/i.test(message)) return 'schema';
  return 'unknown';
}

export function failedTransportOutcome(
  error: unknown,
  status?: number,
  code?: number,
): TransportOutcome {
  if (status !== undefined && status >= 400) return 'http';
  if (code !== undefined && code !== 0) return 'api';
  return transportOutcome(error);
}

export function siyuanEndpoint(path: string): string {
  return path.split(/[?#]/, 1)[0] || '/api/unknown';
}

export function habiticaEndpoint(path: string): string {
  const clean = path.split(/[?#]/, 1)[0] || '/unknown';
  if (/^\/tasks\/[^/]+\/score\/up$/.test(clean)) return '/tasks/:id/score/up';
  if (/^\/tasks\/[^/]+$/.test(clean)) return '/tasks/:id';
  if (/^\/user\/class\/cast\/[^/]+$/.test(clean)) return '/user/class/cast/:key';
  if (/^\/user\/buy\/[^/]+$/.test(clean)) return '/user/buy/:key';
  if (/^\/user\/equip\/equipped\/[^/]+$/.test(clean)) return '/user/equip/equipped/:key';
  if (/^\/shops\/[^/]+$/.test(clean)) return '/shops/:kind';
  return clean;
}
