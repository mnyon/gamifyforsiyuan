import type { CafeNoticePending, CafeNoticeStore } from './CafeChatPorts.js';

export const cafeNoticeEditThreshold = 120;
export const cafeNoticeCooldownMs = 25 * 60 * 1000;

// Only the edit counts and an allowed title are known. Never imply reading the draft.
export function cafeNoticeLine(
  title: string | undefined,
  count: number,
  addedOnly = false,
): string {
  const page = title ? `《${title}》` : '刚才那一页';
  const passage = title ? `《${title}》里的那一段` : '刚才那一段';
  const lines = addedOnly
    ? [
        `${page}又长了一截。我的咖啡还没凉呢。`,
        `${page}又多了些字。我把书签往后挪了一点。`,
        `${page}还在往下写呀。那我再坐一会儿。`,
      ]
    : [
        `${passage}，你又动过笔了。我有时也会为了半句话，坐上好一会儿。`,
        `改${passage}的时候，有没有哪句舍不得删？我总是把它们留在纸背面。`,
        `${passage}又变了些。要是我的草稿，纸上大概已经全是小箭头了。`,
      ];
  return lines[Math.max(0, count - 1) % lines.length]!;
}

export interface CafeNoticeDeps {
  store: CafeNoticeStore;
  newId: () => string;
  now?: () => number;
  cadence?: () => import('./CafeDirector.js').Cadence;
  threshold?: number;
  cooldownMs?: number;
}

export interface CafeNoticeEdit {
  pageId: string;
  designatedPageId?: string;
  deleted: number;
  inserted?: number;
  title?: string;
}

/** Counts added and removed characters and produces at most one pending notice. */
export class CafeNoticeTracker {
  private readonly now: () => number;
  private readonly threshold: number;
  private readonly cooldownMs: number;

  constructor(private readonly deps: CafeNoticeDeps) {
    this.now = deps.now ?? Date.now;
    this.threshold = deps.threshold ?? cafeNoticeEditThreshold;
    this.cooldownMs = deps.cooldownMs ?? cafeNoticeCooldownMs;
  }

  get pending(): CafeNoticePending | undefined {
    return this.deps.store.read().pending;
  }

  async recordEdit(input: CafeNoticeEdit): Promise<CafeNoticePending | undefined> {
    const insertedDelta = input.inserted ?? 0;
    if (input.deleted + insertedDelta <= 0) return undefined;
    const designated = input.designatedPageId ?? input.pageId;
    if (!designated || input.pageId !== designated) return undefined;
    const cadence = this.deps.cadence?.();
    if (cadence === 'quiet') return undefined;
    const delay = cadence ? (cadence === 'lively' ? 4 : 12) * 3600000 : this.cooldownMs;
    const now = this.now();
    let triggered: CafeNoticePending | undefined;
    await this.deps.store.update((current) => {
      const previous = current.progress;
      const base =
        previous.pageId === designated
          ? previous
          : {
              pageId: designated,
              deleted: 0,
              count: previous.count,
              ...(previous.lastTriggeredAt !== undefined
                ? { lastTriggeredAt: previous.lastTriggeredAt }
                : {}),
            };
      const deleted = base.deleted + input.deleted;
      const inserted = (base.inserted ?? 0) + insertedDelta;
      const cooling = base.lastTriggeredAt !== undefined && now - base.lastTriggeredAt < delay;
      if (deleted + inserted < this.threshold || cooling)
        return { ...current, progress: { ...base, deleted, ...(inserted > 0 && { inserted }) } };
      const count = base.count + 1;
      triggered = {
        id: this.deps.newId(),
        text: cafeNoticeLine(input.title, count, deleted === 0),
        expression: 'looking-room',
        createdAt: now,
        pageId: designated,
      };
      return {
        progress: { pageId: designated, deleted: 0, lastTriggeredAt: now, count },
        pending: triggered,
      };
    });
    return triggered;
  }

  async clearPending(id: string): Promise<void> {
    await this.deps.store.update((current) =>
      current.pending?.id === id ? { progress: current.progress } : current,
    );
  }

  async consumePending(): Promise<CafeNoticePending | undefined> {
    let pending: CafeNoticePending | undefined;
    await this.deps.store.update((current) => {
      pending = current.pending;
      return current.pending ? { progress: current.progress } : current;
    });
    return pending;
  }
}
