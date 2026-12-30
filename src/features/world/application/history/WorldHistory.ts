import type { NoteAtlas } from '../../domain/NoteAtlas.js';

/** Aggregate observations only. No source identifiers, titles, excerpts or per-edit logs. */
export interface Observation {
  at: number;
  notebooks: number;
  pages: number;
  links: number;
  bridges: number | null;
  oldest: number | null;
  newest: number | null;
}
export interface HistoryState {
  version: 1;
  paused: boolean;
  entries: Observation[];
}
export const historyLimit = 96;
export const emptyHistory = (): HistoryState => ({ version: 1, paused: false, entries: [] });
const count = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const year = (n: unknown): n is number => count(n) && n >= 1000 && n <= 9999;
function valid(value: unknown): value is Observation {
  if (!value || typeof value !== 'object') return false;
  const o = value as Observation;
  return (
    count(o.at) &&
    o.at <= 8640000000000000 &&
    count(o.notebooks) &&
    count(o.pages) &&
    count(o.links) &&
    (o.bridges === null || (count(o.bridges) && o.bridges <= o.links)) &&
    ((o.oldest === null && o.newest === null) ||
      (year(o.oldest) && year(o.newest) && o.oldest <= o.newest))
  );
}
export function parseHistory(value: unknown): HistoryState {
  const raw = value as HistoryState;
  if (
    !raw ||
    raw.version !== 1 ||
    typeof raw.paused !== 'boolean' ||
    !Array.isArray(raw.entries) ||
    raw.entries.length > historyLimit ||
    !raw.entries.every((e, i) => valid(e) && (!i || e.at > raw.entries[i - 1].at))
  )
    throw new Error('编年史格式不兼容，原记录已保留。');
  return raw;
}

export type HistoryAtlas = Pick<
  NoteAtlas,
  'notebooks' | 'pages' | 'referenceCount' | 'references' | 'regionReferences'
>;
// Yield between bounded slices so the host can service input or cancel a superseded job.
export function* measureAtlas(
  atlas: HistoryAtlas,
  at: number,
  batch = 384,
): Generator<void, Observation> {
  const result: Observation = {
    at,
    notebooks: atlas.notebooks.length,
    pages: atlas.pages.length,
    links: atlas.referenceCount ?? atlas.references.length,
    bridges: atlas.regionReferences ? 0 : null,
    oldest: null,
    newest: null,
  };
  const limit = new Date(at).getFullYear();
  let work = 0;
  let cachedMonth = -1,
    days = 0;
  for (const page of atlas.pages) {
    const stamp = page.created;
    if (stamp && /^\d{14}$/.test(stamp)) {
      const y = Number(stamp.slice(0, 4)),
        m = Number(stamp.slice(4, 6)),
        day = Number(stamp.slice(6, 8));
      const month = y * 12 + m;
      if (month !== cachedMonth && m >= 1 && m <= 12) {
        cachedMonth = month;
        days = new Date(Date.UTC(y, m, 0)).getUTCDate();
      }
      if (year(y) && y <= limit && m >= 1 && m <= 12 && day >= 1 && day <= days) {
        result.oldest = Math.min(result.oldest ?? y, y);
        result.newest = Math.max(result.newest ?? y, y);
      }
    }
    if (++work >= batch) {
      work = 0;
      yield;
    }
  }
  for (const link of atlas.regionReferences ?? []) {
    if (link.sourceNotebookId !== link.targetNotebookId)
      result.bridges = (result.bridges ?? 0) + link.count;
    if (++work >= batch) {
      work = 0;
      yield;
    }
  }
  return result;
}

export function observe(state: HistoryState, next: Observation): HistoryState {
  const prior = state.entries.at(-1);
  if (state.paused || !valid(next) || !next.pages || (prior && next.at <= prior.at)) return state;
  if (
    prior &&
    prior.pages === next.pages &&
    prior.notebooks === next.notebooks &&
    prior.links === next.links &&
    prior.bridges === next.bridges &&
    prior.oldest === next.oldest &&
    prior.newest === next.newest
  )
    return state;
  return { ...state, entries: [...state.entries, next].slice(-historyLimit) };
}

export function describeObservation(row: Observation, previous?: Observation) {
  if (!previous || previous.notebooks !== row.notebooks)
    return (
      (previous ? '笔记本数量变化，重新取景' : '本册起点') +
      ' · ' +
      row.notebooks +
      ' 本 · ' +
      row.pages +
      ' 篇 · ' +
      row.links +
      ' 条引用'
    );
  const parts: string[] = [];
  for (const [key, name] of [
    ['pages', '笔记'],
    ['links', '引用'],
    ['bridges', '跨本引用'],
  ] as const) {
    const a = previous[key],
      b = row[key];
    if (a !== null && b !== null && a !== b)
      parts.push(name + ' ' + (b > a ? '+' : '−') + Math.abs(b - a));
  }
  return parts.join(' · ') || '收录范围有变化';
}
