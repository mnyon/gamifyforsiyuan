/**
 * Place field and shore marks on existing terrain using regional tag evidence.
 * Shore strokes stay on the water side, and fields use gentle inland faces.
 */
import type { TerrainTextureMark } from '../../application/texture/TerrainTexture.js';
import type { TerrainTextureInput } from '../../application/texture/TerrainTextureRepository.js';
import { distance, distanceSq, type WorldPoint } from '../../domain/SpatialPrimitives.js';

const MAX_SHORE_MARKS = 68;
const MAX_FIELD_MARKS = 64;

function between(a: WorldPoint, b: WorldPoint, t: number): WorldPoint {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function distanceToEdge(point: WorldPoint, a: WorldPoint, b: WorldPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return distance(point, a);
  const t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq;
  return distance(point, between(a, b, Math.max(0, Math.min(1, t))));
}

function offshoreStroke(
  input: TerrainTextureInput,
  shoreEdges: readonly { a: WorldPoint; b: WorldPoint }[],
  waterFace: number,
  a: WorldPoint,
  b: WorldPoint,
  span: number,
): WorldPoint[] | undefined {
  const face = input.graph.faces[waterFace];
  const origin = between(a, b, 0.5);
  const length = distance(a, b);
  const tangent = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  const side = Math.sign(
    (face.site.y - origin.y) * tangent.x - (face.site.x - origin.x) * tangent.y,
  );
  const normal = { x: -tangent.y * side, y: tangent.x * side };
  const target = { x: origin.x + normal.x * span * 0.024, y: origin.y + normal.y * span * 0.024 };
  let center = face.site;
  for (const neighbor of face.neighbors) {
    if (neighbor < 0 || input.land[neighbor]) continue;
    const candidate = input.graph.faces[neighbor].site;
    if (distanceSq(candidate, target) < distanceSq(center, target)) center = candidate;
  }
  let radius = span * 0.017;
  for (const edge of shoreEdges) {
    radius = Math.min(radius, distanceToEdge(center, edge.a, edge.b));
    if (radius < span * 0.0085) return undefined;
  }
  // The stroke's control points fit inside a clear disk around a known water site.
  const reach = radius * 0.9;
  return [
    { x: center.x - tangent.x * reach, y: center.y - tangent.y * reach },
    { x: center.x + normal.x * reach * 0.38, y: center.y + normal.y * reach * 0.38 },
    { x: center.x + tangent.x * reach, y: center.y + tangent.y * reach },
  ];
}

export function placeShoreTextures(
  input: TerrainTextureInput,
  strengthByRegion: readonly number[],
): TerrainTextureMark[] {
  if (!strengthByRegion.some((strength) => strength > 0)) return [];
  const span = Math.min(input.extents.width, input.extents.height);
  const shoreEdges = input.graph.edges
    .filter(({ f1, f2 }) => f2 >= 0 && input.land[f1] !== input.land[f2])
    .map(({ f1, f2, v1, v2 }) => ({
      land: input.land[f1] ? f1 : f2,
      water: input.land[f1] ? f2 : f1,
      a: input.graph.vertices[v1].position,
      b: input.graph.vertices[v2].position,
    }));
  const candidates = [];
  for (const { land, water, a, b } of shoreEdges) {
    const strength = strengthByRegion[input.regionOwner[land]];
    if (!(strength > 0)) continue;
    const position = between(a, b, 0.5);
    if (!input.extents.contains(position, true)) continue;
    const length = distance(a, b);
    if (length < span * 0.013) continue;

    candidates.push({ a, b, position, water, strength, rank: length * (0.7 + 0.3 * strength) });
  }

  candidates.sort((a, b) => b.rank - a.rank);
  const selected: TerrainTextureMark[] = [];
  for (const { a, b, position, water, strength } of candidates) {
    if (selected.some((other) => distance(other.position, position) < span * 0.062)) {
      continue;
    }
    const interior = input.graph.faces[water].site;
    const point = (along: number, offset: number) =>
      between(between(a, b, along), interior, offset);
    const near = [point(0.04, 0.36), point(0.49, 0.43), point(0.96, 0.36)];
    const offshore = offshoreStroke(input, shoreEdges, water, a, b, span);
    selected.push({
      kind: 'water',
      position,
      strength,
      strokes: offshore ? [offshore, near] : [near],
    });
    if (selected.length >= MAX_SHORE_MARKS) break;
  }
  return selected;
}

export function placeFarmTextures(
  input: TerrainTextureInput,
  regions: readonly { strength: number; seed: number }[],
): TerrainTextureMark[] {
  if (!regions.some(({ strength }) => strength > 0)) return [];
  const spacing = Math.min(input.extents.width, input.extents.height) * 0.071;
  const heightLimit = Math.max(0.12, input.height.max() * 0.53);
  const slopeLimit = 0.16;
  const best = new Map<string, { mark: TerrainTextureMark; cost: number }>();

  for (const face of input.graph.faces) {
    const owner = input.regionOwner[face.id];
    const region = regions[owner];
    if (!input.land[face.id] || !region || region.strength <= 0) continue;
    if (!input.extents.contains(face.centroid)) continue;
    const elevation = input.height.get(face.id);
    const slope = input.slope.angle[face.id];
    if (elevation > heightLimit || slope > slopeLimit) continue;
    if (
      face.neighbors.some(
        (neighbor) =>
          neighbor < 0 || !input.land[neighbor] || input.regionOwner[neighbor] !== owner,
      )
    ) {
      continue;
    }
    const x = (face.centroid.x - input.extents.minx) / spacing;
    const y = (face.centroid.y - input.extents.miny) / spacing;
    const column = Math.floor(x);
    const row = Math.floor(y);
    const cell = `${column},${row}`;
    const cluster =
      (Math.imul(Math.floor(column / 3), 73471) ^
        Math.imul(Math.floor(row / 3), 35671) ^
        (region.seed >>> 11)) &
      255;
    const variation = (Math.imul(column, 11939) ^ Math.imul(row, 31319) ^ region.seed) & 255;
    if (cluster / 255 > 0.62 + 0.33 * region.strength || variation > 207) continue;
    const cost =
      Math.hypot(x - column - 0.5, y - row - 0.5) +
      0.28 * (elevation / heightLimit) +
      0.28 * (slope / slopeLimit);
    const existing = best.get(cell);
    if (existing && existing.cost <= cost) continue;

    const gradient = input.slope.gradient[face.id];
    const crossSlope = Math.atan2(gradient.x, -gradient.y) * (180 / Math.PI);
    const angle = slope > 0.03 ? (((crossSlope + 270) % 180) - 90) * 0.58 : variation / 6 - 21;
    best.set(cell, {
      cost,
      mark: { kind: 'farm', position: face.centroid, strength: region.strength, angle },
    });
  }

  return [...best.values()]
    .sort((a, b) => a.cost - b.cost)
    .slice(0, MAX_FIELD_MARKS)
    .map(({ mark }) => mark);
}
