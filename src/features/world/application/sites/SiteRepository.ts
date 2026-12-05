import type { Extent2d } from '../../domain/Extent2d.js';
import type { SemanticLandmark, SemanticResource } from '../semantics/WorldSemantics.js';
import type { City, Town } from '../settlements/Settlement.js';
import type { MapSite } from './MapSite.js';

export interface SiteInput {
  extents: Extent2d;
  cities: readonly City[];
  towns: readonly Town[];
  landmarks: readonly SemanticLandmark[];
  resources: readonly SemanticResource[];
}

/** Outbound port for turning page tags into positioned map landmarks. */
export interface SitePlanner {
  plan(input: SiteInput): MapSite[];
}
