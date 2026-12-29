import { familiarMapLine } from '../domain/CafeVoice.js';
import { selectCafeMemories } from '../domain/CafeMemory.js';
import { periodAt } from '../domain/ReadingSchedule.js';
import type {
  CafeMapLineStore,
  CafeMemoryStore,
  CafePageReader,
  CafePreferencesStore,
} from './CafeChatPorts.js';
import type { CafeMapReason } from './CafeReply.js';

export interface CafeMapNarratorDeps {
  memories: CafeMemoryStore;
  preferences: CafePreferencesStore;
  pages?: CafePageReader;
  lines: CafeMapLineStore;
  reason?: CafeMapReason;
  now?: () => number;
}

export interface CafeMapNarratorInput {
  characterId: string;
  pageId: string;
  selectedAt: number;
  revisitTitle?: string;
}

/** Generates one model reason per frozen map presence and caches it for that presence. */
export class CafeMapNarrator {
  private readonly pending = new Map<string, Promise<string | undefined>>();
  private readonly now: () => number;

  constructor(private readonly deps: CafeMapNarratorDeps) {
    this.now = deps.now ?? Date.now;
  }

  async lineFor(input: CafeMapNarratorInput): Promise<string | undefined> {
    if (input.characterId !== 'cafe-regular') return undefined;
    const preferences = this.deps.preferences.read();
    if (!preferences.shareReadingWindow) return undefined;
    if (input.revisitTitle && preferences.shareMemory) {
      const memory = this.deps.memories
        .read()
        .find((entry) => entry.kind === 'note' && entry.pageId === input.pageId);
      if (memory?.readingDays && memory.readingDays >= 2)
        return familiarMapLine(input.revisitTitle, memory.readingDays);
    }
    if (!this.deps.reason || !this.deps.pages) return undefined;
    const key = [
      input.characterId,
      input.selectedAt,
      input.pageId,
      preferences.shareMemory ? 'memory' : 'page',
    ].join(':');
    const cached = this.deps.lines.read().find((line) => line.key === key);
    if (cached) return cached.text;
    const existing = this.pending.get(key);
    if (existing) return existing;
    const task = this.generate(input, key, preferences.shareMemory).finally(() =>
      this.pending.delete(key),
    );
    this.pending.set(key, task);
    return task;
  }

  private async generate(input: CafeMapNarratorInput, key: string, shareMemory: boolean) {
    const allowed = () => {
      const current = this.deps.preferences.read();
      return current.shareReadingWindow && current.shareMemory === shareMemory;
    };
    if (!this.deps.pages || !this.deps.reason) return undefined;
    let page;
    try {
      page = (await this.deps.pages.read([input.pageId]))[0];
    } catch {
      return undefined;
    }
    if (!page || page.pageId !== input.pageId || !allowed()) return undefined;
    const memories = shareMemory
      ? this.deps.memories.read().filter((entry) => entry.pageId !== input.pageId)
      : [];
    const selected = selectCafeMemories(page.title + ' ' + page.text, memories, 4).map(
      ({ kind, text }) => ({ kind, text }),
    );
    try {
      const text = await this.deps.reason({
        title: page.title,
        excerpt: page.text.slice(0, 400),
        memories: selected,
        period: periodAt(this.now()).period,
      });
      if (!allowed()) return undefined;
      await this.deps.lines.save(key, text);
      return allowed() ? text : undefined;
    } catch {
      return undefined;
    }
  }
}
