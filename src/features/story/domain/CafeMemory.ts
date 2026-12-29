import { rankBySimilarity } from './TextStatistics.js';

export const cafeMemorySourceConversation = 'conversation';
export const cafeMemorySourceReadingWindow = 'reading';

export interface CafeMemoryEntry {
  id: string;
  kind: string;
  text: string;
  source: string;
  tags: readonly string[];
  importance: number;
  createdAt: number;
  visitId?: string;
  pageId?: string;
  entryId?: string;
  lastReadAt?: number;
  readingDays?: number;
  lastRecalledAt?: number;
  title?: string;
}

export interface CafePageExcerpt {
  pageId: string;
  title: string;
  text: string;
}

export interface CafeMemoryIndexes {
  byTime: readonly CafeMemoryEntry[];
  byPage: ReadonlyMap<string, readonly CafeMemoryEntry[]>;
  byKind: ReadonlyMap<string, readonly CafeMemoryEntry[]>;
  bySource: ReadonlyMap<string, readonly CafeMemoryEntry[]>;
  byTag: ReadonlyMap<string, readonly CafeMemoryEntry[]>;
}

export interface CafeMemoryMatch {
  entry: CafeMemoryEntry;
  similarity: number;
  shared: readonly string[];
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function validTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function optionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

export function isCafeMemoryEntry(value: unknown): value is CafeMemoryEntry {
  return (
    !!value &&
    typeof value === 'object' &&
    'id' in value &&
    nonEmptyString(value.id) &&
    'kind' in value &&
    nonEmptyString(value.kind) &&
    'text' in value &&
    nonEmptyString(value.text) &&
    'source' in value &&
    nonEmptyString(value.source) &&
    'tags' in value &&
    Array.isArray(value.tags) &&
    value.tags.every(nonEmptyString) &&
    'importance' in value &&
    typeof value.importance === 'number' &&
    Number.isFinite(value.importance) &&
    value.importance >= 0 &&
    value.importance <= 1 &&
    'createdAt' in value &&
    typeof value.createdAt === 'number' &&
    Number.isFinite(value.createdAt) &&
    (!('visitId' in value) || optionalString(value.visitId)) &&
    (!('pageId' in value) || optionalString(value.pageId)) &&
    (!('lastReadAt' in value) || validTime(value.lastReadAt)) &&
    (!('lastRecalledAt' in value) || validTime(value.lastRecalledAt)) &&
    (!('readingDays' in value) || (validTime(value.readingDays) && value.readingDays > 0)) &&
    (!('title' in value) || optionalString(value.title)) &&
    (!('entryId' in value) || optionalString(value.entryId))
  );
}

function group(
  entries: readonly CafeMemoryEntry[],
  keys: (entry: CafeMemoryEntry) => readonly string[],
): ReadonlyMap<string, readonly CafeMemoryEntry[]> {
  const groups = new Map<string, CafeMemoryEntry[]>();
  for (const entry of entries)
    for (const key of keys(entry)) {
      const list = groups.get(key) ?? [];
      list.push(entry);
      groups.set(key, list);
    }
  return groups;
}

/** Projections over one memory log: time, page, kind, source and inverted tags. */
export function indexCafeMemory(entries: readonly CafeMemoryEntry[]): CafeMemoryIndexes {
  const byTime = [...entries].sort(
    (left, right) => right.createdAt - left.createdAt || left.id.localeCompare(right.id),
  );
  return {
    byTime,
    byPage: group(entries, (entry) => (entry.pageId ? [entry.pageId] : [])),
    byKind: group(entries, (entry) => [entry.kind]),
    bySource: group(entries, (entry) => [entry.source]),
    byTag: group(entries, (entry) => entry.tags),
  };
}

export function memoryFromEntry(
  entry: { id: string; kind: string; text: string },
  options: {
    id: string;
    visitId: string;
    now: number;
    tags: readonly string[];
    importance: number;
  },
): CafeMemoryEntry {
  const kind =
    entry.kind === 'player' ? 'player-word' : entry.kind === 'girl' ? 'girl-word' : entry.kind;
  return {
    id: options.id,
    kind,
    text: entry.text,
    source: cafeMemorySourceConversation,
    tags: options.tags,
    importance: options.importance,
    createdAt: options.now,
    visitId: options.visitId,
    entryId: entry.id,
  };
}

export function pageExcerptText(page: CafePageExcerpt): string {
  const body = page.text.replace(/\s+/g, ' ').trim().slice(0, 280);
  return body ? `${page.title}：${body}` : page.title;
}

export function memoryFromPage(
  page: CafePageExcerpt,
  options: {
    id: string;
    now: number;
    tags: readonly string[];
    importance?: number;
    lastReadAt?: number;
  },
): CafeMemoryEntry {
  return {
    id: options.id,
    kind: 'note',
    title: page.title,
    ...(options.lastReadAt !== undefined && { lastReadAt: options.lastReadAt, readingDays: 1 }),
    text: pageExcerptText(page),
    source: cafeMemorySourceReadingWindow,
    tags: options.tags,
    importance: options.importance ?? 0.4,
    createdAt: options.now,
    pageId: page.pageId,
  };
}

/** Refresh note memories for the pages currently in the local reading history. */
export function upsertPageMemories(
  current: readonly CafeMemoryEntry[],
  incoming: readonly CafeMemoryEntry[],
): readonly CafeMemoryEntry[] {
  const pages = new Set(incoming.flatMap((entry) => (entry.pageId ? [entry.pageId] : [])));
  const kept = current.filter(
    (entry) =>
      !(entry.source === cafeMemorySourceReadingWindow && entry.pageId && pages.has(entry.pageId)),
  );
  const byPage = new Map(
    current
      .filter((entry) => entry.source === cafeMemorySourceReadingWindow)
      .map((entry) => [entry.pageId, entry]),
  );
  const refreshed = incoming.map((entry) => {
    const previous = byPage.get(entry.pageId);
    if (!previous) return entry;
    if (entry.lastReadAt === undefined)
      return {
        ...previous,
        text: entry.text,
        title: entry.title,
        tags: entry.tags,
      };
    const last = previous.lastReadAt;
    if (last !== undefined && entry.lastReadAt < last) return previous;
    // Opening the cafe again with unchanged reading activity is not a new reading.
    const anotherDay =
      last !== undefined &&
      new Date(last).toDateString() !== new Date(entry.lastReadAt).toDateString();
    const readingDays = (previous.readingDays ?? 1) + Number(anotherDay);
    return {
      ...entry,
      id: previous.id,
      createdAt: previous.createdAt,
      readingDays,
      importance: Math.max(
        previous.importance,
        entry.importance,
        readingDays >= 2 ? Math.min(0.9, 0.6 + (readingDays - 2) * 0.05) : 0,
      ),
      ...(previous.lastRecalledAt !== undefined && { lastRecalledAt: previous.lastRecalledAt }),
    };
  });
  return [...kept, ...refreshed];
}

/** Deleting a journal entry also forgets every memory derived from it. */
export function forgetCafeMemory(
  entries: readonly CafeMemoryEntry[],
  removedEntryIds: ReadonlySet<string>,
): readonly CafeMemoryEntry[] {
  return entries.filter((entry) => !entry.entryId || !removedEntryIds.has(entry.entryId));
}

export function recallCafeMemory(
  query: string,
  entries: readonly CafeMemoryEntry[],
  options: { excludeEntryId?: string; limit?: number; minSimilarity?: number } = {},
): readonly CafeMemoryMatch[] {
  const candidates = entries.filter(
    (entry) =>
      (options.excludeEntryId === undefined || entry.entryId !== options.excludeEntryId) &&
      entry.text.trim().length > 0,
  );
  const byId = new Map(candidates.map((entry) => [entry.id, entry]));
  return rankBySimilarity(
    query,
    candidates.map((entry) => ({ id: entry.id, text: entry.text })),
  )
    .filter(
      (match) => match.similarity >= (options.minSimilarity ?? 0.15) && match.shared.length > 0,
    )
    .slice(0, options.limit ?? 3)
    .flatMap((match) => {
      const entry = byId.get(match.id);
      return entry ? [{ entry, similarity: match.similarity, shared: match.shared }] : [];
    });
}

/** Bounded context for the model: relevant matches first, then the most recent memories. */
export function selectCafeMemories(
  query: string,
  entries: readonly CafeMemoryEntry[],
  limit = 5,
): readonly CafeMemoryEntry[] {
  const candidates = entries.filter(
    (entry) => entry.kind !== 'action' && entry.kind !== 'reaction' && entry.kind !== 'opening',
  );
  const matched = recallCafeMemory(query, candidates, {
    limit: candidates.length,
    minSimilarity: 0.1,
  }).map(({ entry }) => entry);
  const seen = new Set<string>();
  const result: CafeMemoryEntry[] = [];
  const recent = [...candidates].sort(
    (left, right) =>
      (right.lastReadAt ?? right.createdAt) - (left.lastReadAt ?? left.createdAt) ||
      right.importance - left.importance,
  );
  for (const entry of [...matched, ...recent]) {
    if (result.length >= limit) break;
    const key = entry.text.replace(/\s+/g, ' ').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(entry);
  }
  return result.slice(0, limit);
}
