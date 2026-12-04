import type { ElevationField } from '../../domain/ElevationField.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { LandCover } from '../hydrology/Watershed.js';
import type { LandmarkSet } from './LandmarkSet.js';

export interface LandmarkInput {
  graph: WorldGraph;
  height: ElevationField;
  flux: ElevationField;
  flowTo: Int32Array;
  land: LandCover;
  slopeAngle: Float64Array;
}

/** Outbound port for coastline/river/slope polylines. */
export interface LandmarkExtractor {
  extract(input: LandmarkInput): LandmarkSet;
}
