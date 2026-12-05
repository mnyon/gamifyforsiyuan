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
    map.terrainTextures = this.textures.place({
      graph: map.requireGraph(),
      land: map.requireHydrology().land,
      regionOwner: map.territory.regionOwner,
      regionIds: map.territory.regionIds,
      regions: semantics.regions,
    });
  }
}
