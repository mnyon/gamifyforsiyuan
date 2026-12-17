import type { WorldMap } from '../map/WorldMap.js';
import type { WorldSemantics } from '../semantics/WorldSemantics.js';
import type { SemanticLayout } from '../semantics/layout/SemanticLayout.js';
import type { RandomSource } from '../shared/GenerationPorts.js';
import { applySemanticSettlementAnchors } from './SemanticSettlementPlacement.js';
import type { SettlementNamer, SettlementPlanner } from './SettlementRepository.js';

export class PlaceSettlementsUseCase {
  constructor(
    private readonly settlements: SettlementPlanner,
    private readonly names: SettlementNamer,
  ) {}

  execute(
    map: WorldMap,
    cityCount: number,
    townCount: number,
    random: RandomSource,
    semantics?: WorldSemantics,
    layout?: SemanticLayout,
  ): void {
    if (cityCount < 0 || townCount < 0) {
      throw new Error('Settlement counts must be >= 0');
    }
    const hydrology = map.requireHydrology();
    const semanticCities =
      semantics?.settlements.filter((settlement) => settlement.tier === 'city') ?? [];
    const semanticTowns =
      semantics?.settlements.filter((settlement) => settlement.tier === 'town') ?? [];
    const placed = applySemanticSettlementAnchors(
      this.settlements.place({
        graph: map.requireGraph(),
        height: map.requireHeight(),
        flux: hydrology.flux,
        land: hydrology.land,
        cityCount,
        townCount,
        random,
      }),
      layout,
      map.requireGraph(),
      hydrology.land,
      map.extents,
      {
        cities: semanticCities.map((settlement) => settlement.pageId),
        towns: semanticTowns.map((settlement) => settlement.pageId),
      },
    );

    const names = this.names.makeLabels(placed.cities.length, placed.towns.length, random);
    const regionNames = new Map(
      (semantics?.regions ?? []).map((region) => [region.id, region.name]),
    );

    map.cities = placed.cities.map((city, i) => ({
      ...city,
      name: semanticCities[i]?.title ?? names.settlementNames[i * 2] ?? `City ${i + 1}`,
      fullTitle: semanticCities[i]?.fullTitle,
      territoryName:
        (semanticCities[i] && regionNames.get(semanticCities[i].regionId)) ??
        names.territoryNames[i] ??
        `territory ${i + 1}`,
      pageId: semanticCities[i]?.pageId,
      regionId: semanticCities[i]?.regionId,
      regionName: (semanticCities[i] && regionNames.get(semanticCities[i].regionId)) ?? undefined,
      incomingReferences: semanticCities[i]?.incomingReferences,
      characters: semanticCities[i]?.characters,
      tags: semanticCities[i]?.tags,
      updated: semanticCities[i]?.updated,
      weight: semanticCities[i]?.weight ?? 1,
    }));
    map.towns = placed.towns.map((town, i) => ({
      ...town,
      name:
        semanticTowns[i]?.title ??
        names.settlementNames[placed.cities.length * 2 + i] ??
        `Town ${i + 1}`,
      fullTitle: semanticTowns[i]?.fullTitle,
      pageId: semanticTowns[i]?.pageId,
      regionId: semanticTowns[i]?.regionId,
      regionName: (semanticTowns[i] && regionNames.get(semanticTowns[i].regionId)) ?? undefined,
      incomingReferences: semanticTowns[i]?.incomingReferences,
      characters: semanticTowns[i]?.characters,
      tags: semanticTowns[i]?.tags,
      updated: semanticTowns[i]?.updated,
      weight: semanticTowns[i]?.weight ?? 1,
    }));
  }
}
