import type { GenerateWorldMapCommand, GenerateWorldMapResult } from '../generation/ChartSpec.js';
import type { MapDrawing } from '../rendering/MapDrawing.js';
import type { SemanticRoute } from '../semantics/WorldSemantics.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

export type EvolutionChangeKind = 'added' | 'changed' | 'removed';

export interface EvolutionChange {
  kind: EvolutionChangeKind;
  name: string;
}

export interface WorldEvolutionSummary {
  settlements: EvolutionChange[];
  roads: EvolutionChange[];
  regions: EvolutionChange[];
}

export interface WorldEvolution {
  summary: WorldEvolutionSummary;
  previous: Pick<MapDrawing, 'contour' | 'region'>;
  formerRoads: WorldPoint[][];
  formerSettlements: WorldPoint[];
  featuredRoads: WorldPoint[][];
  featuredSettlements: WorldPoint[];
  regionGains: WorldPoint[][];
  regionLosses: WorldPoint[][];
}

const pair = ([a, b]: readonly [string, string]) => (a < b ? a + '|' + b : b + '|' + a);

function boundedCount(value: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= 0 && value <= max;
}

/** Overlay editions only when their terrain mesh has a common coordinate system. */
export function compatibleWorldEditions(
  before: GenerateWorldMapCommand,
  after: GenerateWorldMapCommand,
): boolean {
  const valid = (command: GenerateWorldMapCommand) => {
    const aspect = command.width / command.height;
    const erosion = command.erosionAmount ?? 0.3;
    const scale = command.drawScale ?? 1;
    return (
      Number.isSafeInteger(command.seed) &&
      Number.isFinite(command.width) &&
      command.width > 0 &&
      Number.isFinite(command.height) &&
      command.height > 0 &&
      aspect >= 0.25 &&
      aspect <= 4 &&
      Number.isFinite(command.resolution) &&
      command.resolution > 0 &&
      command.resolution <= 20 &&
      (400 * aspect) / command.resolution ** 2 <= 100000 &&
      boundedCount(command.erosionIterations ?? 3, 20) &&
      boundedCount(command.cityCount ?? 6, 120) &&
      boundedCount(command.townCount ?? 24, 120) &&
      Number.isFinite(erosion) &&
      erosion >= 0 &&
      erosion <= 1 &&
      Number.isFinite(scale) &&
      scale > 0 &&
      scale <= 8 &&
      command.semantics?.version === 1 &&
      Array.isArray(command.semantics?.regions) &&
      Array.isArray(command.semantics?.settlements) &&
      Array.isArray(command.semantics?.routes) &&
      Array.isArray(command.semantics?.landmarks) &&
      Array.isArray(command.semantics?.resources) &&
      command.layout
    );
  };
  const previousRegions = new Set(before.layout?.regions.map(({ regionId }) => regionId));
  return !!(
    valid(before) &&
    valid(after) &&
    before.seed === after.seed &&
    before.resolution === after.resolution &&
    Math.abs(before.width / before.height - after.width / after.height) < 1e-8 &&
    after.layout?.regions.some(({ regionId }) => previousRegions.has(regionId))
  );
}

function settlementIndex(draw: MapDrawing) {
  return new Map(
    [...draw.city, ...draw.town].flatMap((place) => (place.pageId ? [[place.pageId, place]] : [])),
  );
}

function roadIndex(result: GenerateWorldMapResult, command: GenerateWorldMapCommand) {
  const signatures = new Map<string, string[]>();
  for (const route of command.semantics?.routes ?? []) {
    const key = pair([route.sourcePageId, route.targetPageId]);
    const signature = signatures.get(key) ?? [];
    signature.push(routeSignature(route));
    signatures.set(key, signature);
  }
  return new Map(
    (command.roads === false ? [] : result.map.roads).flatMap(({ pageIds, points }) => {
      if (!pageIds) return [];
      const key = pair(pageIds);
      return [
        [
          key,
          {
            pageIds,
            points: points.map((point) => result.map.extents.normalized(point)),
            signature: signatures.get(key)?.sort().join(',') ?? '',
          },
        ],
      ];
    }),
  );
}

function routeSignature(route: SemanticRoute): string {
  return [route.sourcePageId, route.targetPageId, route.kind, route.weight, route.directCount].join(
    ':',
  );
}

function regionAt(result: GenerateWorldMapResult, faceId: number): string | undefined {
  const territory = result.map.territory;
  return territory?.regionIds[territory.regionOwner[faceId]];
}

/** Diff only the places and roads that each edition actually draws. */
export function compareWorldDrawings(
  before: GenerateWorldMapResult,
  after: GenerateWorldMapResult,
  beforeCommand: GenerateWorldMapCommand,
  afterCommand: GenerateWorldMapCommand,
): WorldEvolution {
  const evolution: WorldEvolution = {
    summary: { settlements: [], roads: [], regions: [] },
    previous: { contour: before.draw.contour, region: before.draw.region },
    formerRoads: [],
    formerSettlements: [],
    featuredRoads: [],
    featuredSettlements: [],
    regionGains: [],
    regionLosses: [],
  };
  const oldPlaces = settlementIndex(before.draw);
  const newPlaces = settlementIndex(after.draw);
  const oldSettlements = new Map(
    beforeCommand.semantics?.settlements.map((place) => [place.pageId, place]),
  );
  const newSettlements = new Map(
    afterCommand.semantics?.settlements.map((place) => [place.pageId, place]),
  );
  for (const [id, place] of newPlaces) {
    const previous = oldPlaces.get(id);
    if (!previous) {
      evolution.summary.settlements.push({ kind: 'added', name: place.name });
      evolution.featuredSettlements.push(place);
      continue;
    }
    const old = oldSettlements.get(id);
    const next = newSettlements.get(id);
    const moved =
      Math.hypot(
        (place.x - previous.x) * after.draw.width,
        (place.y - previous.y) * after.draw.height,
      ) > 3;
    if (moved) evolution.formerSettlements.push(previous);
    if (
      moved ||
      place.name !== previous.name ||
      old?.tier !== next?.tier ||
      old?.regionId !== next?.regionId
    ) {
      evolution.summary.settlements.push({ kind: 'changed', name: place.name });
      evolution.featuredSettlements.push(place);
    }
  }
  for (const [id, place] of oldPlaces) {
    if (newPlaces.has(id)) continue;
    evolution.summary.settlements.push({ kind: 'removed', name: place.name });
    evolution.formerSettlements.push(place);
  }

  const oldRoads = roadIndex(before, beforeCommand);
  const newRoads = roadIndex(after, afterCommand);
  const roadName = (ids: readonly string[]) =>
    ids.map((id) => newPlaces.get(id)?.name ?? oldPlaces.get(id)?.name ?? '聚落').join(' ↔ ');
  for (const [key, road] of newRoads) {
    const previous = oldRoads.get(key);
    if (previous?.signature === road.signature) continue;
    evolution.summary.roads.push({
      kind: previous ? 'changed' : 'added',
      name: roadName(road.pageIds),
    });
    evolution.featuredRoads.push(road.points);
  }
  for (const [key, road] of oldRoads) {
    evolution.formerRoads.push(road.points);
    if (newRoads.has(key)) continue;
    evolution.summary.roads.push({ kind: 'removed', name: roadName(road.pageIds) });
  }

  const affected = new Set<string>();
  const graph = after.map.requireGraph();
  for (const face of graph.faces) {
    const old = regionAt(before, face.id);
    const next = regionAt(after, face.id);
    if (old === next) continue;
    const outline = face.vertices.map((id) =>
      after.map.extents.normalized(graph.vertices[id].position),
    );
    if (old) affected.add(old);
    if (next) {
      affected.add(next);
      evolution.regionGains.push(outline);
    } else if (old) {
      evolution.regionLosses.push(outline);
    }
  }
  const oldRegions = new Map(beforeCommand.semantics?.regions.map((region) => [region.id, region]));
  const newRegions = new Map(afterCommand.semantics?.regions.map((region) => [region.id, region]));
  const oldContinents = new Map(
    beforeCommand.layout?.regions.map(({ regionId, continentId }) => [regionId, continentId]),
  );
  const newContinents = new Map(
    afterCommand.layout?.regions.map(({ regionId, continentId }) => [regionId, continentId]),
  );
  for (const [id, region] of newRegions) {
    const old = oldRegions.get(id);
    if (!old) evolution.summary.regions.push({ kind: 'added', name: region.name });
    else if (
      affected.has(id) ||
      old.name !== region.name ||
      old.texture?.kind !== region.texture?.kind ||
      oldContinents.get(id) !== newContinents.get(id)
    ) {
      evolution.summary.regions.push({ kind: 'changed', name: region.name });
    }
  }
  for (const [id, region] of oldRegions) {
    if (!newRegions.has(id)) evolution.summary.regions.push({ kind: 'removed', name: region.name });
  }
  return evolution;
}
