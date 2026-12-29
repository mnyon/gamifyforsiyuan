import { decideCafeMoment, type CafeDecision } from './CafeDirector.js';
import { openingWords } from '../domain/CafeVoice.js';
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
  private decision?: CafeDecision;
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

  private recalledId?: string;

  recalledMemory() {
    return this.recalledId
      ? this.memoryList().find((entry) => entry.id === this.recalledId)
      : undefined;
  }

  memoryList(): readonly CafeMemoryEntry[] {
    const prefs = this.deps.preferences.read();
    if (!prefs.shareMemory) return [];
    return this.deps.memory
      .read()
      .filter(
        (entry) =>
          prefs.shareReadingWindow ||
          (entry.source !== cafeMemorySourceReadingWindow &&
            !entry.pageId &&
            entry.kind !== 'note'),
      );
  }

  pageList(): readonly CafePageExcerpt[] {
    return this.deps.preferences.read().shareReadingWindow ? this.pages : [];
  }

  traceList(): readonly CafeReactionTrace[] {
    return this.deps.traces.read();
  }

  async start(context: CafeChatContext = {}): Promise<readonly CafeVisit[]> {
    const now = this.now();
    await this.refreshPages(this.deps.preferences.read());
    const pending = await this.consumeNotice();
    const preferences = this.deps.preferences.read();
    const priorVisits = this.deps.journal
      .read()
      .filter((visit) => visit.id !== this.visitId && visit.entries.length > 0);
    const sourceIds = new Set(
      priorVisits.flatMap((visit) => visit.entries.map((entry) => entry.id)),
    );
    const recentlyRecalled = priorVisits.some(
      (visit) =>
        now - visit.startedAt < 30 * 60_000 &&
        visit.entries.some((entry) => entry.event === 'moment:recall'),
    );
    const memories = this.memoryList().filter(
      (entry) =>
        entry.visitId !== this.visitId &&
        (!entry.entryId || sourceIds.has(entry.entryId)) &&
        (!entry.pageId || this.pages.some((page) => page.pageId === entry.pageId)),
    );
    const lastVisitAt = priorVisits.length
      ? Math.max(...priorVisits.map((visit) => visit.startedAt))
      : undefined;
    const previous = preferences.shareMemory
      ? [...priorVisits]
          .reverse()
          .find((visit) => visit.entries.some((entry) => entry.event === 'opening-voice'))
          ?.entries.find((entry) => entry.event === 'opening-voice')
      : undefined;
    const mapOpened =
      context.regularMapReadingOpened &&
      (context.mapReadingAt === undefined ||
        lastVisitAt === undefined ||
        context.mapReadingAt > lastVisitAt);
    const writingAlreadyMentioned = priorVisits.some(
      (visit) =>
        now - visit.startedAt < 6 * 3600_000 &&
        visit.entries.some((entry) => entry.event === 'moment:recent-writing'),
    );
    const opening = resolveCafeOpening({
      now,
      hasPriorVisit: priorVisits.length > 0,
      lastVisitAt,
      memories: pending || recentlyRecalled ? [] : memories,
      regularMapReadingOpened: mapOpened,
      mapReadingTitle: this.pageList().find(({ pageId }) => pageId === context.mapReadingPageId)
        ?.title,
      hasRecentWriting:
        preferences.shareReadingWindow &&
        !pending &&
        !writingAlreadyMentioned &&
        context.hasRecentWriting,
    });
    if (pending)
      await this.record([
        {
          kind: 'girl',
          event: 'cafe-notice',
          text:
            pending.pageId && (!preferences.shareMemory || !preferences.shareReadingWindow)
              ? '刚才那一页，你又写了一会儿。'
              : pending.text,
          expression: pending.expression,
        },
      ]);
    if (!opening) {
      if (!pending) this.visits = this.deps.journal.read();
      return this.visits;
    }
    if (
      !pending &&
      opening.id === 'reunion' &&
      this.deps.inspiration &&
      preferences.shareReadingWindow &&
      preferences.shareMemory
    ) {
      let samples: ReturnType<typeof this.deps.inspiration.history> = [];
      try {
        samples = this.deps.inspiration.history();
      } catch {
        /* A damaged optional index does not block visits. */
      }
      const decision = decideCafeMoment(
        priorVisits,
        samples,
        now,
        preferences,
        this.deps.inspiration.packs?.(),
      );
      if (decision) {
        await this.record(decision.entries);
        this.decision = decision;
        return this.visits;
      }
    }
    const voice =
      !pending &&
      preferences.replyEnabled &&
      openingWords({
        moment: opening.id,
        now,
        lastVisitAt,
        memory: opening.memory,
        reason: preferences.shareReadingWindow ? context.mapReadingReason : undefined,
        previous: previous?.text,
      });
    const lines: NewEntry[] = [
      {
        kind: 'reaction',
        text: opening.emoji,
        expression: opening.expression,
        event: 'moment:' + opening.id,
      },
      { kind: 'action', text: opening.action },
    ];
    if (voice)
      lines.push({
        kind: 'girl',
        text: voice,
        event: 'opening-voice',
        expression: opening.expression,
      });
    if (opening.memory?.entryId) {
      for (const line of lines) line.recalls = opening.memory.entryId;
    }
    await this.record(lines, opening.memory?.id);
    this.recalledId = opening.memory?.id;
    return this.visits;
  }

  get impression() {
    if (
      !this.decision ||
      !this.deps.preferences.read().shareMemory ||
      !this.deps.preferences.read().shareReadingWindow
    )
      return;
    const last = this.currentEntries.at(-1);
    if (last?.event !== 'opening-voice') return;
    try {
      const entries = this.deps.journal.read().find((v) => v.id === this.visitId)?.entries;
      if (
        !entries?.some((e) => e.id === last.id) ||
        !entries.some((e) => e.event === 'moment:' + this.decision!.theme)
      )
        return;
      if (!this.deps.inspiration?.history().some((o) => o.at === this.decision!.observedAt)) return;
    } catch {
      return;
    }
    return this.decision;
  }

  async correctImpression() {
    const decision = this.impression;
    if (!decision) return this.visits;
    const ids = new Set(this.currentEntries.map((e) => e.id));
    const replacement: CafeEntry = {
      id: this.newId(),
      kind: 'action',
      text: '她把这张纸收了起来。',
      event: 'dismissed:' + decision.theme,
    };
    await this.deps.journal.update((visits) =>
      visits.map((v) =>
        v.id !== this.visitId
          ? v
          : { ...v, entries: [replacement, ...v.entries.filter((e) => !ids.has(e.id))] },
      ),
    );
    this.visits = this.deps.journal.read();
    this.decision = undefined;
    await this.deps.memory.update((entries) =>
      entries.filter((e) => !e.entryId || !ids.has(e.entryId)),
    );
    await this.deps.traces.remove(ids);
    return this.visits;
  }

  async say(text: string): Promise<CafeSayResult> {
    const now = this.now();
    const preferences = this.deps.preferences.read();
    const memories = this.memoryList();
    const pages = this.pageList();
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
    await this.record([{ kind: 'girl', text, expression, event: 'cafe-notice' }]);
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

  private async record(
    entries: readonly NewEntry[],
    recalledId?: string,
  ): Promise<readonly CafeEntry[]> {
    const now = this.now();
    const before = this.currentEntries.length;
    this.visits = await this.visit.record(entries);
    const recorded = this.currentEntries.slice(before);
    await this.remember(recorded, now, recalledId);
    return recorded;
  }

  private async remember(
    entries: readonly CafeEntry[],
    now: number,
    recalledId?: string,
  ): Promise<void> {
    if (!entries.length || !this.deps.preferences.read().shareMemory) return;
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
      return memoryFromEntry(
        entry.event === 'opening-voice' ? { ...entry, kind: 'opening' } : entry,
        {
          id: this.newId(),
          visitId: this.visitId,
          now,
          tags,
          importance,
        },
      );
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

  private async rememberNote(text: string, now: number, entryId?: string): Promise<void> {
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

  private async refreshPages(preferences: CafePreferences): Promise<void> {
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
