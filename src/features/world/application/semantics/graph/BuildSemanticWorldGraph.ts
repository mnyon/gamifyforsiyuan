import type { NoteAtlas } from '../../../domain/NoteAtlas.js';
import { projectNoteAtlas } from '../ProjectNoteAtlas.js';
import type { SemanticProfile } from '../SemanticRules.js';
import { buildContinents } from './SemanticContinents.js';
import { semanticGraphDigest } from './SemanticGraphDigest.js';
import { regionEdges, regionRawWeight, regionReferenceCounts } from './SemanticRegionAffinity.js';
import { parseSemanticTopology, type SemanticTopologyConfig } from './SemanticTopology.js';
import type {
  SemanticContinent,
  SemanticRegionNode,
  SemanticSettlementEdge,
  SemanticSettlementNode,
  SemanticWorldGraph,
} from './SemanticWorldGraph.js';

export interface BuildSemanticWorldGraphOptions {
  topology?: SemanticTopologyConfig;
  profile?: SemanticProfile;
}

const COMPARE = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function settlementEdges(
  atlas: NoteAtlas,
  settlements: readonly SemanticSettlementNode[],
): SemanticSettlementEdge[] {
  const selected = new Set(settlements.map((settlement) => settlement.pageId));
  const edges: SemanticSettlementEdge[] = [];
  for (const reference of atlas.references) {
    if (!selected.has(reference.sourceId) || !selected.has(reference.targetId)) continue;
    if (reference.sourceId === reference.targetId) continue;
    edges.push({
      sourcePageId: reference.sourceId,
      targetPageId: reference.targetId,
      kind: 'reference',
      weight: reference.count,
      directCount: reference.directCount ?? 0,
    });
  }
  for (const settlement of settlements) {
    if (!settlement.parentPageId || !selected.has(settlement.parentPageId)) continue;
    edges.push({
      sourcePageId: settlement.parentPageId,
      targetPageId: settlement.pageId,
      kind: 'hierarchy',
      weight: 1,
      directCount: 0,
    });
  }
  return edges.sort(
    (a, b) =>
      COMPARE(a.sourcePageId, b.sourcePageId) ||
      COMPARE(a.targetPageId, b.targetPageId) ||
      COMPARE(a.kind, b.kind),
  );
}

/**
 * Pure projection from NoteAtlas to the semantic graph used by semantic-first
 * layout. Continents are inferred from cross-notebook affinity unless a manual
 * topology assigns the notebook explicitly.
 */
export function buildSemanticWorldGraph(
  atlas: NoteAtlas,
  options: BuildSemanticWorldGraphOptions = {},
): SemanticWorldGraph {
  const semantics = projectNoteAtlas(atlas, { profile: options.profile });
  const pageById = new Map(atlas.pages.map((page) => [page.id, page]));
  const semanticRegions = semantics.regions.filter((region) => region.pageCount > 0);
  const rawById = new Map(semanticRegions.map((region) => [region.id, regionRawWeight(region)]));
  const maxRaw = Math.max(1, ...rawById.values());
  const regions: SemanticRegionNode[] = semanticRegions.map((region) => ({
    id: region.id,
    name: region.name,
    continentId: '',
    pageCount: region.pageCount,
    characters: region.characters,
    traits: region.traits,
    dominantTags: [...region.dominantTags],
    weight: (rawById.get(region.id) ?? 1) / maxRaw,
  }));
  const references = regionReferenceCounts(atlas, pageById);
  const edges = regionEdges(regions, references, semantics);
  const topology = options.topology ? parseSemanticTopology(options.topology) : undefined;
  if (options.topology && !topology) throw new Error('Invalid semantic topology');
  const continents = buildContinents(regions, edges, topology);
  const continentByRegion = new Map<string, SemanticContinent>();
  for (const continent of continents) {
    for (const id of continent.regionIds) continentByRegion.set(id, continent);
  }
  for (const region of regions) {
    region.continentId = continentByRegion.get(region.id)?.id ?? '';
  }

  const settlements: SemanticSettlementNode[] = semantics.settlements
    .map((settlement) => {
      const continent = continentByRegion.get(settlement.regionId);
      if (!continent) return undefined;
      return {
        pageId: settlement.pageId,
        title: settlement.title,
        regionId: settlement.regionId,
        continentId: continent.id,
        tier: settlement.tier,
        weight: settlement.weight,
        incomingReferences: settlement.incomingReferences,
        characters: settlement.characters,
        parentPageId: settlement.parentPageId,
        childCount: settlement.childCount,
        depth: settlement.depth,
        tags: [...settlement.tags],
        activity: settlement.activity,
      };
    })
    .filter((settlement): settlement is SemanticSettlementNode => settlement !== undefined)
    .sort((a, b) => COMPARE(a.pageId, b.pageId));

  const graphWithoutDigest = {
    version: 1 as const,
    continents,
    regions: regions.sort((a, b) => COMPARE(a.id, b.id)),
    settlements,
    regionEdges: edges,
    settlementEdges: settlementEdges(atlas, settlements),
  };
  return { ...graphWithoutDigest, digest: semanticGraphDigest(graphWithoutDigest) };
}
