import type {
  SemanticContinent,
  SemanticRegionNode,
  SemanticSettlementNode,
  SemanticWorldGraph,
} from '../../application/semantics/graph/SemanticWorldGraph.js';
import type { SemanticLayout } from '../../application/semantics/layout/SemanticLayout.js';
import type { SemanticLayoutPlanner } from '../../application/semantics/layout/SemanticLayoutRepository.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const MAP_MARGIN = 0.06;
const CONTINENT_RADIUS = 0.33;

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const clamp = (value: number, min = MAP_MARGIN, max = 1 - MAP_MARGIN): number =>
  Math.min(max, Math.max(min, value));

function spreadOffset(index: number, count: number, radius: number): { x: number; y: number } {
  if (count <= 1) return { x: 0, y: 0 };
  const distance = radius * (count === 2 ? 0.65 : 0.72);
  const angle = (index / count) * Math.PI * 2 + GOLDEN_ANGLE * 0.15;
  return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance };
}

function continentOffset(
  index: number,
  count: number,
  weight: number,
  maxWeight: number,
): { x: number; y: number } {
  if (count <= 1) return { x: 0, y: 0 };
  const distance = CONTINENT_RADIUS * (0.7 + 0.3 * Math.sqrt(weight / Math.max(0.0001, maxWeight)));
  const angle = (index / count) * Math.PI * 2;
  return { x: Math.cos(angle) * distance * 1.05, y: Math.sin(angle) * distance * 0.68 };
}

function sortByWeight<T extends { weight: number }>(items: readonly T[], id: (item: T) => string) {
  return [...items].sort((a, b) => b.weight - a.weight || compare(id(a), id(b)));
}

function continentRadius(continent: SemanticContinent, maxWeight: number): number {
  return 0.1 + 0.13 * Math.sqrt(continent.weight / Math.max(0.0001, maxWeight));
}

function regionRadius(
  region: SemanticRegionNode,
  continent: SemanticContinent,
  maxWeight: number,
): number {
  return continentRadius(continent, maxWeight) * (0.18 + 0.3 * Math.sqrt(region.weight));
}

/** Deterministic hierarchical layout used before the semantic-first renderer lands. */
export class DeterministicSemanticLayoutPlanner implements SemanticLayoutPlanner {
  compute(graph: SemanticWorldGraph, previous?: SemanticLayout): SemanticLayout {
    const maxContinentWeight = Math.max(
      0.0001,
      ...graph.continents.map((continent) => continent.weight),
    );
    const continents = sortByWeight(graph.continents, (continent) => continent.id);
    const continentAnchors = continents.map((continent, index) => {
      const offset = continentOffset(
        index,
        continents.length,
        continent.weight,
        maxContinentWeight,
      );
      return {
        continentId: continent.id,
        x: clamp(0.5 + offset.x),
        y: clamp(0.5 + offset.y),
        weight: continent.weight,
        radiusHint: continentRadius(continent, maxContinentWeight),
      };
    });
    const continentAnchorById = new Map(
      continentAnchors.map((anchor) => [anchor.continentId, anchor]),
    );

    const regionsByContinent = new Map<string, SemanticRegionNode[]>();
    for (const region of graph.regions) {
      const list = regionsByContinent.get(region.continentId) ?? [];
      list.push(region);
      regionsByContinent.set(region.continentId, list);
    }

    const regionAnchors: SemanticLayout['regions'] = [];
    const regionAnchorById = new Map<string, SemanticLayout['regions'][number]>();
    for (const continent of continents) {
      const anchor = continentAnchorById.get(continent.id);
      if (!anchor) continue;
      const regions = sortByWeight(
        regionsByContinent.get(continent.id) ?? [],
        (region) => region.id,
      );
      regions.forEach((region, index) => {
        const offset = spreadOffset(index, regions.length, anchor.radiusHint * 0.55);
        const regionAnchor = {
          regionId: region.id,
          continentId: continent.id,
          x: clamp(anchor.x + offset.x),
          y: clamp(anchor.y + offset.y),
          weight: region.weight,
          radiusHint: regionRadius(region, continent, maxContinentWeight),
        };
        regionAnchors.push(regionAnchor);
        regionAnchorById.set(region.id, regionAnchor);
      });
    }

    const settlementsByRegion = new Map<string, SemanticSettlementNode[]>();
    for (const settlement of graph.settlements) {
      const list = settlementsByRegion.get(settlement.regionId) ?? [];
      list.push(settlement);
      settlementsByRegion.set(settlement.regionId, list);
    }

    const settlementAnchors: SemanticLayout['settlements'] = [];
    for (const region of graph.regions) {
      const anchor = regionAnchorById.get(region.id);
      if (!anchor) continue;
      const settlements = sortByWeight(
        settlementsByRegion.get(region.id) ?? [],
        (settlement) => settlement.pageId,
      );
      settlements.forEach((settlement, index) => {
        const offset = spreadOffset(index, settlements.length, anchor.radiusHint * 0.6);
        settlementAnchors.push({
          pageId: settlement.pageId,
          regionId: settlement.regionId,
          continentId: settlement.continentId,
          x: clamp(anchor.x + offset.x),
          y: clamp(anchor.y + offset.y),
          tier: settlement.tier,
          weight: settlement.weight,
          parentPageId: settlement.parentPageId,
        });
      });
    }

    const currentContinentIds = new Set(graph.continents.map((continent) => continent.id));
    const currentRegionIds = new Set(graph.regions.map((region) => region.id));
    const currentSettlementIds = new Set(graph.settlements.map((settlement) => settlement.pageId));
    const previousContinents = new Map(
      (previous?.continents ?? [])
        .filter((anchor) => currentContinentIds.has(anchor.continentId))
        .map((anchor) => [anchor.continentId, anchor]),
    );
    const previousRegions = new Map(
      (previous?.regions ?? [])
        .filter((anchor) => currentRegionIds.has(anchor.regionId))
        .map((anchor) => [anchor.regionId, anchor]),
    );
    const previousSettlements = new Map(
      (previous?.settlements ?? [])
        .filter((anchor) => currentSettlementIds.has(anchor.pageId))
        .map((anchor) => [anchor.pageId, anchor]),
    );

    const laidOutContinents = continentAnchors.map((anchor) => {
      const old = previousContinents.get(anchor.continentId);
      return old ? { ...anchor, x: clamp(old.x), y: clamp(old.y) } : anchor;
    });
    const laidOutRegions = regionAnchors.map((anchor) => {
      const old = previousRegions.get(anchor.regionId);
      return old && old.continentId === anchor.continentId
        ? { ...anchor, x: clamp(old.x), y: clamp(old.y) }
        : anchor;
    });
    const laidOutSettlements = settlementAnchors.map((anchor) => {
      const old = previousSettlements.get(anchor.pageId);
      return old && old.regionId === anchor.regionId
        ? { ...anchor, x: clamp(old.x), y: clamp(old.y) }
        : anchor;
    });

    return {
      version: 1,
      graphDigest: graph.digest,
      continents: laidOutContinents.sort((a, b) => compare(a.continentId, b.continentId)),
      regions: laidOutRegions.sort((a, b) => compare(a.regionId, b.regionId)),
      settlements: laidOutSettlements.sort((a, b) => compare(a.pageId, b.pageId)),
    };
  }
}
