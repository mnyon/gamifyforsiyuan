import type { WorldMap } from '../map/WorldMap.js';
import type { RandomSource } from '../shared/GenerationPorts.js';
import type { ElevationFieldRepository } from './ElevationFieldRepository.js';
import type { SemanticTerrainConstraints } from './SemanticTerrainConstraints.js';

export class GenerateElevationFieldUseCase {
  constructor(private readonly terrain: ElevationFieldRepository) {}

  execute(map: WorldMap, random: RandomSource, constraints?: SemanticTerrainConstraints): void {
    this.terrain.generate(map, random, constraints);
  }
}
