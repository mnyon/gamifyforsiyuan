import type { WorldMap } from '../map/WorldMap.js';
import type { RandomSource } from '../shared/GenerationPorts.js';
import type { SettlementNamer, SettlementPlanner } from './SettlementRepository.js';

export class PlaceSettlementsUseCase {
  constructor(
    private readonly settlements: SettlementPlanner,
    private readonly names: SettlementNamer,
  ) {}

  execute(map: WorldMap, cityCount: number, townCount: number, random: RandomSource): void {
    if (cityCount < 0 || townCount < 0) {
      throw new Error('Settlement counts must be >= 0');
    }
    const hydrology = map.requireHydrology();
    const placed = this.settlements.place({
      graph: map.requireGraph(),
      height: map.requireHeight(),
      flux: hydrology.flux,
      land: hydrology.land,
      cityCount,
      townCount,
      random,
    });

    const names = this.names.makeLabels(placed.cities.length, placed.towns.length, random);
    map.cities = placed.cities.map((city, i) => ({
      ...city,
      name: names.settlementNames[i * 2] ?? `City ${i + 1}`,
      territoryName: names.territoryNames[i] ?? `territory ${i + 1}`,
    }));
    map.towns = placed.towns.map((town, i) => ({
      ...town,
      name: names.settlementNames[placed.cities.length * 2 + i] ?? `Town ${i + 1}`,
    }));
  }
}
