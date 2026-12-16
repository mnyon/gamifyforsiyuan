import type { ElevationField } from '../../domain/ElevationField.js';
import type { Extent2d } from '../../domain/Extent2d.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { LandCover, SlopeField } from '../hydrology/Watershed.js';
import type { SemanticRegion } from '../semantics/WorldSemantics.js';
import type { City } from '../settlements/Settlement.js';
import type { TerrainTexture } from './TerrainTexture.js';

export interface TerrainTextureInput {
  graph: WorldGraph;
  extents: Extent2d;
  land: LandCover;
  height: ElevationField;
  slope: SlopeField;
  regionOwner: Int32Array;
  regionIds: readonly string[];
  regions: readonly SemanticRegion[];
  settlements: readonly Pick<City, 'faceId' | 'regionId'>[];
}

/** Outbound port for turning regional tag traits into monochrome texture marks. */
export interface TerrainTexturePlanner {
  place(input: TerrainTextureInput): TerrainTexture[];
}
