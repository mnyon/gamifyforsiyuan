import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

export interface City {
  id: number;
  name: string;
  territoryName: string;
  faceId: number;
  position: WorldPoint;
}

export interface Town {
  id: number;
  name: string;
  faceId: number;
  position: WorldPoint;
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
