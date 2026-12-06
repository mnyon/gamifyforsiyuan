export interface SemanticRegionTerrainConstraint {
  regionId: string;
  x: number;
  y: number;
  radius: number;
  landBias: number;
  elevationBias: number;
}

export interface SemanticSettlementTerrainConstraint {
  pageId: string;
  regionId: string;
  tier: 'city' | 'town';
  x: number;
  y: number;
  radius: number;
  landBias: number;
  elevationBias: number;
}

export interface SemanticTerrainConstraints {
  version: 1;
  regions: SemanticRegionTerrainConstraint[];
  settlements: SemanticSettlementTerrainConstraint[];
}
