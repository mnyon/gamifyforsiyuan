import type { DayPeriod } from './ReadingSchedule.js';
import type { NoteSignal, ScoredSignal } from './ReadingSignal.js';
import { scoreSignalForCharacter } from './ReadingSignal.js';
import {
  readingCharacterIds,
  readingItemId,
  type ReadingCharacterId,
  type ReadingItem,
} from './ReadingTypes.js';

export type ReadingCandidates = Readonly<Record<ReadingCharacterId, readonly ReadingItem[]>>;

function sortedKeys<T extends string>(record: Readonly<Partial<Record<T, number>>>): T[] {
  return Object.keys(record).sort() as T[];
}

export function buildReadingItems(
  signals: readonly NoteSignal[],
  characterId: ReadingCharacterId,
): readonly ReadingItem[] {
  return signals
    .flatMap((signal) => {
      const scored: ScoredSignal | undefined = scoreSignalForCharacter(characterId, signal);
      if (!scored) return [];
      return [
        {
          id: readingItemId(characterId, signal.pageId, scored.reason),
          characterId,
          pageId: signal.pageId,
          reason: scored.reason,
          score: scored.score,
        } satisfies ReadingItem,
      ];
    })
    .sort((left, right) => right.score - left.score || left.pageId.localeCompare(right.pageId))
    .slice(0, 20);
}

export function buildReadingCandidates(signals: readonly NoteSignal[]): ReadingCandidates {
  return Object.fromEntries(
    readingCharacterIds.map((characterId) => [
      characterId,
      buildReadingItems(signals, characterId),
    ]),
  ) as ReadingCandidates;
}

function demand(items: readonly ReadingItem[]): number {
  if (!items.length) return 0;
  const top = items.slice(0, 3);
  return top.reduce((sum, item) => sum + item.score, 0) / top.length;
}

export function cafeCharacterWeights(
  candidates: ReadingCandidates,
  period: DayPeriod,
): Record<ReadingCharacterId, number> {
  const girlDemand = demand(candidates['cafe-regular']);
  const sheepDemand = demand(candidates['map-visitor']);
  const partnerDemand = demand(candidates['trail-partner']);
  const sheepBase = 1 + sheepDemand;
  const partnerBase = 1 + partnerDemand;
  const otherTotal = sheepBase + partnerBase;
  const remaining = 0.4;
  return {
    'cafe-regular': candidates['cafe-regular'].length
      ? 0.6 * (period === 'night' ? 1.3 : 1) * (1 + 0.35 * girlDemand)
      : 0,
    'map-visitor': candidates['map-visitor'].length
      ? remaining * (sheepBase / otherTotal) * (period === 'dawn' ? 1.2 : 1)
      : 0,
    'trail-partner': candidates['trail-partner'].length
      ? remaining * (partnerBase / otherTotal)
      : 0,
  };
}

export function pickWeighted<T>(
  values: readonly T[],
  weights: readonly number[],
  random: () => number,
): T | undefined {
  if (!values.length || values.length !== weights.length) return undefined;
  const usable = weights.map((weight) => (Number.isFinite(weight) && weight > 0 ? weight : 0));
  const total = usable.reduce((sum, weight) => sum + weight, 0);
  if (!total) return values[0];
  let ticket = Math.max(0, Math.min(0.999999999, random())) * total;
  for (let index = 0; index < values.length; index++) {
    ticket -= usable[index];
    if (ticket < 0 || index === values.length - 1) return values[index];
  }
  return values.at(-1);
}

export function selectReadingItem(
  items: readonly ReadingItem[],
  random: () => number,
): ReadingItem | undefined {
  return pickWeighted(
    items.slice(0, 5),
    items.slice(0, 5).map((item) => item.score + 0.1),
    random,
  );
}

export function selectCafeItem(
  candidates: ReadingCandidates,
  period: DayPeriod,
  random: () => number,
  cast: readonly ReadingCharacterId[] = readingCharacterIds,
): ReadingItem | undefined {
  const weights = cafeCharacterWeights(candidates, period);
  const available = cast.filter(
    (characterId) => candidates[characterId].length > 0 && weights[characterId] > 0,
  );
  if (!available.length) return undefined;
  const selected = pickWeighted(
    available,
    available.map((characterId) => weights[characterId]),
    random,
  );
  return selected ? selectReadingItem(candidates[selected], random) : undefined;
}

export function selectMapItems(
  candidates: ReadingCandidates,
  random: () => number,
  excludedPageIds: ReadonlySet<string> = new Set(),
): Partial<Record<ReadingCharacterId, ReadingItem>> {
  const used = new Set(excludedPageIds);
  const result: Partial<Record<ReadingCharacterId, ReadingItem>> = {};
  for (const characterId of readingCharacterIds) {
    const available = candidates[characterId].filter((item) => !used.has(item.pageId));
    const selected = selectReadingItem(available, random);
    if (!selected) continue;
    result[characterId] = selected;
    used.add(selected.pageId);
  }
  return result;
}

export function normalizeCafeWeights(
  weights: Readonly<Record<ReadingCharacterId, number>>,
): Record<ReadingCharacterId, number> {
  const total = readingCharacterIds.reduce((sum, id) => sum + weights[id], 0);
  if (!total) return { ...weights };
  return Object.fromEntries(sortedKeys(weights).map((id) => [id, weights[id] / total])) as Record<
    ReadingCharacterId,
    number
  >;
}
