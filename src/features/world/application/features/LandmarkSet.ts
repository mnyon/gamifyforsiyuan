import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

export interface SlopePatch {
  points: WorldPoint[];
  value: number;
}

export interface LandmarkSet {
  contours: WorldPoint[][];
  rivers: WorldPoint[][];
  slopes: SlopePatch[];
}
