import type {
  CafeNoticePending,
  CafeNoticeProgress,
  CafeNoticeState,
  CafeNoticeStore,
} from '../application/CafeChatPorts.js';

function defaultState(): CafeNoticeState {
  return { progress: { deleted: 0, count: 0 } };
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function optionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function parseProgress(value: unknown): CafeNoticeProgress {
  if (!value || typeof value !== 'object') throw new Error('咖啡屋提示格式不正确。');
  const progress = value as Record<string, unknown>;
  if (
    typeof progress.deleted !== 'number' ||
    !Number.isFinite(progress.deleted) ||
    progress.deleted < 0
  )
    throw new Error('咖啡屋提示格式不正确。');
  if (!Number.isSafeInteger(progress.count) || (progress.count as number) < 0)
    throw new Error('咖啡屋提示格式不正确。');
  if (!optionalString(progress.pageId)) throw new Error('咖啡屋提示格式不正确。');
  if (
    progress.inserted !== undefined &&
    (typeof progress.inserted !== 'number' ||
      !Number.isFinite(progress.inserted) ||
      progress.inserted < 0)
  )
    throw new Error('咖啡屋提示格式不正确。');
  if (
    progress.lastTriggeredAt !== undefined &&
    (typeof progress.lastTriggeredAt !== 'number' || !Number.isFinite(progress.lastTriggeredAt))
  )
    throw new Error('咖啡屋提示格式不正确。');
  return {
    deleted: progress.deleted,
    ...(progress.inserted !== undefined && { inserted: progress.inserted }),
    count: progress.count as number,
    ...(progress.pageId ? { pageId: progress.pageId as string } : {}),
    ...(progress.lastTriggeredAt !== undefined
      ? { lastTriggeredAt: progress.lastTriggeredAt as number }
      : {}),
  };
}

function parsePending(value: unknown): CafeNoticePending {
  if (!value || typeof value !== 'object') throw new Error('咖啡屋提示格式不正确。');
  const pending = value as Record<string, unknown>;
  if (
    !nonEmptyString(pending.id) ||
    !nonEmptyString(pending.text) ||
    !nonEmptyString(pending.expression) ||
    typeof pending.createdAt !== 'number' ||
    !Number.isFinite(pending.createdAt) ||
    !optionalString(pending.pageId)
  )
    throw new Error('咖啡屋提示格式不正确。');
  return {
    id: pending.id,
    text: pending.text,
    expression: pending.expression,
    createdAt: pending.createdAt,
    ...(pending.pageId ? { pageId: pending.pageId as string } : {}),
  };
}

function parseState(value: unknown): CafeNoticeState {
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1)
    throw new Error('咖啡屋提示格式不正确。');
  if (!('progress' in value)) throw new Error('咖啡屋提示格式不正确。');
  const state = value as { progress: unknown; pending?: unknown };
  return {
    progress: parseProgress(state.progress),
    ...(state.pending !== undefined ? { pending: parsePending(state.pending) } : {}),
  };
}

export class LocalCafeNotice implements CafeNoticeStore {
  private readonly key: string;

  constructor(
    workspaceKey: string,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly locks?: LockManager,
  ) {
    this.key = workspaceKey + ':cafe-notice';
  }

  read(): CafeNoticeState {
    const raw = this.storage.getItem(this.key);
    if (raw === null) return defaultState();
    return parseState(JSON.parse(raw));
  }

  async update(change: (current: CafeNoticeState) => CafeNoticeState): Promise<void> {
    const save = () => {
      const current = this.read();
      const next = change(current);
      if (next !== current) this.storage.setItem(this.key, JSON.stringify({ version: 1, ...next }));
    };
    if (this.locks) await this.locks.request(this.key, save);
    else save();
  }
}
