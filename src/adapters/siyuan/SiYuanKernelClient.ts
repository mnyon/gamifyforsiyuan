import { beginTransport, failedTransportOutcome, siyuanEndpoint } from '../TransportObserver.js';

export interface SiYuanResponse<T> {
  code: number;
  msg?: string;
  data?: T;
}

export type SiYuanFetcher = typeof fetch;

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('思源 API 返回值不是对象');
  return value as Record<string, unknown>;
}

function response<T>(value: unknown): SiYuanResponse<T> {
  const result = record(value);
  if (typeof result.code !== 'number') throw new Error('思源 API 响应格式不正确');
  return {
    code: result.code,
    msg: typeof result.msg === 'string' ? result.msg : undefined,
    ...('data' in result ? { data: result.data as T } : {}),
  };
}

/** Thin transport adapter. It intentionally has no Task vocabulary. */
export class SiYuanKernelClient {
  constructor(
    private readonly fetcher: SiYuanFetcher = (input, init) => fetch(input, init),
    private readonly timeoutMs = 15000,
  ) {}

  async post<T>(path: string, body: object): Promise<T> {
    const finish = beginTransport({
      transport: 'siyuan',
      operation: 'api.request',
      endpoint: siyuanEndpoint(path),
      method: 'POST',
      timeoutMs: this.timeoutMs,
    });
    let status: number | undefined;
    let code: number | undefined;
    try {
      const result = await this.fetcher(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      status = result.status;
      if (!result.ok) throw new Error(`思源 API 请求失败（HTTP ${result.status}）`);
      const envelope = response<T>(await result.json());
      code = envelope.code;
      if (envelope.code !== 0)
        throw new Error(envelope.msg || `思源 API 请求失败（code ${envelope.code}）`);
      if (!('data' in envelope)) throw new Error('思源 API 响应格式不正确');
      finish('ok', { status, code });
      return envelope.data as T;
    } catch (error) {
      finish(failedTransportOutcome(error, status, code), {
        ...(status !== undefined && { status }),
        ...(code !== undefined && { code }),
      });
      throw error;
    }
  }
}
