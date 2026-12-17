import { GenerateWorldMapUseCase } from './application/generation/GenerateWorldMap.js';
import { InitializeWorldMapUseCase } from './application/map/InitializeWorldMap.js';
import { GenerateElevationFieldUseCase } from './application/terrain/GenerateElevationField.js';
import {
  ComputeWatershedUseCase,
  ErodeElevationFieldUseCase,
} from './application/hydrology/ComputeWatershed.js';
import { PlaceSettlementsUseCase } from './application/settlements/PlaceSettlements.js';
import { PlanRoadsUseCase } from './application/roads/PlanRoads.js';
import { PlaceSitesUseCase } from './application/sites/PlaceSites.js';
import { PlaceTerrainTexturesUseCase } from './application/texture/PlaceTerrainTextures.js';
import { ComputeDominionsUseCase } from './application/territories/ComputeDominions.js';
import { ExtractLandmarksUseCase } from './application/features/ExtractLandmarks.js';
import { PlaceLandformsUseCase } from './application/landforms/PlaceLandforms.js';
import { PlaceMapLabelsUseCase } from './application/labels/PlaceMapLabels.js';
import type {
  GenerateWorldMapCommand,
  GenerateWorldMapResult,
} from './application/generation/ChartSpec.js';
import { extractChronicleFacts } from './application/chronicle/ExtractChronicleFacts.js';
import type { ChronicleFacts } from './application/chronicle/ChronicleFacts.js';
import { PARCHMENT_INK } from './application/rendering/MapTheme.js';
import type { LogSink } from './application/shared/GenerationTelemetry.js';
import type { RegionalMapRequest } from './application/semantics/RegionalNotes.js';
import type { WorldRect } from './domain/SpatialPrimitives.js';
import {
  compareWorldDrawings,
  compatibleWorldEditions,
  type WorldEvolutionSummary,
} from './application/snapshot/WorldEvolution.js';

import { DeterministicRngFactory } from './adapters/random/DeterministicRngFactory.js';
import { WorldGraphAdapter } from './adapters/map/WorldGraphAdapter.js';
import { RandomElevationField } from './adapters/terrain/RandomElevationField.js';
import { SemanticElevationField } from './adapters/terrain/SemanticElevationField.js';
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
import { TerrainLandformPlanner } from './adapters/landforms/TerrainLandformPlanner.js';
import { SemanticRoadPlanner } from './adapters/roads/SemanticRoadPlanner.js';
import { SettlementSitePlanner } from './adapters/sites/SettlementSitePlanner.js';
import { RegionTraitTexturePlanner } from './adapters/texture/RegionTraitTexturePlanner.js';
import { AnnealingMapLabelPlacer } from './adapters/labels/AnnealingMapLabelPlacer.js';
import { ApproxFontMetricsRepository } from './adapters/labels/ApproxFontMetricsRepository.js';
import { DefaultMapDrawingProjector } from './adapters/rendering/MapDrawingProjector.js';
import { SvgMapDrawingRenderer } from './adapters/rendering/SvgMapDrawingRenderer.js';
import type { MapSymbolLibrary } from './adapters/rendering/MapSymbols.js';
import { addRegionalDrawing } from './adapters/rendering/RegionalMapDrawing.js';
import { SystemClock } from './adapters/time/SystemClock.js';

export interface GeneratedWorldMap extends GenerateWorldMapResult {
  svg: string;
  chronicleFacts: ChronicleFacts;
  regionalFrame?: WorldRect;
  evolution?: WorldEvolutionSummary;
}

export interface WorldMapGenerator {
  generate(
    command: GenerateWorldMapCommand,
    log?: LogSink,
    region?: RegionalMapRequest,
  ): GeneratedWorldMap;
  generateAsync(
    command: GenerateWorldMapCommand,
    options?: {
      signal?: AbortSignal;
      onProgress?: LogSink;
      region?: RegionalMapRequest;
      before?: GenerateWorldMapCommand;
    },
  ): Promise<GeneratedWorldMap>;
  compare(
    before: GenerateWorldMapCommand,
    after: GenerateWorldMapCommand,
    log?: LogSink,
  ): GeneratedWorldMap;
}

function abortError(): Error {
  const error = new Error('地图生成已取消');
  error.name = 'AbortError';
  return error;
}

/** Browser composition root: no Node I/O, no native PNG, no bundled JSON data. */
export function createWorldMapGenerator(
  options: { symbols?: MapSymbolLibrary } = {},
): WorldMapGenerator {
  const renderer = new SvgMapDrawingRenderer(PARCHMENT_INK, options.symbols);
  const generate = new GenerateWorldMapUseCase({
    initializeMap: new InitializeWorldMapUseCase(new WorldGraphAdapter()),
    terrain: new GenerateElevationFieldUseCase(
      new SemanticElevationField(new RandomElevationField()),
    ),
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
    sites: new PlaceSitesUseCase(new SettlementSitePlanner()),
    textures: new PlaceTerrainTexturesUseCase(new RegionTraitTexturePlanner()),
    roads: new PlanRoadsUseCase(new SemanticRoadPlanner()),
    territories: new ComputeDominionsUseCase(new DijkstraDominionPlanner()),
    features: new ExtractLandmarksUseCase(new PolylineLandmarkExtractor()),
    landforms: new PlaceLandformsUseCase(new TerrainLandformPlanner()),
    labels: new PlaceMapLabelsUseCase(
      new AnnealingMapLabelPlacer(new ApproxFontMetricsRepository()),
    ),
    projector: new DefaultMapDrawingProjector(),
    random: new DeterministicRngFactory(),
    clock: new SystemClock(),
  });

  const run = (command: GenerateWorldMapCommand, log?: LogSink, region?: RegionalMapRequest) => {
    const result = generate.execute(command, log);
    const regional = region && addRegionalDrawing(result.map, result.draw, command, region);
    const draw = regional ? regional.draw : result.draw;
    return {
      ...result,
      draw,
      svg: renderer.render(draw),
      regionalFrame: regional?.frame,
      chronicleFacts: extractChronicleFacts(result.map, command.semantics, {
        seed: command.seed,
        title: command.title,
      }),
    };
  };

  const compare: WorldMapGenerator['compare'] = (before, after, log) => {
    if (!compatibleWorldEditions(before, after)) throw new Error('地图快照没有可对照的坐标系。');
    const size = { width: 640, height: (640 * after.height) / after.width };
    log?.('正在还原旧版地图……');
    const previous = generate.execute({ ...before, ...size });
    log?.('正在还原新版地图……');
    const current = generate.execute({ ...after, ...size });
    const evolution = compareWorldDrawings(previous, current, before, after);
    return {
      ...current,
      svg: renderer.render(current.draw, evolution),
      evolution: evolution.summary,
      chronicleFacts: extractChronicleFacts(current.map, after.semantics, {
        seed: after.seed,
        title: after.title,
      }),
    };
  };

  return {
    generate: run,
    compare,
    async generateAsync(command, options = {}) {
      options.onProgress?.('准备生成地图…');
      // A macrotask lets the panel paint the progress text before the
      // synchronous pipeline starts. Worker support can replace this later.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (options.signal?.aborted) throw abortError();
      const result = options.before
        ? compare(options.before, command, options.onProgress)
        : run(command, options.onProgress, options.region);
      if (options.signal?.aborted) throw abortError();
      return result;
    },
  };
}
