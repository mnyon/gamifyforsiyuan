import type {
  ReadingClock,
  ReadingRandom,
  ReadingSignalReader,
  ReadingStateStore,
} from './ReadingPorts.js';
import {
  consumeMapPresence,
  noteEmotionalPage,
  resolveCafePresence,
  resolveMapPresence,
  type CafePresence,
  type ReadingPresenceState,
} from '../domain/ReadingPresence.js';
import { buildReadingCandidates, type ReadingCandidates } from '../domain/ReadingSelection.js';
import { isStrongEmotionalSignal } from '../domain/ReadingSignal.js';
import { periodAt } from '../domain/ReadingSchedule.js';
import type { NoteSignal } from '../domain/ReadingSignal.js';
import { activeReadingEntries, pagesVisitedSince } from '../domain/ReadingWindow.js';
import type { ReadingCharacterId } from '../domain/ReadingTypes.js';
import { readingCharacterIds } from '../domain/ReadingTypes.js';

function visibleCandidates(
  candidates: ReadingCandidates,
  pageIds: readonly string[] | undefined,
  cast: readonly ReadingCharacterId[],
): ReadingCandidates {
  const allowed = pageIds ? new Set(pageIds) : undefined;
  const restrict = (id: ReadingCharacterId) =>
    cast.includes(id) ? candidates[id].filter((item) => !allowed || allowed.has(item.pageId)) : [];
  return {
    'cafe-regular': restrict('cafe-regular'),
    'map-visitor': restrict('map-visitor'),
    'trail-partner': restrict('trail-partner'),
  };
}

/** Coordinates bounded note signals with frozen cafe and map presence. */
export class ReadingDirector {
  constructor(
    private readonly store: ReadingStateStore,
    private readonly signals: ReadingSignalReader,
    private readonly clock: ReadingClock,
    private readonly random: ReadingRandom,
    private readonly cast: readonly ReadingCharacterId[] = readingCharacterIds,
  ) {}

  async resolveCafe(): Promise<CafePresence | undefined> {
    const now = this.clock.now();
    const snapshot = this.store.read();
    const { slotKey, startsAt } = periodAt(now);
    const entries = activeReadingEntries(snapshot.readingWindow, now);
    const signals = await this.signals.read(entries.map(({ pageId }) => pageId));
    const candidates = visibleCandidates(buildReadingCandidates(signals), undefined, this.cast);
    const strong = new Set(
      signals
        .filter(
          (signal) =>
            isStrongEmotionalSignal(signal) &&
            (entries.find(({ pageId }) => pageId === signal.pageId)?.lastAt ?? -1) >= startsAt,
        )
        .map(({ pageId }) => pageId),
    );
    let result: CafePresence | undefined;
    await this.store.update((current) => {
      let presence: ReadingPresenceState = current.presence;
      for (const pageId of strong) presence = noteEmotionalPage(presence, pageId, slotKey, true);
      presence = resolveCafePresence(
        presence,
        candidates,
        now,
        () => this.random.next(),
        this.cast,
      );
      const cafe = presence.cafe;
      if (cafe?.item) {
        const itemOpened = pagesVisitedSince(snapshot.readingWindow, cafe.selectedAt).includes(
          cafe.item.pageId,
        );
        presence = { ...presence, cafe: { ...cafe, itemOpened } };
      }
      const regularMapReadingOpened =
        presence.regularMapReadingOpened || presence.map['cafe-regular']?.consumedAt !== undefined;
      if (regularMapReadingOpened && !presence.regularMapReadingOpened)
        presence = { ...presence, regularMapReadingOpened: true };
      result = presence.cafe && {
        ...presence.cafe,
        ...(regularMapReadingOpened && { regularMapReadingOpened }),
        ...(activeReadingEntries(current.readingWindow, now).some(({ edits }) => edits > 0) && {
          hasRecentWriting: true,
        }),
      };
      return { ...current, presence };
    });
    return result;
  }

  async resolveMap(pageIds?: readonly string[]): Promise<ReadingPresenceState> {
    const now = this.clock.now();
    const snapshot = this.store.read();
    const entries = activeReadingEntries(snapshot.readingWindow, now);
    const signals: readonly NoteSignal[] = await this.signals.read(
      entries.map(({ pageId }) => pageId),
    );
    const candidates = visibleCandidates(buildReadingCandidates(signals), pageIds, this.cast);
    let result = snapshot.presence;
    await this.store.update((current) => {
      const presence = resolveMapPresence(
        current.presence,
        candidates,
        now,
        current.readingWindow,
        () => this.random.next(),
        this.cast,
      );
      result = presence;
      return { ...current, presence };
    });
    return result;
  }

  async consumeMap(characterId: ReadingCharacterId, pageId: string): Promise<void> {
    const now = this.clock.now();
    await this.store.update((current) => ({
      ...current,
      presence: consumeMapPresence(current.presence, characterId, pageId, now),
    }));
  }

  /** Page IDs currently inside the local reading history, newest first. */
  readingWindowPages(): readonly string[] {
    const now = this.clock.now();
    return activeReadingEntries(this.store.read().readingWindow, now).map(({ pageId }) => pageId);
  }
}
