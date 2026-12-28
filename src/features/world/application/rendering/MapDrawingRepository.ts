import type { WorldMap } from '../map/WorldMap.js';
import type { MapDrawing, MapDrawingOptions } from './MapDrawing.js';

/** Outbound port: map state -> normalised, presentation-ready draw data. */
export interface MapDrawingProjector {
  project(map: WorldMap, options?: MapDrawingOptions): MapDrawing;
}

export interface SvgMapRenderer {
  render(data: MapDrawing): string;
}

export interface PngMapRenderer {
  render(svg: string, width: number): Promise<Uint8Array>;
}
