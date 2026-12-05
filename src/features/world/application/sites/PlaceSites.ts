import type { WorldMap } from '../map/WorldMap.js';
import type { WorldSemantics } from '../semantics/WorldSemantics.js';
import type { SitePlanner } from './SiteRepository.js';

export class PlaceSitesUseCase {
  constructor(private readonly sites: SitePlanner) {}

  execute(map: WorldMap, semantics?: WorldSemantics): void {
    if (!semantics?.landmarks.length) {
      map.sites = [];
      return;
    }
    map.sites = this.sites.plan({
      extents: map.extents,
      cities: map.cities,
      towns: map.towns,
      landmarks: semantics.landmarks,
      resources: semantics.resources,
    });
  }
}
