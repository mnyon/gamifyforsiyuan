import type { WorldMap } from '../map/WorldMap.js';
import type { MapDrawing } from '../rendering/MapDrawing.js';
import type { Timings } from '../shared/GenerationTelemetry.js';
import type { WorldSemantics } from '../semantics/WorldSemantics.js';
import type { SemanticLayout } from '../semantics/layout/SemanticLayout.js';
import type { SemanticTerrainConstraints } from '../terrain/SemanticTerrainConstraints.js';

/** Command object for the end-to-end pipeline. */
export interface GenerateWorldMapCommand {
  title?: string;
  seed: number;
  resolution: number;
  width: number;
  height: number;
  erosionAmount?: number;
  erosionIterations?: number;
  cityCount?: number;
  townCount?: number;
  drawScale?: number;
  slopes?: boolean;
  rivers?: boolean;
  contours?: boolean;
  borders?: boolean;
  regionBorders?: boolean;
  cities?: boolean;
  towns?: boolean;
  sites?: boolean;
  textures?: boolean;
  roads?: boolean;
  landforms?: boolean;
  labels?: boolean;
  areaLabels?: boolean;
  /** Optional note-derived meaning attached to the generated world. */
  semantics?: WorldSemantics;
  /** Optional semantic-first positions consumed by settlement placement. */
  layout?: SemanticLayout;
  /** Optional terrain biases derived from the semantic graph and layout. */
  terrainConstraints?: SemanticTerrainConstraints;
}

export interface GenerateWorldMapResult {
  map: WorldMap;
  draw: MapDrawing;
  timings: Timings;
}
