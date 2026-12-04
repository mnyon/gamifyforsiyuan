import type { WorldMap } from '../map/WorldMap.js';
import type { RandomSource } from '../shared/GenerationPorts.js';

/** Outbound port: fills a freshly initialized height field. */
export interface ElevationFieldRepository {
  generate(map: WorldMap, random: RandomSource): void;
}
