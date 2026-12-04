import { ElevationField } from '../../domain/ElevationField.js';
import type { WorldMap, ChartSpec } from './WorldMap.js';
import { WorldMap as Model } from './WorldMap.js';
import type { MapRepository } from './WorldGraphRepository.js';
import type { RandomSource } from '../shared/GenerationPorts.js';

export class InitializeWorldMapUseCase {
  constructor(private readonly maps: MapRepository) {}

  execute(spec: ChartSpec, random: RandomSource): WorldMap {
    const map = new Model(spec);
    map.graph = this.maps.build(spec, random);
    if (map.graph.faces.length === 0) {
      throw new Error('Voronoi graph has no interior faces; increase resolution or extents');
    }
    map.height = new ElevationField(map.graph);
    return map;
  }
}
