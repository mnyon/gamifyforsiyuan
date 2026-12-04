import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { SlopePatch } from '../features/LandmarkSet.js';
import type { MapLabel } from '../labels/MapLabel.js';

export interface MapDrawingOptions {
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

export interface MapDrawing {
  width: number;
  height: number;
  drawScale: number;
  contour: WorldPoint[][];
  river: WorldPoint[][];
  slope: SlopePatch[];
  city: { x: number; y: number; r: number }[];
  town: { x: number; y: number; r: number }[];
  territory: WorldPoint[][];
  label: MapLabel[];
}

export type MapRenderFormat = 'svg' | 'png' | 'json';

export interface MapOutputTarget {
  path: string;
  format: MapRenderFormat;
}
