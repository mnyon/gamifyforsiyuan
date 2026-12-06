import type { TagCategory } from '../TagCategory.js';

export type ContinentSource = 'auto' | 'manual';

export interface SemanticContinent {
  id: string;
  name: string;
  regionIds: string[];
  weight: number;
  source: ContinentSource;
}

export interface SemanticRegionNode {
  id: string;
  name: string;
  continentId: string;
  pageCount: number;
  characters: number;
  traits: Readonly<Record<TagCategory, number>>;
  dominantTags: string[];
  weight: number;
}

export interface SemanticSettlementNode {
  pageId: string;
  title: string;
  regionId: string;
  continentId: string;
  tier: 'city' | 'town';
  weight: number;
  incomingReferences: number;
  characters: number;
  parentPageId: string | null;
  childCount: number;
  depth: number;
  tags: string[];
  activity: number;
}

export interface SemanticRegionEdge {
  sourceRegionId: string;
  targetRegionId: string;
  referenceCount: number;
  traitSimilarity: number;
  weight: number;
}

export interface SemanticSettlementEdge {
  sourcePageId: string;
  targetPageId: string;
  kind: 'reference' | 'hierarchy';
  weight: number;
  directCount: number;
}

export interface SemanticWorldGraph {
  version: 1;
  digest: string;
  continents: SemanticContinent[];
  regions: SemanticRegionNode[];
  settlements: SemanticSettlementNode[];
  regionEdges: SemanticRegionEdge[];
  settlementEdges: SemanticSettlementEdge[];
}
