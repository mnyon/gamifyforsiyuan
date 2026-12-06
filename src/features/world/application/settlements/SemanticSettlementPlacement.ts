import type { Extent2d } from '../../domain/Extent2d.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { LandCover } from '../hydrology/Watershed.js';
import type { SemanticLayout } from '../semantics/layout/SemanticLayout.js';
import type { SettlementPlan } from './Settlement.js';

export interface SemanticSettlementPages {
  cities: Array<string | undefined>;
  towns: Array<string | undefined>;
}

function worldPoint(extents: Extent2d, x: number, y: number): WorldPoint {
  return {
    x: extents.minx + x * extents.width,
    y: extents.miny + y * extents.height,
  };
}

function nearestFace(
  graph: WorldGraph,
  land: LandCover,
  point: WorldPoint,
  used: ReadonlySet<number>,
  requireLand: boolean,
): number {
  let best = -1;
  let bestDistance = Infinity;
  for (const face of graph.faces) {
    if (used.has(face.id)) continue;
    if (requireLand && !land[face.id]) continue;
    const dx = face.site.x - point.x;
    const dy = face.site.y - point.y;
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      best = face.id;
      bestDistance = distance;
    }
  }
  return best;
}

/** Move semantic settlements to their layout anchors, snapping to land. */
export function applySemanticSettlementAnchors(
  plan: SettlementPlan,
  layout: SemanticLayout | undefined,
  graph: WorldGraph,
  land: LandCover,
  extents: Extent2d,
  pages: SemanticSettlementPages,
): SettlementPlan {
  if (!layout) return plan;
  const anchors = new Map(layout.settlements.map((anchor) => [anchor.pageId, anchor]));
  const used = new Set<number>();
  const place = (index: number, pageId: string | undefined, currentFace: number): number => {
    const anchor = pageId ? anchors.get(pageId) : undefined;
    const point = anchor ? worldPoint(extents, anchor.x, anchor.y) : graph.faces[currentFace].site;
    let faceId = nearestFace(graph, land, point, used, true);
    if (faceId < 0) faceId = nearestFace(graph, land, point, used, false);
    if (faceId < 0) faceId = currentFace;
    used.add(faceId);
    return faceId;
  };

  const cities = plan.cities.map((city, index) => {
    const faceId = place(index, pages.cities[index], city.faceId);
    return { ...city, faceId, position: { ...graph.faces[faceId].site } };
  });
  const towns = plan.towns.map((town, index) => {
    const faceId = place(index, pages.towns[index], town.faceId);
    return { ...town, faceId, position: { ...graph.faces[faceId].site } };
  });
  return {
    cities,
    towns,
    cityFaces: cities.map((city) => city.faceId),
    townFaces: towns.map((town) => town.faceId),
  };
}
