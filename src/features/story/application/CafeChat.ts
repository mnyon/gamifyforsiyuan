import {
  forgetCafeMemory,
  memoryFromEntry,
  memoryFromPage,
  upsertPageMemories,
  type CafeMemoryEntry,
  type CafePageExcerpt,
} from '../domain/CafeMemory.js';
import {
  cafeEmotionScore,
  reactToCafeMessage,
  resolveCafeOpening,
  type CafeReaction,
} from '../domain/CafeReaction.js';
import { extractKeywords } from '../domain/TextStatistics.js';
import {
  CafeJournalVisit,
  type CafeEntry,
  type CafeJournalStore,
  type CafeVisit,
} from './CafeJournal.js';
import type {
  CafeMemoryStore,
  CafePageReader,
  CafePreferences,
  CafePreferencesStore,
  CafeReactionLogStore,
  CafeReactionTrace,
} from './CafeChatPorts.js';

type NewEntry = Omit<CafeEntry, 'id'>;

export interface CafeChatDeps {
  journal: CafeJournalStore;
  memory: CafeMemoryStore;
  traces: CafeReactionLogStore;
  preferences: CafePreferencesStore;
  pages?: CafePageReader;
  readingWindow?: () => readonly string[];
  now?: () => number;
  newId: () => string;
}

export interface CafeChatContext {
  regularMapReadingOpened?: boolean;
  hasRecentWriting?: boolean;
}

export interface CafeSayResult {
  visits: readonly CafeVisit[];
  reaction?: CafeReaction;
}

const maxReadingWindowPages = 8;
const sitAction = '她把杯子挪近了些。你们一起听了一会儿窗外的雨。';

/** One cafe visit: journal entries, derived memories, statistical reactions and traces. */
export class CafeChat {
  readonly visitId: string;
  private readonly visit: CafeJournalVisit;
  private readonly now: () => number;
  private readonly newId: () => string;
  private visits: readonly CafeVisit[] = [];
  private pages: readonly CafePageExcerpt[] = [];

  constructor(
    private readonly deps: CafeChatDeps,
    visitId: string,
  ) {
    this.visitId = visitId;
    this.now = deps.now ?? Date.now;
    this.newId = deps.newId;
    this.visit = new CafeJournalVisit(deps.journal, visitId, this.now(), this.newId);
  }

  get currentVisits(): readonly CafeVisit[] {
    return this.visits;
  }

  get currentEntries(): readonly CafeEntry[] {
    return this.visit.entries(this.visits);
  }

  memoryList(): readonly CafeMemoryEntry[] {
    return this.deps.memory.read();
  }

  pageList(): readonly CafePageExcerpt[] {
    return this.pages;
  }

  traceList(): readonly CafeReactionTrace[] {
    return this.deps.traces.read();
  }

  async start(context: CafeChatContext = {}): Promise<readonly CafeVisit[]> {
    const now = this.now();
    const preferences = this.deps.preferences.read();
    await this.refreshPages(preferences);
    const priorVisits = this.deps.journal
      .read()
      .filter((visit) => visit.id !== this.visitId && visit.entries.length > 0);
    const memories = preferences.shareMemory ? this.deps.memory.read() : [];
    const opening = resolveCafeOpening({
      now,
      hasPriorVisit: priorVisits.length > 0,
      lastVisitAt: priorVisits.length
        ? Math.max(...priorVisits.map((visit) => visit.startedAt))
        : undefined,
      memories,
      regularMapReadingOpened: context.regularMapReadingOpened,
      hasRecentWriting: context.hasRecentWriting,
    });
    if (!opening) {
      this.visits = this.deps.journal.read();
      return this.visits;
    }
    await this.record([
      {
        kind: 'reaction',
        text: opening.emoji,
        expression: opening.expression,
        event: 'moment:' + opening.id,
      },
      { kind: 'action', text: opening.action },
    ]);
    return this.visits;
  }

  async say(text: string): Promise<CafeSayResult> {
    const now = this.now();
    const preferences = this.deps.preferences.read();
    const memories = preferences.shareMemory ? this.deps.memory.read() : [];
    const pages = preferences.shareReadingWindow ? this.pages : [];
    const reaction = preferences.replyEnabled
      ? reactToCafeMessage({ text, now, memories, pages, currentVisitId: this.visitId })
      : undefined;
    const entries: NewEntry[] = [{ kind: 'player', text }];
    if (reaction) {
      entries.push({ kind: 'reaction', text: reaction.emoji, expression: reaction.expression });
      if (reaction.action) entries.push({ kind: 'action', text: reaction.action });
    }
    const recorded = await this.record(entries);
    if (!reaction) return { visits: this.visits };
    const reactionEntry = recorded.find((entry) => entry.kind === 'reaction');
    if (reactionEntry) {
      await this.deps.traces.append({
        id: this.newId(),
        visitId: this.visitId,
        entryId: reactionEntry.id,
        at: now,
        text,
        emotion: reaction.emotion,
        emotionScore: reaction.emotionScore,
        keywords: reaction.keywords,
        ...(reaction.matchedMemoryId && { matchedMemoryId: reaction.matchedMemoryId }),
        ...(reaction.matchedPageId && { matchedPageId: reaction.matchedPageId }),
        ...(reaction.similarity !== undefined && { similarity: reaction.similarity }),
        expression: reaction.expression,
        emoji: reaction.emoji,
        ...(reaction.action && { action: reaction.action }),
      });
    }
    return { visits: this.visits, reaction };
  }

  async sitQuietly(): Promise<readonly CafeVisit[]> {
    await this.record([{ kind: 'action', text: sitAction }]);
    return this.visits;
  }

  async forget(visitId: string, entryId?: string): Promise<readonly CafeVisit[]> {
    const before = this.deps.journal.read();
    this.visits = await this.visit.forget(visitId, entryId);
    const remaining = new Set(
      this.visits.flatMap((visit) => visit.entries.map((entry) => entry.id)),
    );
    const removed = new Set(
      before
        .flatMap((visit) => visit.entries.map((entry) => entry.id))
        .filter((id) => !remaining.has(id)),
    );
    if (removed.size) {
      await this.deps.memory.update((entries) => forgetCafeMemory(entries, removed));
      await this.deps.traces.remove(removed);
    }
    return this.visits;
  }

  async savePreferences(next: CafePreferences): Promise<void> {
    await this.deps.preferences.update(() => next);
  }

  private async record(entries: readonly NewEntry[]): Promise<readonly CafeEntry[]> {
    const now = this.now();
    const before = this.currentEntries.length;
    this.visits = await this.visit.record(entries);
    const recorded = this.currentEntries.slice(before);
    await this.remember(recorded, now);
    return recorded;
  }

  private async remember(entries: readonly CafeEntry[], now: number): Promise<void> {
    if (!entries.length) return;
    const memories = entries.map((entry) => {
      const tags = extractKeywords(entry.text, [], 3);
      const emotion = cafeEmotionScore(entry.text);
      const importance =
        entry.kind === 'player'
          ? 0.5 + 0.2 * Math.min(1, emotion.score / 2) + (tags.length ? 0.1 : 0)
          : entry.kind === 'girl'
            ? 0.4
            : entry.kind === 'reaction'
              ? 0.3
              : 0.2;
      return memoryFromEntry(entry, {
        id: this.newId(),
        visitId: this.visitId,
        now,
        tags,
        importance,
      });
    });
    await this.deps.memory.update((current) => [...current, ...memories]);
  }

  private async refreshPages(preferences: CafePreferences): Promise<void> {
    this.pages = [];
    if (!preferences.shareReadingWindow || !this.deps.pages || !this.deps.readingWindow) return;
    const pageIds = [...new Set(this.deps.readingWindow())].slice(0, maxReadingWindowPages);
    if (!pageIds.length) return;
    try {
      this.pages = await this.deps.pages.read(pageIds);
    } catch {
      this.pages = [];
      return;
    }
    const now = this.now();
    const incoming = this.pages.map((page) =>
      memoryFromPage(page, {
        id: this.newId(),
        now,
        tags: extractKeywords(page.title + ' ' + page.text, [], 4),
      }),
    );
    if (incoming.length)
      await this.deps.memory.update((current) => upsertPageMemories(current, incoming));
  }
}
