/**
 * Note-driven world map panel.
 *
 * Responsibilities: panel lifecycle, cache/generation hand-off and the
 * developer-only `window.__gamifyMapDev` API. Collection and generation
 * orchestration live in `map/MapOpenFlow`; view interaction, export and
 * filters live in sibling `map/` modules. Map algorithms stay in
 * `src/features/world/`.
 */
import { required } from './elements.js';
import type { GamifyView } from './GamifyView.js';
import { MapExporter } from './map/MapExporter.js';
import { installMapDevApi } from './map/MapDevApiController.js';
import { MapOpenFlow } from './map/MapOpenFlow.js';
import { MapFilterControls } from './map/MapFilterControls.js';
import { MapFilterRunner } from './map/MapFilterRunner.js';
import { MapSnapshotImporter } from './map/MapSnapshotImporter.js';
import { MapViewport } from './map/MapViewport.js';
import { MapRegionNavigation } from './map/MapRegionNavigation.js';
import { MapReadingRoute } from './map/MapReadingRoute.js';
import { readRegionalMap } from '../features/world/adapters/siyuan/ReadRegionalMap.js';
import {
  createSiYuanPost,
  readNoteLinksBetween,
} from '../features/world/adapters/siyuan/NoteAtlasCollector.js';
import { SemanticMapFlow } from './map/SemanticMapFlow.js';
import { MapWorldSeed } from './map/MapWorldSeed.js';
import { MapResultView } from './map/MapResultView.js';
import { MapStory } from './map/MapStory.js';
import { MapReading } from './map/MapReading.js';
import type { ReadingDirector } from '../features/story/application/ReadingDirector.js';
import { defaultReadingCharacters } from '../features/story/presentation/readingCopy.js';
import type { Story } from '../features/story/application/Story.js';
import type { MapDevApi, MapPanelToggle, MapSnapshot } from './map/types.js';
import { MapCache, type MapCacheStore } from '../features/world/application/cache/MapCache.js';
import type { MapRefreshPlan } from '../features/world/application/cache/MapRefreshPolicy.js';
import type { ChronicleFacts } from '../features/world/application/chronicle/ChronicleFacts.js';
import type { Timings } from '../features/world/application/shared/GenerationTelemetry.js';
import type { NoteAtlas } from '../features/world/domain/NoteAtlas.js';
import type { WorldSeedStore } from '../features/world/application/world/WorldSeed.js';
import type { SemanticLayoutStore } from '../features/world/application/semantics/layout/SemanticLayoutRepository.js';
import {
  createWorldMapGenerator,
  WorldWorkerClient,
  type GenerateWorldMapCommand,
} from '../features/world/index.js';
import { mapDebug } from './MapDebug.js';

const SNAPSHOT_TTL = 5 * 60_000;
const PERSISTENT_CACHE_TTL = 30 * 24 * 60 * 60_000;
/** Inline panel in the main card that renders a note-driven FancyWorld map. */
export class MapPanel {
  private readonly trigger: HTMLButtonElement;
  private readonly panel: HTMLElement;
  private readonly mapViewport: MapViewport;
  private readonly regionNavigation: MapRegionNavigation;
  private readonly readingRoute: MapReadingRoute;
  private readonly result: MapResultView;
  private readonly storyMap?: MapStory;
  private readonly readingMap?: MapReading;
  private storySemantics?: GenerateWorldMapCommand['semantics'];
  private readonly exporter: MapExporter;
  private readonly filterControls: MapFilterControls;
  private readonly filterRunner: MapFilterRunner;
  private readonly snapshotImporter: MapSnapshotImporter;
  private readonly generator = createWorldMapGenerator();
  private readonly worker = new WorldWorkerClient();
  private readonly regionWorker = new WorldWorkerClient();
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
    private readonly root: ShadowRoot,
    private readonly view: GamifyView,
    private readonly onToggle: MapPanelToggle,
    cacheStore?: MapCacheStore,
    worldSeedStore?: WorldSeedStore,
    worldLayoutStore?: SemanticLayoutStore,
    story?: Story,
    readingDirector?: Pick<ReadingDirector, 'resolveMap' | 'consumeMap'>,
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
        this.refreshStory();
      },
    });
    this.regionNavigation = new MapRegionNavigation(this.panel, this.mapViewport, {
      load: async (command, regionId, signal) => {
        const region = await readRegionalMap(
          createSiYuanPost(),
          regionId,
          command.semantics?.settlements ?? [],
          this.currentAtlas,
          { shouldStop: () => signal.aborted },
        );
        try {
          const generated = await this.regionWorker.generate(command, { signal, region });
          if (generated) return { ...generated, notes: region.notes };
        } catch (error) {
          if (signal.aborted) throw error;
        }
        const generated = await this.generator.generateAsync(command, { signal, region });
        return { ...generated, notes: region.notes };
      },
      say: (message) => this.say(message),
      onDrawingChange: (regionId) => this.showDrawingOverlays(regionId),
      openNote: (pageId) => this.view.openNote(pageId),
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
      );
    else if (story)
      this.storyMap = new MapStory(this.panel, story, (pageId) => {
        if (!this.view.openNote(pageId)) return false;
        if (this.mapViewport.isImmersive) this.mapViewport.exitImmersive();
        return true;
      });
    this.result = new MapResultView(this.panel, this.mapViewport, (svg) => {
      this.lastSvg = svg;
      this.regionNavigation.setWorld(svg, this.storySemantics && this.lastCommand);
      this.showDrawingOverlays();
    });
    this.exporter = new MapExporter({
      say: (message) => this.say(message),
      setLoading: (value) => this.mapViewport.setLoading(value),
      currentSvg: () => this.lastSvg,
      currentCommand: () => this.lastCommand,
      generate: (command, onProgress) => this.generateCommand(command, onProgress),
    });
    this.filterControls = new MapFilterControls(filters, (atlas) => {
      void this.filterRunner.apply(atlas);
    });
    this.filterRunner = new MapFilterRunner({
      cache: this.cache,
      worker: this.worker,
      generator: this.generator,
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
      worker: this.worker,
      generator: this.generator,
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
      worker: this.worker,
      generator: this.generator,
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
      renderFilters: (atlas) => this.filterControls.render(atlas),
      hideFilters: () => this.filterControls.hide(),
      setLoading: (value) => this.mapViewport.setLoading(value),
      clear: () => this.clearDrawing(),
      clearChronicle: () => this.result.clearChronicle(),
      scheduleRefresh: (plan) => this.scheduleRefresh(plan),
      markRefreshed: () => {
        this.refreshDirty = false;
      },
    });
    required(this.panel, '[data-export-image]').onclick = () => this.exporter.exportImage();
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
    if (opened && this.readingRoute.active) this.mapViewport.exitImmersive();
    return opened;
  }

  private showDrawingOverlays(regionId?: string): void {
    this.readingRoute.setDrawing(this.storySemantics, regionId);
    this.refreshStory();
  }

  refreshStory(): void {
    const semantics =
      this.isOpen && !this.mapViewport.isRegionFocused && !this.readingRoute.active
        ? this.storySemantics
        : undefined;
    if (this.readingMap) {
      void this.readingMap.show(this.mapViewport.stageElement, semantics);
      return;
    }
    this.storyMap?.show(this.mapViewport.stageElement, semantics);
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  private say(message: string): void {
    this.result.say(message);
  }

  private clearDrawing(): void {
    this.regionNavigation.clear();
    this.readingRoute.clear();
    this.readingMap?.clear();
    this.storyMap?.clear();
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
      this.result.show(
        this.snapshot.svg,
        this.snapshot.pages,
        this.snapshot.references,
        this.snapshot.timings,
        true,
        this.snapshot.summary,
        this.snapshot.chronicle,
      );
      return;
    }
    if (this.busy) {
      mapDebug('background-wait', { hasSnapshot: Boolean(this.snapshot) });
      this.reveal();
      if (this.snapshot) {
        this.result.show(
          this.snapshot.svg,
          this.snapshot.pages,
          this.snapshot.references,
          this.snapshot.timings,
          true,
          this.snapshot.summary,
          this.snapshot.chronicle,
        );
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

  private async generateCommand(
    command: GenerateWorldMapCommand,
    onProgress: (message: string) => void,
  ): Promise<{ svg: string; timings: Timings; chronicleFacts: ChronicleFacts }> {
    let generated = await this.worker.generate(command, { onProgress });
    if (!generated) generated = await this.generator.generateAsync(command, { onProgress });
    return generated;
  }

  // --- Close and teardown -------------------------------------------------
  close(restoreFocus = false): boolean {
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
    this.result.clearChronicle();
    this.onToggle(false);
    if (restoreFocus) this.trigger.focus();
    return true;
  }

  destroy(): void {
    this.clearRefreshTimer();
    const global = globalThis as { __gamifyMapDev?: MapDevApi };
    if (global.__gamifyMapDev === this.devApi) delete global.__gamifyMapDev;
    this.devApi = undefined;
    this.run++;
    this.controller?.abort();
    this.controller = undefined;
    this.busy = false;
    this.worker.terminate();
    this.regionNavigation.clear();
    this.readingRoute.clear();
    this.regionWorker.terminate();
    this.cache.clear();
    this.filterRunner.abort();
    this.currentAtlas = undefined;
    this.filterControls.hide();
    this.lastCommand = undefined;
    this.snapshot = undefined;
    this.storySemantics = undefined;
    this.panel.hidden = true;
    this.readingMap?.clear();
    this.storyMap?.clear();
    this.result.clearChronicle();
    this.mapViewport.destroy();
    this.trigger.disabled = false;
    this.trigger.onclick = null;
  }
}
