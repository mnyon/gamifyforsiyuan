import type { TaskRow } from '../../features/progress/domain/types.js';
import { beginTransport, failedTransportOutcome, siyuanEndpoint } from '../TransportObserver.js';

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('思源查询结果不正确');
  return value as Record<string, unknown>;
}
export async function queryRows(path: string, body: object): Promise<unknown> {
  const finish = beginTransport({
    transport: 'siyuan',
    operation: 'sql.query',
    endpoint: siyuanEndpoint(path),
    method: 'POST',
    timeoutMs: 15000,
  });
  let status: number | undefined;
  let code: number | undefined;
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    status = response.status;
    if (!response.ok) throw new Error('思源暂时无法读取 TODO');
    const result = object(await response.json());
    code = typeof result.code === 'number' ? result.code : undefined;
    if (result.code !== 0)
      throw new Error(typeof result.msg === 'string' ? result.msg : 'TODO 读取失败');
    finish('ok', { status, code });
    return result.data;
  } catch (error) {
    finish(failedTransportOutcome(error, status, code), {
      ...(status !== undefined && { status }),
      ...(code !== undefined && { code }),
    });
    throw error;
  }
}
function rows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new Error('思源查询结果不是数组');
  return value.map(object);
}
export function taskRows(value: unknown): TaskRow[] {
  return rows(value).map((row) => {
    if (typeof row.id !== 'string' || typeof row.markdown !== 'string')
      throw new Error('TODO 查询结果不正确');
    const created =
      typeof row.created === 'string' && /^\d{14}$/.test(row.created) ? row.created : undefined;
    return { id: row.id, markdown: row.markdown, ...(created && { created }) };
  });
}
export function updatedRows(
  value: unknown,
): Array<{ id: string; updated: string | number | null }> {
  return rows(value).map((row) => {
    if (
      typeof row.id !== 'string' ||
      !(row.updated === null || typeof row.updated === 'string' || typeof row.updated === 'number')
    )
      throw new Error('笔记更新时间格式不正确');
    return { id: row.id, updated: row.updated };
  });
}
