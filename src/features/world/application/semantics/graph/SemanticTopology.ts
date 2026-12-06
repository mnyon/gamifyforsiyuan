export interface SemanticContinentOverride {
  id: string;
  name?: string;
  regionIds: string[];
}

export interface SemanticTopologyConfig {
  version: 1;
  continents: SemanticContinentOverride[];
}

export interface SemanticTopologyStore {
  read(): Promise<SemanticTopologyConfig | undefined>;
  write(config: SemanticTopologyConfig): Promise<void>;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validId(value: string): boolean {
  return value.length > 0 && value.length <= 64 && !/[\s/\\]/.test(value);
}

/** Validate an optional manual grouping of notebooks into continents. */
export function parseSemanticTopology(value: unknown): SemanticTopologyConfig | undefined {
  if (!record(value) || value.version !== 1 || !Array.isArray(value.continents)) return undefined;
  const continents: SemanticContinentOverride[] = [];
  const seenIds = new Set<string>();
  const seenRegions = new Set<string>();

  for (const candidate of value.continents) {
    if (!record(candidate) || typeof candidate.id !== 'string' || !validId(candidate.id)) {
      return undefined;
    }
    if (seenIds.has(candidate.id)) return undefined;
    seenIds.add(candidate.id);
    if (!Array.isArray(candidate.regionIds) || candidate.regionIds.length === 0) {
      return undefined;
    }
    const regionIds: string[] = [];
    for (const regionId of candidate.regionIds) {
      if (typeof regionId !== 'string' || !validId(regionId) || seenRegions.has(regionId)) {
        return undefined;
      }
      seenRegions.add(regionId);
      regionIds.push(regionId);
    }
    if (candidate.name !== undefined && typeof candidate.name !== 'string') return undefined;
    continents.push({
      id: candidate.id,
      ...(candidate.name ? { name: candidate.name } : {}),
      regionIds,
    });
  }

  return { version: 1, continents };
}
