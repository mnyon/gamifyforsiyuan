import type { ElevationField } from '../../domain/ElevationField.js';
import { distance } from '../../domain/SpatialPrimitives.js';

interface CentroidSource {
  faces: { id: number; centroid: { x: number; y: number } }[];
}

/** A smooth Wyvill-style hill (finite support, C2 at the rim). */
export function addHill(
  map: ElevationField,
  graph: CentroidSource,
  x: number,
  y: number,
  radius: number,
  strength: number,
): void {
  const r2 = radius * radius;
  for (const face of graph.faces) {
    const dx = face.centroid.x - x;
    const dy = face.centroid.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= r2) continue;
    let w = 1 - d2 / r2;
    w = w * w * w;
    map.values[face.id] += w * strength;
  }
}

/** A linear cone with the same support. */
export function addCone(
  map: ElevationField,
  graph: CentroidSource,
  x: number,
  y: number,
  radius: number,
  strength: number,
): void {
  for (const face of graph.faces) {
    const d = distance(face.centroid, { x, y });
    if (d >= radius) continue;
    map.values[face.id] += (1 - d / radius) * strength;
  }
}

/**
 * A tilted slope. `dir` is the uphill direction; the surface rises from
 * `-strength/2` at the lower edge to `+strength/2` at the upper edge.
 */
export function addSlope(
  map: ElevationField,
  graph: CentroidSource,
  x: number,
  y: number,
  dirX: number,
  dirY: number,
  width: number,
  strength: number,
): void {
  const len = Math.hypot(dirX, dirY);
  if (len < 1e-9 || width <= 0) return;
  const ux = dirX / len;
  const uy = dirY / len;
  for (const face of graph.faces) {
    const along = (face.centroid.x - x) * ux + (face.centroid.y - y) * uy;
    const t = Math.max(-1, Math.min(1, along / width));
    map.values[face.id] += strength * (t * 0.5 + 0.5);
  }
}
