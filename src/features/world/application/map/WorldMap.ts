import type { Extent2d } from '../../domain/Extent2d.js';
import type { ElevationField } from '../../domain/ElevationField.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { WorldGraph, WorldFace } from '../../domain/WorldGraph.js';
import type { SlopePatch } from '../features/LandmarkSet.js';
import type { LandCover, SlopeField } from '../hydrology/Watershed.js';
import type { MapLabel } from '../labels/MapLabel.js';
import type { Road } from '../roads/Road.js';
import type { MapSite } from '../sites/MapSite.js';
import type { City, Town } from '../settlements/Settlement.js';
import type { TerrainTexture } from '../texture/TerrainTexture.js';
import type { Dominion } from '../territories/Dominion.js';
import type { Landform } from '../landforms/Landform.js';

export interface ChartSpec {
  extents: Extent2d;
  /** Poisson sample spacing in map units. */
  resolution: number;
  imageWidth: number;
  imageHeight: number;
}

/**
 * Aggregate root for one generated world.
 *
 * Stages are intentionally explicit fields rather than one opaque blob so
 * adapters and tests can inspect/replace a single layer. Use the `require*`
 * accessors inside use cases to fail with a clear ordering error instead of
 * silently reading `undefined`.
 */
export class WorldMap {
  graph!: WorldGraph;
  height!: ElevationField;

  filled: ElevationField | null = null;
  flux: ElevationField | null = null;
  flowTo: Int32Array | null = null;
  slope: SlopeField | null = null;
  land: LandCover | null = null;

  cities: City[] = [];
  towns: Town[] = [];
  territory: Dominion | null = null;
  labels: MapLabel[] = [];
  contours: WorldPoint[][] = [];
  rivers: WorldPoint[][] = [];
  slopePolygons: SlopePatch[] = [];
  roads: Road[] = [];
  sites: MapSite[] = [];
  terrainTextures: TerrainTexture[] = [];
  landforms: Landform[] = [];

  readonly sampleExtents: Extent2d;

  constructor(readonly spec: ChartSpec) {
    if (!(spec.resolution > 0)) {
      throw new Error('Resolution must be positive');
    }
    if (!(spec.imageWidth > 0) || !(spec.imageHeight > 0)) {
      throw new Error('Image size must be positive');
    }
    this.sampleExtents = spec.extents.expand(spec.resolution * 3.5);
  }

  get extents(): Extent2d {
    return this.spec.extents;
  }

  get resolution(): number {
    return this.spec.resolution;
  }

  get imgWidth(): number {
    return this.spec.imageWidth;
  }

  get imgHeight(): number {
    return this.spec.imageHeight;
  }

  get faceCount(): number {
    return this.graph?.faces.length ?? 0;
  }

  face(id: number): WorldFace {
    return this.requireGraph().faces[id];
  }

  requireGraph(): WorldGraph {
    if (!this.graph) throw new Error('Map graph is not initialized');
    return this.graph;
  }

  requireHeight(): ElevationField {
    if (!this.height) throw new Error('Map height field is not initialized');
    return this.height;
  }

  requireHydrology(): {
    filled: ElevationField;
    flux: ElevationField;
    flowTo: Int32Array;
    slope: SlopeField;
    land: LandCover;
  } {
    if (!this.filled || !this.flux || !this.flowTo || !this.slope || !this.land) {
      throw new Error('Hydrology must be computed before this stage');
    }
    return {
      filled: this.filled,
      flux: this.flux,
      flowTo: this.flowTo,
      slope: this.slope,
      land: this.land,
    };
  }

  requireTerritory(): Dominion {
    if (!this.territory) {
      throw new Error('Territories must be computed before this stage');
    }
    return this.territory;
  }
}
