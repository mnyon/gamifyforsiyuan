import type { CafeNoticePending, CafeNoticeStore } from './CafeChatPorts.js';

export const cafeNoticeEditThreshold = 120;
export const cafeNoticeCooldownMs = 25 * 60 * 1000;

const linesWithTitle: readonly ((title: string) => string)[] = [
  (title) => `你把《${title}》里的那一段改了又改。我都看见了。`,
  (title) => `《${title}》里的字又变了些，我都看见了。`,
];

const linesWithoutTitle: readonly (() => string)[] = [
  () => '你把刚才那一段改了又改。我都看见了。',
  () => '刚才那一页的字又变了些，我都看见了。',
];

/** One local, deterministic line for the notice that follows enough revisions. */
export function cafeNoticeLine(
  title: string | undefined,
  count: number,
  addedOnly = false,
): string {
  if (addedOnly)
    return title ? `《${title}》里又多了一段。我看见了。` : '刚才那一页又多了一段。我看见了。';
  const index = Math.max(0, count - 1);
  return title
    ? linesWithTitle[index % linesWithTitle.length]!(title)
    : linesWithoutTitle[index % linesWithoutTitle.length]!();
}

export interface CafeNoticeDeps {
  store: CafeNoticeStore;
  newId: () => string;
  now?: () => number;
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
      const cooling =
        base.lastTriggeredAt !== undefined && now - base.lastTriggeredAt < this.cooldownMs;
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
