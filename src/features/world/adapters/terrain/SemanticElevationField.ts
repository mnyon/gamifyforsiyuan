import type { WorldMap } from '../../application/map/WorldMap.js';
import type { ElevationFieldRepository } from '../../application/terrain/ElevationFieldRepository.js';
import type { SemanticTerrainConstraints } from '../../application/terrain/SemanticTerrainConstraints.js';
import type { RandomSource } from '../../application/shared/GenerationPorts.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

function worldPoint(map: WorldMap, x: number, y: number): WorldPoint {
  return {
    x: map.extents.minx + x * map.extents.width,
    y: map.extents.miny + y * map.extents.height,
  };
}

function applyConstraints(map: WorldMap, constraints: SemanticTerrainConstraints): void {
  const height = map.requireHeight();
  const graph = map.requireGraph();
  const scale = Math.min(map.extents.width, map.extents.height);
  const regions = constraints.regions.map((region) => ({
    ...region,
    point: worldPoint(map, region.x, region.y),
    worldRadius: region.radius * scale,
  }));
  for (const face of graph.faces) {
    let elevationBias = 0;
    let landBias = 0;
    for (const region of regions) {
      if (region.worldRadius <= 0) continue;
      const d = Math.hypot(face.centroid.x - region.point.x, face.centroid.y - region.point.y);
      if (d >= region.worldRadius) continue;
      const weight = (1 - d / region.worldRadius) ** 2;
      elevationBias += region.elevationBias * weight;
      landBias += region.landBias * weight;
    }
    height.values[face.id] += elevationBias * 0.55 + landBias * 0.12;
  }
  height.normalize();
  height.relax(1);

  const landLevel = height.quantile(0.58);
  for (const settlement of constraints.settlements) {
    const point = worldPoint(map, settlement.x, settlement.y);
    const radius = settlement.radius * scale;
    let anchorFace = -1;
    let nearest = Infinity;
    for (const face of graph.faces) {
      const distance = Math.hypot(face.centroid.x - point.x, face.centroid.y - point.y);
      if (distance < nearest) {
        nearest = distance;
        anchorFace = face.id;
      }
    }
    if (anchorFace < 0) continue;
    const target = clamp(
      Math.max(height.values[anchorFace], landLevel + 0.08 + settlement.elevationBias * 0.3),
      0,
      0.98,
    );
    for (const face of graph.faces) {
      if (radius <= 0) break;
      const d = Math.hypot(face.centroid.x - point.x, face.centroid.y - point.y);
      if (d >= radius) continue;
      const weight = (1 - d / radius) ** 2 * settlement.landBias;
      height.values[face.id] = height.values[face.id] * (1 - weight) + target * weight;
    }
  }
}

/**
 * Wraps the base terrain recipe and applies semantic biases afterwards.
 * Without constraints the wrapped recipe is unchanged.
 */
export class SemanticElevationField implements ElevationFieldRepository {
  constructor(private readonly base: ElevationFieldRepository) {}

  generate(map: WorldMap, random: RandomSource, constraints?: SemanticTerrainConstraints): void {
    this.base.generate(map, random);
    if (constraints) applyConstraints(map, constraints);
  }
}
