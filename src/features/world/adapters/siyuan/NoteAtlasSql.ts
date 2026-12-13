/**
 * Shared SiYuan SQL transport and validation helpers for NoteAtlas reads.
 *
 * Keeping these primitives in one module lets the collector and the page
 * aggregate reader use the same ID/count validation without importing each
 * other.
 */

export interface SiYuanPost {
  (path: string, body: object): Promise<unknown>;
}

export interface ProgressOptions {
  onProgress?: (message: string) => void;
  shouldStop?: () => boolean;
}

export const batchSize = 256;
export const idPattern = /^\d{14}-[a-z0-9]{7}$/;

export function assertActive(options: ProgressOptions): void {
  if (!options.shouldStop?.()) return;
  const error = new Error('采集已取消');
  error.name = 'AbortError';
  throw error;
}

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid SiYuan response');
  return value as Record<string, unknown>;
}

export function rows(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Invalid SiYuan row list');
  return value.map(object);
}

export function string(value: unknown) {
  if (typeof value !== 'string') throw new Error('Invalid SiYuan text field');
  return value;
}

export function text(value: unknown) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  throw new Error('Invalid SiYuan text field');
}

export function id(value: unknown) {
  if (typeof value !== 'string' || !idPattern.test(value)) throw new Error('Invalid SiYuan ID');
  return value;
}

export function count(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Invalid SiYuan count');
  return value;
}

export const quote = (value: string) => "'" + id(value) + "'";

export function sql(post: SiYuanPost, stmt: string) {
  return post('/api/query/sql', { stmt, mode: 'readonly' }).then(rows);
}

export function timestamp(value: unknown): string | undefined {
  return typeof value === 'string' && /^\d{14}$/.test(value) ? value : undefined;
}

export function parentPageId(value: unknown, pageId: string): string | null | undefined {
  if (typeof value !== 'string') return;
  const parts = value.split('/').filter(Boolean);
  if (parts.pop() !== pageId + '.sy') return;
  const parent = parts.at(-1);
  return parent === undefined ? null : idPattern.test(parent) ? parent : undefined;
}

export const json = (value: unknown): unknown => JSON.parse(string(value));
