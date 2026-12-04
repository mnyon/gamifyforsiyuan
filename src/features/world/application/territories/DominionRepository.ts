import type { ElevationField } from '../../domain/ElevationField.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { LandCover } from '../hydrology/Watershed.js';
import type { City } from '../settlements/Settlement.js';
import type { Dominion } from './Dominion.js';

export interface DominionInput {
  graph: WorldGraph;
  height: ElevationField;
  flux: ElevationField;
  land: LandCover;
  cities: readonly City[];
}

/** Outbound port for territory growth and border extraction. */
export interface DominionPlanner {
  compute(input: DominionInput): Dominion;
}
