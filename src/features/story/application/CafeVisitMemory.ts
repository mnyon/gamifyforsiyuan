import { visitMemory, restoreVisitMemories } from './VisitMemories.js';
import {
  cafeMemorySourceConversation,
  cafeMemorySourceReadingWindow,
  memoryFromPage,
  upsertPageMemories,
  type CafeMemoryEntry,
  type CafePageExcerpt,
} from '../domain/CafeMemory.js';
import { extractKeywords } from '../domain/TextStatistics.js';
import type { CafeChatDeps, CafePreferences } from './CafeChatPorts.js';
import type { CafeEntry } from './CafeJournal.js';

const maxReadingWindowPages = 8;

// Reading excerpts belong to the visit. Recheck permissions after each page read.
export class CafeVisitMemory {
  private pages: readonly CafePageExcerpt[] = [];
  constructor(
    private readonly deps: CafeChatDeps,
    private readonly visitId: string,
    private readonly now: () => number,
    private readonly newId: () => string,
  ) {}
  memoryList(): readonly CafeMemoryEntry[] {
    const prefs = this.deps.preferences.read();
    if (!prefs.shareMemory) return [];
    return restoreVisitMemories(this.deps.journal.read(), this.deps.memory.read()).filter(
      (entry) =>
        prefs.shareReadingWindow ||
        (entry.source !== cafeMemorySourceReadingWindow && !entry.pageId && entry.kind !== 'note'),
    );
  }

  pageList(): readonly CafePageExcerpt[] {
    return this.deps.preferences.read().shareReadingWindow ? this.pages : [];
  }

  async remember(entries: readonly CafeEntry[], now: number, recalledId?: string): Promise<void> {
    if (!entries.length || !this.deps.preferences.read().shareMemory) return;
    const memories = entries.map((entry) => {
      return visitMemory(entry, this.visitId, now, this.newId());
    });
    await this.deps.memory.update((current) => {
      const updated = recalledId
        ? current.map((entry) =>
            entry.id === recalledId ? { ...entry, lastRecalledAt: now } : entry,
          )
        : current;
      return [...updated, ...memories];
    });
  }

  async replaceOpening(entryId: string, text: string): Promise<void> {
    if (!this.deps.preferences.read().shareMemory) return;
    const tags = extractKeywords(text, [], 3);
    await this.deps.memory.update((current) =>
      current.map((entry) =>
        entry.entryId === entryId && entry.kind === 'opening' ? { ...entry, text, tags } : entry,
      ),
    );
  }

  async rememberNote(text: string, now: number, entryId?: string): Promise<void> {
    const entry: CafeMemoryEntry = {
      id: this.newId(),
      kind: 'remembered',
      text,
      source: cafeMemorySourceConversation,
      tags: extractKeywords(text, [], 3),
      importance: 0.65,
      createdAt: now,
      visitId: this.visitId,
      ...(entryId && { entryId }),
    };
    await this.deps.memory.update((current) => [...current, entry]);
  }

  async refreshPages(preferences: CafePreferences): Promise<void> {
    this.pages = [];
    if (!preferences.shareReadingWindow || !this.deps.pages || !this.deps.readingWindow) return;
    const activity = new Map(
      this.deps
        .readingWindow()
        .map((item) =>
          typeof item === 'string'
            ? ([item, undefined] as const)
            : ([item.pageId, item.lastAt] as const),
        ),
    );
    const pageIds = [...activity.keys()].slice(0, maxReadingWindowPages);
    if (!pageIds.length) return;
    try {
      this.pages = await this.deps.pages.read(pageIds);
    } catch {
      this.pages = [];
      return;
    }
    const now = this.now();
    if (!this.deps.preferences.read().shareReadingWindow) {
      this.pages = [];
      return;
    }
    if (!this.deps.preferences.read().shareMemory) return;
    const incoming = this.pages.map((page) =>
      memoryFromPage(page, {
        id: this.newId(),
        now,
        lastReadAt: activity.get(page.pageId),
        tags: extractKeywords(page.title + ' ' + page.text, [], 4),
      }),
    );
    if (incoming.length)
      await this.deps.memory.update((current) => upsertPageMemories(current, incoming));
  }
}
