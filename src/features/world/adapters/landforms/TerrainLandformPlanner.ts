import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import { distance } from '../../domain/SpatialPrimitives.js';
import type { Landform } from '../../application/landforms/Landform.js';
import type {
  LandformInput,
  LandformPlanner,
} from '../../application/landforms/LandformRepository.js';

const MAX_LANDFORMS = 6;
const MAX_RIVERS = 3;
const MIN_RANGE_FACES = 12;

interface Anchor {
  name: string;
  pageId?: string;
  regionName?: string;
  position: WorldPoint;
}

function percentile(values: readonly number[], ratio: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))];
}

function anchors(input: LandformInput): Anchor[] {
  return [
    ...input.cities.map((city) => ({
      name: city.name,
      pageId: city.pageId,
      regionName: city.regionName,
      position: city.position,
    })),
    ...input.towns.map((town) => ({
      name: town.name,
      pageId: town.pageId,
      regionName: town.regionName,
      position: town.position,
    })),
  ];
}

function nearest(
  point: WorldPoint,
  items: readonly Anchor[],
  excluded?: Anchor,
): Anchor | undefined {
  let best: Anchor | undefined;
  let bestDistance = Infinity;
  for (const item of items) {
    if (excluded && item.pageId === excluded.pageId && item.name === excluded.name) continue;
    const current = distance(point, item.position);
    if (current < bestDistance) {
      best = item;
      bestDistance = current;
    }
  }
  return best;
}

function regionName(input: LandformInput, regionId: string | undefined): string | undefined {
  return input.semantics?.regions.find((region) => region.id === regionId)?.name;
}

function regionForFace(input: LandformInput, faceId: number): string | undefined {
  const owner = input.regionOwner?.[faceId];
  if (owner === undefined || owner < 0) return undefined;
  return input.regionIds?.[owner];
}

function componentLine(
  points: readonly WorldPoint[],
): { a: WorldPoint; b: WorldPoint; length: number; spread: number } | null {
  if (points.length < 2) return null;
  let mx = 0;
  let my = 0;
  for (const point of points) {
    mx += point.x;
    my += point.y;
  }
  mx /= points.length;
  my /= points.length;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (const point of points) {
    const dx = point.x - mx;
    const dy = point.y - my;
    xx += dx * dx;
    xy += dx * dy;
    yy += dy * dy;
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  let min = Infinity;
  let max = -Infinity;
  let a = points[0];
  let b = points[0];
  for (const point of points) {
    const projection = (point.x - mx) * ux + (point.y - my) * uy;
    if (projection < min) {
      min = projection;
      a = point;
    }
    if (projection > max) {
      max = projection;
      b = point;
    }
  }
  let spread = 0;
  for (const point of points) {
    const projection = (point.x - mx) * -uy + (point.y - my) * ux;
    spread = Math.max(spread, Math.abs(projection));
  }
  return { a, b, length: distance(a, b), spread };
}

/** Collapse a highland component into an ordered ridge centreline. */
function ridgeLine(points: readonly WorldPoint[]): WorldPoint[] {
  const line = componentLine(points);
  if (!line) return [];
  const dx = line.b.x - line.a.x;
  const dy = line.b.y - line.a.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-6) return [];
  const ux = dx / length;
  const uy = dy / length;
  const bins = Math.max(4, Math.min(24, Math.round(Math.sqrt(points.length))));
  const buckets = Array.from({ length: bins }, () => ({ x: 0, y: 0, count: 0 }));
  for (const point of points) {
    const along = (point.x - line.a.x) * ux + (point.y - line.a.y) * uy;
    const index = Math.max(0, Math.min(bins - 1, Math.floor((along / length) * bins)));
    const bucket = buckets[index];
    bucket.x += point.x;
    bucket.y += point.y;
    bucket.count++;
  }
  return buckets
    .filter((bucket) => bucket.count > 0)
    .map((bucket) => ({ x: bucket.x / bucket.count, y: bucket.y / bucket.count }));
}

function ranges(input: LandformInput, mapWidth: number, mapHeight: number): Landform[] {
  const heights = input.graph.faces
    .filter((face) => input.land[face.id])
    .map((face) => input.height.values[face.id]);
  const threshold = percentile(heights, 0.85);
  const visited = new Uint8Array(input.graph.faces.length);
  const anchorsList = anchors(input);
  const result: Landform[] = [];
  const minLength = Math.max(mapWidth, mapHeight) * 0.18;

  for (const face of input.graph.faces) {
    if (visited[face.id] || !input.land[face.id] || input.height.values[face.id] < threshold) {
      continue;
    }
    const queue = [face.id];
    visited[face.id] = 1;
    const component: number[] = [];
    for (let head = 0; head < queue.length; head++) {
      const id = queue[head];
      component.push(id);
      for (const neighbor of input.graph.faces[id].neighbors) {
        if (
          neighbor < 0 ||
          visited[neighbor] ||
          !input.land[neighbor] ||
          input.height.values[neighbor] < threshold
        ) {
          continue;
        }
        visited[neighbor] = 1;
        queue.push(neighbor);
      }
    }
    if (component.length < MIN_RANGE_FACES) continue;
    const points = component.map((id) => input.graph.faces[id].centroid);
    const line = componentLine(points);
    if (!line || line.length < minLength || line.length < line.spread * 3) continue;
    const ridge = ridgeLine(points);
    if (ridge.length < 2) continue;
    const anchorA = nearest(line.a, anchorsList);
    const anchorB = nearest(line.b, anchorsList, anchorA);
    const regionId = regionForFace(input, component[Math.floor(component.length / 2)]);
    const region = regionName(input, regionId) ?? anchorA?.regionName ?? anchorB?.regionName;
    result.push({
      id: result.length,
      kind: 'range',
      points: ridge,
      regionId,
      regionName: region,
      anchorPageIdA: anchorA?.pageId,
      anchorPageIdB: anchorB?.pageId,
      anchorAName: anchorA?.name ?? region,
      anchorBName: anchorB?.name ?? region,
      dominantTag: input.semantics?.regions.find((item) => item.id === regionId)?.dominantTags[0],
      importance: Math.min(1, line.length / (Math.max(mapWidth, mapHeight) * 0.6)),
    });
  }
  return result;
}

function riverLength(points: readonly WorldPoint[]): number {
  let length = 0;
  for (let index = 1; index < points.length; index++) {
    length += distance(points[index - 1], points[index]);
  }
  return length;
}

function rivers(input: LandformInput, mapWidth: number, mapHeight: number): Landform[] {
  const anchorsList = anchors(input);
  const candidates = input.rivers
    .filter((river) => river.length >= 4)
    .map((river) => ({ river, length: riverLength(river) }))
    .filter(({ length }) => length >= Math.max(mapWidth, mapHeight) * 0.12)
    .sort((a, b) => b.length - a.length)
    .slice(0, MAX_RIVERS);
  const longest = candidates[0]?.length ?? 1;
  return candidates.map(({ river, length }) => {
    const source = river[0];
    const mouth = river.at(-1)!;
    const anchorA = nearest(source, anchorsList);
    const anchorB = nearest(mouth, anchorsList, anchorA);
    const regionId = undefined;
    return {
      id: 0,
      kind: 'river',
      points: river,
      regionId,
      regionName: anchorA?.regionName ?? regionName(input, regionId),
      anchorPageIdA: anchorA?.pageId,
      anchorPageIdB: anchorB?.pageId,
      anchorAName: anchorA?.name ?? regionName(input, regionId),
      anchorBName: anchorB?.name ?? regionName(input, regionId),
      importance: Math.min(1, length / longest),
    };
  });
}

/** Extract elongated highlands and major rivers; names are added later by config. */
export class TerrainLandformPlanner implements LandformPlanner {
  plan(input: LandformInput): Landform[] {
    const xs = input.graph.faces.map((face) => face.centroid.x);
    const ys = input.graph.faces.map((face) => face.centroid.y);
    const mapWidth = Math.max(...xs) - Math.min(...xs);
    const mapHeight = Math.max(...ys) - Math.min(...ys);
    const candidates = [
      ...ranges(input, mapWidth, mapHeight),
      ...rivers(input, mapWidth, mapHeight),
    ];
    const seen = new Set<string>();
    const all = candidates
      .filter((landform) => {
        const key = [landform.kind, landform.anchorAName, landform.anchorBName].join('|');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => b.importance - a.importance || a.kind.localeCompare(b.kind))
      .slice(0, MAX_LANDFORMS);
    return all.map((landform, index) => ({ ...landform, id: index }));
  }
}
