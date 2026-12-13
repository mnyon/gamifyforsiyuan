import type { MapCache } from '../../features/world/application/cache/MapCache.js';
import { mapCacheKey } from '../../features/world/application/cache/MapCache.js';
import type { Timings } from '../../features/world/application/shared/GenerationTelemetry.js';
import type { NoteAtlas } from '../../features/world/domain/NoteAtlas.js';
import {
  createSiYuanPost,
  readNoteLinksBetween,
  toWorldMapCommand,
  type GenerateWorldMapCommand,
  type WorkerGenerateResult,
  type WorldMapGenerator,
} from '../../features/world/index.js';
import type { WorldWorkerClient } from '../../features/world/worker/WorldWorkerClient.js';
import { mapDebug } from '../MapDebug.js';
import { mapErrorKind, mapErrorMessage, type MapErrorPhase } from '../MapError.js';
import { filterAtlas } from '../MapFilter.js';
import type { WorldChronicle } from '../../features/world/application/chronicle/RenderWorldChronicle.js';
import { renderMapChronicle } from './chronicle.js';
import type { MapSnapshot } from './types.js';
import type { SemanticMapPreparation } from './SemanticMapFlow.js';
import type { MapDiagnosticEvent, MapDiagnosticPhase } from '../types.js';

export interface MapFilterRunnerOptions {
  cache: MapCache;
  worker: WorldWorkerClient;
  generator: WorldMapGenerator;
  isDestroyed(): boolean;
  getAtlas(): NoteAtlas | undefined;
  getSeed(): number | undefined;
  prepareSemantic(atlas: NoteAtlas): Promise<SemanticMapPreparation | undefined>;
  diagnostic(event: MapDiagnosticEvent): void;
  getFilters(): { notebooks: ReadonlySet<string>; tags: ReadonlySet<string> };
  setCommand(value: GenerateWorldMapCommand): void;
  setSnapshot(value: MapSnapshot): void;
  setLoading(value: boolean): void;
  clear(): void;
  say(message: string): void;
  show(
    svg: string,
    pages: number,
    references: number,
    timings: Timings,
    cached: boolean,
    summary?: string,
    chronicle?: WorldChronicle,
  ): void;
}

/** Re-runs the map pipeline for a developer filter selection. */
export class MapFilterRunner {
  private controller?: AbortController;
  private run = 0;

  constructor(private readonly options: MapFilterRunnerOptions) {}

  abort(): void {
    this.controller?.abort();
    this.controller = undefined;
    this.run++;
  }

  async apply(atlas: NoteAtlas): Promise<void> {
    const options = this.options;
    const overallStarted = Date.now();
    const report = (
      phase: MapDiagnosticPhase,
      started: number,
      outcome: MapDiagnosticEvent['outcome'],
      detail: Omit<MapDiagnosticEvent, 'event' | 'phase' | 'outcome' | 'durationMs'> = {},
    ) =>
      options.diagnostic({
        event: 'map',
        phase,
        outcome,
        durationMs: Date.now() - started,
        ...detail,
      });
    if (options.getAtlas() !== atlas) return;
    this.controller?.abort();
    const run = ++this.run;
    const controller = new AbortController();
    this.controller = controller;
    const active = () =>
      run === this.run &&
      options.getAtlas() === atlas &&
      !options.isDestroyed() &&
      !controller.signal.aborted;

    const filters = options.getFilters();
    const filterStarted = Date.now();
    const filtered = filterAtlas(atlas, filters.notebooks, filters.tags);
    const pages = filtered.pages;
    if (!pages.length) {
      report('collect', filterStarted, 'ok', { pages: 0 });
      options.clear();
      options.setLoading(false);
      options.say('没有符合筛选的笔记。');
      return;
    }
    report('collect', filterStarted, 'ok', {
      pages: pages.length,
      references: filtered.references.length,
    });

    mapDebug('filter', {
      notebooks: filters.notebooks.size,
      tags: filters.tags.size,
      pages: pages.length,
    });

    options.setLoading(true);
    options.say('正在应用筛选……');
    const progress = (message: string) => {
      if (active()) options.say(message);
    };
    let phase: MapErrorPhase = 'collect';
    try {
      const seed = options.getSeed();
      const initial = toWorldMapCommand(filtered, { width: 640, height: 400, seed });
      const selected = initial.semantics?.settlements.map((settlement) => settlement.pageId) ?? [];
      let references = filtered.references;
      if (!atlas.references.length) {
        const referencesStarted = Date.now();
        options.say(`正在读取筛选后的聚落引用（${selected.length} 个聚落）……`);
        try {
          references = await readNoteLinksBetween(
            createSiYuanPost(),
            filtered.notebooks.map((notebook) => notebook.id),
            selected,
            {
              onProgress: progress,
              shouldStop: () => !active(),
            },
          );
          report('references', referencesStarted, 'ok', { references: references.length });
        } catch (error) {
          if ((error as Error).name === 'AbortError') throw error;
          report('references', referencesStarted, 'failed', { kind: mapErrorKind(error) });
          mapDebug('filter-references-failed', {
            errorKind: mapErrorKind(error),
          });
        }
      }
      if (!active()) return;

      const filteredAtlas: NoteAtlas = {
        ...filtered,
        references,
        referenceCount: references.length,
      };
      const semanticStarted = Date.now();
      const semantic = await options.prepareSemantic(filteredAtlas);
      if (!active()) return;
      report('semantic', semanticStarted, 'ok', {
        mode: semantic ? 'semantic' : 'seed',
      });
      const command = {
        ...toWorldMapCommand(filteredAtlas, { width: 640, height: 400, seed }),
        ...(semantic
          ? {
              layout: semantic.layout,
              terrainConstraints: semantic.constraints,
            }
          : {}),
      };
      options.setCommand(command);
      const cacheKey = mapCacheKey(filteredAtlas, {
        width: 640,
        height: 400,
        seed: command.seed,
        mode: semantic ? 'semantic' : 'seed',
        layoutDigest: semantic?.cacheSignature,
      });
      const cacheStarted = Date.now();
      const cached = await options.cache.load(cacheKey);
      if (!active()) return;
      if (cached) {
        const chronicle = renderMapChronicle(cached.chronicleFacts);
        options.setSnapshot({
          svg: cached.svg,
          timings: cached.timings,
          pages: cached.pages ?? pages.length,
          references: cached.references ?? references.length,
          storedAt: Date.now(),
          chronicle,
        });
        options.show(
          cached.svg,
          cached.pages ?? pages.length,
          cached.references ?? references.length,
          cached.timings,
          true,
          undefined,
          chronicle,
        );
        report('cache', cacheStarted, 'ok', {
          cached: true,
          pages: cached.pages ?? pages.length,
          references: cached.references ?? references.length,
        });
        return;
      }
      report('cache', cacheStarted, 'ok', {
        cached: false,
        pages: pages.length,
        references: references.length,
      });

      phase = 'generate';
      const generateStarted = Date.now();
      let generated: WorkerGenerateResult | undefined;
      try {
        generated = await options.worker.generate(command, {
          signal: controller.signal,
          onProgress: progress,
        });
      } catch (error) {
        if ((error as Error).name === 'AbortError') throw error;
      }
      if (!active()) return;
      if (!generated) {
        generated = await options.generator.generateAsync(command, {
          signal: controller.signal,
          onProgress: progress,
        });
      }
      if (!active()) return;

      const { svg, timings } = generated;
      report('generate', generateStarted, 'ok', {
        mode: semantic ? 'semantic' : 'seed',
        pages: pages.length,
        references: references.length,
      });
      const chronicle = renderMapChronicle(generated.chronicleFacts);
      const renderStarted = Date.now();
      options.setSnapshot({
        svg,
        timings,
        pages: pages.length,
        references: references.length,
        storedAt: Date.now(),
        chronicle,
      });
      options.show(svg, pages.length, references.length, timings, false, undefined, chronicle);
      report('render', renderStarted, 'ok', {
        pages: pages.length,
        references: references.length,
      });
      void options.cache.save(
        cacheKey,
        svg,
        timings,
        Date.now(),
        command,
        generated.chronicleFacts,
        pages.length,
        references.length,
      );
    } catch (error) {
      if (!active()) return;
      report(phase, overallStarted, 'failed', { kind: mapErrorKind(error) });
      options.setLoading(false);
      options.say(mapErrorMessage(error, { phase }));
    }
  }
}
