import { MinHeap } from '../../domain/MinHeap.js';
import { distance } from '../../domain/SpatialPrimitives.js';
import type { ElevationField } from '../../domain/ElevationField.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { Road } from '../../application/roads/Road.js';
import type { RoadInput, RoadPlanner } from '../../application/roads/RoadRepository.js';

const MAX_ROADS = 160;

function smooth(points: WorldPoint[]): WorldPoint[] {
  for (let iteration = 0; iteration < 2; iteration++) {
    for (let i = 1; i < points.length - 1; i++) {
      points[i] = {
        x: (points[i - 1].x + points[i].x * 2 + points[i + 1].x) / 4,
        y: (points[i - 1].y + points[i].y * 2 + points[i + 1].y) / 4,
      };
    }
  }
  return points;
}

/**
 * Cheapest terrain-aware path between two settlement faces. The cost model
 * mirrors the territory planner: water is expensive, uphill is expensive and
 * high-flux valleys are cheap.
 */
function routePath(
  graph: WorldGraph,
  height: ElevationField,
  flux: ElevationField,
  land: Uint8Array,
  from: number,
  to: number,
  landOnly = false,
): WorldPoint[] | null {
  if (from === to) return [{ ...graph.faces[from].centroid }];

  const count = graph.faces.length;
  const dist = new Float64Array(count).fill(Infinity);
  const previous = new Int32Array(count).fill(-1);
  const heap = new MinHeap<number>();
  dist[from] = 0;
  heap.push(from, 0);

  while (heap.size > 0) {
    const id = heap.pop()!;
    if (id === to) break;
    const base = dist[id];
    if (!Number.isFinite(base)) continue;
    const face = graph.faces[id];

    for (const neighbor of face.neighbors) {
      if (neighbor < 0 || (landOnly && !land[neighbor])) continue;
      const other = graph.faces[neighbor];
      const step = distance(face.centroid, other.centroid);
      const delta = height.values[neighbor] - height.values[id];

      // Roads strongly prefer dry land and gentle gradients.
      let cost = step * (land[neighbor] ? 1 : 12);
      if (delta > 0) cost += delta * 35;
      else cost -= delta * 4;
      if (land[id] !== land[neighbor]) cost += 4;
      cost *= 1 - 0.35 * flux.values[neighbor];
      cost = Math.max(step * 0.05, cost);

      const next = base + cost;
      if (next < dist[neighbor]) {
        dist[neighbor] = next;
        previous[neighbor] = id;
        heap.push(neighbor, next);
      }
    }
  }

  if (!Number.isFinite(dist[to])) return null;

  const faces: number[] = [];
  for (let current = to; current >= 0; current = previous[current]) {
    faces.push(current);
    if (current === from) break;
  }
  if (faces[faces.length - 1] !== from) return null;
  faces.reverse();

  return smooth(faces.map((id) => ({ ...graph.faces[id].centroid })));
}

export class SemanticRoadPlanner implements RoadPlanner {
  plan(input: RoadInput): Road[] {
    const byPage = new Map<string, number>();
    for (const city of input.cities) {
      if (city.pageId) byPage.set(city.pageId, city.faceId);
    }
    for (const town of input.towns) {
      if (town.pageId) byPage.set(town.pageId, town.faceId);
    }
    if (byPage.size < 2) return [];

    const unique = new Map<string, { weight: number; direct: boolean; reference: boolean }>();
    for (const route of input.routes) {
      if (route.sourcePageId === route.targetPageId) continue;
      if (!byPage.has(route.sourcePageId) || !byPage.has(route.targetPageId)) continue;
      const key =
        route.sourcePageId < route.targetPageId
          ? route.sourcePageId + '|' + route.targetPageId
          : route.targetPageId + '|' + route.sourcePageId;
      const previous = unique.get(key);
      unique.set(key, {
        weight: Math.max(previous?.weight ?? 0, route.weight),
        direct: previous?.direct === true || route.directCount > 0,
        reference: previous?.reference === true || route.kind === 'reference',
      });
    }
    const routes = [...unique.entries()]
      .sort((a, b) => b[1].weight - a[1].weight || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .slice(0, MAX_ROADS);
    if (!routes.length) return [];

    const maxWeight = Math.max(1, ...routes.map(([, route]) => route.weight));
    const roads: Road[] = [];
    for (const [key, route] of routes) {
      const [sourceId, targetId] = key.split('|');
      const from = byPage.get(sourceId);
      const to = byPage.get(targetId);
      if (from === undefined || to === undefined) continue;
      const points = routePath(
        input.graph,
        input.height,
        input.flux,
        input.land,
        from,
        to,
        input.landOnly,
      );
      if (!points || points.length < 2) continue;
      roads.push({
        id: roads.length,
        points,
        weight: route.weight / maxWeight,
        direct: route.direct,
        hierarchy: !route.reference,
        pageIds: [sourceId, targetId],
      });
    }
    return roads;
  }
}
