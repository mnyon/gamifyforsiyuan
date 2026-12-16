import type { NoteAtlas } from '../../domain/NoteAtlas.js';
import type { GenerateWorldMapCommand } from '../generation/ChartSpec.js';
import { parseChronicleFacts, type ChronicleFacts } from '../chronicle/ChronicleFacts.js';
import type { Timings } from '../shared/GenerationTelemetry.js';
import { parseMapFingerprint, type MapFingerprint } from './MapFingerprint.js';
import {
  createWorldSnapshot,
  parseWorldSnapshot,
  type WorldSnapshot,
} from '../snapshot/WorldSnapshot.js';

export interface MapCacheKeyOptions {
  width: number;
  height: number;
  seed?: number;
  mode?: 'seed' | 'semantic';
  layoutDigest?: string;
}

export interface MapFingerprintKeyOptions {
  width: number;
  height: number;
  seed?: number;
  mode?: 'seed' | 'semantic';
  layoutDigest?: string;
}

export interface CachedMap {
  key: string;
  storedAt: number;
  svg: string;
  timings: Timings;
  command?: GenerateWorldMapCommand;
  chronicleFacts?: ChronicleFacts;
  pages?: number;
  references?: number;
  fingerprint?: MapFingerprint;
}

export interface CachedMapDocument {
  version: 1;
  key: string;
  storedAt: number;
  svg: string;
  timings: Timings;
  snapshot?: WorldSnapshot;
  chronicleFacts?: ChronicleFacts;
  pages?: number;
  references?: number;
  fingerprint?: MapFingerprint;
}

export interface MapCacheStore {
  read(): Promise<unknown>;
  write(cached: CachedMapDocument): Promise<void>;
}

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const MAX_CACHED_SVG = 2 * 1024 * 1024;
const MAP_CACHE_REVISION = 'map-v23';

function feed(hash: number, value: string): number {
  let next = hash;
  for (let index = 0; index < value.length; index++) {
    next ^= value.charCodeAt(index);
    next = Math.imul(next, FNV_PRIME);
  }
  return next >>> 0;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Content key for the note preview. It deliberately excludes selected edges:
 * the cache is checked before those edges are fetched, and `referenceCount`
 * already captures graph-level changes.
 */
export function mapCacheKey(atlas: NoteAtlas, options: MapCacheKeyOptions): string {
  let hash = FNV_OFFSET;
  hash = feed(hash, MAP_CACHE_REVISION);
  hash = feed(hash, `${options.width}x${options.height}:${options.seed ?? ''}`);
  hash = feed(hash, `mode:${options.mode ?? 'seed'}:${options.layoutDigest ?? ''}`);
  hash = feed(hash, `refs:${atlas.referenceCount ?? atlas.references.length}`);
  for (const reference of [...(atlas.regionReferences ?? [])].sort(
    (a, b) =>
      compare(a.sourceNotebookId, b.sourceNotebookId) ||
      compare(a.targetNotebookId, b.targetNotebookId),
  )) {
    hash = feed(
      hash,
      `rr:${reference.sourceNotebookId}:${reference.targetNotebookId}:${reference.count}`,
    );
  }

  for (const notebook of [...atlas.notebooks].sort((a, b) => compare(a.id, b.id))) {
    hash = feed(hash, `n:${notebook.id}:${notebook.name}`);
  }
  for (const page of [...atlas.pages].sort((a, b) => compare(a.id, b.id))) {
    hash = feed(hash, `p:${page.id}:${page.notebookId}:${page.title}`);
    hash = feed(
      hash,
      `m:${page.characters}:${page.bodyBlocks ?? 0}:${page.created ?? ''}:${page.updated ?? ''}:${page.parentPageId ?? ''}`,
    );
    for (const tag of [...(page.tags ?? [])].sort(compare)) hash = feed(hash, `t:${tag}`);
    for (const asset of [...(page.assets ?? [])].sort((a, b) => compare(a.path, b.path))) {
      hash = feed(hash, `a:${asset.path}:${asset.count}`);
    }
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Fast cache key used before the full atlas is collected. The fingerprint is
 * produced by one compact SQL query and changes when the page set, page
 * timestamps, notebook catalog or reference count changes.
 */
export function mapFingerprintCacheKey(
  fingerprint: string,
  options: MapFingerprintKeyOptions,
): string {
  let hash = FNV_OFFSET;
  hash = feed(hash, `${MAP_CACHE_REVISION}:fast`);
  hash = feed(hash, `${options.width}x${options.height}`);
  hash = feed(hash, `seed:${options.seed ?? ''}`);
  hash = feed(hash, `mode:${options.mode ?? 'seed'}:${options.layoutDigest ?? ''}`);
  hash = feed(hash, fingerprint);
  return hash.toString(16).padStart(8, '0');
}

export class MapCache {
  private entry?: {
    key: string;
    svg: string;
    timings: Timings;
    storedAt: number;
    command?: GenerateWorldMapCommand;
    chronicleFacts?: ChronicleFacts;
    pages?: number;
    references?: number;
    fingerprint?: MapFingerprint;
  };

  constructor(
    private readonly ttlMs = 5 * 60_000,
    private readonly store?: MapCacheStore,
  ) {}

  get(key: string, now = Date.now()): CachedMap | undefined {
    if (!this.entry || this.entry.key !== key) return undefined;
    if (now - this.entry.storedAt > this.ttlMs) {
      this.entry = undefined;
      return undefined;
    }
    return {
      key: this.entry.key,
      storedAt: this.entry.storedAt,
      svg: this.entry.svg,
      timings: this.entry.timings,
      command: this.entry.command,
      ...(this.entry.chronicleFacts ? { chronicleFacts: this.entry.chronicleFacts } : {}),
      ...(this.entry.pages !== undefined ? { pages: this.entry.pages } : {}),
      ...(this.entry.references !== undefined ? { references: this.entry.references } : {}),
      ...(this.entry.fingerprint ? { fingerprint: this.entry.fingerprint } : {}),
    };
  }

  set(
    key: string,
    svg: string,
    timings: Timings,
    now = Date.now(),
    command?: GenerateWorldMapCommand,
    chronicleFacts?: ChronicleFacts,
    pages?: number,
    references?: number,
    fingerprint?: MapFingerprint,
  ): void {
    this.entry = {
      key,
      svg,
      timings,
      storedAt: now,
      command,
      chronicleFacts,
      pages,
      references,
      fingerprint,
    };
  }

  async load(key: string, now = Date.now()): Promise<CachedMap | undefined> {
    const memory = this.get(key, now);
    if (memory) return memory;
    if (!this.store) return undefined;
    const cached = parseCachedMap(await this.store.read().catch(() => null));
    if (!cached || cached.key !== key) return undefined;
    if (now - cached.storedAt > this.ttlMs) return undefined;
    this.entry = {
      key: cached.key,
      svg: cached.svg,
      timings: cached.timings,
      storedAt: cached.storedAt,
      command: cached.snapshot?.command,
      chronicleFacts: cached.chronicleFacts,
      pages: cached.pages,
      references: cached.references,
      fingerprint: cached.fingerprint,
    };
    return {
      key: cached.key,
      storedAt: cached.storedAt,
      svg: cached.svg,
      timings: cached.timings,
      command: cached.snapshot?.command,
      ...(cached.chronicleFacts ? { chronicleFacts: cached.chronicleFacts } : {}),
      ...(cached.pages !== undefined ? { pages: cached.pages } : {}),
      ...(cached.references !== undefined ? { references: cached.references } : {}),
      ...(cached.fingerprint ? { fingerprint: cached.fingerprint } : {}),
    };
  }

  /**
   * Read the last good map without validating the current note fingerprint.
   * Callers show it immediately and then revalidate in the background.
   */
  async loadLatest(now = Date.now()): Promise<CachedMap | undefined> {
    if (this.entry && now - this.entry.storedAt <= this.ttlMs) {
      return {
        key: this.entry.key,
        storedAt: this.entry.storedAt,
        svg: this.entry.svg,
        timings: this.entry.timings,
        command: this.entry.command,
        ...(this.entry.chronicleFacts ? { chronicleFacts: this.entry.chronicleFacts } : {}),
        ...(this.entry.pages !== undefined ? { pages: this.entry.pages } : {}),
        ...(this.entry.references !== undefined ? { references: this.entry.references } : {}),
        ...(this.entry.fingerprint ? { fingerprint: this.entry.fingerprint } : {}),
      };
    }
    if (!this.store) return undefined;
    const cached = parseCachedMap(await this.store.read().catch(() => null));
    if (!cached || now - cached.storedAt > this.ttlMs) return undefined;
    return {
      key: cached.key,
      storedAt: cached.storedAt,
      svg: cached.svg,
      timings: cached.timings,
      command: cached.snapshot?.command,
      ...(cached.chronicleFacts ? { chronicleFacts: cached.chronicleFacts } : {}),
      ...(cached.pages !== undefined ? { pages: cached.pages } : {}),
      ...(cached.references !== undefined ? { references: cached.references } : {}),
      ...(cached.fingerprint ? { fingerprint: cached.fingerprint } : {}),
    };
  }

  async save(
    key: string,
    svg: string,
    timings: Timings,
    now = Date.now(),
    command?: GenerateWorldMapCommand,
    chronicleFacts?: ChronicleFacts,
    pages?: number,
    references?: number,
    fingerprint?: MapFingerprint,
  ): Promise<void> {
    this.set(key, svg, timings, now, command, chronicleFacts, pages, references, fingerprint);
    if (!this.store) return;
    await this.store
      .write({
        version: 1,
        key,
        storedAt: now,
        svg,
        timings,
        snapshot: command ? createWorldSnapshot(command) : undefined,
        chronicleFacts,
        pages,
        references,
        fingerprint,
      })
      .catch(() => undefined);
  }

  clear(): void {
    this.entry = undefined;
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeSvg(svg: string): boolean {
  return (
    svg.startsWith('<svg') &&
    svg.length <= MAX_CACHED_SVG &&
    !/<script[\s>]/i.test(svg) &&
    !/<foreignObject[\s>]/i.test(svg) &&
    !/\son[a-z]+\s*=/i.test(svg) &&
    !/javascript:/i.test(svg)
  );
}

function parseCachedMap(value: unknown): CachedMapDocument | undefined {
  if (!record(value) || value.version !== 1) return undefined;
  if (typeof value.key !== 'string' || typeof value.storedAt !== 'number') return undefined;
  if (!Number.isSafeInteger(value.storedAt)) return undefined;
  if (typeof value.svg !== 'string' || !safeSvg(value.svg)) return undefined;
  if (!record(value.timings)) return undefined;
  const parsedSnapshot =
    value.snapshot === undefined ? undefined : parseWorldSnapshot(value.snapshot);
  if (value.snapshot !== undefined && !parsedSnapshot) return undefined;
  const snapshot = parsedSnapshot ?? undefined;
  const chronicleFacts =
    value.chronicleFacts === undefined ? undefined : parseChronicleFacts(value.chronicleFacts);
  if (value.chronicleFacts !== undefined && !chronicleFacts) return undefined;
  const pages = optionalCount(value.pages);
  const references = optionalCount(value.references);
  if (value.pages !== undefined && pages === undefined) return undefined;
  if (value.references !== undefined && references === undefined) return undefined;
  const fingerprint =
    value.fingerprint === undefined ? undefined : parseMapFingerprint(value.fingerprint);
  if (value.fingerprint !== undefined && !fingerprint) return undefined;
  const timings: Timings = {};
  for (const [stage, ms] of Object.entries(value.timings)) {
    if (typeof ms !== 'number' || !Number.isFinite(ms)) return undefined;
    timings[stage] = ms;
  }
  return {
    version: 1,
    key: value.key,
    storedAt: value.storedAt,
    svg: value.svg,
    timings,
    snapshot,
    chronicleFacts,
    pages,
    references,
    fingerprint,
  };
}

function optionalCount(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}
