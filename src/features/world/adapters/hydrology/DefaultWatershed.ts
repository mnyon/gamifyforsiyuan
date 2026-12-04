import { ElevationField } from '../../domain/ElevationField.js';
import { MinHeap } from '../../domain/MinHeap.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { FlowField, LandCover, SlopeField } from '../../application/hydrology/Watershed.js';
import type {
  DepressionFiller,
  ErosionModel,
  FlowRouter,
  LandClassifier,
  SlopeEstimator,
} from '../../application/hydrology/WatershedRepository.js';

export const EROSION_RIVER_FACTOR = 500;
export const EROSION_CREEP_FACTOR = 500;
export const MAX_EROSION_RATE = 50;
export const RIVER_FLUX_THRESHOLD = 0.06;
export const FLUX_CAP_PERCENTILE = 0.995;

export function computeLand(height: ElevationField, threshold = 0): LandCover {
  const land = new Uint8Array(height.length);
  for (let i = 0; i < height.length; i++) {
    land[i] = height.values[i] > threshold ? 1 : 0;
  }
  return land;
}

/**
 * Remove single-face islands and lakes and smooth the coastline. Without
 * this the sea-level contour picks up every local bump and the map fills
 * with confetti.
 */
export function cleanLand(
  land: LandCover,
  graph: WorldGraph,
  minIslandFaces = 8,
  minLakeFaces = 8,
): LandCover {
  const count = land.length;
  const result = new Uint8Array(land);
  const visited = new Uint8Array(count);
  const touchesBoundary = (id: number): boolean => graph.faces[id].neighbors.some((n) => n < 0);

  const component = (start: number): number[] => {
    const faces: number[] = [];
    const stack = [start];
    visited[start] = 1;
    while (stack.length > 0) {
      const id = stack.pop()!;
      faces.push(id);
      for (const n of graph.faces[id].neighbors) {
        if (n < 0 || visited[n] || result[n] !== result[id]) continue;
        visited[n] = 1;
        stack.push(n);
      }
    }
    return faces;
  };

  // Drop tiny islands.
  for (let i = 0; i < count; i++) {
    if (visited[i] || result[i] === 0) continue;
    const faces = component(i);
    if (faces.length < minIslandFaces) {
      for (const id of faces) result[id] = 0;
    }
  }

  visited.fill(0);
  // Fill tiny inland lakes.
  for (let i = 0; i < count; i++) {
    if (visited[i] || result[i] === 1) continue;
    const faces = component(i);
    if (faces.length < minLakeFaces && !faces.some(touchesBoundary)) {
      for (const id of faces) result[id] = 1;
    }
  }

  // Majority filter, two passes.
  for (let pass = 0; pass < 2; pass++) {
    const next = new Uint8Array(result);
    for (let i = 0; i < count; i++) {
      let landNeighbours = 0;
      let total = 0;
      for (const n of graph.faces[i].neighbors) {
        if (n < 0) continue;
        total++;
        landNeighbours += result[n];
      }
      if (total === 0) continue;
      if (result[i] === 1 && landNeighbours < total / 2) next[i] = 0;
      else if (result[i] === 0 && landNeighbours > total / 2) next[i] = 1;
    }
    result.set(next);
  }

  return result;
}

export function isCoast(faceId: number, graph: WorldGraph, land: LandCover): boolean {
  const here = land[faceId];
  for (const neighbor of graph.faces[faceId].neighbors) {
    if (neighbor < 0) return true;
    if (land[neighbor] !== here) return true;
  }
  return false;
}

/**
 * Priority-flood depression filling. Water on a filled surface is
 * guaranteed to have a monotonically descending path to the map edge.
 */
export function fillDepressions(height: ElevationField, land: LandCover): ElevationField {
  void land;
  const graph = height.graph;
  const filled = height.clone();
  const closed = new Uint8Array(height.length);
  const heap = new MinHeap<number>();

  const isBoundaryFace = (id: number): boolean => graph.faces[id].neighbors.some((n) => n < 0);

  let seeds = 0;
  for (let i = 0; i < height.length; i++) {
    if (isBoundaryFace(i)) {
      closed[i] = 1;
      heap.push(i, filled.values[i]);
      seeds++;
    }
  }

  // The sampling extents are padded before graph construction, so an open
  // boundary should always exist. If it does not, leave the surface as-is.
  if (seeds === 0) return filled;

  while (heap.size > 0) {
    const id = heap.pop()!;
    const h = filled.values[id];
    for (const neighbor of graph.faces[id].neighbors) {
      if (neighbor < 0 || closed[neighbor]) continue;
      closed[neighbor] = 1;
      if (filled.values[neighbor] <= h) {
        filled.values[neighbor] = h + 1e-5;
      }
      heap.push(neighbor, filled.values[neighbor]);
    }
  }

  return filled;
}

export function computeFlow(height: ElevationField, land: LandCover): FlowField {
  const graph = height.graph;
  const count = height.length;
  const flowTo = new Int32Array(count).fill(-1);
  const flux = new ElevationField(graph);
  flux.values.fill(1);

  for (let i = 0; i < count; i++) {
    if (!land[i]) continue;
    let best = -1;
    let bestHeight = height.values[i];
    for (const neighbor of graph.faces[i].neighbors) {
      if (neighbor < 0) continue;
      if (height.values[neighbor] < bestHeight) {
        bestHeight = height.values[neighbor];
        best = neighbor;
      }
    }
    flowTo[i] = best;
  }

  const order = Array.from({ length: count }, (_, i) => i).sort(
    (a, b) => height.values[b] - height.values[a],
  );

  for (const id of order) {
    const target = flowTo[id];
    if (target >= 0) flux.values[target] += flux.values[id];
  }

  const cap = flux.quantile(FLUX_CAP_PERCENTILE);
  if (cap > 1e-9) {
    for (let i = 0; i < count; i++) {
      flux.values[i] = Math.min(1, flux.values[i] / cap);
    }
  }

  return { flowTo, flux };
}

export function computeSlope(height: ElevationField, graph: WorldGraph = height.graph): SlopeField {
  const gradient: WorldPoint[] = new Array(graph.faces.length);
  const angle = new Float64Array(graph.faces.length);

  for (const face of graph.faces) {
    const ids = face.vertices;
    const p1 = graph.vertices[ids[0]].position;
    const p2 = graph.vertices[ids[1]].position;
    const p3 = graph.vertices[ids[2]].position;

    const den = (p2.x - p1.x) * (p3.y - p1.y) - (p3.x - p1.x) * (p2.y - p1.y);
    if (Math.abs(den) < 1e-12) {
      gradient[face.id] = { x: 0, y: 0 };
      continue;
    }

    // Estimate the local height at each vertex from incident faces.
    const heightAt = (vertexId: number): number => {
      let total = 0;
      let n = 0;
      for (const f of graph.vertices[vertexId].faces) {
        total += height.values[f];
        n++;
      }
      return n > 0 ? total / n : height.values[face.id];
    };

    const va = heightAt(ids[0]);
    const vb = heightAt(ids[1]);
    const vc = heightAt(ids[2]);
    const gx = ((vb - va) * (p3.y - p1.y) - (vc - va) * (p2.y - p1.y)) / den;
    const gy = ((vc - va) * (p2.x - p1.x) - (vb - va) * (p3.x - p1.x)) / den;
    gradient[face.id] = { x: gx, y: gy };
    angle[face.id] = Math.atan(Math.hypot(gx, gy));
  }

  return { gradient, angle };
}

/**
 * One erosion pass: river incision + soil creep, normalised to the
 * strongest face and subtracted proportionally.
 */
export function erode(height: ElevationField, amount: number): void {
  const graph = height.graph;
  const land = computeLand(height);
  const filled = fillDepressions(height, land);
  const { flux } = computeFlow(filled, land);
  const { angle } = computeSlope(filled, graph);
  const erosion = new Float64Array(height.length);
  let max = 0;

  for (let i = 0; i < height.length; i++) {
    if (!land[i]) continue;
    const slope = Math.sin(angle[i]);
    const river = EROSION_RIVER_FACTOR * Math.sqrt(Math.max(0, flux.values[i])) * slope;
    const creep = EROSION_CREEP_FACTOR * slope * slope;
    const value = Math.min(MAX_EROSION_RATE, river + creep);
    erosion[i] = value;
    if (value > max) max = value;
  }

  if (max < 1e-12) return;
  for (let i = 0; i < height.length; i++) {
    if (!land[i]) continue;
    height.values[i] -= amount * (erosion[i] / max);
  }
}

export class DefaultLandClassifier implements LandClassifier {
  classify(height: ElevationField, threshold = 0): LandCover {
    return computeLand(height, threshold);
  }

  clean(land: LandCover, graph: WorldGraph): LandCover {
    return cleanLand(land, graph);
  }
}

export class DefaultDepressionFiller implements DepressionFiller {
  fill(height: ElevationField, land: LandCover): ElevationField {
    return fillDepressions(height, land);
  }
}

export class DefaultFlowRouter implements FlowRouter {
  route(height: ElevationField, land: LandCover): FlowField {
    return computeFlow(height, land);
  }
}

export class DefaultSlopeEstimator implements SlopeEstimator {
  estimate(height: ElevationField, graph?: WorldGraph): SlopeField {
    return computeSlope(height, graph);
  }
}

export class DefaultErosionModel implements ErosionModel {
  apply(height: ElevationField, amount: number): void {
    erode(height, amount);
  }
}
