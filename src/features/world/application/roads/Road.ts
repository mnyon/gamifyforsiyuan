import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

export interface Road {
  id: number;
  points: WorldPoint[];
  /** Normalised route importance in 0..1. */
  weight: number;
  /** True when at least one reference points at the target page document. */
  direct: boolean;
  /** True for a parent/child note relationship rather than a citation. */
  hierarchy: boolean;
  /** Stable settlement endpoints for comparing the same road across editions. */
  pageIds?: readonly [string, string];
}
