import type { NoteAtlas } from '../../features/world/domain/NoteAtlas.js';
import type { ChronicleFacts } from '../../features/world/application/chronicle/ChronicleFacts.js';
import type { WorldChronicle } from '../../features/world/application/chronicle/RenderWorldChronicle.js';
import type { Timings } from '../../features/world/application/shared/GenerationTelemetry.js';
import type { CachedMap, MapCache } from '../../features/world/application/cache/MapCache.js';
import {
  mapCacheKey,
  mapFingerprintCacheKey,
} from '../../features/world/application/cache/MapCache.js';
import {
  planMapRefresh,
  type MapRefreshPlan,
} from '../../features/world/application/cache/MapRefreshPolicy.js';
import { mapErrorKind, mapErrorMessage, type MapErrorPhase } from '../MapError.js';
import { mapDebug } from '../MapDebug.js';
import {
  collectNoteAtlas,
  createSiYuanPost,
  readNoteAtlasFingerprint,
  readNoteLinksBetween,
  toWorldMapCommand,
  type GenerateWorldMapCommand,
  type NoteAtlasFingerprint,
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
  scheduleRefresh(plan: MapRefreshPlan): void;
  markRefreshed(): void;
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

  async open(
    force: boolean,
    active: () => boolean,
    signal: AbortSignal,
    runOptions: { preserveOnFailure?: boolean } = {},
  ): Promise<void> {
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
    let displayedCache = false;
    let latestCache: CachedMap | undefined;
    let fingerprintState: NoteAtlasFingerprint | undefined;
    try {
      if (!force) {
        const staleStarted = Date.now();
        const latest = await options.cache.loadLatest();
        latestCache = latest;
        if (!active()) return;
        if (latest) {
          options.setCommand(latest.command);
          const chronicle = renderMapChronicle(latest.chronicleFacts);
          const pages = latest.pages ?? latest.command?.semantics?.settlements.length ?? 0;
          const references = latest.references ?? latest.command?.semantics?.routes.length ?? 0;
          options.setSnapshot(snapshot(latest.svg, latest.timings, pages, references, chronicle));
          options.show(
            latest.svg,
            pages,
            references,
            latest.timings,
            true,
            '显示上次地图，正在检查更新…',
            chronicle,
          );
          displayedCache = true;
          mapDebug('stale-cache-hit', { pages, references });
          report('cache', staleStarted, 'ok', { cached: true, pages, references });
        }
      }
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
        fingerprintState = fingerprint;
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
        if (!force && fingerprint.pageCount > 0) {
          const cacheStarted = Date.now();
          const cached = await options.cache.load(fingerprintKey);
          if (!active()) return;
          if (cached) {
            const plan = planMapRefresh(cached.fingerprint, fingerprint, {
              now: Date.now(),
              lastRefreshedAt: cached.storedAt,
            });
            const summary =
              plan.action === 'schedule'
                ? plan.change.kind === 'content'
                  ? '已从缓存加载 · 稍后更新地图'
                  : '已从缓存加载 · 地图结构有更新，稍后刷新…'
                : plan.reason === 'content-current'
                  ? '已从缓存加载 · 正文变化不影响地图结构'
                  : undefined;
            options.setCommand(cached.command);
            const chronicle = renderMapChronicle(cached.chronicleFacts);
            const next = snapshot(
              cached.svg,
              cached.timings,
              cached.pages ?? fingerprint.pageCount,
              cached.references ?? fingerprint.referenceCount,
              chronicle,
            );
            options.setSnapshot(next);
            options.show(
              cached.svg,
              cached.pages ?? fingerprint.pageCount,
              cached.references ?? fingerprint.referenceCount,
              cached.timings,
              true,
              summary,
              chronicle,
            );
            mapDebug('fingerprint-cache-hit', {
              pages: cached.pages ?? fingerprint.pageCount,
              references: cached.references ?? fingerprint.referenceCount,
            });
            options.scheduleRefresh(plan);
            if (plan.action === 'schedule') {
              mapDebug('refresh-scheduled', { durationMs: plan.delayMs });
            }
            report('cache', cacheStarted, 'ok', {
              cached: true,
              pages: cached.pages ?? fingerprint.pageCount,
              references: cached.references ?? fingerprint.referenceCount,
            });
            return;
          }
          report('cache', cacheStarted, 'ok', {
            cached: false,
            pages: fingerprint.pageCount,
            references: fingerprint.referenceCount,
          });
          if (latestCache) {
            const plan = planMapRefresh(latestCache.fingerprint, fingerprint, {
              now: Date.now(),
              lastRefreshedAt: latestCache.storedAt,
              optionsChanged:
                latestCache.key !== fingerprintKey &&
                latestCache.fingerprint?.structuralDigest === fingerprint.structuralDigest,
            });
            if (plan.action === 'none') {
              options.say('地图结构未变，继续使用上次地图。');
            } else if (plan.action === 'schedule') {
              options.say(
                plan.change.kind === 'content'
                  ? '正文有变化，地图结构未变；稍后按需更新。'
                  : '地图结构有变化，将在空闲时更新…',
              );
              mapDebug('refresh-scheduled', { durationMs: plan.delayMs });
            }
            options.scheduleRefresh(plan);
            if (plan.action !== 'immediate') {
              report('cache', cacheStarted, 'ok', {
                cached: true,
                pages: latestCache.pages ?? fingerprint.pageCount,
                references: latestCache.references ?? fingerprint.referenceCount,
              });
              return;
            }
          }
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
          errorKind: mapErrorKind(error),
        });
        if (!force && latestCache) {
          options.say('暂时无法检查地图更新，先显示上次地图。');
          return;
        }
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
        options.markRefreshed();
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
            cached.pages ?? atlas.pages.length,
            cached.references ?? atlas.referenceCount ?? atlas.references.length,
            chronicle,
          );
          options.setSnapshot(next);
          options.show(
            cached.svg,
            cached.pages ?? atlas.pages.length,
            cached.references ?? atlas.referenceCount ?? atlas.references.length,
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
              cached.pages ?? atlas.pages.length,
              cached.references ?? atlas.referenceCount ?? atlas.references.length,
              fingerprintState,
            );
          report('cache', cacheStarted, 'ok', {
            cached: true,
            pages: atlas.pages.length,
            references: atlas.referenceCount ?? atlas.references.length,
          });
          options.markRefreshed();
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
        atlas.pages.length,
        atlas.referenceCount ?? atlas.references.length,
        fingerprintState,
      );
      options.markRefreshed();
    } catch (error) {
      if (!active()) return;
      report(phase, overallStarted, 'failed', { kind: mapErrorKind(error) });
      if (displayedCache || runOptions.preserveOnFailure) {
        options.setLoading(false);
        options.say(mapErrorMessage(error, { phase }) + '；仍显示上次地图。');
        return;
      }
      options.clear();
      options.clearChronicle();
      options.setLoading(false);
      options.say(mapErrorMessage(error, { phase }));
    }
  }
}
