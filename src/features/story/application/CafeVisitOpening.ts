import type { CafeChatContext, CafePreferences } from './CafeChatPorts.js';
import type { CafeEntry, CafeVisit } from './CafeJournal.js';
import type { CafeMemoryEntry, CafePageExcerpt } from '../domain/CafeMemory.js';
import { resolveCafeOpening } from '../domain/CafeReaction.js';
import { openingWords } from '../domain/CafeVoice.js';
import { decideCafeMoment, type CafeDecision, type CafeInspiration } from './CafeDirector.js';

type NewEntry = Omit<CafeEntry, 'id'>;
interface OpeningContext {
  visitId: string;
  priorVisits: readonly CafeVisit[];
  now: number;
  preferences: CafePreferences;
  context: CafeChatContext;
  availableMemories: readonly CafeMemoryEntry[];
  pages: readonly CafePageExcerpt[];
  pending: boolean;
  inspiration?: CafeInspiration;
}

export function planCafeOpening({
  visitId,
  priorVisits,
  now,
  preferences,
  context,
  availableMemories,
  pages,
  pending,
  inspiration,
}: OpeningContext):
  { lines: readonly NewEntry[]; decision?: CafeDecision; recalledId?: string } | undefined {
  const sourceIds = new Set(priorVisits.flatMap((visit) => visit.entries.map((entry) => entry.id)));
  const recentlyRecalled = priorVisits.some(
    (visit) =>
      now - visit.startedAt < 30 * 60_000 &&
      visit.entries.some((entry) => entry.event === 'moment:recall'),
  );
  const memories = availableMemories.filter(
    (entry) =>
      entry.visitId !== visitId &&
      (!entry.entryId || sourceIds.has(entry.entryId)) &&
      (!entry.pageId || pages.some((page) => page.pageId === entry.pageId)),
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
    mapReadingTitle: pages.find(({ pageId }) => pageId === context.mapReadingPageId)?.title,
    hasRecentWriting:
      preferences.shareReadingWindow &&
      !pending &&
      !writingAlreadyMentioned &&
      context.hasRecentWriting,
  });
  if (!opening) return;
  if (
    !pending &&
    opening.id === 'reunion' &&
    inspiration &&
    preferences.shareReadingWindow &&
    preferences.shareMemory
  ) {
    let samples: ReturnType<typeof inspiration.history> = [];
    try {
      samples = inspiration.history();
    } catch {
      /* A damaged optional index does not block visits. */
    }
    const decision = decideCafeMoment(
      priorVisits,
      samples,
      now,
      preferences,
      inspiration.packs?.(),
    );
    if (decision) return { lines: decision.entries, decision };
  }
  const voice =
    !pending &&
    preferences.replyEnabled &&
    openingWords({
      weather: context.weather,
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
  return { lines, recalledId: opening.memory?.id };
}
