import type { NoteAtlas } from '../../features/world/domain/NoteAtlas.js';
import type { ChronicleFacts } from '../../features/world/application/chronicle/ChronicleFacts.js';
import type { WorldChronicle } from '../../features/world/application/chronicle/RenderWorldChronicle.js';
import type { Timings } from '../../features/world/application/shared/GenerationTelemetry.js';
import type { MapCache } from '../../features/world/application/cache/MapCache.js';
import {
  mapCacheKey,
  mapFingerprintCacheKey,
} from '../../features/world/application/cache/MapCache.js';
import { mapErrorKind, mapErrorMessage, type MapErrorPhase } from '../MapError.js';
import { mapDebug } from '../MapDebug.js';
import {
  collectNoteAtlas,
  createSiYuanPost,
  readNoteAtlasFingerprint,
  readNoteLinksBetween,
  toWorldMapCommand,
  type GenerateWorldMapCommand,
  type WorldMapGenerator,
} from '../../features/world/index.js';
import type { WorldWorkerClient } from '../../features/world/worker/WorldWorkerClient.js';
import type { MapSnapshot } from './types.js';
import type { MapDiagnosticEvent, MapDiagnosticPhase } from '../types.js';
import { renderMapChronicle } from './chronicle.js';
import type { MapWorldSeed } from './MapWorldSeed.js';
import type { SemanticMapFlow } from './SemanticMapFlow.js';

export interface MapOpenFlowOptions {
  cache: MapCache;
  worker: WorldWorkerClient;
  generator: WorldMapGenerator;
  worldSeed: MapWorldSeed;
  semanticMap: SemanticMapFlow;
  isDestroyed(): boolean;
  diagnostic(event: MapDiagnosticEvent): void;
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
  setCommand(command?: GenerateWorldMapCommand): void;
  setSnapshot(snapshot: MapSnapshot): void;
  setAtlas(atlas: NoteAtlas | undefined): void;
  renderFilters(atlas: NoteAtlas): void;
  hideFilters(): void;
  setLoading(value: boolean): void;
  clear(): void;
  clearChronicle(): void;
}

type Chronicle = WorldChronicle | undefined;

function snapshot(
  svg: string,
  timings: Timings,
  pages: number,
  references: number,
  chronicle: Chronicle,
): MapSnapshot {
  return { svg, timings, pages, references, storedAt: Date.now(), chronicle };
}

/** Collection, cache and generation orchestration for one map open. */
export class MapOpenFlow {
  constructor(private readonly options: MapOpenFlowOptions) {}

  async open(force: boolean, active: () => boolean, signal: AbortSignal): Promise<void> {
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
    let phase: MapErrorPhase = 'collect';
    try {
      const seedStarted = Date.now();
      const seedState = await options.worldSeed.loadOrCreate();
      report('seed', seedStarted, seedState.enabled ? 'ok' : 'failed');
      if (!active()) return;
      const semanticStarted = Date.now();
      const semanticCache = await options.semanticMap.cacheOptions();
      report('semantic', semanticStarted, 'ok', { mode: semanticCache.mode });
      if (!active()) return;
      const post = createSiYuanPost();
      const progress = (message: string) => {
        if (active()) options.say(message);
      };
      let fingerprintKey: string | undefined;
      let fingerprintDigest: string | undefined;
      const fingerprintStarted = Date.now();
      try {
        const fingerprint = await readNoteAtlasFingerprint(post, {
          shouldStop: () => !active(),
        });
        if (!active()) return;
        fingerprintDigest = fingerprint.digest;
        report('fingerprint', fingerprintStarted, 'ok', {
          pages: fingerprint.pageCount,
          references: fingerprint.referenceCount,
        });
        fingerprintKey = mapFingerprintCacheKey(fingerprint.digest, {
          width: 640,
          height: 400,
          seed: seedState.seed,
          ...semanticCache,
        });
        if (!force) {
          const cacheStarted = Date.now();
          const cached = await options.cache.load(fingerprintKey);
          if (!active()) return;
          if (cached) {
            options.setCommand(cached.command);
            const chronicle = renderMapChronicle(cached.chronicleFacts);
            const next = snapshot(
              cached.svg,
              cached.timings,
              fingerprint.pageCount,
              fingerprint.referenceCount,
              chronicle,
            );
            options.setSnapshot(next);
            options.show(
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
            report('cache', cacheStarted, 'ok', {
              cached: true,
              pages: fingerprint.pageCount,
              references: fingerprint.referenceCount,
            });
            return;
          }
          report('cache', cacheStarted, 'ok', {
            cached: false,
            pages: fingerprint.pageCount,
            references: fingerprint.referenceCount,
          });
        }
        mapDebug('fingerprint-miss', {
          pages: fingerprint.pageCount,
          references: fingerprint.referenceCount,
          forced: force,
        });
      } catch (error) {
        if ((error as Error).name === 'AbortError') throw error;
        report('fingerprint', fingerprintStarted, 'failed', { kind: mapErrorKind(error) });
        mapDebug('fingerprint-failed', {
          message: error instanceof Error ? error.message : String(error),
        });
      }
      if (!active()) return;

      options.say('正在采集思源笔记……');
      const collectStarted = Date.now();
      const atlas = await collectNoteAtlas(post, {
        references: 'summary',
        onProgress: progress,
        shouldStop: () => !active(),
      });
      if (!active()) return;
      report('collect', collectStarted, 'ok', {
        pages: atlas.pages.length,
        references: atlas.referenceCount ?? atlas.references.length,
      });
      if (!atlas.pages.length) {
        options.clear();
        options.clearChronicle();
        options.setLoading(false);
        options.setAtlas(undefined);
        options.hideFilters();
        options.say('没有采集到笔记，无法生成地图。');
        return;
      }
      options.setAtlas(atlas);
      options.renderFilters(atlas);

      const initial = toWorldMapCommand(atlas, {
        width: 640,
        height: 400,
        seed: seedState.seed,
      });
      const cacheKey = mapCacheKey(atlas, {
        width: 640,
        height: 400,
        seed: initial.seed,
        ...semanticCache,
      });
      if (semanticCache.mode === 'seed') {
        const cacheStarted = Date.now();
        const cached = force ? undefined : await options.cache.load(cacheKey);
        if (!active()) return;
        if (cached) {
          options.setCommand(cached.command);
          const chronicle = renderMapChronicle(cached.chronicleFacts);
          const next = snapshot(
            cached.svg,
            cached.timings,
            atlas.pages.length,
            atlas.referenceCount ?? atlas.references.length,
            chronicle,
          );
          options.setSnapshot(next);
          options.show(
            cached.svg,
            atlas.pages.length,
            atlas.referenceCount ?? atlas.references.length,
            cached.timings,
            true,
            undefined,
            chronicle,
          );
          if (fingerprintKey)
            void options.cache.save(
              fingerprintKey,
              cached.svg,
              cached.timings,
              Date.now(),
              cached.command,
              cached.chronicleFacts,
            );
          report('cache', cacheStarted, 'ok', {
            cached: true,
            pages: atlas.pages.length,
            references: atlas.referenceCount ?? atlas.references.length,
          });
          return;
        }
        report('cache', cacheStarted, 'ok', {
          cached: false,
          pages: atlas.pages.length,
          references: atlas.referenceCount ?? atlas.references.length,
        });
      }

      const selected = initial.semantics?.settlements.map((settlement) => settlement.pageId) ?? [];
      options.say(`正在读取聚落之间的引用（${selected.length} 个聚落）……`);
      const referencesStarted = Date.now();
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
      report('references', referencesStarted, 'ok', { references: references.length });

      const semanticPrepareStarted = Date.now();
      const semantic = await options.semanticMap.prepare({ ...atlas, references });
      if (!active()) return;
      report('semantic', semanticPrepareStarted, 'ok', {
        mode: semantic ? 'semantic' : 'seed',
      });
      options.say(`正在生成地图（${atlas.pages.length} 篇笔记）……`);
      phase = 'generate';
      const command = options.semanticMap.apply(
        toWorldMapCommand(
          { ...atlas, references },
          { width: 640, height: 400, seed: seedState.seed },
        ),
        semantic,
      );
      options.setCommand(command);
      const generationProgress = (message: string) => {
        if (active()) options.say(message);
      };
      const generateStarted = Date.now();
      let generated: { svg: string; timings: Timings; chronicleFacts: ChronicleFacts } | undefined;
      try {
        generated = await options.worker.generate(command, {
          signal,
          onProgress: generationProgress,
        });
      } catch (error) {
        if ((error as Error).name === 'AbortError') throw error;
      }
      if (!active()) return;
      if (!generated) {
        generated = await options.generator.generateAsync(command, {
          signal,
          onProgress: generationProgress,
        });
      }
      if (!active()) return;

      const { svg, timings } = generated;
      report('generate', generateStarted, 'ok', {
        mode: semantic ? 'semantic' : semanticCache.mode,
        pages: atlas.pages.length,
        references: atlas.referenceCount ?? atlas.references.length,
      });
      const chronicle = renderMapChronicle(generated.chronicleFacts);
      const renderStarted = Date.now();
      const next = snapshot(
        svg,
        timings,
        atlas.pages.length,
        atlas.referenceCount ?? atlas.references.length,
        chronicle,
      );
      options.setSnapshot(next);
      options.show(
        svg,
        atlas.pages.length,
        atlas.referenceCount ?? atlas.references.length,
        timings,
        false,
        undefined,
        chronicle,
      );
      report('render', renderStarted, 'ok', {
        pages: atlas.pages.length,
        references: atlas.referenceCount ?? atlas.references.length,
      });

      const finalLayoutDigest = semantic?.signature ?? semanticCache.layoutDigest;
      const finalFingerprintKey = fingerprintDigest
        ? mapFingerprintCacheKey(fingerprintDigest, {
            width: 640,
            height: 400,
            seed: seedState.seed,
            mode: semanticCache.mode,
            layoutDigest: finalLayoutDigest,
          })
        : fingerprintKey;
      const fastKey = semanticCache.mode === 'seed' || semantic ? finalFingerprintKey : undefined;
      void options.cache.save(
        fastKey ?? cacheKey,
        svg,
        timings,
        Date.now(),
        command,
        generated.chronicleFacts,
      );
    } catch (error) {
      if (!active()) return;
      report(phase, overallStarted, 'failed', { kind: mapErrorKind(error) });
      options.clear();
      options.clearChronicle();
      options.setLoading(false);
      options.say(mapErrorMessage(error, { phase }));
    }
  }
}
