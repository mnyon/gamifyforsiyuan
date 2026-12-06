export interface SemanticContinentAnchor {
  continentId: string;
  x: number;
  y: number;
  weight: number;
  radiusHint: number;
}

export interface SemanticRegionAnchor {
  regionId: string;
  continentId: string;
  x: number;
  y: number;
  weight: number;
  radiusHint: number;
}

export interface SemanticSettlementAnchor {
  pageId: string;
  regionId: string;
  continentId: string;
  x: number;
  y: number;
  tier: 'city' | 'town';
  weight: number;
  parentPageId: string | null;
}

export interface SemanticLayout {
  version: 1;
  graphDigest: string;
  continents: SemanticContinentAnchor[];
  regions: SemanticRegionAnchor[];
  settlements: SemanticSettlementAnchor[];
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function nonNegative(value: unknown): value is number {
  return finite(value) && value >= 0;
}

/** Validate a persisted semantic layout without assuming it came from code. */
export function parseSemanticLayout(value: unknown): SemanticLayout | undefined {
  if (!record(value) || value.version !== 1 || typeof value.graphDigest !== 'string') {
    return undefined;
  }
  if (!Array.isArray(value.continents) || !Array.isArray(value.regions)) return undefined;
  if (!Array.isArray(value.settlements)) return undefined;

  const continents: SemanticContinentAnchor[] = [];
  for (const item of value.continents) {
    if (
      !record(item) ||
      typeof item.continentId !== 'string' ||
      !finite(item.x) ||
      !finite(item.y) ||
      !nonNegative(item.weight) ||
      !nonNegative(item.radiusHint)
    ) {
      return undefined;
    }
    continents.push({
      continentId: item.continentId,
      x: item.x,
      y: item.y,
      weight: item.weight,
      radiusHint: item.radiusHint,
    });
  }

  const regions: SemanticRegionAnchor[] = [];
  for (const item of value.regions) {
    if (
      !record(item) ||
      typeof item.regionId !== 'string' ||
      typeof item.continentId !== 'string' ||
      !finite(item.x) ||
      !finite(item.y) ||
      !nonNegative(item.weight) ||
      !nonNegative(item.radiusHint)
    ) {
      return undefined;
    }
    regions.push({
      regionId: item.regionId,
      continentId: item.continentId,
      x: item.x,
      y: item.y,
      weight: item.weight,
      radiusHint: item.radiusHint,
    });
  }

  const settlements: SemanticSettlementAnchor[] = [];
  for (const item of value.settlements) {
    if (
      !record(item) ||
      typeof item.pageId !== 'string' ||
      typeof item.regionId !== 'string' ||
      typeof item.continentId !== 'string' ||
      !finite(item.x) ||
      !finite(item.y) ||
      (item.tier !== 'city' && item.tier !== 'town') ||
      !nonNegative(item.weight) ||
      (item.parentPageId !== null && typeof item.parentPageId !== 'string')
    ) {
      return undefined;
    }
    settlements.push({
      pageId: item.pageId,
      regionId: item.regionId,
      continentId: item.continentId,
      x: item.x,
      y: item.y,
      tier: item.tier,
      weight: item.weight,
      parentPageId: item.parentPageId,
    });
  }

  return {
    version: 1,
    graphDigest: value.graphDigest,
    continents,
    regions,
    settlements,
  };
}
