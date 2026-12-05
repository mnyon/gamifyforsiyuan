import type { WorldMap } from '../map/WorldMap.js';
import type { WorldSemantics } from '../semantics/WorldSemantics.js';
import type { RoadPlanner } from './RoadRepository.js';

export class PlanRoadsUseCase {
  constructor(private readonly roads: RoadPlanner) {}

  execute(map: WorldMap, semantics?: WorldSemantics): void {
    if (!semantics?.routes.length) {
      map.roads = [];
      return;
    }
    const hydrology = map.requireHydrology();
    map.roads = this.roads.plan({
      graph: map.requireGraph(),
      height: map.requireHeight(),
      flux: hydrology.flux,
      land: hydrology.land,
      cities: map.cities,
      towns: map.towns,
      routes: semantics.routes,
    });
  }
}
