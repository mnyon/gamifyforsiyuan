import type { WorldMap } from '../map/WorldMap.js';
import type { RandomSource } from '../shared/GenerationPorts.js';
import type { SemanticTerrainConstraints } from './SemanticTerrainConstraints.js';

/** Outbound port: fills a freshly initialized height field. */
export interface ElevationFieldRepository {
  generate(map: WorldMap, random: RandomSource, constraints?: SemanticTerrainConstraints): void;
}
