import type { WorldMap } from '../map/WorldMap.js';
import type { DominionPlanner } from './DominionRepository.js';

export class ComputeDominionsUseCase {
  constructor(private readonly territories: DominionPlanner) {}

  execute(map: WorldMap): void {
    const hydrology = map.requireHydrology();
    map.territory = this.territories.compute({
      graph: map.requireGraph(),
      height: map.requireHeight(),
      flux: hydrology.flux,
      land: hydrology.land,
      cities: map.cities,
    });
  }
}
