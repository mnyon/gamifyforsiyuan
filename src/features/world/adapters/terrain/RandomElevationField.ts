import type { ElevationFieldRepository } from '../../application/terrain/ElevationFieldRepository.js';
import type { WorldMap } from '../../application/map/WorldMap.js';
import type { RandomSource } from '../../application/shared/GenerationPorts.js';
import { addCone, addHill, addSlope } from './ElevationPrimitives.js';

/**
 * Default terrain recipe. It is deliberately a data recipe over the three
 * primitives so a different generator can replace it without touching the
 * `WorldMap` or the pipeline.
 */
export class RandomElevationField implements ElevationFieldRepository {
  constructor(
    private readonly hillCount: readonly [number, number] = [100, 250],
    private readonly coneChance = 0.8,
    private readonly slopeChance = 0.9,
  ) {}

  generate(map: WorldMap, random: RandomSource): void {
    const height = map.requireHeight();
    const graph = map.requireGraph();
    const extents = map.extents.expand(5);

    const hills = random.intInclusive(this.hillCount[0], this.hillCount[1]);
    for (let i = 0; i < hills; i++) {
      addHill(
        height,
        graph,
        random.double(extents.minx, extents.maxx),
        random.double(extents.miny, extents.maxy),
        random.double(1, 8),
        random.double(0.5, 1.5),
      );
    }

    if (random.next() < this.coneChance) {
      addCone(
        height,
        graph,
        random.double(extents.minx, extents.maxx),
        random.double(extents.miny, extents.maxy),
        random.double(6, 12),
        random.double(1, 3),
      );
    }

    if (random.next() < this.slopeChance) {
      addSlope(
        height,
        graph,
        random.double(extents.minx, extents.maxx),
        random.double(extents.miny, extents.maxy),
        random.double(-1, 1),
        random.double(-1, 1),
        random.double(0.5, 5),
        random.double(2, 3),
      );
    }

    if (random.next() < 0.5) {
      height.normalize();
    } else {
      height.round();
    }
    // Two relaxation passes suppress single-face spikes that otherwise turn
    // coastlines into hundreds of tiny islands.
    height.relax(2);
  }
}
