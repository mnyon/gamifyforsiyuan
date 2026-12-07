import { Extent2d } from '../../domain/Extent2d.js';
import type { MapDrawingProjector } from '../rendering/MapDrawingRepository.js';
import type { MapDrawingOptions } from '../rendering/MapDrawing.js';
import type { WorldMap } from '../map/WorldMap.js';
import { InitializeWorldMapUseCase } from '../map/InitializeWorldMap.js';
import { GenerateElevationFieldUseCase } from '../terrain/GenerateElevationField.js';
import {
  ComputeWatershedUseCase,
  ErodeElevationFieldUseCase,
} from '../hydrology/ComputeWatershed.js';
import { PlaceSettlementsUseCase } from '../settlements/PlaceSettlements.js';
import { PlanRoadsUseCase } from '../roads/PlanRoads.js';
import { PlaceSitesUseCase } from '../sites/PlaceSites.js';
import { PlaceTerrainTexturesUseCase } from '../texture/PlaceTerrainTextures.js';
import { ComputeDominionsUseCase } from '../territories/ComputeDominions.js';
import { ExtractLandmarksUseCase } from '../features/ExtractLandmarks.js';
import { PlaceLandformsUseCase } from '../landforms/PlaceLandforms.js';
import { PlaceMapLabelsUseCase } from '../labels/PlaceMapLabels.js';
import type { Clock, RandomFactory } from '../shared/GenerationPorts.js';
import type { LogSink, Timings } from '../shared/GenerationTelemetry.js';
import type { GenerateWorldMapCommand, GenerateWorldMapResult } from './ChartSpec.js';

export interface GenerateWorldMapDependencies {
  initializeMap: InitializeWorldMapUseCase;
  terrain: GenerateElevationFieldUseCase;
  erode: ErodeElevationFieldUseCase;
  hydrology: ComputeWatershedUseCase;
  settlements: PlaceSettlementsUseCase;
  sites: PlaceSitesUseCase;
  textures: PlaceTerrainTexturesUseCase;
  roads?: PlanRoadsUseCase;
  territories: ComputeDominionsUseCase;
  features: ExtractLandmarksUseCase;
  landforms: PlaceLandformsUseCase;
  labels: PlaceMapLabelsUseCase;
  projector: MapDrawingProjector;
  random: RandomFactory;
  clock: Clock;
}

/**
 * End-to-end application service. It knows the order of the pipeline and
 * policy defaults, but every concrete algorithm enters through a port in
 * `GenerateWorldMapDependencies`.
 */
export class GenerateWorldMapUseCase {
  constructor(private readonly deps: GenerateWorldMapDependencies) {}

  execute(command: GenerateWorldMapCommand, log: LogSink = () => {}): GenerateWorldMapResult {
    const started = this.deps.clock.now();
    const timings: Timings = {};
    const mark = (name: string): void => {
      timings[name] = this.deps.clock.now() - started;
      log(`[${name}] ${timings[name].toFixed(0)} ms`);
    };

    const aspect = command.width / command.height;
    const mapHeight = 20;
    const mapWidth = mapHeight * aspect;
    const extents = new Extent2d(-mapWidth / 2, -mapHeight / 2, mapWidth / 2, mapHeight / 2);

    const random = this.deps.random.create(command.seed);
    log(
      `Building Voronoi graph (${command.width}x${command.height}, resolution ${command.resolution})...`,
    );
    const map: WorldMap = this.deps.initializeMap.execute(
      {
        extents,
        resolution: command.resolution,
        imageWidth: command.width,
        imageHeight: command.height,
      },
      random,
    );
    mark('voronoi');

    log(`Generating terrain (${map.faceCount} faces)...`);
    this.deps.terrain.execute(map, random, command.terrainConstraints);
    mark('terrain');

    const erosionAmount = command.erosionAmount ?? random.double(0.2, 0.35);
    const erosionIterations = command.erosionIterations ?? 3;
    log(`Eroding (amount ${erosionAmount.toFixed(3)}, ${erosionIterations} iterations)...`);
    this.deps.erode.execute(map, erosionAmount, erosionIterations);
    this.deps.hydrology.execute(map);
    mark('erosion');

    const cityCount = command.cityCount ?? random.intInclusive(3, 6);
    const townCount = command.townCount ?? random.intInclusive(8, 24);
    log(`Placing ${cityCount} cities and ${townCount} towns...`);
    this.deps.settlements.execute(
      map,
      cityCount,
      townCount,
      random,
      command.semantics,
      command.layout,
    );
    mark('settlements');

    log('Placing note landmarks...');
    this.deps.sites.execute(map, command.semantics);
    mark('sites');

    log('Computing territories...');
    this.deps.territories.execute(map);
    mark('territories');

    log('Placing terrain textures...');
    this.deps.textures.execute(map, command.semantics);
    mark('textures');

    log('Planning roads...');
    this.deps.roads?.execute(map, command.semantics);
    mark('roads');

    log('Extracting contours, rivers and slopes...');
    this.deps.features.execute(map);
    mark('features');

    log('Extracting named landforms...');
    this.deps.landforms.execute(map, command.semantics);
    mark('landforms');

    log('Placing labels...');
    this.deps.labels.execute(map, random);
    mark('labels');

    const drawOptions: MapDrawingOptions = {
      title: command.title ?? '笔记世界',
      drawScale: command.drawScale ?? 1,
      slopes: command.slopes ?? true,
      rivers: command.rivers ?? true,
      contours: command.contours ?? true,
      borders: command.borders ?? true,
      regionBorders: command.regionBorders ?? true,
      cities: command.cities ?? true,
      towns: command.towns ?? true,
      sites: command.sites ?? true,
      textures: command.textures ?? true,
      roads: command.roads ?? true,
      landforms: command.landforms ?? true,
      labels: command.labels ?? true,
      areaLabels: command.areaLabels ?? true,
    };
    const draw = this.deps.projector.project(map, drawOptions);
    mark('draw');

    return { map, draw, timings };
  }
}
