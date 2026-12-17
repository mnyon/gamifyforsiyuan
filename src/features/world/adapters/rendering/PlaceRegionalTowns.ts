import type { WorldMap } from '../../application/map/WorldMap.js';
import type { Town } from '../../application/settlements/Settlement.js';
import type {
  RegionalNote,
  RegionalMapRequest,
} from '../../application/semantics/RegionalNotes.js';
import type { SemanticRegionAnchor } from '../../application/semantics/layout/SemanticLayout.js';
import { distanceSq, type WorldPoint } from '../../domain/SpatialPrimitives.js';

function angleFor(key: string): number {
  let hash = 2166136261;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return ((hash >>> 0) / 0x100000000) * Math.PI * 2;
}

function offset(point: WorldPoint, key: string, radius: number): WorldPoint {
  const angle = angleFor(key);
  return { x: point.x + radius * Math.cos(angle), y: point.y + radius * Math.sin(angle) };
}

/** Snap directory branches and their pages to existing land without moving the world settlements. */
export function placeRegionalTowns(
  map: WorldMap,
  request: RegionalMapRequest,
  anchor?: SemanticRegionAnchor,
): Town[] {
  const existing = [...map.cities, ...map.towns];
  const inRegion = existing.filter(({ regionId }) => regionId === request.regionId);
  const center =
    inRegion[0]?.position ??
    (anchor && {
      x: map.extents.minx + anchor.x * map.extents.width,
      y: map.extents.miny + anchor.y * map.extents.height,
    });
  if (!center) return [];

  const scale = Math.min(map.extents.width, map.extents.height);
  const extent = scale * 0.21;
  const spacing = scale * 0.034;
  const land = map.requireHydrology().land;
  const candidates = map
    .requireGraph()
    .faces.filter(
      (face) =>
        land[face.id] &&
        map.extents.contains(face.site) &&
        distanceSq(face.site, center) < extent ** 2,
    );
  const reserved = existing.map(({ position }) => position);
  const positioned = new Map(
    inRegion.flatMap(({ pageId, position }) => (pageId ? [[pageId, position] as const] : [])),
  );
  const branchPoints = new Map<string, WorldPoint>();
  const towns: Town[] = [];
  for (const note of request.notes) {
    if (positioned.has(note.pageId)) continue;
    const directory = note.directory?.split(' / ')[0] ?? note.pageId;
    const branch = branchPoints.get(directory) ?? offset(center, directory, scale * 0.1);
    branchPoints.set(directory, branch);
    const parent = note.parentPageId && positioned.get(note.parentPageId);
    const target = parent
      ? offset(parent, note.pageId, scale * 0.052)
      : offset(branch, note.pageId, scale * 0.027);
    const face = candidates.reduce<(typeof candidates)[number] | undefined>((best, candidate) => {
      if (best && distanceSq(best.site, target) <= distanceSq(candidate.site, target)) return best;
      return reserved.some((point) => distanceSq(point, candidate.site) < spacing ** 2)
        ? best
        : candidate;
    }, undefined);
    if (!face) continue;
    towns.push(
      townFor(note, face.id, face.site, request.regionId, map.towns.length + towns.length),
    );
    positioned.set(note.pageId, face.site);
    reserved.push(face.site);
  }
  return towns;
}

function townFor(
  note: RegionalNote,
  faceId: number,
  position: WorldPoint,
  regionId: string,
  id: number,
): Town {
  return {
    id,
    faceId,
    position,
    regionId,
    pageId: note.pageId,
    name: note.title,
    tags: note.tags,
    weight: 0.38,
  };
}
