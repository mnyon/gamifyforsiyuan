/** Note-derived meaning that the world generator can consume. */

import type { TagCategory } from './TagCategory.js';
import type { SiteKind } from '../sites/MapSite.js';
import type { TerrainTextureKind } from '../texture/TerrainTexture.js';

export type SettlementTier = 'city' | 'town';

export interface SemanticRegion {
  id: string;
  name: string;
  pageCount: number;
  characters: number;
  /** Raw tag-category counts, normalised later when biomes are introduced. */
  traits: Readonly<Record<TagCategory, number>>;
  dominantTags: string[];
  texture?: { kind: TerrainTextureKind; strength: number };
}

export interface SemanticSettlement {
  pageId: string;
  title: string;
  /** Original display title when the short name used in narrative is abbreviated. */
  fullTitle?: string;
  regionId: string;
  tier: SettlementTier;
  /** Relative importance in 0..1, derived from links, size and activity. */
  weight: number;
  incomingReferences: number;
  characters: number;
  parentPageId: string | null;
  childCount: number;
  depth: number;
  created?: string;
  updated?: string;
  tags: string[];
  /** 0 = newest, 1 = oldest in the collected atlas. */
  age: number;
  /** 0 = least recently updated, 1 = most recently updated. */
  activity: number;
  assetCount: number;
}

export interface SemanticRoute {
  sourcePageId: string;
  targetPageId: string;
  weight: number;
  directCount: number;
  kind: 'reference' | 'hierarchy';
}

export interface SemanticLandmark {
  pageId: string;
  tag: string;
  kind?: SiteKind;
}

export interface SemanticResource {
  pageId: string;
  path: string;
  count: number;
}

export interface WorldSemantics {
  /** Bumped when the meaning of fields changes. */
  version: 1;
  regions: SemanticRegion[];
  settlements: SemanticSettlement[];
  routes: SemanticRoute[];
  landmarks: SemanticLandmark[];
  resources: SemanticResource[];
}
