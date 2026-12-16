import type { WorldMap } from '../map/WorldMap.js';
import type { WorldSemantics } from '../semantics/WorldSemantics.js';
import type { TerrainTexturePlanner } from './TerrainTextureRepository.js';

export class PlaceTerrainTexturesUseCase {
  constructor(private readonly textures: TerrainTexturePlanner) {}

  execute(map: WorldMap, semantics?: WorldSemantics): void {
    if (!semantics?.regions.length || !map.territory?.regionIds.length) {
      map.terrainTextures = [];
      return;
    }
    const { land, slope } = map.requireHydrology();
    map.terrainTextures = this.textures.place({
      graph: map.requireGraph(),
      extents: map.extents,
      land,
      height: map.requireHeight(),
      slope,
      regionOwner: map.territory.regionOwner,
      regionIds: map.territory.regionIds,
      regions: semantics.regions,
      settlements: [...map.cities, ...map.towns],
    });
  }
}
