import type { BlockEdit } from '../features/progress/domain/types.js';
import type {
  CafeMemoryStore,
  CafePreferencesStore,
} from '../features/story/application/CafeChatPorts.js';
import type { CafeNoticeTracker } from '../features/story/application/CafeNotice.js';
import type { ReadingStateStore } from '../features/story/application/ReadingPorts.js';
import { cafeMemorySourceReadingWindow } from '../features/story/domain/CafeMemory.js';

export interface CafeNoticeHost {
  now(): number;
  report(error: unknown): void;
  view?: {
    cafeNoticeUi?: {
      deliver(pending: { text: string; expression: string }): Promise<boolean>;
      refresh(): void;
    };
  };
}

/** Turns confirmed edits on her designated page into a live or pending notice. */
export class CafeNoticeFlow {
  constructor(
    private readonly host: CafeNoticeHost,
    private readonly readingStore: ReadingStateStore,
    private readonly tracker: CafeNoticeTracker,
    private readonly memory?: Pick<CafeMemoryStore, 'read'>,
    private readonly preferences?: Pick<CafePreferencesStore, 'read'>,
  ) {}

  recordEdits(pageId: string | undefined, edits: readonly BlockEdit[]): void {
    try {
      if (!pageId) return;
      const deleted = edits.reduce((sum, edit) => sum + (edit.deleted ?? 0), 0);
      const inserted = edits.reduce((sum, edit) => sum + (edit.inserted ?? 0), 0);
      if (deleted + inserted <= 0) return;
      const designated = this.readingStore.read().presence.map['cafe-regular']?.item.pageId;
      if (designated && designated !== pageId) return;
      const title = this.titleFor(pageId);
      void this.tracker
        .recordEdit({
          pageId,
          ...(designated && { designatedPageId: designated }),
          deleted,
          inserted,
          ...(title && { title }),
        })
        .then(async (pending) => {
          if (!pending) return;
          const delivered = await (this.host.view?.cafeNoticeUi?.deliver(pending) ??
            Promise.resolve(false));
          if (delivered) await this.tracker.clearPending(pending.id);
          this.host.view?.cafeNoticeUi?.refresh();
        })
        .catch((error) => this.host.report(error));
    } catch (error) {
      this.host.report(error);
    }
  }

  private titleFor(pageId: string): string | undefined {
    try {
      const prefs = this.preferences?.read();
      if (prefs && (!prefs.shareReadingWindow || !prefs.shareMemory)) return undefined;
      const entry = this.memory
        ?.read()
        .find((item) => item.pageId === pageId && item.source === cafeMemorySourceReadingWindow);
      if (!entry) return undefined;
      const [title] = entry.text.split('：');
      return entry.title || title || undefined;
    } catch {
      return undefined;
    }
  }
}

export function attachCafeNotice(
  host: CafeNoticeHost,
  readingStore: ReadingStateStore,
  runtime: {
    noticeTracker: CafeNoticeTracker;
    memory?: Pick<CafeMemoryStore, 'read'>;
    preferences?: Pick<CafePreferencesStore, 'read'>;
  },
): CafeNoticeFlow {
  return new CafeNoticeFlow(
    host,
    readingStore,
    runtime.noticeTracker,
    runtime.memory,
    runtime.preferences,
  );
}
