import type { ElevationField } from '../../domain/ElevationField.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { LandCover } from '../hydrology/Watershed.js';
import type { City, Town } from '../settlements/Settlement.js';
import type { WorldSemantics } from '../semantics/WorldSemantics.js';
import type { Landform } from './Landform.js';

export interface LandformInput {
  graph: WorldGraph;
  height: ElevationField;
  land: LandCover;
  rivers: readonly WorldPoint[][];
  cities: readonly City[];
  towns: readonly Town[];
  regionOwner?: Int32Array;
  regionIds?: readonly string[];
  semantics?: WorldSemantics;
}

export interface LandformPlanner {
  plan(input: LandformInput): Landform[];
}
