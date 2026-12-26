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
}

/** Generates one model reason per frozen map presence and caches it for that presence. */
export class CafeMapNarrator {
  private readonly now: () => number;

  constructor(private readonly deps: CafeMapNarratorDeps) {
    this.now = deps.now ?? Date.now;
  }

  async lineFor(input: CafeMapNarratorInput): Promise<string | undefined> {
    if (input.characterId !== 'cafe-regular' || !this.deps.reason || !this.deps.pages)
      return undefined;
    const key = `${input.characterId}:${input.selectedAt}:${input.pageId}`;
    const cached = this.deps.lines.read().find((line) => line.key === key);
    if (cached) return cached.text;
    const preferences = this.deps.preferences.read();
    if (!preferences.shareReadingWindow) return undefined;
    let page;
    try {
      page = (await this.deps.pages.read([input.pageId]))[0];
    } catch {
      return undefined;
    }
    if (!page) return undefined;
    const memories = preferences.shareMemory ? this.deps.memories.read() : [];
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
      await this.deps.lines.save(key, text);
      return text;
    } catch {
      return undefined;
    }
  }
}
