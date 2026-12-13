export type ReadingVisitSource = 'open' | 'edit' | 'map-open' | 'legacy';

export interface ReadingVisit {
  pageId: string;
  at: number;
  source: ReadingVisitSource;
}

export interface ReadingWindowEntry {
  pageId: string;
  lastAt: number;
  opens: number;
  edits: number;
}

export interface ReadingWindow {
  entries: readonly ReadingWindowEntry[];
}

export interface ReadingWindowLimits {
  maxPages: number;
  ttlMs: number;
}

export const defaultReadingWindowLimits: ReadingWindowLimits = {
  maxPages: 50,
  ttlMs: 7 * 24 * 60 * 60 * 1000,
};

export function emptyReadingWindow(): ReadingWindow {
  return { entries: [] };
}

function validPositiveInteger(value: number, label: string, max: number): void {
  if (!Number.isSafeInteger(value) || value < 1 || value > max)
    throw new Error(`${label}格式不正确`);
}

function validEvent(visit: ReadingVisit): void {
  if (typeof visit.pageId !== 'string' || !visit.pageId) throw new Error('阅读页面 ID 不正确');
  if (!Number.isSafeInteger(visit.at) || visit.at < 0) throw new Error('阅读时间不正确');
  if (!['open', 'edit', 'map-open', 'legacy'].includes(visit.source))
    throw new Error('阅读来源不正确');
}

export function recordReadingVisit(
  readingWindow: ReadingWindow,
  visit: ReadingVisit,
  now: number,
  limits: ReadingWindowLimits = defaultReadingWindowLimits,
): ReadingWindow {
  validEvent(visit);
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('阅读窗口时间不正确');
  validPositiveInteger(limits.maxPages, '阅读窗口页面数', 10000);
  validPositiveInteger(limits.ttlMs, '阅读窗口时长', 10 * 365 * 24 * 60 * 60 * 1000);

  const previous = readingWindow.entries.find((entry) => entry.pageId === visit.pageId);
  const entry: ReadingWindowEntry = {
    pageId: visit.pageId,
    lastAt: Math.max(previous?.lastAt ?? 0, visit.at),
    opens: (previous?.opens ?? 0) + (visit.source === 'edit' ? 0 : 1),
    edits: (previous?.edits ?? 0) + (visit.source === 'edit' ? 1 : 0),
  };
  const entries = [...readingWindow.entries.filter((item) => item.pageId !== visit.pageId), entry]
    .filter((item) => item.lastAt >= now - limits.ttlMs)
    .sort((left, right) => right.lastAt - left.lastAt || left.pageId.localeCompare(right.pageId))
    .slice(0, limits.maxPages);
  return { entries };
}

export function activeReadingEntries(
  readingWindow: ReadingWindow,
  now: number,
  limits: ReadingWindowLimits = defaultReadingWindowLimits,
): readonly ReadingWindowEntry[] {
  const since = now - limits.ttlMs;
  return readingWindow.entries
    .filter((entry) => entry.lastAt >= since)
    .sort((left, right) => right.lastAt - left.lastAt || left.pageId.localeCompare(right.pageId));
}

export function pagesVisitedSince(
  readingWindow: ReadingWindow,
  at: number,
  excludePageId?: string,
): readonly string[] {
  return readingWindow.entries
    .filter((entry) => entry.lastAt > at && entry.pageId !== excludePageId)
    .sort((left, right) => right.lastAt - left.lastAt)
    .map((entry) => entry.pageId);
}
