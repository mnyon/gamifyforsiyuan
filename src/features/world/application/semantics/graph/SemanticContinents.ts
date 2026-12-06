import { hashText } from './SemanticGraphDigest.js';
import type { SemanticTopologyConfig } from './SemanticTopology.js';
import type {
  SemanticContinent,
  SemanticRegionEdge,
  SemanticRegionNode,
} from './SemanticWorldGraph.js';

const CONTINENT_THRESHOLD = 0.25;
const COMPARE = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function manualAssignments(
  topology: SemanticTopologyConfig | undefined,
  regionIds: ReadonlySet<string>,
): {
  continents: SemanticContinent[];
  assigned: Map<string, SemanticContinent>;
} {
  const continents: SemanticContinent[] = [];
  const assigned = new Map<string, SemanticContinent>();
  for (const entry of topology?.continents ?? []) {
    const ids = entry.regionIds.filter((id) => regionIds.has(id));
    if (!ids.length) continue;
    const continent: SemanticContinent = {
      id: entry.id,
      name: entry.name ?? '',
      regionIds: [...ids].sort(COMPARE),
      weight: 0,
      source: 'manual',
    };
    continents.push(continent);
    for (const id of ids) assigned.set(id, continent);
  }
  return { continents, assigned };
}

export function continentName(
  regionIds: readonly string[],
  regionById: ReadonlyMap<string, SemanticRegionNode>,
): string {
  const dominant = [...regionIds]
    .map((id) => regionById.get(id))
    .filter((region): region is SemanticRegionNode => region !== undefined)
    .sort((a, b) => b.weight - a.weight || COMPARE(a.id, b.id))[0];
  if (!dominant) return '大陆';
  const suffix = regionIds.length === 1 ? '岛' : '大陆';
  return dominant.name.endsWith(suffix) ? dominant.name : dominant.name + suffix;
}

function autoContinents(
  regions: readonly SemanticRegionNode[],
  edges: readonly SemanticRegionEdge[],
  assigned: ReadonlySet<string>,
): SemanticContinent[] {
  const nodes = regions.filter((region) => !assigned.has(region.id));
  const parent = new Map(nodes.map((region) => [region.id, region.id]));
  const find = (id: string): string => {
    let current = id;
    while (parent.get(current) !== current) current = parent.get(current)!;
    let compress = id;
    while (parent.get(compress) !== current) {
      const next = parent.get(compress)!;
      parent.set(compress, current);
      compress = next;
    }
    return current;
  };
  const union = (a: string, b: string) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA === rootB) return;
    if (rootA < rootB) parent.set(rootB, rootA);
    else parent.set(rootA, rootB);
  };

  for (const edge of [...edges].sort(
    (a, b) =>
      b.weight - a.weight ||
      COMPARE(a.sourceRegionId, b.sourceRegionId) ||
      COMPARE(a.targetRegionId, b.targetRegionId),
  )) {
    if (!parent.has(edge.sourceRegionId) || !parent.has(edge.targetRegionId)) continue;
    if (edge.weight < CONTINENT_THRESHOLD) continue;
    union(edge.sourceRegionId, edge.targetRegionId);
  }

  const grouped = new Map<string, string[]>();
  for (const region of nodes) {
    const root = find(region.id);
    const list = grouped.get(root) ?? [];
    list.push(region.id);
    grouped.set(root, list);
  }

  const regionById = new Map(regions.map((region) => [region.id, region]));
  return [...grouped.values()]
    .map((ids) => {
      const sorted = ids.sort(COMPARE);
      return {
        id: 'auto-' + hashText(sorted.join('|')),
        name: continentName(sorted, regionById),
        regionIds: sorted,
        weight: 0,
        source: 'auto' as const,
      };
    })
    .sort((a, b) => COMPARE(a.id, b.id));
}

export function buildContinents(
  regions: readonly SemanticRegionNode[],
  edges: readonly SemanticRegionEdge[],
  topology: SemanticTopologyConfig | undefined,
): SemanticContinent[] {
  const regionIds = new Set(regions.map((region) => region.id));
  const manual = manualAssignments(topology, regionIds);
  const auto = autoContinents(regions, edges, new Set(manual.assigned.keys()));
  const regionById = new Map(regions.map((region) => [region.id, region]));
  return [...manual.continents, ...auto]
    .map((continent) => ({
      ...continent,
      weight: continent.regionIds.reduce((sum, id) => sum + (regionById.get(id)?.weight ?? 0), 0),
      name: continent.name || continentName(continent.regionIds, regionById),
    }))
    .sort((a, b) => COMPARE(a.id, b.id));
}
