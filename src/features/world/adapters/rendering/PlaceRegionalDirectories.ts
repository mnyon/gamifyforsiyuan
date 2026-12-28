import type { WorldMap } from '../../application/map/WorldMap.js';
import type { MapDrawing } from '../../application/rendering/MapDrawing.js';
import {
  directoryPageIds,
  regionalDirectories,
} from '../../application/semantics/RegionalDirectories.js';
import type { RegionalMapRequest } from '../../application/semantics/RegionalNotes.js';
import type { SemanticRegionAnchor } from '../../application/semantics/layout/SemanticLayout.js';
import { distanceSq, type WorldPoint } from '../../domain/SpatialPrimitives.js';

/** Anchor directory entrances to their branch while keeping them clear of map ink. */
export function placeRegionalDirectories(
  map: WorldMap,
  draw: MapDrawing,
  request: RegionalMapRequest,
  anchor?: SemanticRegionAnchor,
): Pick<MapDrawing, 'directories' | 'directoryNotes'> {
  if (!request.directoryPages?.length) return {};
  const groups = regionalDirectories(request.directoryPages);
  const settlements = [...draw.city, ...draw.town];
  const byPage = new Map(settlements.map((point) => [point.pageId, point]));
  const regionPlaces = [...map.cities, ...map.towns]
    .filter(({ regionId }) => regionId === request.regionId)
    .map(({ position }) => map.extents.normalized(position));
  const center = anchor ?? regionPlaces[0];
  if (!center) return {};
  const { land } = map.requireHydrology();
  const landFaces = map
    .requireGraph()
    .faces.filter(({ id, site }) => land[id] && map.extents.contains(site));
  const territory = map.territory;
  const regionIndex = territory?.regionIds.indexOf(request.regionId) ?? -1;
  const owned =
    regionIndex < 0 ? [] : landFaces.filter(({ id }) => territory?.regionOwner[id] === regionIndex);
  const localLand = landFaces
    .map(({ site }) => map.extents.normalized(site))
    .filter(
      (point) =>
        distanceSq(point, center) < 0.24 ** 2 ||
        regionPlaces.some((place) => distanceSq(place, point) < 0.09 ** 2),
    );
  const candidates = owned.length
    ? owned.map(({ site }) => map.extents.normalized(site))
    : localLand;
  const occupied: WorldPoint[] = [...settlements, ...draw.site];
  const roadPoints = draw.road.flatMap(({ points }) => points);
  const available = candidates.filter(
    (point) =>
      point.x > 0.03 &&
      point.x < 0.97 &&
      point.y > 0.04 &&
      point.y < 0.94 &&
      !draw.label.some(
        ({ extents }) =>
          point.x > extents.minx - 0.04 &&
          point.x < extents.maxx + 0.04 &&
          point.y > extents.miny - 0.025 &&
          point.y < extents.maxy + 0.025,
      ) &&
      !roadPoints.some((road) => distanceSq(point, road) < 0.018 ** 2),
  );
  const used: WorldPoint[] = [];
  const result: NonNullable<MapDrawing['directories']> = [];
  for (const group of groups.sort((a, b) => a.id.localeCompare(b.id))) {
    const shared = group.note && byPage.get(group.note.pageId);
    const target =
      directoryPageIds(group)
        .map((id) => byPage.get(id))
        .find(Boolean) ?? center;
    const nearest = (points: WorldPoint[], separation: number) =>
      points.reduce<WorldPoint | undefined>(
        (best, point) =>
          (!best || distanceSq(point, target) < distanceSq(best, target)) &&
          !used.some((other) => distanceSq(point, other) < separation ** 2) &&
          !occupied.some((other) => distanceSq(point, other) < separation ** 2)
            ? point
            : best,
        undefined,
      );
    const point =
      shared ??
      nearest(available, 0.06) ??
      nearest(candidates, 0.026) ??
      nearest(candidates, 0.006);
    if (!point) continue;
    used.push(point);
    result.push({
      id: group.id,
      title: group.title,
      count: group.count,
      x: point.x,
      y: point.y,
      shared: Boolean(shared),
    });
  }
  const directoryNotes: NonNullable<MapDrawing['directoryNotes']> = [];
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const existingNoteIds = new Set(settlements.map(({ pageId }) => pageId));
  for (const marker of result) {
    const group = groupById.get(marker.id)!;
    const nearby = available
      .filter(
        (point) =>
          distanceSq(point, marker) < 0.09 ** 2 &&
          !used.some((other) => distanceSq(point, other) < 0.029 ** 2) &&
          !occupied.some((other) => distanceSq(point, other) < 0.027 ** 2),
      )
      .sort((a, b) => distanceSq(a, marker) - distanceSq(b, marker));
    for (const note of group.notes
      .filter(({ pageId }) => !existingNoteIds.has(pageId))
      .slice(0, 4)) {
      const point = nearby.find(
        (point) => !used.some((other) => distanceSq(point, other) < 0.029 ** 2),
      );
      if (!point) break;
      used.push(point);
      directoryNotes.push({
        directoryId: group.id,
        pageId: note.pageId,
        title: note.title,
        ...point,
      });
    }
  }
  return { directories: result, directoryNotes };
}
