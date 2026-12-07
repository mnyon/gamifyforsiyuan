// Browser-safe public surface of the dormant world feature.
// Excludes the CLI, Node-only I/O adapters and the native PNG renderer.

export { Extent2d } from './domain/Extent2d.js';
export { DeterministicRng } from './domain/DeterministicRng.js';
export { ElevationField } from './domain/ElevationField.js';
export { samplePoissonDisk } from './domain/PoissonSampler.js';
export { buildVoronoiGraph } from './domain/WorldGraph.js';
export type { WorldGraph, WorldEdge, WorldFace, WorldVertex } from './domain/WorldGraph.js';

export { GenerateWorldMapUseCase } from './application/generation/GenerateWorldMap.js';
export type { GenerateWorldMapDependencies } from './application/generation/GenerateWorldMap.js';
export type {
  GenerateWorldMapCommand,
  GenerateWorldMapResult,
} from './application/generation/ChartSpec.js';
export { WorldMap } from './application/map/WorldMap.js';
export type { ChartSpec } from './application/map/WorldMap.js';
export type { MapDrawing, MapDrawingOptions } from './application/rendering/MapDrawing.js';
export { PARCHMENT_INK } from './application/rendering/MapTheme.js';
export type { MapTheme } from './application/rendering/MapTheme.js';
export { createWorldSnapshot, parseWorldSnapshot } from './application/snapshot/WorldSnapshot.js';
export type { WorldSnapshot } from './application/snapshot/WorldSnapshot.js';
export type { MapLabelContext, MapLabel } from './application/labels/MapLabel.js';
export { cullOverlappingLabels } from './application/labels/MapLabel.js';
export type {
  City,
  SettlementNames,
  SettlementPlan,
  Town,
} from './application/settlements/Settlement.js';
export type { Dominion } from './application/territories/Dominion.js';
export type { LandmarkSet } from './application/features/LandmarkSet.js';
export type { LandCover } from './application/hydrology/Watershed.js';
export type * from './application/WorldPorts.js';

export { SvgMapDrawingRenderer, renderMapSvg } from './adapters/rendering/SvgMapDrawingRenderer.js';
export {
  INK_SYMBOLS,
  MapSymbolLibrary,
  parseMapSymbolPack,
} from './adapters/rendering/MapSymbols.js';
export type { MapSymbolAsset } from './adapters/rendering/MapSymbols.js';
export { DefaultMapDrawingProjector } from './adapters/rendering/MapDrawingProjector.js';
export { DeterministicRngFactory } from './adapters/random/DeterministicRngFactory.js';
export { WorldGraphAdapter } from './adapters/map/WorldGraphAdapter.js';
export { RandomElevationField } from './adapters/terrain/RandomElevationField.js';
export { SystemClock } from './adapters/time/SystemClock.js';
export {
  cleanLand,
  computeFlow,
  computeLand,
  computeSlope,
  erode,
  fillDepressions,
} from './adapters/hydrology/DefaultWatershed.js';
export { addCone, addHill, addSlope } from './adapters/terrain/ElevationPrimitives.js';
export {
  GreedySettlementPlanner,
  planSettlements,
} from './adapters/settlements/GreedySettlementPlanner.js';
export {
  DijkstraDominionPlanner,
  computeDominions,
  extractDominionBorders,
} from './adapters/territories/DijkstraDominionPlanner.js';
export {
  PolylineLandmarkExtractor,
  extractCoastlines,
  extractRivers,
  extractSlopePatches,
} from './adapters/features/PolylineLandmarkExtractor.js';
export {
  AnnealingMapLabelPlacer,
  placeMapLabels,
} from './adapters/labels/AnnealingMapLabelPlacer.js';

export type { NoteAtlas, NoteLink, NotePage } from './domain/NoteAtlas.js';
export { projectNoteAtlas } from './application/semantics/ProjectNoteAtlas.js';
export type { ProjectionOptions } from './application/semantics/ProjectNoteAtlas.js';
export type { TagCategory } from './application/semantics/TagCategory.js';
export {
  classifyTag,
  DEFAULT_SEMANTIC_PROFILE,
  siteKindForTag,
  terrainThemeFor,
} from './application/semantics/SemanticRules.js';
export type {
  RegionTexture,
  SemanticProfile,
  TagRule,
} from './application/semantics/SemanticRules.js';
export { worldScale } from './application/semantics/WorldScale.js';
export type { WorldScale } from './application/semantics/WorldScale.js';
export type {
  SemanticLandmark,
  SemanticRegion,
  SemanticResource,
  SemanticRoute,
  SemanticSettlement,
  SettlementTier,
  WorldSemantics,
} from './application/semantics/WorldSemantics.js';
export type { ReferenceView } from './application/ReferenceIndex.js';
export { buildReferenceIndex } from './application/ReferenceIndex.js';
export { PlanRoadsUseCase } from './application/roads/PlanRoads.js';
export type { Road } from './application/roads/Road.js';
export type { RoadInput, RoadPlanner } from './application/roads/RoadRepository.js';
export { PlaceSitesUseCase } from './application/sites/PlaceSites.js';
export type { MapSite, SiteKind } from './application/sites/MapSite.js';
export type { SiteInput, SitePlanner } from './application/sites/SiteRepository.js';
export { PlaceTerrainTexturesUseCase } from './application/texture/PlaceTerrainTextures.js';
export type { TerrainTexture, TerrainTextureKind } from './application/texture/TerrainTexture.js';
export type {
  TerrainTextureInput,
  TerrainTexturePlanner,
} from './application/texture/TerrainTextureRepository.js';
export { atlasSeed, toWorldMapCommand } from './application/NoteAtlasMapper.js';
export type { MapPreviewOptions } from './application/NoteAtlasMapper.js';
export { buildSemanticWorldGraph } from './application/semantics/graph/BuildSemanticWorldGraph.js';
export type { BuildSemanticWorldGraphOptions } from './application/semantics/graph/BuildSemanticWorldGraph.js';
export {
  semanticGraphDigest,
  hashText,
} from './application/semantics/graph/SemanticGraphDigest.js';
export {
  parseSemanticTopology,
  type SemanticContinentOverride,
  type SemanticTopologyConfig,
  type SemanticTopologyStore,
} from './application/semantics/graph/SemanticTopology.js';
export { SiYuanWorldTopologyStore } from './adapters/siyuan/SiYuanWorldTopologyStore.js';
export type {
  ContinentSource,
  SemanticContinent,
  SemanticRegionEdge,
  SemanticRegionNode,
  SemanticSettlementEdge,
  SemanticSettlementNode,
  SemanticWorldGraph,
} from './application/semantics/graph/SemanticWorldGraph.js';
export { ComputeSemanticLayoutUseCase } from './application/semantics/layout/ComputeSemanticLayout.js';
export { UpdateSemanticLayoutUseCase } from './application/semantics/layout/UpdateSemanticLayout.js';
export type { SemanticWorldLayoutUpdate } from './application/semantics/layout/UpdateSemanticLayout.js';
export { parseSemanticLayout } from './application/semantics/layout/SemanticLayout.js';
export type {
  SemanticContinentAnchor,
  SemanticLayout,
  SemanticRegionAnchor,
  SemanticSettlementAnchor,
} from './application/semantics/layout/SemanticLayout.js';
export type {
  SemanticLayoutPlanner,
  SemanticLayoutStore,
} from './application/semantics/layout/SemanticLayoutRepository.js';
export { DeterministicSemanticLayoutPlanner } from './adapters/layout/DeterministicSemanticLayoutPlanner.js';
export { SiYuanWorldLayoutStore } from './adapters/siyuan/SiYuanWorldLayoutStore.js';
export { buildSemanticTerrainConstraints } from './application/terrain/BuildSemanticTerrainConstraints.js';
export type {
  SemanticRegionTerrainConstraint,
  SemanticSettlementTerrainConstraint,
  SemanticTerrainConstraints,
} from './application/terrain/SemanticTerrainConstraints.js';
export { parseSemanticTerrainConstraints } from './application/terrain/SemanticTerrainConstraints.js';
export { SemanticElevationField } from './adapters/terrain/SemanticElevationField.js';
export {
  parseWorldSeed,
  worldSeedDocument,
  WORLD_SEED_VERSION,
} from './application/world/WorldSeed.js';
export type { WorldSeedDocument, WorldSeedStore } from './application/world/WorldSeed.js';
export type { SiYuanPost } from './adapters/siyuan/NoteAtlasCollector.js';
export {
  collectNoteAtlas,
  createSiYuanPost,
  readIncomingCounts,
  readNoteAtlasFingerprint,
  readNoteLinksBetween,
  readRegionReferenceCounts,
  readReferenceSummary,
  readReferencePairCount,
} from './adapters/siyuan/NoteAtlasCollector.js';
export type {
  CollectNoteAtlasOptions,
  NoteAtlasFingerprint,
  NoteReferenceSummary,
} from './adapters/siyuan/NoteAtlasCollector.js';
export type { NoteRegionReference } from './domain/NoteAtlas.js';
export { SemanticRoadPlanner } from './adapters/roads/SemanticRoadPlanner.js';
export { SettlementSitePlanner, classifySiteKind } from './adapters/sites/SettlementSitePlanner.js';
export { RegionTraitTexturePlanner } from './adapters/texture/RegionTraitTexturePlanner.js';
export { createWorldMapGenerator } from './createWorldMapGenerator.js';
export type { WorldMapGenerator } from './createWorldMapGenerator.js';
export type { GeneratedWorldMap } from './createWorldMapGenerator.js';
export { WorldWorkerClient } from './worker/WorldWorkerClient.js';
export type { WorkerGenerateOptions, WorkerGenerateResult } from './worker/WorldWorkerClient.js';

export {
  parseChronicleConfig,
  chronicleConfigHash,
} from './application/chronicle/ChronicleConfig.js';
export type {
  ChronicleAtom,
  ChronicleBand,
  ChronicleCondition,
  ChronicleConfig,
  ChronicleLandformKind,
  ChronicleNameBank,
  ChronicleScope,
  ChronicleSlot,
  ChronicleTemplateKey,
} from './application/chronicle/ChronicleConfig.js';
export { DEFAULT_CHRONICLE_CONFIG } from './application/chronicle/DefaultChronicleConfig.js';
export {
  parseChronicleFacts,
  type ChronicleFacts,
  type ChronicleLandformFact,
  type ChronicleLandmarkFact,
  type ChronicleRegionFact,
  type ChronicleRouteFact,
  type ChronicleSettlementFact,
  type ChronicleWorldFact,
} from './application/chronicle/ChronicleFacts.js';
export { extractChronicleFacts } from './application/chronicle/ExtractChronicleFacts.js';
export type { ChronicleFactOptions } from './application/chronicle/ExtractChronicleFacts.js';
export { renderWorldChronicle } from './application/chronicle/RenderWorldChronicle.js';
export type { WorldChronicle } from './application/chronicle/RenderWorldChronicle.js';
export type { Landform, LandformKind } from './application/landforms/Landform.js';
export { PlaceLandformsUseCase } from './application/landforms/PlaceLandforms.js';
export type { LandformInput, LandformPlanner } from './application/landforms/LandformRepository.js';
export { TerrainLandformPlanner } from './adapters/landforms/TerrainLandformPlanner.js';
