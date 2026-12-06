/**
 * Note-driven world map panel.
 *
 * Responsibilities: cache/fingerprint decisions, collection/generation
 * orchestration, status and the developer-only `window.__gamifyMapDev` API.
 * View interaction, export and filter UI live in sibling `map/` modules. Map
 * algorithms stay in `src/features/world/`.
 */
import { required } from './elements.js';
import type { GamifyView } from './GamifyView.js';
import { MapExporter } from './map/MapExporter.js';
import { MapFilterControls } from './map/MapFilterControls.js';
import { MapFilterRunner } from './map/MapFilterRunner.js';
import { MapSnapshotImporter } from './map/MapSnapshotImporter.js';
import { MapViewport } from './map/MapViewport.js';
import { MapResultView } from './map/MapResultView.js';
import { renderMapChronicle } from './map/chronicle.js';
import type { MapDevApi, MapPanelToggle, MapSnapshot } from './map/types.js';
import {
  MapCache,
  mapFingerprintCacheKey,
  mapCacheKey,
  type MapCacheStore,
} from '../features/world/application/cache/MapCache.js';
import { mapErrorMessage, type MapErrorPhase } from './MapError.js';
import { mapDebug } from './MapDebug.js';
import type { Timings } from '../features/world/application/shared/GenerationTelemetry.js';
import type { NoteAtlas } from '../features/world/domain/NoteAtlas.js';
import type { ChronicleFacts } from '../features/world/application/chronicle/ChronicleFacts.js';
import {
  collectNoteAtlas,
  createSiYuanPost,
  createWorldMapGenerator,
  readNoteAtlasFingerprint,
  readNoteLinksBetween,
  toWorldMapCommand,
  WorldWorkerClient,
  type GenerateWorldMapCommand,
} from '../features/world/index.js';

const SNAPSHOT_TTL = 5 * 60_000;
const PERSISTENT_CACHE_TTL = 30 * 24 * 60 * 60_000;
/** Inline panel in the main card that renders a note-driven FancyWorld map. */
export class MapPanel {
  private readonly trigger: HTMLButtonElement;
  private readonly panel: HTMLElement;
  private readonly mapViewport: MapViewport;
  private readonly result: MapResultView;
  private readonly exporter: MapExporter;
  private readonly filterControls: MapFilterControls;
  private readonly filterRunner: MapFilterRunner;
  private readonly snapshotImporter: MapSnapshotImporter;
  private readonly generator = createWorldMapGenerator();
  private readonly worker = new WorldWorkerClient();
  private readonly cache: MapCache;
  private busy = false;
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
  ) {
    this.cache = new MapCache(PERSISTENT_CACHE_TTL, cacheStore);
    this.trigger = required(root, '.map-toggle');
    this.panel = required(root, '.map-panel');
    const filters = required(this.panel, '.map-filters');
    this.mapViewport = new MapViewport(this.panel, {
      openNote: (pageId) => this.view.openNote(pageId),
      say: (message) => this.say(message),
    });
    this.result = new MapResultView(this.panel, this.mapViewport, (svg) => {
      this.lastSvg = svg;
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
      getAtlas: () => this.currentAtlas,
      getFilters: () => ({
        notebooks: this.filterControls.notebooks,
        tags: this.filterControls.tags,
      }),
      setCommand: (command) => {
        this.lastCommand = command;
      },
      setSnapshot: (snapshot) => {
        this.snapshot = snapshot;
      },
      setLoading: (value) => this.mapViewport.setLoading(value),
      clear: () => this.mapViewport.clear(),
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
      },
      show: (svg, pages, references, timings, cached, summary, chronicle) =>
        this.result.show(svg, pages, references, timings, cached, summary, chronicle),
    });
    required(this.panel, '[data-export-image]').onclick = () => this.exporter.exportImage();
    required(this.panel, '[data-close]').onclick = () => this.close(true);
    this.trigger.onclick = () => {
      if (this.isOpen) this.close(true);
      else void this.open();
    };
    this.devApi = {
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
      showFilters: (show = true) => {
        this.filterControls.show(show);
        mapDebug('dev:show-filters', { show });
      },
      filters: () => (this.currentAtlas ? this.filterControls.options(this.currentAtlas) : null),
      setFilters: (notebooks, tags) => {
        const atlas = this.currentAtlas;
        if (!atlas) {
          this.say('请先生成或刷新地图。');
          return;
        }
        mapDebug('dev:set-filters', {
          notebooks: [...(notebooks ?? atlas.notebooks.map((notebook) => notebook.id))],
          tags: [...(tags ?? [])],
        });
        this.filterControls.set(atlas, notebooks, tags);
      },
    };
    (globalThis as { __gamifyMapDev?: MapDevApi }).__gamifyMapDev = this.devApi;
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  private say(message: string): void {
    this.result.say(message);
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

  // --- Developer filters / generation and display -------------------------
  // --- Panel lifecycle ----------------------------------------------------

  async open(force = false): Promise<void> {
    if (!force && this.snapshot && Date.now() - this.snapshot.storedAt <= SNAPSHOT_TTL) {
      mapDebug('snapshot-hit', { pages: this.snapshot.pages });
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
    this.filterRunner.abort();
    this.currentAtlas = undefined;
    this.filterControls.hide();
    this.lastCommand = undefined;
    const run = ++this.run;
    const controller = new AbortController();
    this.controller = controller;
    const active = () => run === this.run && !this.view.destroyed && !controller.signal.aborted;
    this.busy = true;
    this.trigger.disabled = true;
    this.reveal();
    this.mapViewport.setLoading(true);
    this.lastSvg = undefined;
    this.say('正在检查地图缓存……');
    let phase: MapErrorPhase = 'collect';

    try {
      const post = createSiYuanPost();
      const progress = (message: string) => {
        if (active()) this.say(message);
      };
      let fingerprintKey: string | undefined;
      try {
        const fingerprint = await readNoteAtlasFingerprint(post, {
          shouldStop: () => !active(),
        });
        if (!active()) return;
        fingerprintKey = mapFingerprintCacheKey(fingerprint.digest, {
          width: 640,
          height: 400,
        });
        if (!force) {
          const cached = await this.cache.load(fingerprintKey);
          if (!active()) return;
          if (cached) {
            this.lastCommand = cached.command;
            const chronicle = renderMapChronicle(cached.chronicleFacts);
            this.snapshot = {
              svg: cached.svg,
              timings: cached.timings,
              pages: fingerprint.pageCount,
              references: fingerprint.referenceCount,
              storedAt: Date.now(),
              chronicle,
            };
            this.result.show(
              cached.svg,
              fingerprint.pageCount,
              fingerprint.referenceCount,
              cached.timings,
              true,
              undefined,
              chronicle,
            );
            mapDebug('fingerprint-cache-hit', {
              pages: fingerprint.pageCount,
              references: fingerprint.referenceCount,
            });
            return;
          }
        }
        mapDebug('fingerprint-miss', {
          pages: fingerprint.pageCount,
          references: fingerprint.referenceCount,
          forced: force,
        });
      } catch (error) {
        if ((error as Error).name === 'AbortError') throw error;
        // Fingerprinting is an optimisation. Older kernels or unusual
        // workspaces must still be able to collect and generate normally.
        mapDebug('fingerprint-failed', {
          message: error instanceof Error ? error.message : String(error),
        });
      }
      if (!active()) return;

      this.say('正在采集思源笔记……');
      const atlas = await collectNoteAtlas(post, {
        references: 'summary',
        onProgress: progress,
        shouldStop: () => !active(),
      });
      if (!active()) return;
      if (!atlas.pages.length) {
        this.mapViewport.clear();
        this.result.clearChronicle();
        this.mapViewport.setLoading(false);
        this.currentAtlas = undefined;
        this.filterControls.hide();
        this.say('没有采集到笔记，无法生成地图。');
        return;
      }
      this.currentAtlas = atlas;
      this.filterControls.render(atlas);

      const initial = toWorldMapCommand(atlas, { width: 640, height: 400 });
      const cacheKey = mapCacheKey(atlas, {
        width: 640,
        height: 400,
        seed: initial.seed,
      });
      const cached = force ? undefined : await this.cache.load(cacheKey);
      if (!active()) return;
      if (cached) {
        this.lastCommand = cached.command;
        const chronicle = renderMapChronicle(cached.chronicleFacts);
        this.snapshot = {
          svg: cached.svg,
          timings: cached.timings,
          pages: atlas.pages.length,
          references: atlas.referenceCount ?? atlas.references.length,
          storedAt: Date.now(),
          chronicle,
        };
        this.result.show(
          cached.svg,
          atlas.pages.length,
          atlas.referenceCount ?? atlas.references.length,
          cached.timings,
          true,
          undefined,
          chronicle,
        );
        if (fingerprintKey)
          void this.cache.save(
            fingerprintKey,
            cached.svg,
            cached.timings,
            Date.now(),
            cached.command,
            cached.chronicleFacts,
          );
        return;
      }

      const selected = initial.semantics?.settlements.map((settlement) => settlement.pageId) ?? [];
      this.say(`正在读取聚落之间的引用（${selected.length} 个聚落）……`);
      const references = await readNoteLinksBetween(
        post,
        atlas.notebooks.map((notebook) => notebook.id),
        selected,
        {
          onProgress: progress,
          shouldStop: () => !active(),
        },
      );
      if (!active()) return;

      this.say(`正在生成地图（${atlas.pages.length} 篇笔记）……`);
      phase = 'generate';
      const command = toWorldMapCommand({ ...atlas, references }, { width: 640, height: 400 });
      this.lastCommand = command;
      const generationProgress = (message: string) => {
        if (active()) this.say(message);
      };
      let generated: { svg: string; timings: Timings; chronicleFacts: ChronicleFacts } | undefined;
      try {
        generated = await this.worker.generate(command, {
          signal: controller.signal,
          onProgress: generationProgress,
        });
      } catch (error) {
        if ((error as Error).name === 'AbortError') throw error;
      }
      if (!active()) return;
      if (!generated) {
        generated = await this.generator.generateAsync(command, {
          signal: controller.signal,
          onProgress: generationProgress,
        });
      }
      if (!active()) return;

      const { svg, timings } = generated;
      const chronicle = renderMapChronicle(generated.chronicleFacts);
      this.snapshot = {
        svg,
        timings,
        pages: atlas.pages.length,
        references: atlas.referenceCount ?? atlas.references.length,
        storedAt: Date.now(),
        chronicle,
      };
      this.result.show(
        svg,
        atlas.pages.length,
        atlas.referenceCount ?? atlas.references.length,
        timings,
        false,
        undefined,
        chronicle,
      );
      void this.cache.save(
        fingerprintKey ?? cacheKey,
        svg,
        timings,
        Date.now(),
        command,
        generated.chronicleFacts,
      );
    } catch (error) {
      if (!active()) return;
      this.mapViewport.clear();
      this.result.clearChronicle();
      this.mapViewport.setLoading(false);
      this.lastSvg = undefined;
      this.say(
        mapErrorMessage(error, {
          phase,
        }),
      );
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
    if (this.mapViewport.isImmersive) this.mapViewport.exitImmersive();
    this.mapViewport.cancelPendingClick();
    this.trigger.disabled = false;
    this.mapViewport.setLoading(false);
    this.lastSvg = undefined;
    this.mapViewport.resetView();
    if (this.panel.hidden) return false;
    this.panel.hidden = true;
    this.trigger.setAttribute('aria-expanded', 'false');
    this.mapViewport.clear();
    this.result.clearChronicle();
    this.onToggle(false);
    if (restoreFocus) this.trigger.focus();
    return true;
  }

  destroy(): void {
    const global = globalThis as { __gamifyMapDev?: MapDevApi };
    if (global.__gamifyMapDev === this.devApi) delete global.__gamifyMapDev;
    this.devApi = undefined;
    this.run++;
    this.controller?.abort();
    this.controller = undefined;
    this.busy = false;
    this.worker.terminate();
    this.cache.clear();
    this.filterRunner.abort();
    this.currentAtlas = undefined;
    this.filterControls.hide();
    this.lastCommand = undefined;
    this.snapshot = undefined;
    this.panel.hidden = true;
    this.result.clearChronicle();
    this.mapViewport.destroy();
    this.trigger.disabled = false;
    this.trigger.onclick = null;
  }
}
