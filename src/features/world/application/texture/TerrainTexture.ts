import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

export type TerrainTextureKind = 'mountain' | 'forest' | 'water' | 'farm';

export interface TerrainTexture {
  id: number;
  kind: TerrainTextureKind;
  position: WorldPoint;
  /** Relative regional strength in 0..1. */
  strength: number;
}
