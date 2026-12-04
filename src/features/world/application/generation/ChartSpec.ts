import type { WorldMap } from '../map/WorldMap.js';
import type { MapDrawing } from '../rendering/MapDrawing.js';
import type { Timings } from '../shared/GenerationTelemetry.js';

/** Command object for the end-to-end pipeline. */
export interface GenerateWorldMapCommand {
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
  cities?: boolean;
  towns?: boolean;
  labels?: boolean;
  areaLabels?: boolean;
}

export interface GenerateWorldMapResult {
  map: WorldMap;
  draw: MapDrawing;
  timings: Timings;
}
