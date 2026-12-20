export const readingCharacterIds = ['cafe-regular', 'map-visitor', 'trail-partner'] as const;

export type ReadingCharacterId = (typeof readingCharacterIds)[number];
/** Production cast temporarily focuses on the cafe regular while other characters stay authored. */
export const productionReadingCharacterIds: readonly ReadingCharacterId[] = ['cafe-regular'];

export const readingItemReasons = [
  'structure-gap',
  'visual-density',
  'long-note',
  'emotional',
  'sparse',
  'recent',
] as const;

export type ReadingItemReason = (typeof readingItemReasons)[number];

export interface ReadingItem {
  id: string;
  characterId: ReadingCharacterId;
  pageId: string;
  reason: ReadingItemReason;
  score: number;
}

export function isReadingCharacterId(value: unknown): value is ReadingCharacterId {
  return readingCharacterIds.some((id) => id === value);
}

export function isReadingItem(value: unknown): value is ReadingItem {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Partial<ReadingItem>;
  return (
    typeof item.id === 'string' &&
    !!item.id &&
    isReadingCharacterId(item.characterId) &&
    typeof item.pageId === 'string' &&
    !!item.pageId &&
    readingItemReasons.some((reason) => reason === item.reason) &&
    typeof item.score === 'number' &&
    Number.isFinite(item.score) &&
    item.score >= 0
  );
}

export function readingItemId(
  characterId: ReadingCharacterId,
  pageId: string,
  reason: ReadingItemReason,
): string {
  return `${characterId}:${pageId}:${reason}`;
}
