import type { SemanticWorldGraph } from './SemanticWorldGraph.js';

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function feed(hash: number, value: string): number {
  let next = hash;
  for (let index = 0; index < value.length; index++) {
    next ^= value.charCodeAt(index);
    next = Math.imul(next, FNV_PRIME);
  }
  return next >>> 0;
}

export function hashText(value: string): string {
  let hash = FNV_OFFSET;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Stable digest of the semantic graph, independent of object insertion order. */
export function semanticGraphDigest(graph: Omit<SemanticWorldGraph, 'digest'>): string {
  let hash = FNV_OFFSET;
  const feedLine = (value: string) => {
    hash = feed(hash, value + '\n');
  };

  feedLine('semantic-world-graph-v1');
  for (const continent of [...graph.continents].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    feedLine(`c:${continent.id}:${continent.source}:${continent.name}`);
    feedLine(`cr:${[...continent.regionIds].sort().join('|')}`);
  }
  for (const region of [...graph.regions].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    feedLine(
      `r:${region.id}:${region.continentId}:${region.pageCount}:${region.characters}:${region.weight.toFixed(4)}`,
    );
    feedLine(`rt:${region.dominantTags.join('|')}`);
    feedLine(
      'rc:' +
        Object.entries(region.traits)
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([key, value]) => `${key}=${value}`)
          .join('|'),
    );
  }
  for (const settlement of [...graph.settlements].sort((a, b) => (a.pageId < b.pageId ? -1 : 1))) {
    feedLine(
      `s:${settlement.pageId}:${settlement.regionId}:${settlement.continentId}:${settlement.tier}:${settlement.weight.toFixed(4)}:${settlement.parentPageId ?? ''}`,
    );
  }
  for (const edge of [...graph.regionEdges].sort((a, b) =>
    `${a.sourceRegionId}:${a.targetRegionId}` < `${b.sourceRegionId}:${b.targetRegionId}` ? -1 : 1,
  )) {
    feedLine(
      `re:${edge.sourceRegionId}:${edge.targetRegionId}:${edge.referenceCount}:${edge.weight.toFixed(4)}`,
    );
  }
  for (const edge of [...graph.settlementEdges].sort((a, b) =>
    `${a.sourcePageId}:${a.targetPageId}:${a.kind}` <
    `${b.sourcePageId}:${b.targetPageId}:${b.kind}`
      ? -1
      : 1,
  )) {
    feedLine(`se:${edge.sourcePageId}:${edge.targetPageId}:${edge.kind}:${edge.weight.toFixed(4)}`);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
