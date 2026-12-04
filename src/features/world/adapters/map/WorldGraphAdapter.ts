import { samplePoissonDisk } from '../../domain/PoissonSampler.js';
import { buildVoronoiGraph } from '../../domain/WorldGraph.js';
import type { RandomSource } from '../../application/shared/GenerationPorts.js';
import type { MapRepository } from '../../application/map/WorldGraphRepository.js';
import type { ChartSpec } from '../../application/map/WorldMap.js';

/**
 * Core-geometry adapter: Poisson samples the padded extents, then builds the
 * face graph with Delaunator + a hand-built half-edge table.
 */
export class WorldGraphAdapter implements MapRepository {
  build(spec: ChartSpec, random: RandomSource) {
    const sampleExtents = spec.extents.expand(spec.resolution * 3.5);
    const points = samplePoissonDisk(sampleExtents, spec.resolution, random);
    return buildVoronoiGraph(points, sampleExtents);
  }
}
