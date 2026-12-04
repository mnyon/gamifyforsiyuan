import type { NoteAtlas, NoteLink } from '../domain/NoteAtlas.js';

export interface ReferenceView {
  incoming: readonly NoteLink[];
  outgoing: readonly NoteLink[];
  incomingOccurrences: number;
  outgoingOccurrences: number;
  incomingPages: number;
  outgoingPages: number;
  /** Null when at least one incoming edge predates direct-target counting. */
  directIncomingOccurrences: number | null;
  mutualPageIds: readonly string[];
}

/** Project the same directed graph in both directions without querying SiYuan again. */
export function buildReferenceIndex(
  snapshot: Pick<NoteAtlas, 'pages' | 'references'>,
): ReadonlyMap<string, ReferenceView> {
  const edges = new Map(
    snapshot.pages.map(({ id }) => [
      id,
      { incoming: [] as NoteLink[], outgoing: [] as NoteLink[] },
    ]),
  );
  for (const edge of snapshot.references) {
    const source = edges.get(edge.sourceId);
    const target = edges.get(edge.targetId);
    if (!source || !target || source === target) continue;
    source.outgoing.push(edge);
    target.incoming.push(edge);
  }
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const result = new Map<string, ReferenceView>();
  for (const [id, { incoming, outgoing }] of edges) {
    incoming.sort((a, b) => compare(a.sourceId, b.sourceId));
    outgoing.sort((a, b) => compare(a.targetId, b.targetId));
    const sources = new Set(incoming.map((edge) => edge.sourceId));
    const targets = new Set(outgoing.map((edge) => edge.targetId));
    result.set(id, {
      incoming,
      outgoing,
      incomingOccurrences: incoming.reduce((sum, edge) => sum + edge.count, 0),
      outgoingOccurrences: outgoing.reduce((sum, edge) => sum + edge.count, 0),
      incomingPages: sources.size,
      outgoingPages: targets.size,
      directIncomingOccurrences: incoming.some((edge) => edge.directCount === undefined)
        ? null
        : incoming.reduce((sum, edge) => sum + (edge.directCount ?? 0), 0),
      mutualPageIds: [...sources].filter((source) => targets.has(source)),
    });
  }
  return result;
}
