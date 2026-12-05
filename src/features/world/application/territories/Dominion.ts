import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

export interface Dominion {
  /** City index per face, or -1 for unclaimed sea/unassigned land. */
  owner: Int32Array;
  /** Semantic region ids in the same order as `regionOwner` values. */
  regionIds: string[];
  /** Semantic region index per face, or -1 when no region constraint applies. */
  regionOwner: Int32Array;
  /** Movement cost from each city to every face (Infinity = unreachable). */
  movementCosts: Float64Array[];
  /** Border polylines in map coordinates. */
  borders: WorldPoint[][];
  /** Border polylines between semantic regions. */
  regionBorders: WorldPoint[][];
}
