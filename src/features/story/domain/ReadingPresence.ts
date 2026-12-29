import { selectReadingItem } from './ReadingSelection.js';
import { mapCooldownElapsed, mapDayKey, periodAt } from './ReadingSchedule.js';
import type { ReadingCharacterId, ReadingItem } from './ReadingTypes.js';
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
  mapReadingPageId?: string;
  mapReadingAt?: number;
  mapReadingReason?: import('./ReadingTypes.js').ReadingItemReason;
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

export function resolveCafePresence(
  state: ReadingPresenceState,
  candidates: readonly ReadingItem[],
  now: number,
  random: () => number,
): ReadingPresenceState {
  const { slotKey } = periodAt(now);
  const current = state.cafe?.slotKey === slotKey ? state.cafe : undefined;
  const interrupt = !current?.forced && emotionalInterruptPending(state, slotKey);
  if (current?.item && !interrupt) return state;
  const cafe: CafePresence = {
    slotKey,
    characterId: 'cafe-regular',
    item: selectReadingItem(candidates, random) ?? null,
    selectedAt: now,
    forced: interrupt || current?.forced === true,
  };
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
  candidates: readonly ReadingItem[],
  now: number,
  readingWindow: ReadingWindow,
  random: () => number,
): ReadingPresenceState {
  const dayKey = mapDayKey(now);
  const current = state.mapDayKey === dayKey ? state.map['cafe-regular'] : undefined;
  const map: ReadingPresenceState['map'] = {};
  if (current && settledMapPresence(current, now, readingWindow)) {
    map['cafe-regular'] = current;
  } else {
    const item = selectReadingItem(candidates, random);
    if (item) map['cafe-regular'] = { characterId: 'cafe-regular', item, selectedAt: now };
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
    regularMapReadingOpened: true,
    map: {
      ...state.map,
      [characterId]: { ...current, consumedAt: now },
    },
  };
}
