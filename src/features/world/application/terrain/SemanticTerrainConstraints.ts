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

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function unit(value: unknown): value is number {
  return finite(value) && value >= 0 && value <= 1;
}

/** Validate snapshot/cache terrain constraints before generation. */
export function parseSemanticTerrainConstraints(
  value: unknown,
): SemanticTerrainConstraints | undefined {
  if (!record(value) || value.version !== 1) return undefined;
  if (!Array.isArray(value.regions) || !Array.isArray(value.settlements)) return undefined;
  const regions: SemanticRegionTerrainConstraint[] = [];
  for (const item of value.regions) {
    if (
      !record(item) ||
      typeof item.regionId !== 'string' ||
      !unit(item.x) ||
      !unit(item.y) ||
      !unit(item.radius) ||
      !unit(item.landBias) ||
      !finite(item.elevationBias) ||
      item.elevationBias < -1 ||
      item.elevationBias > 1
    ) {
      return undefined;
    }
    regions.push({
      regionId: item.regionId,
      x: item.x,
      y: item.y,
      radius: item.radius,
      landBias: item.landBias,
      elevationBias: item.elevationBias,
    });
  }
  const settlements: SemanticSettlementTerrainConstraint[] = [];
  for (const item of value.settlements) {
    if (
      !record(item) ||
      typeof item.pageId !== 'string' ||
      typeof item.regionId !== 'string' ||
      (item.tier !== 'city' && item.tier !== 'town') ||
      !unit(item.x) ||
      !unit(item.y) ||
      !unit(item.radius) ||
      !unit(item.landBias) ||
      !finite(item.elevationBias) ||
      item.elevationBias < -1 ||
      item.elevationBias > 1
    ) {
      return undefined;
    }
    settlements.push({
      pageId: item.pageId,
      regionId: item.regionId,
      tier: item.tier,
      x: item.x,
      y: item.y,
      radius: item.radius,
      landBias: item.landBias,
      elevationBias: item.elevationBias,
    });
  }
  return { version: 1, regions, settlements };
}
