import { CafeVisitMemory } from './CafeVisitMemory.js';
import { planCafeOpening } from './CafeVisitOpening.js';
import type { CafeDecision } from './CafeDirector.js';
import type { CafeMemoryEntry, CafePageExcerpt } from '../domain/CafeMemory.js';
import { reactToCafeMessage, type CafeReaction } from '../domain/CafeReaction.js';
import { CafeJournalVisit, type CafeEntry, type CafeVisit } from './CafeJournal.js';
import type {
  CafeChatContext,
  CafeChatDeps,
  CafePreferences,
  CafeReactionTrace,
  CafeSayResult,
  CafeNoticePending,
} from './CafeChatPorts.js';
import {
  buildCafeOpeningReplyTurn,
  buildCafeReplyTurn,
  CafeModelRequestError,
  cafeRichOpeningMoments,
  type CafeModelReply,
  type CafeRichOpeningMoment,
} from './CafeReply.js';
import { createCafeTrace } from './CafeChatTrace.js';
import { forgetCafeJournal } from './CafeJournalAdmin.js';

type NewEntry = Omit<CafeEntry, 'id'>;

export type { CafeChatContext, CafeChatDeps, CafeSayResult } from './CafeChatPorts.js';

const sitAction = '她把杯子挪近了些。你们一起听了一会儿窗外的雨。';

interface RichOpeningCandidate {
  voiceId: string;
  moment: CafeRichOpeningMoment;
  action: string;
  draft: string;
}

function richOpeningMoment(event: string | undefined): CafeRichOpeningMoment | undefined {
  const moment = event?.slice('moment:'.length);
  return (cafeRichOpeningMoments as readonly string[]).includes(moment ?? '')
    ? (moment as CafeRichOpeningMoment)
    : undefined;
}

/** One cafe visit: journal entries, derived memories, statistical reactions and traces. */
export class CafeChat {
  readonly visitId: string;
  private decision?: CafeDecision;
  private richOpening?: RichOpeningCandidate;
  private readonly visit: CafeJournalVisit;
  private readonly now: () => number;
  private readonly newId: () => string;
  private visits: readonly CafeVisit[] = [];
  private readonly memory: CafeVisitMemory;

  constructor(
    private readonly deps: CafeChatDeps,
    visitId: string,
  ) {
    this.visitId = visitId;
    this.now = deps.now ?? Date.now;
    this.newId = deps.newId;
    this.memory = new CafeVisitMemory(deps, visitId, this.now, this.newId);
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
    return this.memory.memoryList();
  }
  pageList(): readonly CafePageExcerpt[] {
    return this.memory.pageList();
  }

  traceList(): readonly CafeReactionTrace[] {
    return this.deps.traces.read();
  }

  async start(context: CafeChatContext = {}): Promise<readonly CafeVisit[]> {
    const now = this.now();
    this.richOpening = undefined;
    await this.memory.refreshPages(this.deps.preferences.read());
    const pending = await this.consumeNotice();
    const preferences = this.deps.preferences.read();
    const priorVisits = this.deps.journal
      .read()
      .filter((visit) => visit.id !== this.visitId && visit.entries.length > 0);
    const opening = planCafeOpening({
      visitId: this.visitId,
      priorVisits,
      now,
      preferences,
      context,
      availableMemories: this.memoryList(),
      pages: this.pageList(),
      pending: !!pending,
      inspiration: this.deps.inspiration,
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
    const recorded = await this.record(opening.lines, opening.recalledId);
    if (opening.decision) this.decision = opening.decision;
    else {
      this.recalledId = opening.recalledId;
      if (!pending) this.richOpening = this.richOpeningCandidate(recorded);
    }
    return this.visits;
  }

  async enrichOpening(): Promise<readonly CafeVisit[]> {
    const candidate = this.richOpening;
    this.richOpening = undefined;
    if (!candidate || !this.deps.preferences.read().richReplyEnabled) return this.visits;
    const replyPort = this.deps.richReply;
    const quota = this.deps.replyQuota;
    if (!replyPort || !quota) return this.visits;
    try {
      if (!(await replyPort.ready())) return this.visits;
    } catch {
      return this.visits;
    }
    const now = this.now();
    try {
      if (!(await quota.consume(now))) return this.visits;
    } catch {
      this.reportRichFailure(candidate.moment, 'unknown', now);
      return this.visits;
    }
    const turn = buildCafeOpeningReplyTurn({
      moment: candidate.moment,
      action: candidate.action,
      draft: candidate.draft,
      now,
      entries: this.currentEntries,
      memories: this.memoryList(),
      pages: this.pageList(),
    });
    const started = this.now();
    let reply: CafeModelReply;
    try {
      reply = await replyPort.reply(turn);
    } catch (error) {
      this.reportRichFailure(candidate.moment, error, started);
      return this.visits;
    }
    if (!this.deps.preferences.read().richReplyEnabled) return this.visits;
    const current = this.currentEntries.find((entry) => entry.id === candidate.voiceId);
    if (!current || current.event !== 'opening-voice') return this.visits;
    try {
      await this.replaceRichOpening(candidate, current, reply);
    } catch (error) {
      this.reportRichFailure(candidate.moment, error, started);
    }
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

  private richOpeningCandidate(entries: readonly CafeEntry[]): RichOpeningCandidate | undefined {
    const voice = entries.find((entry) => entry.kind === 'girl' && entry.event === 'opening-voice');
    const moment = richOpeningMoment(
      entries.find((entry) => entry.event?.startsWith('moment:'))?.event,
    );
    if (!voice || !moment) return;
    return {
      voiceId: voice.id,
      moment,
      action: entries.find((entry) => entry.kind === 'action')?.text ?? '',
      draft: voice.text,
    };
  }

  private async replaceRichOpening(
    candidate: RichOpeningCandidate,
    current: CafeEntry,
    reply: CafeModelReply,
  ): Promise<void> {
    let updated: readonly CafeVisit[] = this.visits;
    let replaced = false;
    await this.deps.journal.update((visits) => {
      updated = visits.map((visit) => {
        if (visit.id !== this.visitId) return visit;
        return {
          ...visit,
          entries: visit.entries.map((entry) => {
            if (entry.id !== candidate.voiceId) return entry;
            replaced = true;
            return { ...entry, text: reply.reply, expression: reply.expression };
          }),
        };
      });
      return updated;
    });
    this.visits = updated;
    if (!replaced) return;
    await this.memory.replaceOpening(candidate.voiceId, reply.reply);
    const local: CafeReaction = {
      expression: current.expression === 'smiling' ? 'smiling' : 'quiet',
      emoji: '',
      action: candidate.action,
      emotion: 'neutral',
      emotionScore: 0,
      keywords: [],
    };
    await this.deps.traces.append(
      createCafeTrace({
        id: this.newId(),
        visitId: this.visitId,
        entryId: candidate.voiceId,
        at: this.now(),
        text: '主动开场',
        local,
        source: 'openai-compatible',
        expression: reply.expression,
        emoji: '',
        reply: reply.reply,
      }),
    );
  }

  private reportRichFailure(moment: CafeRichOpeningMoment, error: unknown, started: number): void {
    const failure = error instanceof CafeModelRequestError ? error : undefined;
    const kind = failure && failure.kind !== 'config' ? failure.kind : ('unknown' as const);
    this.deps.onRichReplyFailed?.({
      moment,
      kind,
      durationMs: Math.max(0, this.now() - started),
      ...(failure?.status !== undefined && { status: failure.status }),
    });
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
      if (modelReply.remember)
        await this.memory.rememberNote(modelReply.remember, now, girlEntry?.id);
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
    const retain = this.deps.preferences.read().shareMemory;
    this.visits = await this.visit.record(
      retain ? entries.map((e) => ({ ...e, memoryAt: now })) : entries,
    );
    const recorded = this.currentEntries.slice(before);
    await this.memory.remember(recorded, now, recalledId);
    return recorded;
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
