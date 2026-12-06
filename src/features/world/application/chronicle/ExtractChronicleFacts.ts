import type { WorldMap } from '../map/WorldMap.js';
import type {
  SemanticRegion,
  SemanticSettlement,
  WorldSemantics,
} from '../semantics/WorldSemantics.js';
import { terrainThemeFor } from '../semantics/SemanticRules.js';
import { classifyTag, siteKindForTag } from '../semantics/SemanticRules.js';
import type { TerrainTextureKind } from '../texture/TerrainTexture.js';
import type { ChronicleBand, ChronicleLandformKind } from './ChronicleConfig.js';
import type {
  ChronicleFacts,
  ChronicleLandformFact,
  ChronicleLandmarkFact,
  ChronicleRegionFact,
  ChronicleRouteFact,
  ChronicleSettlementFact,
} from './ChronicleFacts.js';

export interface ChronicleFactOptions {
  seed: number;
  title?: string;
}

const TERRAIN_ORDER: readonly TerrainTextureKind[] = ['mountain', 'forest', 'water', 'farm'];
const MAX_REGIONS = 8;
const MAX_SETTLEMENTS = 40;
const MAX_ROUTES = 24;
const MAX_LANDMARKS = 40;
const MAX_LANDFORMS = 8;

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function band(value: number, lowMax: number, highMin: number): ChronicleBand {
  return value <= lowMax ? 'low' : value >= highMin ? 'high' : 'mid';
}

function referenceBand(value: number): ChronicleBand {
  return value <= 0 ? 'low' : value <= 2 ? 'mid' : 'high';
}

function hash(value: string): string {
  let result = 0x811c9dc5;
  for (let index = 0; index < value.length; index++) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 0x01000193);
  }
  return (result >>> 0).toString(16).padStart(8, '0');
}

function rolesForTags(tags: readonly string[] | undefined): string[] {
  const roles = new Set<string>();
  for (const tag of tags ?? []) {
    const site = siteKindForTag(tag);
    const category = classifyTag(tag);
    if (site !== 'mark') roles.add(site);
    if (category !== 'other') roles.add(category);
  }
  return [...roles].sort(compareIds);
}

function regionTerrain(region: SemanticRegion): TerrainTextureKind | 'plain' {
  return region.texture?.kind ?? terrainThemeFor(region.traits, region.pageCount)?.kind ?? 'plain';
}

function regionRoles(region: SemanticRegion): string[] {
  return (Object.entries(region.traits) as [string, number][])
    .filter(([role, count]) => role !== 'other' && count > 0)
    .map(([role]) => role)
    .sort(compareIds);
}

function settlementFacts(
  map: WorldMap,
  semantics: WorldSemantics | undefined,
): ChronicleSettlementFact[] {
  const semanticById = new Map(
    (semantics?.settlements ?? []).map((settlement) => [settlement.pageId, settlement]),
  );
  const regionNames = new Map((semantics?.regions ?? []).map((region) => [region.id, region.name]));
  const all = [
    ...map.cities.map((item) => ({ item, tier: 'city' as const })),
    ...map.towns.map((item) => ({ item, tier: 'town' as const })),
  ].sort((a, b) => {
    const semanticDelta = Number(Boolean(b.item.pageId)) - Number(Boolean(a.item.pageId));
    if (semanticDelta !== 0) return semanticDelta;
    const delta = (b.item.weight ?? 0) - (a.item.weight ?? 0);
    return delta !== 0 ? delta : compareIds(a.item.pageId ?? '', b.item.pageId ?? '');
  });

  return all.slice(0, MAX_SETTLEMENTS).map(({ item, tier }) => {
    const semantic = item.pageId ? semanticById.get(item.pageId) : undefined;
    return {
      pageId: item.pageId ?? '',
      name: item.name,
      regionName:
        item.regionName ??
        (semantic?.regionId ? regionNames.get(semantic.regionId) : undefined) ??
        '地图边缘',
      tier,
      weight: band(semantic?.weight ?? item.weight ?? 0.5, 0.34, 0.66),
      age: band(semantic?.age ?? 0, 0.34, 0.66),
      activity: band(semantic?.activity ?? 0.5, 0.34, 0.66),
      references: referenceBand(semantic?.incomingReferences ?? item.incomingReferences ?? 0),
      roles: rolesForTags(semantic?.tags ?? item.tags),
    };
  });
}

function regionFacts(
  map: WorldMap,
  semantics: WorldSemantics | undefined,
  settlements: readonly ChronicleSettlementFact[],
): ChronicleRegionFact[] {
  const regions =
    semantics?.regions.map((region) => ({
      id: region.id,
      name: region.name,
      pageCount: region.pageCount,
      terrain: regionTerrain(region),
      roles: regionRoles(region),
      pageCountValue: region.pageCount,
    })) ?? [];
  if (regions.length) {
    return regions
      .sort(
        (a, b) =>
          b.pageCountValue - a.pageCountValue ||
          a.name.localeCompare(b.name) ||
          compareIds(a.id, b.id),
      )
      .slice(0, MAX_REGIONS)
      .map((region) => ({
        id: region.id,
        name: region.name,
        pageCount: region.pageCount,
        terrain: region.terrain,
        roles: region.roles,
        scale: band(Math.min(1, region.pageCountValue / 20), 0.15, 0.55),
      }));
  }
  const byName = new Map<string, number>();
  for (const settlement of settlements) {
    byName.set(settlement.regionName, (byName.get(settlement.regionName) ?? 0) + 1);
  }
  return [...byName.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_REGIONS)
    .map(([name, count]) => ({
      id: name,
      name,
      pageCount: count,
      terrain: 'plain' as const,
      roles: [],
      scale: band(count, 1, 2),
    }));
}

function routeFacts(
  semantics: WorldSemantics | undefined,
  settlements: readonly ChronicleSettlementFact[],
): ChronicleRouteFact[] {
  if (!semantics) return [];
  const byId = new Map(settlements.map((settlement) => [settlement.pageId, settlement.name]));
  return [...semantics.routes]
    .sort(
      (a, b) =>
        b.weight - a.weight ||
        compareIds(a.sourcePageId, b.sourcePageId) ||
        compareIds(a.targetPageId, b.targetPageId),
    )
    .flatMap((route) => {
      const from = byId.get(route.sourcePageId);
      const to = byId.get(route.targetPageId);
      if (!from || !to) return [];
      return [
        {
          sourcePageId: route.sourcePageId,
          targetPageId: route.targetPageId,
          from,
          to,
          kind: route.kind,
          weight: band(route.weight, 1, 2),
        },
      ];
    })
    .slice(0, MAX_ROUTES);
}

function landmarkFacts(
  map: WorldMap,
  semantics: WorldSemantics | undefined,
  settlements: readonly ChronicleSettlementFact[],
): ChronicleLandmarkFact[] {
  const byId = new Map(settlements.map((settlement) => [settlement.pageId, settlement.name]));
  const rank = new Map(settlements.map((settlement, index) => [settlement.pageId, index]));
  const source =
    semantics?.landmarks.map((landmark) => ({
      pageId: landmark.pageId,
      tag: landmark.tag,
      kind: landmark.kind ?? siteKindForTag(landmark.tag),
    })) ??
    map.sites.map((site) => ({
      pageId: site.pageId,
      tag: site.tag,
      kind: site.kind,
    }));
  return source
    .flatMap((landmark) => {
      const settlementName = byId.get(landmark.pageId);
      if (!settlementName) return [];
      const role = siteKindForTag(landmark.tag);
      return [
        {
          pageId: landmark.pageId,
          settlementName,
          tag: landmark.tag,
          role: role === 'mark' ? landmark.kind : role,
          kind: landmark.kind,
        },
      ];
    })
    .sort(
      (a, b) =>
        (rank.get(a.pageId) ?? Number.MAX_SAFE_INTEGER) -
          (rank.get(b.pageId) ?? Number.MAX_SAFE_INTEGER) ||
        compareIds(a.tag, b.tag) ||
        compareIds(a.kind, b.kind),
    )
    .slice(0, MAX_LANDMARKS);
}

function landformFacts(map: WorldMap, options: ChronicleFactOptions): ChronicleLandformFact[] {
  return [...map.landforms]
    .sort((a, b) => b.importance - a.importance || a.id - b.id)
    .slice(0, MAX_LANDFORMS)
    .map((landform) => {
      const key = hash(
        [
          options.seed,
          landform.kind,
          landform.regionId ?? '',
          landform.dominantTag ?? '',
          landform.anchorPageIdA ?? '',
          landform.anchorPageIdB ?? '',
          landform.id,
        ].join('|'),
      );
      const kind: ChronicleLandformKind = landform.kind;
      return {
        key,
        kind,
        regionName: landform.regionName ?? '大陆腹地',
        from: landform.anchorAName ?? landform.regionName ?? '西境',
        to: landform.anchorBName ?? landform.regionName ?? '东境',
        importance: band(landform.importance, 0.34, 0.66),
      };
    });
}

/** Pure, deterministic projection of the finished map into narrative facts. */
export function extractChronicleFacts(
  map: WorldMap,
  semantics: WorldSemantics | undefined,
  options: ChronicleFactOptions,
): ChronicleFacts {
  const settlements = settlementFacts(map, semantics);
  const regions = regionFacts(map, semantics, settlements);
  const terrains = [
    ...new Set(
      regions
        .map((region) => region.terrain)
        .filter((terrain): terrain is TerrainTextureKind => terrain !== 'plain'),
    ),
  ].sort((a, b) => TERRAIN_ORDER.indexOf(a) - TERRAIN_ORDER.indexOf(b));

  return {
    version: 1,
    world: {
      title: options.title?.trim() || '笔记世界',
      seed: options.seed,
      regionCount: semantics?.regions.length ?? regions.length,
      cityCount: map.cities.length,
      townCount: map.towns.length,
      routeCount: semantics?.routes.length ?? map.roads.length,
      terrains,
    },
    regions,
    settlements,
    routes: routeFacts(semantics, settlements),
    landmarks: landmarkFacts(map, semantics, settlements),
    landforms: landformFacts(map, options),
  };
}
