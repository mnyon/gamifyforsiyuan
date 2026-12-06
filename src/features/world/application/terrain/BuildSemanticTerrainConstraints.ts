import type { SemanticWorldGraph } from '../semantics/graph/SemanticWorldGraph.js';
import type { SemanticLayout } from '../semantics/layout/SemanticLayout.js';
import type { SemanticTerrainConstraints } from './SemanticTerrainConstraints.js';

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

function ratio(value: number, total: number): number {
  return total > 0 ? value / total : 0;
}

/**
 * Projects semantic regions and settlement anchors into bounded terrain
 * biases. The layout remains the source of positions; these values only tell
 * terrain synthesis which areas should be higher, lower, wetter or flatter.
 */
export function buildSemanticTerrainConstraints(
  graph: SemanticWorldGraph,
  layout: SemanticLayout,
): SemanticTerrainConstraints {
  const regionAnchor = new Map(layout.regions.map((anchor) => [anchor.regionId, anchor]));
  const settlementAnchor = new Map(layout.settlements.map((anchor) => [anchor.pageId, anchor]));
  return {
    version: 1,
    regions: graph.regions.map((region) => {
      const anchor = regionAnchor.get(region.id);
      const total = Math.max(1, region.pageCount);
      const mountain = ratio(region.traits.mountain, total);
      const water = ratio(region.traits.water, total);
      const forest = ratio(region.traits.forest, total);
      const farm = ratio(region.traits.farm, total);
      return {
        regionId: region.id,
        x: anchor?.x ?? 0.5,
        y: anchor?.y ?? 0.5,
        radius: anchor?.radiusHint ?? 0.12,
        landBias: clamp(0.55 + forest * 0.2 + farm * 0.15 - water * 0.3, 0.2, 0.9),
        elevationBias: clamp(
          mountain * 0.8 + forest * 0.1 - water * 0.55 - farm * 0.12,
          -0.8,
          0.85,
        ),
      };
    }),
    settlements: graph.settlements.flatMap((settlement) => {
      const anchor = settlementAnchor.get(settlement.pageId);
      if (!anchor) return [];
      return [
        {
          pageId: settlement.pageId,
          regionId: settlement.regionId,
          tier: settlement.tier,
          x: anchor.x,
          y: anchor.y,
          radius: settlement.tier === 'city' ? 0.045 : 0.035,
          landBias: 1,
          elevationBias: settlement.tier === 'city' ? 0.12 : 0.06,
        },
      ];
    }),
  };
}
