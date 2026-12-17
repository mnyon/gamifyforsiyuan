import type { ElevationField } from '../../domain/ElevationField.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { LandCover } from '../hydrology/Watershed.js';
import type { SemanticRoute } from '../semantics/WorldSemantics.js';
import type { City, Town } from '../settlements/Settlement.js';
import type { Road } from './Road.js';

export interface RoadInput {
  graph: WorldGraph;
  height: ElevationField;
  flux: ElevationField;
  land: LandCover;
  cities: readonly City[];
  towns: readonly Town[];
  routes: readonly SemanticRoute[];
  landOnly?: boolean;
}

/** Outbound port for turning semantic page links into terrain-aware roads. */
export interface RoadPlanner {
  plan(input: RoadInput): Road[];
}
