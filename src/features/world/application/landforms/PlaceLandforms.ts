import type { WorldMap } from '../map/WorldMap.js';
import type { WorldSemantics } from '../semantics/WorldSemantics.js';
import type { LandformPlanner } from './LandformRepository.js';

export class PlaceLandformsUseCase {
  constructor(private readonly planner: LandformPlanner) {}

  execute(map: WorldMap, semantics?: WorldSemantics): void {
    const hydrology = map.requireHydrology();
    map.landforms = this.planner.plan({
      graph: map.requireGraph(),
      height: map.requireHeight(),
      land: hydrology.land,
      rivers: map.rivers,
      cities: map.cities,
      towns: map.towns,
      regionOwner: map.territory?.regionOwner,
      regionIds: map.territory?.regionIds,
      semantics,
    });
  }
}
