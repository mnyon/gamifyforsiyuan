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
import { activeReadingEntries } from '../domain/ReadingWindow.js';
import type { ReadingCharacterId } from '../domain/ReadingTypes.js';

function visibleCandidates(
  candidates: ReadingCandidates,
  pageIds: readonly string[] | undefined,
): ReadingCandidates {
  if (!pageIds) return candidates;
  const allowed = new Set(pageIds);
  return {
    'cafe-regular': candidates['cafe-regular'].filter((item) => allowed.has(item.pageId)),
    'map-visitor': candidates['map-visitor'].filter((item) => allowed.has(item.pageId)),
    'trail-partner': candidates['trail-partner'].filter((item) => allowed.has(item.pageId)),
  };
}

/** Coordinates bounded note signals with frozen cafe and map presence. */
export class ReadingDirector {
  constructor(
    private readonly store: ReadingStateStore,
    private readonly signals: ReadingSignalReader,
    private readonly clock: ReadingClock,
    private readonly random: ReadingRandom,
  ) {}

  async resolveCafe(): Promise<CafePresence | undefined> {
    const now = this.clock.now();
    const snapshot = this.store.read();
    const { slotKey, startsAt } = periodAt(now);
    const entries = activeReadingEntries(snapshot.readingWindow, now);
    const signals = await this.signals.read(entries.map(({ pageId }) => pageId));
    const candidates = buildReadingCandidates(signals);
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
      presence = resolveCafePresence(presence, candidates, now, () => this.random.next());
      result = presence.cafe;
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
    const candidates = visibleCandidates(buildReadingCandidates(signals), pageIds);
    let result = snapshot.presence;
    await this.store.update((current) => {
      const presence = resolveMapPresence(
        current.presence,
        candidates,
        now,
        current.readingWindow,
        () => this.random.next(),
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
}
