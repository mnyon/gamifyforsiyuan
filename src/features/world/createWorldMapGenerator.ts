import { GenerateWorldMapUseCase } from './application/generation/GenerateWorldMap.js';
import { InitializeWorldMapUseCase } from './application/map/InitializeWorldMap.js';
import { GenerateElevationFieldUseCase } from './application/terrain/GenerateElevationField.js';
import {
  ComputeWatershedUseCase,
  ErodeElevationFieldUseCase,
} from './application/hydrology/ComputeWatershed.js';
import { PlaceSettlementsUseCase } from './application/settlements/PlaceSettlements.js';
import { ComputeDominionsUseCase } from './application/territories/ComputeDominions.js';
import { ExtractLandmarksUseCase } from './application/features/ExtractLandmarks.js';
import { PlaceMapLabelsUseCase } from './application/labels/PlaceMapLabels.js';
import type {
  GenerateWorldMapCommand,
  GenerateWorldMapResult,
} from './application/generation/ChartSpec.js';
import type { LogSink } from './application/shared/GenerationTelemetry.js';

import { DeterministicRngFactory } from './adapters/random/DeterministicRngFactory.js';
import { WorldGraphAdapter } from './adapters/map/WorldGraphAdapter.js';
import { RandomElevationField } from './adapters/terrain/RandomElevationField.js';
import {
  DefaultDepressionFiller,
  DefaultErosionModel,
  DefaultFlowRouter,
  DefaultLandClassifier,
  DefaultSlopeEstimator,
} from './adapters/hydrology/DefaultWatershed.js';
import { GreedySettlementPlanner } from './adapters/settlements/GreedySettlementPlanner.js';
import { GeneratedSettlementNamer } from './adapters/settlements/GeneratedSettlementNamer.js';
import { DijkstraDominionPlanner } from './adapters/territories/DijkstraDominionPlanner.js';
import { PolylineLandmarkExtractor } from './adapters/features/PolylineLandmarkExtractor.js';
import { AnnealingMapLabelPlacer } from './adapters/labels/AnnealingMapLabelPlacer.js';
import { ApproxFontMetricsRepository } from './adapters/labels/ApproxFontMetricsRepository.js';
import { DefaultMapDrawingProjector } from './adapters/rendering/MapDrawingProjector.js';
import { renderMapSvg } from './adapters/rendering/SvgMapDrawingRenderer.js';
import { SystemClock } from './adapters/time/SystemClock.js';

export interface WorldMapGenerator {
  generate(
    command: GenerateWorldMapCommand,
    log?: LogSink,
  ): GenerateWorldMapResult & { svg: string };
}

/** Browser composition root: no Node I/O, no native PNG, no bundled JSON data. */
export function createWorldMapGenerator(): WorldMapGenerator {
  const generate = new GenerateWorldMapUseCase({
    initializeMap: new InitializeWorldMapUseCase(new WorldGraphAdapter()),
    terrain: new GenerateElevationFieldUseCase(new RandomElevationField()),
    erode: new ErodeElevationFieldUseCase(new DefaultErosionModel()),
    hydrology: new ComputeWatershedUseCase(
      new DefaultLandClassifier(),
      new DefaultDepressionFiller(),
      new DefaultFlowRouter(),
      new DefaultSlopeEstimator(),
    ),
    settlements: new PlaceSettlementsUseCase(
      new GreedySettlementPlanner(),
      new GeneratedSettlementNamer(),
    ),
    territories: new ComputeDominionsUseCase(new DijkstraDominionPlanner()),
    features: new ExtractLandmarksUseCase(new PolylineLandmarkExtractor()),
    labels: new PlaceMapLabelsUseCase(
      new AnnealingMapLabelPlacer(new ApproxFontMetricsRepository()),
    ),
    projector: new DefaultMapDrawingProjector(),
    random: new DeterministicRngFactory(),
    clock: new SystemClock(),
  });

  return {
    generate(command, log) {
      const result = generate.execute(command, log);
      return { ...result, svg: renderMapSvg(result.draw) };
    },
  };
}
