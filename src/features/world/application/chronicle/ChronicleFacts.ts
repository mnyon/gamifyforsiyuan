import type { TerrainTextureKind } from '../texture/TerrainTexture.js';
import type { ChronicleBand, ChronicleLandformKind } from './ChronicleConfig.js';

export interface ChronicleWorldFact {
  title: string;
  seed: number;
  regionCount: number;
  cityCount: number;
  townCount: number;
  routeCount: number;
  terrains: TerrainTextureKind[];
}

export interface ChronicleRegionFact {
  id: string;
  name: string;
  pageCount: number;
  terrain: TerrainTextureKind | 'plain';
  roles: string[];
  scale: ChronicleBand;
}

export interface ChronicleSettlementFact {
  pageId: string;
  name: string;
  regionName: string;
  tier: 'city' | 'town';
  weight: ChronicleBand;
  age: ChronicleBand;
  activity: ChronicleBand;
  references: ChronicleBand;
  roles: string[];
}

export interface ChronicleRouteFact {
  sourcePageId: string;
  targetPageId: string;
  from: string;
  to: string;
  kind: 'reference' | 'hierarchy';
  weight: ChronicleBand;
}

export interface ChronicleLandmarkFact {
  pageId: string;
  settlementName: string;
  tag: string;
  role: string;
  kind: string;
}

export interface ChronicleLandformFact {
  key: string;
  kind: ChronicleLandformKind;
  regionName: string;
  from: string;
  to: string;
  importance: ChronicleBand;
}

/** Small, stable hand-off between map generation and narrative rendering. */
export interface ChronicleFacts {
  version: 1;
  world: ChronicleWorldFact;
  regions: ChronicleRegionFact[];
  settlements: ChronicleSettlementFact[];
  routes: ChronicleRouteFact[];
  landmarks: ChronicleLandmarkFact[];
  landforms: ChronicleLandformFact[];
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function string(value: unknown): value is string {
  return typeof value === 'string';
}

function band(value: unknown): value is ChronicleBand {
  return value === 'low' || value === 'mid' || value === 'high';
}

function terrain(value: unknown): value is TerrainTextureKind {
  return value === 'mountain' || value === 'forest' || value === 'water' || value === 'farm';
}

function parseArray<T>(value: unknown, parse: (item: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const parsed: T[] = [];
  for (const item of value) {
    const next = parse(item);
    if (!next) return undefined;
    parsed.push(next);
  }
  return parsed;
}

function strings(value: unknown): string[] | undefined {
  return parseArray(value, (item) => (string(item) ? item : undefined));
}

function parseWorld(value: unknown): ChronicleWorldFact | undefined {
  if (!record(value)) return undefined;
  const terrains = parseArray(value.terrains, (item) => (terrain(item) ? item : undefined));
  if (
    !string(value.title) ||
    typeof value.seed !== 'number' ||
    typeof value.regionCount !== 'number' ||
    typeof value.cityCount !== 'number' ||
    typeof value.townCount !== 'number' ||
    typeof value.routeCount !== 'number' ||
    !terrains
  ) {
    return undefined;
  }
  return {
    title: value.title,
    seed: value.seed,
    regionCount: value.regionCount,
    cityCount: value.cityCount,
    townCount: value.townCount,
    routeCount: value.routeCount,
    terrains,
  };
}

function parseRegion(value: unknown): ChronicleRegionFact | undefined {
  if (!record(value)) return undefined;
  const roles = strings(value.roles);
  if (
    !string(value.id) ||
    !string(value.name) ||
    typeof value.pageCount !== 'number' ||
    (value.terrain !== 'plain' && !terrain(value.terrain)) ||
    !roles ||
    !band(value.scale)
  ) {
    return undefined;
  }
  return {
    id: value.id,
    name: value.name,
    pageCount: value.pageCount,
    terrain: value.terrain,
    roles,
    scale: value.scale,
  };
}

function parseSettlement(value: unknown): ChronicleSettlementFact | undefined {
  if (!record(value)) return undefined;
  const roles = strings(value.roles);
  if (
    !string(value.pageId) ||
    !string(value.name) ||
    !string(value.regionName) ||
    (value.tier !== 'city' && value.tier !== 'town') ||
    !band(value.weight) ||
    !band(value.age) ||
    !band(value.activity) ||
    !band(value.references) ||
    !roles
  ) {
    return undefined;
  }
  return {
    pageId: value.pageId,
    name: value.name,
    regionName: value.regionName,
    tier: value.tier,
    weight: value.weight,
    age: value.age,
    activity: value.activity,
    references: value.references,
    roles,
  };
}

function parseRoute(value: unknown): ChronicleRouteFact | undefined {
  if (!record(value)) return undefined;
  if (
    !string(value.sourcePageId) ||
    !string(value.targetPageId) ||
    !string(value.from) ||
    !string(value.to) ||
    (value.kind !== 'reference' && value.kind !== 'hierarchy') ||
    !band(value.weight)
  ) {
    return undefined;
  }
  return {
    sourcePageId: value.sourcePageId,
    targetPageId: value.targetPageId,
    from: value.from,
    to: value.to,
    kind: value.kind,
    weight: value.weight,
  };
}

function parseLandmark(value: unknown): ChronicleLandmarkFact | undefined {
  if (!record(value)) return undefined;
  if (
    !string(value.pageId) ||
    !string(value.settlementName) ||
    !string(value.tag) ||
    !string(value.role) ||
    !string(value.kind)
  ) {
    return undefined;
  }
  return {
    pageId: value.pageId,
    settlementName: value.settlementName,
    tag: value.tag,
    role: value.role,
    kind: value.kind,
  };
}

function parseLandform(value: unknown): ChronicleLandformFact | undefined {
  if (!record(value)) return undefined;
  if (
    !string(value.key) ||
    (value.kind !== 'range' && value.kind !== 'river') ||
    !string(value.regionName) ||
    !string(value.from) ||
    !string(value.to) ||
    !band(value.importance)
  ) {
    return undefined;
  }
  return {
    key: value.key,
    kind: value.kind,
    regionName: value.regionName,
    from: value.from,
    to: value.to,
    importance: value.importance,
  };
}

/** Validate cached facts before they reach the renderer. */
export function parseChronicleFacts(value: unknown): ChronicleFacts | undefined {
  if (!record(value) || value.version !== 1) return undefined;
  const world = parseWorld(value.world);
  const regions = parseArray(value.regions, parseRegion);
  const settlements = parseArray(value.settlements, parseSettlement);
  const routes = parseArray(value.routes, parseRoute);
  const landmarks = parseArray(value.landmarks, parseLandmark);
  const landforms = parseArray(value.landforms, parseLandform);
  if (!world || !regions || !settlements || !routes || !landmarks || !landforms) {
    return undefined;
  }
  return { version: 1, world, regions, settlements, routes, landmarks, landforms };
}
