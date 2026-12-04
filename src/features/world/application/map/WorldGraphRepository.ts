import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { RandomSource } from '../shared/GenerationPorts.js';
import type { ChartSpec } from './WorldMap.js';

/**
 * Outbound port for world geometry. The default adapter samples sites with
 * Poisson disks and builds a Voronoi dual, but any planar graph producer
 * (hex grid, imported heightmap mesh, test double) can implement this.
 */
export interface MapRepository {
  build(spec: ChartSpec, random: RandomSource): WorldGraph;
}
