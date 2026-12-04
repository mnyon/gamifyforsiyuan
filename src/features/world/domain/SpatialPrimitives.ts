export interface WorldPoint {
  x: number;
  y: number;
}

export interface WorldRect {
  minx: number;
  miny: number;
  maxx: number;
  maxy: number;
}

export const EPSILON = 1e-9;

export function point(x: number, y: number): WorldPoint {
  return { x, y };
}

export function distanceSq(a: WorldPoint, b: WorldPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export function distance(a: WorldPoint, b: WorldPoint): number {
  return Math.sqrt(distanceSq(a, b));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function polygonArea(points: readonly WorldPoint[]): number {
  let area = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    area += points[j].x * points[i].y - points[i].x * points[j].y;
  }
  return area * 0.5;
}

export function polygonCentroid(points: readonly WorldPoint[]): WorldPoint {
  let cx = 0;
  let cy = 0;
  let area = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const cross = points[j].x * points[i].y - points[i].x * points[j].y;
    area += cross;
    cx += (points[j].x + points[i].x) * cross;
    cy += (points[j].y + points[i].y) * cross;
  }
  if (Math.abs(area) < EPSILON) {
    // Degenerate polygon: fall back to the average of the vertices.
    let sx = 0;
    let sy = 0;
    for (const p of points) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / points.length, y: sy / points.length };
  }
  area *= 0.5;
  return { x: cx / (6 * area), y: cy / (6 * area) };
}

export function pointInPolygon(p: WorldPoint, polygon: readonly WorldPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersects =
      yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi || Number.EPSILON) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function rectsOverlap(a: WorldRect, b: WorldRect): boolean {
  return a.minx < b.maxx && a.maxx > b.minx && a.miny < b.maxy && a.maxy > b.miny;
}

/**
 * Circumcentre of a triangle. Returns the centroid when the triangle is
 * degenerate, which is more forgiving than returning NaN.
 */
export function circumcenter(a: WorldPoint, b: WorldPoint, c: WorldPoint): WorldPoint {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-14) {
    return { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
  }

  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;

  return {
    x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d,
    y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d,
  };
}

/** Intersection of two infinite lines, or null when parallel. */
export function lineIntersection(
  p: WorldPoint,
  r: WorldPoint,
  q: WorldPoint,
  s: WorldPoint,
): WorldPoint | null {
  const denom = r.x * s.y - r.y * s.x;
  if (Math.abs(denom) < EPSILON) return null;
  const t = ((q.x - p.x) * s.y - (q.y - p.y) * s.x) / denom;
  return { x: p.x + t * r.x, y: p.y + t * r.y };
}

export function signedAngle(from: WorldPoint, to: WorldPoint): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

export function normalizeVector(v: WorldPoint): WorldPoint {
  const len = Math.hypot(v.x, v.y);
  if (len < EPSILON) return { x: 0, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

export function pathLength(points: readonly WorldPoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  return total;
}

/** Decimate a polyline with a simple perpendicular-distance filter. */
export function simplifyPath(points: WorldPoint[], tolerance: number): WorldPoint[] {
  if (points.length <= 2) return points;
  const result: WorldPoint[] = [points[0]];
  let last = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    if (distance(last, points[i]) >= tolerance) {
      result.push(points[i]);
      last = points[i];
    }
  }
  const end = points[points.length - 1];
  if (last !== end) result.push(end);
  return result;
}
