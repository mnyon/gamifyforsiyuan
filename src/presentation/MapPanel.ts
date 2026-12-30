/**
 * Coordinates the note map lifecycle, cached drawings and developer API.
 * MapOpenFlow coordinates collection and refresh, and sibling modules handle interaction.
 * Map algorithms live in src/features/world.
 */
import { required } from './elements.js';
import type { GamifyView } from './GamifyView.js';
import { MapExporter } from './map/MapExporter.js';
import { MapEvolutionView } from './map/MapEvolutionView.js';
import { MapAtlasView } from './map/MapAtlasView.js';
import { installMapDevApi } from './map/MapDevApiController.js';
import { MapOpenFlow } from './map/MapOpenFlow.js';
import { MapFilterControls } from './map/MapFilterControls.js';
import { MapFilterRunner } from './map/MapFilterRunner.js';
import { MapSnapshotImporter } from './map/MapSnapshotImporter.js';
import { MapViewport } from './map/MapViewport.js';
import { MapRegionNavigation } from './map/MapRegionNavigation.js';
import { MapReadingRoute } from './map/MapReadingRoute.js';
import { MapRegionalLoader } from './map/MapRegionalLoader.js';
import {
  createSiYuanPost,
  readNoteLinksBetween,
} from '../features/world/adapters/siyuan/NoteAtlasCollector.js';
import { SemanticMapFlow } from './map/SemanticMapFlow.js';
import { MapWorldSeed } from './map/MapWorldSeed.js';
import { MapResultView } from './map/MapResultView.js';
import { MapReading } from './map/MapReading.js';
import type { ReadingDirector } from '../features/story/application/ReadingDirector.js';
import type { CafeMapNarrator } from '../features/story/application/CafeMapNarrator.js';
import { defaultReadingCharacters } from '../features/story/presentation/readingCopy.js';
import type { Story } from '../features/story/application/Story.js';
import type { MapDevApi, MapPanelToggle, MapSnapshot } from './map/types.js';
import { MapCache, type MapCacheStore } from '../features/world/application/cache/MapCache.js';
import type { MapRefreshPlan } from '../features/world/application/cache/MapRefreshPolicy.js';
import type { NoteAtlas } from '../features/world/domain/NoteAtlas.js';
import type { WorldSeedStore } from '../features/world/application/world/WorldSeed.js';
import type { SemanticLayoutStore } from '../features/world/application/semantics/layout/SemanticLayoutRepository.js';
import { createWorldMapGenerator, type GenerateWorldMapCommand } from '../features/world/index.js';
import { WorldMapGeneration } from '../features/world/worker/WorldMapGeneration.js';
import { mapDebug } from './MapDebug.js';
import { MapActions } from './map/MapActions.js';

const SNAPSHOT_TTL = 5 * 60_000;
const PERSISTENT_CACHE_TTL = 30 * 24 * 60 * 60_000;
/** Inline panel in the main card that renders a note-driven FancyWorld map. */
export class MapPanel {
  private readonly trigger: HTMLButtonElement;
  private readonly panel: HTMLElement;
  private readonly actions: MapActions;
  private readonly mapViewport: MapViewport;
  private readonly regionNavigation: MapRegionNavigation;
  private readonly readingRoute: MapReadingRoute;
  private readonly result: MapResultView;
  private readonly readingMap?: MapReading;
  private storySemantics?: GenerateWorldMapCommand['semantics'];
  private readonly exporter: MapExporter;
  private readonly evolution: MapEvolutionView;
  private readonly atlasView: MapAtlasView;
  private readonly filterControls: MapFilterControls;
  private readonly filterRunner: MapFilterRunner;
  private readonly snapshotImporter: MapSnapshotImporter;
  private readonly generator = createWorldMapGenerator();
  private readonly generation = new WorldMapGeneration(this.generator);
  private readonly regionalLoader = new MapRegionalLoader(this.generator);
  private readonly cache: MapCache;
  private readonly worldSeed: MapWorldSeed;
  private readonly semanticMap: SemanticMapFlow;
  private readonly openFlow: MapOpenFlow;
  private busy = false;
  private refreshDirty = false;
  private refreshTimer?: number;
  private run = 0;
  private controller?: AbortController;
  private lastCommand?: GenerateWorldMapCommand;
  private lastSvg?: string;
  private snapshot?: MapSnapshot;
  private currentAtlas?: NoteAtlas;
  private devApi?: MapDevApi;

  constructor(
    root: ShadowRoot,
    private readonly view: GamifyView,
    private readonly onToggle: MapPanelToggle,
    cacheStore?: MapCacheStore,
    worldSeedStore?: WorldSeedStore,
    worldLayoutStore?: SemanticLayoutStore,
    story?: Story,
    readingDirector?: Pick<ReadingDirector, 'resolveMap' | 'consumeMap'>,
    private readonly history?: import('../features/world/adapters/LocalWorldHistory.js').LocalWorldHistory,
    cafeNarrator?: Pick<CafeMapNarrator, 'lineFor'>,
    notes?: import('./map/MapHistory.js').TravelNotes,
  ) {
    this.cache = new MapCache(PERSISTENT_CACHE_TTL, cacheStore);
    this.worldSeed = new MapWorldSeed(worldSeedStore);
    this.semanticMap = new SemanticMapFlow(worldLayoutStore);
    this.trigger = required(root, '.map-toggle');
    this.panel = required(root, '.map-panel');
    const filters = required(this.panel, '.map-filters');
    this.mapViewport = new MapViewport(this.panel, {
      openNote: (pageId) => this.openMapNote(pageId),
      say: (message) => this.say(message),
      explore: (zoom, point) => this.regionNavigation?.explore(zoom, point),
    });
    this.readingRoute = new MapReadingRoute(this.panel, {
      readLinks: (notebooks, pages, signal) =>
        readNoteLinksBetween(createSiYuanPost(), notebooks, pages, {
          shouldStop: () => signal.aborted,
        }),
      fitRoute: (points) => this.mapViewport.fitReadingRoute(points),
      openNote: (pageId) => this.openMapNote(pageId),
      onToggle: () => {
        if (!this.readingRoute.active) this.mapViewport.resetView();
        this.refreshReadingMap();
      },
    });
    this.regionNavigation = new MapRegionNavigation(this.panel, this.mapViewport, {
      load: (command, regionId, signal) =>
        this.regionalLoader.load(command, regionId, this.currentAtlas, signal),
      say: (message) => this.say(message),
      onDrawingChange: (regionId) => this.showDrawingOverlays(regionId),
      openNote: (pageId) => this.view.openNote(pageId),
      canExplore: () => this.isOpen && !this.readingRoute.active,
    });
    if (readingDirector)
      this.readingMap = new MapReading(
        this.panel,
        readingDirector,
        story?.readingCharacters() ?? defaultReadingCharacters,
        (pageId) => {
          if (!this.view.openNote(pageId)) return false;
          if (this.mapViewport.isImmersive) this.mapViewport.exitImmersive();
          return true;
        },
        (message) => this.say(message),
        cafeNarrator,
        (id, accept) => this.readingRoute.follow(id, accept),
      );
    this.atlasView = new MapAtlasView(
      this.panel,
      new MapRegionalLoader(this.generator),
      (id) => this.regionNavigation.openRegion(id),
      history,
      notes,
    );
    this.result = new MapResultView(this.panel, this.mapViewport, (svg, chronicle) => {
      this.lastSvg = svg;
      this.evolution.setCurrent(this.lastCommand);
      this.regionNavigation.setWorld(svg, this.storySemantics && this.lastCommand);
      this.atlasView.setWorld({
        svg,
        chronicle,
        title: this.lastCommand?.title,
        command: this.storySemantics && this.lastCommand,
        atlas: this.currentAtlas,
      });
      this.showDrawingOverlays();
    });
    this.exporter = new MapExporter({
      say: (message) => this.say(message),
      setLoading: (value) => this.mapViewport.setLoading(value),
      currentSvg: () => this.lastSvg,
      currentCommand: () => this.lastCommand,
      generate: (command, onProgress) => this.generation.generate(command, { onProgress }),
    });
    this.evolution = new MapEvolutionView(this.panel, this.generator, {
      save: (command) => this.exporter.exportSnapshot(command),
      refresh: async () => {
        if (this.busy) return false;
        await this.open(true);
        return Boolean(this.lastSvg && this.lastCommand?.layout);
      },
    });
    this.filterControls = new MapFilterControls(filters, (atlas) => {
      void this.filterRunner.apply(atlas);
    });
    this.filterRunner = new MapFilterRunner({
      cache: this.cache,
      generation: this.generation,
      isDestroyed: () => this.view.destroyed,
      diagnostic: (event) => this.view.reportDiagnostic(event),
      getAtlas: () => this.currentAtlas,
      getSeed: () => this.worldSeed.seed,
      prepareSemantic: (atlas) => this.semanticMap.prepare(atlas, { persist: false }),
      getFilters: () => ({
        notebooks: this.filterControls.notebooks,
        tags: this.filterControls.tags,
      }),
      setCommand: (command) => {
        this.lastCommand = command;
      },
      setSnapshot: (snapshot) => {
        this.snapshot = snapshot;
        this.storySemantics = this.lastCommand?.semantics;
      },
      setLoading: (value) => this.mapViewport.setLoading(value),
      clear: () => this.clearDrawing(),
      say: (message) => this.say(message),
      show: (svg, pages, references, timings, cached, summary, chronicle) =>
        this.result.show(svg, pages, references, timings, cached, summary, chronicle),
    });
    this.snapshotImporter = new MapSnapshotImporter({
      isBusy: () => this.busy,
      say: (message) => this.say(message),
      abortFilters: () => this.filterRunner.abort(),
      clearAtlas: () => {
        this.currentAtlas = undefined;
      },
      hideFilters: () => this.filterControls.hide(),
      setLoading: (value) => this.mapViewport.setLoading(value),
      generation: this.generation,
      setCommand: (command) => {
        this.lastCommand = command;
      },
      setSnapshot: (snapshot) => {
        this.snapshot = snapshot;
        this.storySemantics = undefined;
      },
      show: (svg, pages, references, timings, cached, summary, chronicle) =>
        this.result.show(svg, pages, references, timings, cached, summary, chronicle),
    });
    this.openFlow = new MapOpenFlow({
      cache: this.cache,
      generation: this.generation,
      worldSeed: this.worldSeed,
      semanticMap: this.semanticMap,
      isDestroyed: () => this.view.destroyed,
      diagnostic: (event) => this.view.reportDiagnostic(event),
      say: (message) => this.say(message),
      show: (svg, pages, references, timings, cached, summary, chronicle) =>
        this.result.show(svg, pages, references, timings, cached, summary, chronicle),
      setCommand: (command) => {
        this.lastCommand = command;
      },
      setSnapshot: (snapshot) => {
        this.snapshot = snapshot;
        this.storySemantics = this.lastCommand?.semantics;
      },
      setAtlas: (atlas) => {
        this.currentAtlas = atlas;
      },
      observeWorld: (atlas) => history?.index(atlas),
      renderFilters: (atlas) => this.filterControls.render(atlas),
      hideFilters: () => this.filterControls.hide(),
      setLoading: (value) => this.mapViewport.setLoading(value),
      clear: () => this.clearDrawing(),
      scheduleRefresh: (plan) => this.scheduleRefresh(plan),
      markRefreshed: () => {
        this.refreshDirty = false;
      },
    });
    this.actions = new MapActions(
      this.panel,
      () => this.exporter.exportImage(),
      () => this.evolution.open(),
    );
    required(this.panel, '[data-close]').onclick = () => this.close(true);
    this.trigger.onclick = () => {
      if (this.isOpen) this.close(true);
      else void this.open();
    };
    this.devApi = installMapDevApi({
      refresh: () => {
        if (this.busy) {
          this.say('正在读取笔记，请稍后再刷新。');
          return;
        }
        void this.open(true);
      },
      resetView: () => this.mapViewport.resetView(),
      exportSvg: () => this.exporter.exportSvg(),
      exportPng: () => void this.exporter.exportPng(),
      exportLarge: () => void this.exporter.exportLargeSvg(),
      exportSnapshot: () => this.exporter.exportSnapshot(),
      importSnapshot: (value) => void this.snapshotImporter.import(value),
      print: () => this.exporter.printMap(),
      toggleFullscreen: () => this.mapViewport.setImmersive(!this.mapViewport.isImmersive),
      filters: this.filterControls,
      getAtlas: () => this.currentAtlas,
      say: (message) => this.say(message),
      setMapMode: (mode) => {
        this.semanticMap.setEnabled(mode === 'semantic');
        mapDebug('dev:map-mode', { mode });
        this.say(`下次刷新生效：${mode === 'semantic' ? '语义优先' : 'Seed-first'}地图。`);
      },
      getMapMode: () => this.semanticMap.mode,
    });
  }

  private openMapNote(pageId: string): boolean {
    const opened = this.view.openNote(pageId);
    if (opened && this.readingRoute.active) {
      this.readingRoute.opened(pageId);
      this.mapViewport.exitImmersive();
    }
    return opened;
  }

  private showDrawingOverlays(regionId?: string): void {
    this.view.sky.visitRegion(regionId);
    this.readingRoute.setDrawing(this.storySemantics, regionId);
    this.refreshReadingMap();
  }

  private refreshReadingMap(): void {
    const semantics =
      this.isOpen && !this.mapViewport.isRegionFocused && !this.readingRoute.active
        ? this.storySemantics
        : undefined;
    void this.readingMap?.show(this.mapViewport.stageElement, semantics);
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  private say(message: string): void {
    this.result.say(message);
  }

  private clearDrawing(): void {
    this.atlasView.setWorld(undefined);
    this.evolution.setCurrent(undefined);
    this.regionNavigation.clear();
    this.readingRoute.clear();
    this.readingMap?.clear();
    this.mapViewport.clear();
  }

  private reveal(): void {
    this.trigger.setAttribute('aria-expanded', 'true');
    this.panel.hidden = false;
    this.onToggle(true);
    this.mapViewport.stageElement.focus({ preventScroll: true });
  }

  exitImmersive(): boolean {
    return this.mapViewport.exitImmersive();
  }

  // --- Panel lifecycle ----------------------------------------------------
  async open(force = false): Promise<void> {
    return this.runOpen(force, false);
  }

  private scheduleRefresh(plan: MapRefreshPlan): void {
    this.clearRefreshTimer();
    this.refreshDirty = plan.action === 'schedule';
    if (plan.action !== 'schedule') return;
    const delay = Math.max(0, plan.delayMs);
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = undefined;
      if (!this.isOpen || this.busy || this.view.destroyed) return;
      void this.runOpen(true, true).finally(() => {
        this.refreshDirty = false;
      });
    }, delay);
  }

  private clearRefreshTimer(): void {
    if (this.refreshTimer === undefined) return;
    window.clearTimeout(this.refreshTimer);
    this.refreshTimer = undefined;
  }

  private async runOpen(force: boolean, background: boolean): Promise<void> {
    this.clearRefreshTimer();
    if (
      !force &&
      !this.refreshDirty &&
      this.snapshot &&
      Date.now() - this.snapshot.storedAt <= SNAPSHOT_TTL
    ) {
      mapDebug('snapshot-hit', { pages: this.snapshot.pages });
      this.view.reportDiagnostic({
        event: 'map',
        phase: 'cache',
        outcome: 'ok',
        durationMs: 0,
        cached: true,
        pages: this.snapshot.pages,
        references: this.snapshot.references,
      });
      this.reveal();
      this.result.showSnapshot(this.snapshot);
      return;
    }
    if (this.busy) {
      mapDebug('background-wait', { hasSnapshot: Boolean(this.snapshot) });
      this.reveal();
      if (this.snapshot) {
        this.result.showSnapshot(this.snapshot);
      } else {
        this.mapViewport.setLoading(true);
        this.say('正在后台准备地图……');
      }
      return;
    }
    if (background) {
      mapDebug('refresh-started', { hasSnapshot: Boolean(this.snapshot) });
    }
    this.filterRunner.abort();
    if (!background) {
      this.atlasView.setWorld(undefined);
      this.evolution.setCurrent(undefined);
      this.currentAtlas = undefined;
      this.filterControls.hide();
      this.lastCommand = undefined;
    }
    const run = ++this.run;
    const controller = new AbortController();
    this.controller = controller;
    const active = () => run === this.run && !this.view.destroyed && !controller.signal.aborted;
    this.busy = true;
    this.trigger.disabled = true;
    if (background) {
      this.say('正在更新地图……');
    } else {
      this.reveal();
      this.mapViewport.setLoading(true);
      this.lastSvg = undefined;
      this.say('正在检查地图缓存……');
    }
    try {
      await this.openFlow.open(force, active, controller.signal, {
        preserveOnFailure: background,
      });
    } finally {
      if (run === this.run) {
        this.busy = false;
        this.trigger.disabled = false;
      }
    }
  }

  // --- Close and teardown -------------------------------------------------
  closeActions(restoreFocus = false): boolean {
    return this.actions.close(restoreFocus);
  }

  close(restoreFocus = false): boolean {
    this.closeActions();
    this.atlasView.close();
    this.evolution.close();
    this.clearRefreshTimer();
    if (this.mapViewport.isImmersive) this.mapViewport.exitImmersive();
    this.mapViewport.cancelPendingClick();
    this.trigger.disabled = false;
    this.mapViewport.setLoading(false);
    this.lastSvg = undefined;
    this.mapViewport.resetView();
    if (this.panel.hidden) return false;
    this.panel.hidden = true;
    this.trigger.setAttribute('aria-expanded', 'false');
    this.clearDrawing();
    this.onToggle(false);
    if (restoreFocus) this.trigger.focus();
    return true;
  }

  destroy(): void {
    this.history?.stop();
    this.atlasView.close();
    this.evolution.close();
    this.clearRefreshTimer();
    const global = globalThis as { __gamifyMapDev?: MapDevApi };
    if (global.__gamifyMapDev === this.devApi) delete global.__gamifyMapDev;
    this.devApi = undefined;
    this.run++;
    this.controller?.abort();
    this.controller = undefined;
    this.busy = false;
    this.generation.terminate();
    this.regionNavigation.clear();
    this.readingRoute.clear();
    this.regionalLoader.terminate();
    this.cache.clear();
    this.filterRunner.abort();
    this.currentAtlas = undefined;
    this.filterControls.hide();
    this.lastCommand = undefined;
    this.snapshot = undefined;
    this.storySemantics = undefined;
    this.panel.hidden = true;
    this.readingMap?.clear();
    this.mapViewport.destroy();
    this.trigger.disabled = false;
    this.trigger.onclick = null;
  }
}
