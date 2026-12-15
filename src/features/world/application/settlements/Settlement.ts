import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

export interface City {
  id: number;
  name: string;
  fullTitle?: string;
  territoryName: string;
  faceId: number;
  position: WorldPoint;
  /** Source note page when the settlement came from a semantic projection. */
  pageId?: string;
  /** Notebook that owns the settlement's semantic region. */
  regionId?: string;
  regionName?: string;
  incomingReferences?: number;
  characters?: number;
  tags?: readonly string[];
  updated?: string;
  /** Relative note importance in 0..1. */
  weight: number;
}

export interface Town {
  id: number;
  name: string;
  fullTitle?: string;
  faceId: number;
  position: WorldPoint;
  /** Source note page when the settlement came from a semantic projection. */
  pageId?: string;
  /** Notebook that owns the settlement's semantic region. */
  regionId?: string;
  regionName?: string;
  incomingReferences?: number;
  characters?: number;
  tags?: readonly string[];
  updated?: string;
  /** Relative note importance in 0..1. */
  weight: number;
}

export interface SettlementPlan {
  cities: City[];
  towns: Town[];
  cityFaces: number[];
  townFaces: number[];
}

export interface SettlementNames {
  /** One settlement name per city and town. */
  settlementNames: string[];
  /** Lowercase territory names, one per city. */
  territoryNames: string[];
}
