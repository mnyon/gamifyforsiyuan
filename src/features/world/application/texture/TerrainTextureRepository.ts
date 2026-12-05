import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { LandCover } from '../hydrology/Watershed.js';
import type { SemanticRegion } from '../semantics/WorldSemantics.js';
import type { TerrainTexture } from './TerrainTexture.js';

export interface TerrainTextureInput {
  graph: WorldGraph;
  land: LandCover;
  regionOwner: Int32Array;
  regionIds: readonly string[];
  regions: readonly SemanticRegion[];
}

/** Outbound port for turning regional tag traits into monochrome texture marks. */
export interface TerrainTexturePlanner {
  place(input: TerrainTextureInput): TerrainTexture[];
}
