import type { ElevationField } from '../../domain/ElevationField.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

/** 1 = land, 0 = water. */
export type LandCover = Uint8Array;

export interface FlowField {
  /** Receiving face, or -1 for a sink/boundary. */
  flowTo: Int32Array;
  /** Accumulated drainage area normalised to 0..1. */
  flux: ElevationField;
}

export interface SlopeField {
  /** Steepest-descent gradient per face (height units / map unit). */
  gradient: WorldPoint[];
  /** Slope angle in radians, in [0, π/2). */
  angle: Float64Array;
}
