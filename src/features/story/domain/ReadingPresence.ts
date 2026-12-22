import type { ReadingCandidates } from './ReadingSelection.js';
import { selectCafeItem, selectReadingItem } from './ReadingSelection.js';
import { mapCooldownElapsed, mapDayKey, periodAt } from './ReadingSchedule.js';
import { readingCharacterIds, type ReadingCharacterId, type ReadingItem } from './ReadingTypes.js';
import type { ReadingWindow } from './ReadingWindow.js';

export interface CafePresence {
  slotKey: string;
  characterId: ReadingCharacterId;
  item: ReadingItem | null;
  selectedAt: number;
  forced: boolean;
  /** True when the recommended page was opened after this presence was frozen. */
  itemOpened?: boolean;
  regularMapReadingOpened?: boolean;
  hasRecentWriting?: boolean;
}

export interface MapPresence {
  characterId: ReadingCharacterId;
  item: ReadingItem;
  selectedAt: number;
  consumedAt?: number;
}

export interface ReadingPresenceState {
  cafe?: CafePresence;
  mapDayKey?: string;
  map: Partial<Record<ReadingCharacterId, MapPresence>>;
  regularMapReadingOpened?: boolean;
  emotionalSlotKey?: string;
  emotionalPageIds: readonly string[];
  emotionalConsumedSlotKey?: string;
}

export function emptyReadingPresence(): ReadingPresenceState {
  return { map: {}, emotionalPageIds: [] };
}

export function noteEmotionalPage(
  state: ReadingPresenceState,
  pageId: string,
  slotKey: string,
  strong: boolean,
): ReadingPresenceState {
  if (!strong || !pageId) return state;
  const sameSlot = state.emotionalSlotKey === slotKey;
  const pages = sameSlot ? state.emotionalPageIds : [];
  if (pages.includes(pageId)) return state;
  return {
    ...state,
    emotionalSlotKey: slotKey,
    emotionalPageIds: [...pages, pageId].slice(-12),
    emotionalConsumedSlotKey:
      state.emotionalConsumedSlotKey === slotKey ? slotKey : state.emotionalConsumedSlotKey,
  };
}

export function emotionalInterruptPending(state: ReadingPresenceState, slotKey: string): boolean {
  return (
    state.emotionalSlotKey === slotKey &&
    state.emotionalPageIds.length >= 3 &&
    state.emotionalConsumedSlotKey !== slotKey
  );
}

function nextCafePresence(
  candidates: ReadingCandidates,
  slotKey: string,
  now: number,
  random: () => number,
  forceGirl: boolean,
  cast: readonly ReadingCharacterId[],
): CafePresence {
  const girlEnabled = cast.includes('cafe-regular');
  const forcedItem =
    forceGirl && girlEnabled ? selectReadingItem(candidates['cafe-regular'], random) : undefined;
  const item = forcedItem ?? selectCafeItem(candidates, periodAt(now).period, random, cast);
  return {
    slotKey,
    characterId: item?.characterId ?? (girlEnabled ? 'cafe-regular' : (cast[0] ?? 'cafe-regular')),
    item: item ?? null,
    selectedAt: now,
    forced: forceGirl,
  };
}

export function resolveCafePresence(
  state: ReadingPresenceState,
  candidates: ReadingCandidates,
  now: number,
  random: () => number,
  cast: readonly ReadingCharacterId[] = readingCharacterIds,
): ReadingPresenceState {
  const { slotKey } = periodAt(now);
  const candidate = state.cafe?.slotKey === slotKey ? state.cafe : undefined;
  const current =
    candidate &&
    cast.includes(candidate.characterId) &&
    (!candidate.item || cast.includes(candidate.item.characterId))
      ? candidate
      : undefined;
  const interrupt = !current?.forced && emotionalInterruptPending(state, slotKey);
  if (current?.item && !interrupt) return state;
  const cafe = nextCafePresence(
    candidates,
    slotKey,
    now,
    random,
    interrupt || current?.forced === true,
    cast,
  );
  if (current && !interrupt && !cafe.item) return state;
  return {
    ...state,
    cafe,
    ...(interrupt && { emotionalConsumedSlotKey: slotKey }),
  };
}

function settledMapPresence(
  presence: MapPresence,
  now: number,
  readingWindow: ReadingWindow,
): boolean {
  return (
    presence.consumedAt === undefined ||
    !mapCooldownElapsed(presence.consumedAt, presence.item.pageId, now, readingWindow)
  );
}

export function resolveMapPresence(
  state: ReadingPresenceState,
  candidates: ReadingCandidates,
  now: number,
  readingWindow: ReadingWindow,
  random: () => number,
  cast: readonly ReadingCharacterId[] = readingCharacterIds,
): ReadingPresenceState {
  const dayKey = mapDayKey(now);
  const reset = state.mapDayKey !== dayKey;
  const map: Partial<Record<ReadingCharacterId, MapPresence>> = {};
  for (const characterId of cast) {
    const current = reset ? undefined : state.map[characterId];
    if (current && settledMapPresence(current, now, readingWindow)) map[characterId] = current;
  }

  const used = new Set(
    Object.values(map)
      .filter((presence): presence is MapPresence => !!presence)
      .map((presence) => presence.item.pageId),
  );
  for (const characterId of cast) {
    if (map[characterId]) continue;
    const item = selectReadingItem(
      candidates[characterId].filter((candidate) => !used.has(candidate.pageId)),
      random,
    );
    if (!item) continue;
    map[characterId] = { characterId, item, selectedAt: now };
    used.add(item.pageId);
  }
  return { ...state, mapDayKey: dayKey, map };
}

export function consumeMapPresence(
  state: ReadingPresenceState,
  characterId: ReadingCharacterId,
  pageId: string,
  now: number,
): ReadingPresenceState {
  const current = state.map[characterId];
  if (!current) throw new Error('这次相遇已经离开了。');
  if (current.item.pageId !== pageId) throw new Error('推荐页与这次相遇不一致。');
  if (current.consumedAt !== undefined) return state;
  return {
    ...state,
    ...(characterId === 'cafe-regular' && { regularMapReadingOpened: true }),
    map: {
      ...state.map,
      [characterId]: { ...current, consumedAt: now },
    },
  };
}
