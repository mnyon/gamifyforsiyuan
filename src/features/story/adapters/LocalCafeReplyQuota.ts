import type { CafeReplyQuota } from '../application/CafeChatPorts.js';

export const maxDailyCafeRichReplies = 8;

function localDay(now: number): string {
  const date = new Date(now);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function parseCount(raw: string | null): { day: string; count: number } {
  if (raw === null) return { day: '', count: 0 };
  try {
    const value: unknown = JSON.parse(raw);
    if (
      value &&
      typeof value === 'object' &&
      'version' in value &&
      value.version === 1 &&
      'day' in value &&
      typeof value.day === 'string' &&
      'count' in value &&
      typeof value.count === 'number' &&
      Number.isSafeInteger(value.count) &&
      value.count >= 0
    )
      return { day: value.day, count: value.count };
  } catch {
    /* A damaged local counter must not lock her richer responses forever. */
  }
  return { day: '', count: 0 };
}

/** Device-local daily allowance. The model configuration is synced, this cost guard is not. */
export class LocalCafeReplyQuota implements CafeReplyQuota {
  private readonly key: string;

  constructor(
    workspaceKey: string,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly locks?: LockManager,
    private readonly limit = maxDailyCafeRichReplies,
  ) {
    this.key = workspaceKey + ':cafe-reply-quota';
  }

  async consume(now: number): Promise<boolean> {
    const reserve = () => {
      const day = localDay(now);
      const current = parseCount(this.storage.getItem(this.key));
      const count = current.day === day ? current.count : 0;
      if (count >= this.limit) return false;
      this.storage.setItem(this.key, JSON.stringify({ version: 1, day, count: count + 1 }));
      return true;
    };
    return this.locks ? this.locks.request(this.key, reserve) : reserve();
  }
}
