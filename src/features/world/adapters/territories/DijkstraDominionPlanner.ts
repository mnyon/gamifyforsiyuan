import type { ElevationField } from '../../domain/ElevationField.js';
import { distance } from '../../domain/SpatialPrimitives.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import { MinHeap } from '../../domain/MinHeap.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { LandCover } from '../../application/hydrology/Watershed.js';
import type { City } from '../../application/settlements/Settlement.js';
import type { Dominion } from '../../application/territories/Dominion.js';
import type {
  DominionInput,
  DominionPlanner,
} from '../../application/territories/DominionRepository.js';

function shortestPaths(
  graph: WorldGraph,
  height: ElevationField,
  flux: ElevationField,
  land: LandCover,
  city: City,
): Float64Array {
  const count = graph.faces.length;
  const dist = new Float64Array(count).fill(Infinity);
  const heap = new MinHeap<number>();
  dist[city.faceId] = 0;
  heap.push(city.faceId, 0);

  while (heap.size > 0) {
    const id = heap.pop()!;
    const base = dist[id];
    const face = graph.faces[id];
    for (const neighbor of face.neighbors) {
      if (neighbor < 0) continue;
      const other = graph.faces[neighbor];
      const step = distance(face.centroid, other.centroid);
      const delta = height.values[neighbor] - height.values[id];

      let cost = step * (land[neighbor] ? 1 : 2.8);
      if (delta > 0)
        cost += delta * 35; // uphill is expensive
      else cost -= delta * 4; // downhill is cheap
      if (land[id] !== land[neighbor]) cost += 2;
      cost *= 1 - 0.35 * flux.values[neighbor];
      cost = Math.max(step * 0.05, cost);

      const next = base + cost;
      if (next < dist[neighbor]) {
        dist[neighbor] = next;
        heap.push(neighbor, next);
      }
    }
  }

  return dist;
}

function smoothOwners(
  graph: WorldGraph,
  owner: Int32Array,
  land: LandCover,
  cityFaces: ReadonlySet<number>,
  regionOwner?: Int32Array,
): void {
  for (let iteration = 0; iteration < 2; iteration++) {
    const next = new Int32Array(owner);
    for (const face of graph.faces) {
      if (!land[face.id] || cityFaces.has(face.id)) continue;
      const region = regionOwner?.[face.id] ?? -1;
      if (regionOwner && region < 0) continue;
      const counts = new Map<number, number>();
      for (const neighbor of face.neighbors) {
        if (neighbor < 0 || !land[neighbor]) continue;
        if (regionOwner && regionOwner[neighbor] !== region) continue;
        const o = owner[neighbor];
        if (o < 0) continue;
        counts.set(o, (counts.get(o) ?? 0) + 1);
      }
      let bestOwner = owner[face.id];
      let bestCount = 0;
      for (const [o, n] of counts) {
        if (n > bestCount) {
          bestCount = n;
          bestOwner = o;
        }
      }
      next[face.id] = bestOwner;
    }
    owner.set(next);
  }
}

function cleanupDisjoint(
  graph: WorldGraph,
  owner: Int32Array,
  land: LandCover,
  cityFaces: ReadonlySet<number>,
  regionOwner?: Int32Array,
): void {
  const count = graph.faces.length;
  const visited = new Uint8Array(count);

  for (let start = 0; start < count; start++) {
    if (!land[start] || owner[start] < 0 || visited[start]) continue;
    const region = regionOwner?.[start] ?? -1;
    if (regionOwner && region < 0) continue;
    const territory = owner[start];
    const component: number[] = [];
    const queue = [start];
    visited[start] = 1;

    for (let head = 0; head < queue.length; head++) {
      const id = queue[head];
      component.push(id);
      for (const neighbor of graph.faces[id].neighbors) {
        if (neighbor < 0 || !land[neighbor] || visited[neighbor] || owner[neighbor] !== territory) {
          continue;
        }
        if (regionOwner && regionOwner[neighbor] !== region) continue;
        visited[neighbor] = 1;
        queue.push(neighbor);
      }
    }

    if (component.some((id) => cityFaces.has(id))) continue;

    // Reassign to the neighbouring territory with the most contacts.
    const contacts = new Map<number, number>();
    for (const id of component) {
      for (const neighbor of graph.faces[id].neighbors) {
        if (neighbor < 0 || !land[neighbor]) continue;
        if (regionOwner && regionOwner[neighbor] !== region) continue;
        const o = owner[neighbor];
        if (o < 0 || o === territory) continue;
        contacts.set(o, (contacts.get(o) ?? 0) + 1);
      }
    }
    let replacement = -1;
    let best = 0;
    for (const [o, n] of contacts) {
      if (n > best) {
        best = n;
        replacement = o;
      }
    }
    for (const id of component) owner[id] = replacement;
  }
}

/** Extract border polylines between territories. */
export function extractDominionBorders(graph: WorldGraph, owner: Int32Array): WorldPoint[][] {
  const borderEdges: { a: number; b: number }[] = [];
  const endpointDegree = new Map<number, number>();

  for (const edge of graph.edges) {
    if (edge.f1 < 0 || edge.f2 < 0) continue;
    const a = owner[edge.f1];
    const b = owner[edge.f2];
    if (a < 0 || b < 0 || a === b) continue;
    borderEdges.push({ a: edge.v1, b: edge.v2 });
    endpointDegree.set(edge.v1, (endpointDegree.get(edge.v1) ?? 0) + 1);
    endpointDegree.set(edge.v2, (endpointDegree.get(edge.v2) ?? 0) + 1);
  }

  const adjacency = new Map<number, { to: number; index: number }[]>();
  borderEdges.forEach((edge, index) => {
    if (!adjacency.has(edge.a)) adjacency.set(edge.a, []);
    if (!adjacency.has(edge.b)) adjacency.set(edge.b, []);
    adjacency.get(edge.a)!.push({ to: edge.b, index });
    adjacency.get(edge.b)!.push({ to: edge.a, index });
  });

  const used = new Uint8Array(borderEdges.length);
  const paths: WorldPoint[][] = [];
  const position = (id: number): WorldPoint => graph.vertices[id].position;

  const walk = (start: number): number[] => {
    const vertices = [start];
    let current = start;
    while (true) {
      const options = (adjacency.get(current) ?? []).filter((o) => !used[o.index]);
      if (options.length === 0) break;
      const next = options[0];
      used[next.index] = 1;
      current = next.to;
      vertices.push(current);
      if ((endpointDegree.get(current) ?? 0) === 1) break;
      if (current === start) break;
    }
    return vertices;
  };

  const starts = [...endpointDegree.entries()]
    .filter(([, degree]) => degree === 1)
    .map(([id]) => id);

  for (const start of starts) {
    const vertices = walk(start);
    if (vertices.length >= 2) paths.push(vertices.map(position));
  }

  // Closed loops or disconnected leftovers.
  for (let i = 0; i < borderEdges.length; i++) {
    if (used[i]) continue;
    const edge = borderEdges[i];
    used[i] = 1;
    const vertices = [edge.a, edge.b];
    let current = edge.b;
    while (true) {
      const options = (adjacency.get(current) ?? []).filter((o) => !used[o.index]);
      if (options.length === 0) break;
      used[options[0].index] = 1;
      current = options[0].to;
      vertices.push(current);
      if (current === edge.a) break;
    }
    paths.push(vertices.map(position));
  }

  return paths;
}

interface RegionPartition {
  owner: Int32Array;
  indexByCity: Int32Array;
  regionIds: string[];
}

/**
 * Partition land by semantic region first: each notebook contributes its
 * heaviest city as a region capital, then faces are assigned to the nearest
 * capital. Cities later compete only inside their own region.
 */
function partitionRegions(
  graph: WorldGraph,
  height: ElevationField,
  flux: ElevationField,
  land: LandCover,
  cities: readonly City[],
): RegionPartition | null {
  if (cities.length < 2 || cities.some((city) => !city.regionId)) return null;
  const regionIds = [...new Set(cities.map((city) => city.regionId!))].sort();
  if (!regionIds.length) return null;

  const regionIndex = new Map(regionIds.map((id, index) => [id, index]));
  const capitals = regionIds.map((id) => {
    const candidates = cities.filter((city) => city.regionId === id);
    let best = candidates[0];
    for (const city of candidates) {
      if (city.weight > best.weight) best = city;
    }
    return best;
  });
  const costs = capitals.map((city) => shortestPaths(graph, height, flux, land, city));
  const count = graph.faces.length;
  const owner = new Int32Array(count).fill(-1);

  for (let faceId = 0; faceId < count; faceId++) {
    if (!land[faceId]) continue;
    let best = -1;
    let bestCost = Infinity;
    for (let region = 0; region < costs.length; region++) {
      const cost = costs[region][faceId];
      if (cost < bestCost) {
        bestCost = cost;
        best = region;
      }
    }
    owner[faceId] = bestCost < Infinity ? best : -1;
  }

  const capitalFaces = new Set(capitals.map((city) => city.faceId));
  smoothOwners(graph, owner, land, capitalFaces);
  cleanupDisjoint(graph, owner, land, capitalFaces);

  const indexByCity = new Int32Array(cities.length).fill(-1);
  cities.forEach((city, index) => {
    indexByCity[index] = city.regionId ? (regionIndex.get(city.regionId) ?? -1) : -1;
  });
  return { owner, indexByCity, regionIds };
}

export function computeDominions(
  graph: WorldGraph,
  height: ElevationField,
  flux: ElevationField,
  land: LandCover,
  cities: readonly City[],
): Dominion {
  const count = graph.faces.length;
  const movementCosts: Float64Array[] = [];
  const owner = new Int32Array(count).fill(-1);
  const region = partitionRegions(graph, height, flux, land, cities);
  const regionOwner = region?.owner ?? new Int32Array(count).fill(-1);

  for (const city of cities) {
    movementCosts.push(shortestPaths(graph, height, flux, land, city));
  }

  for (let faceId = 0; faceId < count; faceId++) {
    if (!land[faceId]) continue;
    const regionIndex = region ? regionOwner[faceId] : -1;
    if (region && regionIndex < 0) continue;
    let best = -1;
    let bestCost = Infinity;
    for (let city = 0; city < movementCosts.length; city++) {
      if (region && region.indexByCity[city] !== regionIndex) continue;
      const cost = movementCosts[city][faceId];
      if (cost < bestCost) {
        bestCost = cost;
        best = city;
      }
    }
    owner[faceId] = bestCost < Infinity ? best : -1;
  }

  const cityFaces = new Set(cities.map((c) => c.faceId));
  smoothOwners(graph, owner, land, cityFaces, region?.owner);
  cleanupDisjoint(graph, owner, land, cityFaces, region?.owner);

  return {
    owner,
    regionIds: region?.regionIds ?? [],
    regionOwner,
    movementCosts,
    borders: extractDominionBorders(graph, owner),
    regionBorders: region ? extractDominionBorders(graph, regionOwner) : [],
  };
}

export class DijkstraDominionPlanner implements DominionPlanner {
  compute(input: DominionInput): Dominion {
    return computeDominions(input.graph, input.height, input.flux, input.land, input.cities);
  }
}
