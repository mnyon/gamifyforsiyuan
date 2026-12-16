import type { ElevationField } from '../../domain/ElevationField.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { LandmarkSet, SlopePatch } from '../../application/features/LandmarkSet.js';
import type {
  LandmarkInput,
  LandmarkExtractor,
} from '../../application/features/LandmarkRepository.js';
import type { LandCover } from '../../application/hydrology/Watershed.js';

/**
 * Extract connected polylines along edges where the boolean mask changes.
 * Used for coastlines and reusable for any binary region.
 */
export function extractCoastlines(
  graph: WorldGraph,
  mask: Uint8Array,
  includeOuterBoundary = false,
): WorldPoint[][] {
  const segments: { a: number; b: number }[] = [];
  const degree = new Map<number, number>();

  for (const edge of graph.edges) {
    if (edge.f2 < 0 && !includeOuterBoundary) continue;
    if (mask[edge.f1] === (mask[edge.f2] ?? 0)) continue;
    segments.push({ a: edge.v1, b: edge.v2 });
    degree.set(edge.v1, (degree.get(edge.v1) ?? 0) + 1);
    degree.set(edge.v2, (degree.get(edge.v2) ?? 0) + 1);
  }

  const adjacency = new Map<number, { to: number; index: number }[]>();
  segments.forEach((segment, index) => {
    if (!adjacency.has(segment.a)) adjacency.set(segment.a, []);
    if (!adjacency.has(segment.b)) adjacency.set(segment.b, []);
    adjacency.get(segment.a)!.push({ to: segment.b, index });
    adjacency.get(segment.b)!.push({ to: segment.a, index });
  });

  const used = new Uint8Array(segments.length);
  const paths: WorldPoint[][] = [];
  const position = (id: number): WorldPoint => graph.vertices[id].position;

  const walk = (start: number): number[] => {
    const vertices = [start];
    let current = start;
    while (true) {
      const options = (adjacency.get(current) ?? []).filter((o) => !used[o.index]);
      if (options.length === 0) break;
      used[options[0].index] = 1;
      current = options[0].to;
      vertices.push(current);
      if ((degree.get(current) ?? 0) === 1 || current === start) break;
    }
    return vertices;
  };

  for (const [id, d] of degree) {
    if (d !== 1) continue;
    const vertices = walk(id);
    if (vertices.length >= 2) paths.push(vertices.map(position));
  }

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const segment = segments[i];
    const vertices = [segment.a, segment.b];
    let current = segment.b;
    while (true) {
      const options = (adjacency.get(current) ?? []).filter((o) => !used[o.index]);
      if (options.length === 0) break;
      used[options[0].index] = 1;
      current = options[0].to;
      vertices.push(current);
      if (current === segment.a) break;
    }
    paths.push(vertices.map(position));
  }

  return paths;
}

/**
 * Trace rivers from their mouths upstream, following the highest-flux
 * tributary. Yields a handful of long connected rivers instead of hundreds
 * of two-face stubs.
 */
export function extractRivers(
  graph: WorldGraph,
  height: ElevationField,
  flux: ElevationField,
  flowTo: Int32Array,
  land: LandCover,
  threshold = 0.06,
): WorldPoint[][] {
  void height;
  const count = graph.faces.length;
  const upstream: number[][] = Array.from({ length: count }, () => []);

  for (let i = 0; i < count; i++) {
    const target = flowTo[i];
    if (target >= 0) upstream[target].push(i);
  }

  const mouths: number[] = [];
  for (let i = 0; i < count; i++) {
    if (!land[i] || flux.values[i] < threshold) continue;
    const target = flowTo[i];
    if (target < 0 || !land[target]) mouths.push(i);
  }

  mouths.sort((a, b) => flux.values[b] - flux.values[a]);
  const rivers: WorldPoint[][] = [];
  const used = new Uint8Array(count);

  for (const mouth of mouths) {
    const path: number[] = [mouth];
    used[mouth] = 1;
    let current = mouth;
    for (let guard = 0; guard < 4096; guard++) {
      const candidates = upstream[current].filter(
        (id) => !used[id] && land[id] && flux.values[id] >= threshold * 0.5,
      );
      if (candidates.length === 0) break;
      let best = candidates[0];
      for (const id of candidates) {
        if (flux.values[id] > flux.values[best]) best = id;
      }
      used[best] = 1;
      path.push(best);
      current = best;
    }

    if (path.length < 3) continue;
    path.reverse();
    const smoothed: WorldPoint[] = path.map((id) => graph.faces[id].centroid);
    for (let iteration = 0; iteration < 2; iteration++) {
      for (let i = 1; i < smoothed.length - 1; i++) {
        smoothed[i] = {
          x: (smoothed[i - 1].x + smoothed[i].x * 2 + smoothed[i + 1].x) / 4,
          y: (smoothed[i - 1].y + smoothed[i].y * 2 + smoothed[i + 1].y) / 4,
        };
      }
    }
    rivers.push(smoothed);
  }

  return rivers;
}

/** Face polygons whose slope angle exceeds `threshold` radians. */
export function extractSlopePatches(
  graph: WorldGraph,
  angle: Float64Array,
  land: LandCover,
  threshold = 0.12,
  maxPolygons = 2500,
): SlopePatch[] {
  const candidates: SlopePatch[] = [];
  let max = threshold;
  for (const face of graph.faces) {
    if (land[face.id] && angle[face.id] > max) max = angle[face.id];
  }
  for (const face of graph.faces) {
    if (!land[face.id] || angle[face.id] < threshold) continue;
    candidates.push({
      points: face.vertices.map((v) => graph.vertices[v].position),
      value: Math.min(1, angle[face.id] / max),
    });
  }
  candidates.sort((a, b) => b.value - a.value);
  return candidates.slice(0, maxPolygons);
}

export class PolylineLandmarkExtractor implements LandmarkExtractor {
  extract(input: LandmarkInput): LandmarkSet {
    return {
      contours: extractCoastlines(input.graph, input.land),
      rivers: extractRivers(input.graph, input.height, input.flux, input.flowTo, input.land),
      slopes: extractSlopePatches(input.graph, input.slopeAngle, input.land, 0.12, 2500),
    };
  }
}
