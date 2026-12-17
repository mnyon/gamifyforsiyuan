import type { MapErrorKind } from './MapError.js';

export type MapDebugEvent =
  | 'background-wait'
  | 'click'
  | 'dev:map-mode'
  | 'dev:set-filters'
  | 'dev:show-filters'
  | 'filter'
  | 'filter-references-failed'
  | 'fingerprint-cache-hit'
  | 'fingerprint-failed'
  | 'fingerprint-miss'
  | 'focus'
  | 'fullscreen'
  | 'hit'
  | 'hit:leave'
  | 'open-note'
  | 'print'
  | 'refresh-scheduled'
  | 'refresh-started'
  | 'semantic-layout'
  | 'semantic-layout-failed'
  | 'show'
  | 'snapshot-export'
  | 'snapshot-hit'
  | 'snapshot-import'
  | 'stale-cache-hit'
  | 'world-seed-read-failed'
  | 'world-seed-write-failed';

export type MapDebugTargetKind = 'map' | 'other' | 'page' | 'story' | 'zoom';

export interface MapDebugDetail {
  cached?: boolean;
  continents?: number;
  durationMs?: number;
  errorKind?: MapErrorKind;
  forced?: boolean;
  hasSnapshot?: boolean;
  hit?: boolean;
  hitTargets?: number;
  mode?: 'seed' | 'semantic';
  notebooks?: number;
  opened?: boolean;
  pages?: number;
  persisted?: boolean;
  references?: number;
  show?: boolean;
  tags?: number;
  targetKind?: MapDebugTargetKind;
  value?: boolean;
  zoom?: number;
}

const entries: string[] = [];
const MAX_ENTRIES = 200;
const EVENT_NAMES = new Set<MapDebugEvent>([
  'background-wait',
  'click',
  'dev:map-mode',
  'dev:set-filters',
  'dev:show-filters',
  'filter',
  'filter-references-failed',
  'fingerprint-cache-hit',
  'fingerprint-failed',
  'fingerprint-miss',
  'focus',
  'fullscreen',
  'hit',
  'hit:leave',
  'open-note',
  'print',
  'refresh-scheduled',
  'refresh-started',
  'semantic-layout',
  'semantic-layout-failed',
  'show',
  'snapshot-export',
  'snapshot-hit',
  'snapshot-import',
  'stale-cache-hit',
  'world-seed-read-failed',
  'world-seed-write-failed',
]);
const NUMBER_FIELDS = [
  'continents',
  'durationMs',
  'hitTargets',
  'notebooks',
  'pages',
  'references',
  'tags',
  'zoom',
] as const;
const BOOLEAN_FIELDS = [
  'cached',
  'forced',
  'hasSnapshot',
  'hit',
  'opened',
  'persisted',
  'show',
  'value',
] as const;
const TARGET_KINDS = new Set<MapDebugTargetKind>(['map', 'other', 'page', 'story', 'zoom']);
const MODES = new Set<MapDebugDetail['mode']>(['seed', 'semantic']);
const ERROR_KINDS = new Set<MapErrorKind>([
  'timeout',
  'abort',
  'network',
  'http',
  'api',
  'schema',
  'unknown',
]);

function sanitizeDetail(detail: MapDebugDetail | undefined): MapDebugDetail {
  const safe: MapDebugDetail = {};
  if (!detail || typeof detail !== 'object') return safe;
  const source = detail as MapDebugDetail;
  for (const field of NUMBER_FIELDS) {
    const value = source[field];
    if (typeof value === 'number' && Number.isFinite(value)) safe[field] = value;
  }
  for (const field of BOOLEAN_FIELDS) {
    const value = source[field];
    if (typeof value === 'boolean') safe[field] = value;
  }
  if (TARGET_KINDS.has(source.targetKind as MapDebugTargetKind)) {
    safe.targetKind = source.targetKind;
  }
  if (MODES.has(source.mode)) safe.mode = source.mode;
  if (ERROR_KINDS.has(source.errorKind as MapErrorKind)) {
    safe.errorKind = source.errorKind;
  }
  return safe;
}

function render(detail: MapDebugDetail | undefined): string {
  const safe = sanitizeDetail(detail);
  return Object.keys(safe).length ? ' ' + JSON.stringify(safe) : '';
}

/** Local-only diagnostic log restricted to explicitly sanitized map fields. */
export function mapDebug(event: MapDebugEvent, detail?: MapDebugDetail): void {
  const name = EVENT_NAMES.has(event) ? event : 'unknown';
  const line = '[gamify-map] ' + name + render(detail);
  entries.push(line);
  if (entries.length > MAX_ENTRIES) entries.shift();
  console.debug(line);
  (globalThis as { __gamifyMapLog?: string[] }).__gamifyMapLog = entries;
}
