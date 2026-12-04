import type { WorldMap } from '../map/WorldMap.js';
import type { LandmarkExtractor } from './LandmarkRepository.js';

export class ExtractLandmarksUseCase {
  constructor(private readonly features: LandmarkExtractor) {}

  execute(map: WorldMap): void {
    const hydrology = map.requireHydrology();
    const set = this.features.extract({
      graph: map.requireGraph(),
      height: map.requireHeight(),
      flux: hydrology.flux,
      flowTo: hydrology.flowTo,
      land: hydrology.land,
      slopeAngle: hydrology.slope.angle,
    });
    map.contours = set.contours;
    map.rivers = set.rivers;
    map.slopePolygons = set.slopes;
  }
}
