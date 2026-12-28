import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { SlopePatch } from '../features/LandmarkSet.js';
import type { MapLabel } from '../labels/MapLabel.js';
import type { SiteKind } from '../sites/MapSite.js';
import type { TerrainTextureGeometry } from '../texture/TerrainTexture.js';

export interface MapDrawingOptions {
  title?: string;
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
}

export type MapFeatureKind = 'range' | 'river';

export interface MapFeature {
  kind: MapFeatureKind;
  points: WorldPoint[];
  importance: number;
  regionId?: string;
  regionName?: string;
  label?: string;
  dominantTag?: string;
}

export interface MapOcean {
  /** Closed outlines of the ocean, including holes for islands. */
  outlines: WorldPoint[][];
  /** Only edges shared with land, with no line along the map boundary. */
  shores: WorldPoint[][];
}

export interface MapDrawing {
  title: string;
  width: number;
  height: number;
  drawScale: number;
  contour: WorldPoint[][];
  ocean?: MapOcean;
  river: WorldPoint[][];
  slope: SlopePatch[];
  city: {
    x: number;
    y: number;
    r: number;
    name: string;
    pageId?: string;
    detail: string;
  }[];
  town: {
    x: number;
    y: number;
    r: number;
    name: string;
    pageId?: string;
    detail: string;
    regional?: boolean;
  }[];
  road: {
    points: WorldPoint[];
    weight: number;
    direct: boolean;
    hierarchy: boolean;
    regional?: boolean;
  }[];
  region: WorldPoint[][];
  territory: WorldPoint[][];
  site: {
    x: number;
    y: number;
    kind: SiteKind;
    tag: string;
    pageId?: string;
    regional?: boolean;
  }[];
  texture: (TerrainTextureGeometry & { x: number; y: number; strength: number })[];
  feature: MapFeature[];
  label: MapLabel[];
  directories?: {
    id: string;
    title: string;
    count: number;
    x: number;
    y: number;
    shared: boolean;
  }[];
  directoryNotes?: { directoryId: string; pageId: string; title: string; x: number; y: number }[];
}

export type MapRenderFormat = 'svg' | 'png' | 'json';

export interface MapOutputTarget {
  path: string;
  format: MapRenderFormat;
}
