import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

export type LandformKind = 'range' | 'river';

/** A named-by-config physical feature extracted from the generated terrain. */
export interface Landform {
  id: number;
  kind: LandformKind;
  points: WorldPoint[];
  regionId?: string;
  regionName?: string;
  anchorPageIdA?: string;
  anchorPageIdB?: string;
  anchorAName?: string;
  anchorBName?: string;
  dominantTag?: string;
  importance: number;
}
