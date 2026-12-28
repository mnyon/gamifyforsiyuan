import type { NoteSignal } from './ReadingSignal.js';
import { scoreReadingSignal } from './ReadingSignal.js';
import { readingItemId, type ReadingItem } from './ReadingTypes.js';

export function buildReadingItems(signals: readonly NoteSignal[]): readonly ReadingItem[] {
  return signals
    .flatMap((signal) => {
      const scored = scoreReadingSignal(signal);
      if (!scored) return [];
      return [
        {
          id: readingItemId('cafe-regular', signal.pageId, scored.reason),
          characterId: 'cafe-regular',
          pageId: signal.pageId,
          reason: scored.reason,
          score: scored.score,
        } satisfies ReadingItem,
      ];
    })
    .sort((left, right) => right.score - left.score || left.pageId.localeCompare(right.pageId))
    .slice(0, 20);
}

function pickWeighted<T>(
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
