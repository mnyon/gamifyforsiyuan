import {
  cafeMemorySourceConversation,
  cafeMemorySourceReadingWindow,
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
} from '../domain/CafeReaction.js';
import { extractKeywords } from '../domain/TextStatistics.js';
import { CafeJournalVisit, type CafeEntry, type CafeVisit } from './CafeJournal.js';
import type {
  CafeChatContext,
  CafeChatDeps,
  CafePreferences,
  CafeReactionTrace,
  CafeSayResult,
  CafeNoticePending,
} from './CafeChatPorts.js';
import { buildCafeReplyTurn, type CafeModelReply } from './CafeReply.js';
import { createCafeTrace } from './CafeChatTrace.js';
import { forgetCafeJournal } from './CafeJournalAdmin.js';

type NewEntry = Omit<CafeEntry, 'id'>;

export type { CafeChatContext, CafeChatDeps, CafeSayResult } from './CafeChatPorts.js';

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
    const pending = await this.consumeNotice();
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
      mapReadingTitle: this.pages.find(({ pageId }) => pageId === context.mapReadingPageId)?.title,
      hasRecentWriting: pending ? false : context.hasRecentWriting,
    });
    if (pending)
      await this.record([{ kind: 'girl', text: pending.text, expression: pending.expression }]);
    if (!opening) {
      if (!pending) this.visits = this.deps.journal.read();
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
    const memories = preferences.shareMemory
      ? this.deps.memory
          .read()
          .filter(
            (entry) =>
              preferences.shareReadingWindow || entry.source !== cafeMemorySourceReadingWindow,
          )
      : [];
    const pages = preferences.shareReadingWindow ? this.pages : [];
    const local = reactToCafeMessage({ text, now, memories, pages, currentVisitId: this.visitId });
    const turn = buildCafeReplyTurn({
      text,
      now,
      entries: this.currentEntries,
      memories,
      pages,
    });
    await this.record([{ kind: 'player', text }]);
    if (!preferences.replyEnabled) return { visits: this.visits };
    let modelReply: CafeModelReply | undefined;
    let modelFailed = false;
    if (this.deps.reply) {
      try {
        modelReply = await this.deps.reply(turn);
      } catch {
        modelFailed = true;
      }
    }
    if (modelReply) {
      const entries: NewEntry[] = [
        { kind: 'girl', text: modelReply.reply, expression: modelReply.expression },
      ];
      if (modelReply.action) entries.push({ kind: 'action', text: modelReply.action });
      const recorded = await this.record(entries);
      const girlEntry = recorded.find((entry) => entry.kind === 'girl');
      if (modelReply.remember) await this.rememberNote(modelReply.remember, now, girlEntry?.id);
      if (girlEntry)
        await this.deps.traces.append(
          createCafeTrace({
            id: this.newId(),
            visitId: this.visitId,
            entryId: girlEntry.id,
            at: now,
            text,
            local,
            source: 'model',
            expression: modelReply.expression,
            emoji: '',
            reply: modelReply.reply,
            ...(modelReply.action && { action: modelReply.action }),
          }),
        );
      return {
        visits: this.visits,
        reaction: {
          ...local,
          expression: modelReply.expression,
          emoji: '',
          reply: modelReply.reply,
          ...(modelReply.action && { action: modelReply.action }),
        },
      };
    }
    const entries: NewEntry[] = [
      { kind: 'reaction', text: local.emoji, expression: local.expression },
    ];
    if (local.action) entries.push({ kind: 'action', text: local.action });
    const recorded = await this.record(entries);
    const reactionEntry = recorded.find((entry) => entry.kind === 'reaction');
    if (reactionEntry)
      await this.deps.traces.append(
        createCafeTrace({
          id: this.newId(),
          visitId: this.visitId,
          entryId: reactionEntry.id,
          at: now,
          text,
          local,
          source: 'local',
          expression: local.expression,
          emoji: local.emoji,
          ...(local.action && { action: local.action }),
        }),
      );
    return { visits: this.visits, reaction: local, ...(modelFailed && { modelFailed: true }) };
  }

  async receiveNotice(text: string, expression: string): Promise<readonly CafeVisit[]> {
    await this.record([{ kind: 'girl', text, expression }]);
    return this.visits;
  }

  async sitQuietly(): Promise<readonly CafeVisit[]> {
    await this.record([{ kind: 'action', text: sitAction }]);
    return this.visits;
  }

  async forget(visitId: string, entryId?: string): Promise<readonly CafeVisit[]> {
    this.visits = await forgetCafeJournal(this.deps, visitId, entryId);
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

  private async rememberNote(text: string, now: number, entryId?: string): Promise<void> {
    const entry: CafeMemoryEntry = {
      id: this.newId(),
      kind: 'remembered',
      text,
      source: cafeMemorySourceConversation,
      tags: extractKeywords(text, [], 3),
      importance: 0.5,
      createdAt: now,
      visitId: this.visitId,
      ...(entryId && { entryId }),
    };
    await this.deps.memory.update((current) => [...current, entry]);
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

  private async consumeNotice(): Promise<CafeNoticePending | undefined> {
    const store = this.deps.notice;
    if (!store) return undefined;
    try {
      let pending: CafeNoticePending | undefined;
      await store.update((current) => {
        pending = current.pending;
        return current.pending ? { progress: current.progress } : current;
      });
      return pending;
    } catch {
      return undefined;
    }
  }
}
