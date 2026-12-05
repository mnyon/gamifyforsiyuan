import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { WorldMap } from '../map/WorldMap.js';
import type { RandomSource } from '../shared/GenerationPorts.js';
import type { MapLabelPlacer } from './MapLabelRepository.js';

export class PlaceMapLabelsUseCase {
  constructor(private readonly labels: MapLabelPlacer) {}

  execute(map: WorldMap, random: RandomSource): void {
    const hydrology = map.requireHydrology();
    const flatten = (paths: WorldPoint[][]): WorldPoint[] => {
      const points: WorldPoint[] = [];
      for (const path of paths) points.push(...path);
      return points;
    };
    const owner = map.territory?.owner ?? new Int32Array(map.faceCount).fill(-1);

    map.labels = this.labels.place({
      graph: map.requireGraph(),
      extents: map.extents,
      imgWidth: map.imgWidth,
      imgHeight: map.imgHeight,
      random,
      cities: map.cities,
      towns: map.towns,
      sites: map.sites,
      owner,
      land: hydrology.land,
      contourPoints: flatten(map.contours),
      riverPoints: flatten(map.rivers),
      borderPoints: flatten(map.territory?.borders ?? []),
    });
  }
}
