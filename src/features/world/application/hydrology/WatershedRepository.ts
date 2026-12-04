import type { ElevationField } from '../../domain/ElevationField.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { FlowField, LandCover, SlopeField } from './Watershed.js';

/**
 * Hydrology is split into narrow ports so each step can be swapped and
 * tested in isolation. The default adapters preserve the original C++
 * algorithms; alternative implementations only need to satisfy these
 * contracts.
 */
export interface LandClassifier {
  classify(height: ElevationField, threshold?: number): LandCover;
  /** Remove tiny islands/lakes and smooth the coastline. */
  clean(land: LandCover, graph: WorldGraph): LandCover;
}

export interface DepressionFiller {
  fill(height: ElevationField, land: LandCover): ElevationField;
}

export interface FlowRouter {
  route(height: ElevationField, land: LandCover): FlowField;
}

export interface SlopeEstimator {
  estimate(height: ElevationField, graph?: WorldGraph): SlopeField;
}

export interface ErosionModel {
  /** One erosion pass. Implementations must not change sea level. */
  apply(height: ElevationField, amount: number): void;
}
