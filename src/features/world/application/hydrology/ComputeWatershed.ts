import type { WorldMap } from '../map/WorldMap.js';
import type {
  DepressionFiller,
  ErosionModel,
  FlowRouter,
  LandClassifier,
  SlopeEstimator,
} from './WatershedRepository.js';

export class ComputeWatershedUseCase {
  constructor(
    private readonly land: LandClassifier,
    private readonly filler: DepressionFiller,
    private readonly flow: FlowRouter,
    private readonly slope: SlopeEstimator,
  ) {}

  execute(map: WorldMap): void {
    const graph = map.requireGraph();
    const height = map.requireHeight();

    const land = this.land.clean(this.land.classify(height), graph);
    const filled = this.filler.fill(height, land);
    const routed = this.flow.route(filled, land);
    const slope = this.slope.estimate(filled, graph);

    map.land = land;
    map.filled = filled;
    map.flowTo = routed.flowTo;
    map.flux = routed.flux;
    map.slope = slope;
  }
}

export class ErodeElevationFieldUseCase {
  constructor(private readonly erosion: ErosionModel) {}

  execute(map: WorldMap, amount: number, iterations = 1): void {
    const height = map.requireHeight();
    if (!(amount >= 0)) throw new Error('Erosion amount must be >= 0');
    if (!(iterations >= 1)) throw new Error('Erosion iterations must be >= 1');

    for (let i = 0; i < iterations; i++) {
      this.erosion.apply(height, amount / iterations);
      height.setSeaLevelToMedian();
    }
    height.relax(1);
    height.setSeaLevelToMedian();
  }
}
