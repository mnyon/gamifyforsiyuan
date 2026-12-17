import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

export type TerrainTextureKind = 'mountain' | 'forest' | 'water' | 'farm';

export type TerrainTextureGeometry =
  | { kind: 'forest' | 'mountain' }
  | { kind: 'farm'; angle: number }
  | { kind: 'water'; strokes: WorldPoint[][] };

export type TerrainTextureMark = TerrainTextureGeometry & {
  position: WorldPoint;
  /** Relative regional strength in 0..1. */
  strength: number;
};

export type TerrainTexture = TerrainTextureMark & { id: number };
