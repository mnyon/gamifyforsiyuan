import type { NoteLink } from '../../domain/NoteAtlas.js';

const MAX_STATIONS = 4;

/** Choose a short, directed chain of real references between displayed places. */
export function planReadingRoute(
  start: string,
  places: ReadonlySet<string>,
  references: readonly NoteLink[],
): string[] {
  if (!places.has(start)) return [];
  const outgoing = new Map<string, NoteLink[]>();
  for (const reference of references) {
    const { sourceId, targetId, count } = reference;
    if (sourceId === targetId || count <= 0 || !places.has(sourceId) || !places.has(targetId))
      continue;
    const links = outgoing.get(sourceId) ?? [];
    links.push(reference);
    outgoing.set(sourceId, links);
  }
  for (const links of outgoing.values()) {
    links.sort(
      (a, b) =>
        (b.directCount ?? 0) - (a.directCount ?? 0) ||
        b.count - a.count ||
        (a.targetId < b.targetId ? -1 : a.targetId > b.targetId ? 1 : 0),
    );
  }

  function extend(path: string[]): string[] {
    if (path.length === MAX_STATIONS) return path;
    let best = path;
    for (const { targetId } of outgoing.get(path.at(-1)!) ?? []) {
      if (path.includes(targetId)) continue;
      const candidate = extend([...path, targetId]);
      if (candidate.length === MAX_STATIONS) return candidate;
      if (candidate.length > best.length) best = candidate;
    }
    return best;
  }

  const stations = extend([start]);
  return stations.length > 1 ? stations : [];
}
