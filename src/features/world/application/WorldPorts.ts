/**
 * Barrel of every outbound port in the application layer. Import these types
 * when writing a fake for a use-case test or a custom adapter.
 *
 * Each port's canonical definition stays next to its module (`repository.ts`);
 * this file is only a discoverability index.
 */
export type { Clock, RandomFactory, RandomSource } from './shared/GenerationPorts.js';

export type { MapRepository } from './map/WorldGraphRepository.js';
export type { ElevationFieldRepository } from './terrain/ElevationFieldRepository.js';
export type {
  DepressionFiller,
  ErosionModel,
  FlowRouter,
  LandClassifier,
  SlopeEstimator,
} from './hydrology/WatershedRepository.js';
export type { SettlementNamer, SettlementPlanner } from './settlements/SettlementRepository.js';
export type { DominionPlanner } from './territories/DominionRepository.js';
export type { RoadPlanner } from './roads/RoadRepository.js';
export type { SitePlanner } from './sites/SiteRepository.js';
export type { TerrainTexturePlanner } from './texture/TerrainTextureRepository.js';
export type { LandmarkExtractor } from './features/LandmarkRepository.js';
export type { FontMetricsRepository, MapLabelPlacer } from './labels/MapLabelRepository.js';
export type {
  MapDrawingProjector,
  MapDrawingOutput,
  PngMapRenderer,
  SvgMapRenderer,
} from './rendering/MapDrawingRepository.js';
