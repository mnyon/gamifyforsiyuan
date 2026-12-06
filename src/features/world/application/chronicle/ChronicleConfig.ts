import type { TerrainTextureKind } from '../texture/TerrainTexture.js';

/** Declarative narrative material. Runtime rules stay in code. */

export type ChronicleBand = 'low' | 'mid' | 'high';
export type ChronicleScope = 'world' | 'region' | 'settlement' | 'route' | 'landform' | 'landmark';
export type ChronicleSlot = 'overview' | 'journey' | 'landmark' | 'closing';
export type ChronicleTemplateKey =
  'summary' | 'overview' | 'journey' | 'range' | 'river' | 'landmark' | 'closing';
export type ChronicleLandformKind = 'range' | 'river';

export interface ChronicleCondition {
  roles?: string[];
  terrain?: TerrainTextureKind;
  tier?: 'city' | 'town';
  age?: ChronicleBand;
  activity?: ChronicleBand;
  references?: ChronicleBand;
  routeKind?: 'reference' | 'hierarchy';
  landformKind?: ChronicleLandformKind;
}

export interface ChronicleAtom {
  id: string;
  scope: ChronicleScope;
  slot: ChronicleSlot;
  when?: ChronicleCondition;
  weight: number;
  text: string;
}

export interface ChronicleNameBank {
  prefix: string[];
  suffix: string[];
}

export interface ChronicleConfig {
  version: 1;
  locale: string;
  templates: Record<ChronicleTemplateKey, string[]>;
  nameBanks: Record<ChronicleLandformKind, ChronicleNameBank>;
  atoms: ChronicleAtom[];
}

const TEMPLATE_KEYS: readonly ChronicleTemplateKey[] = [
  'summary',
  'overview',
  'journey',
  'range',
  'river',
  'landmark',
  'closing',
];
const SLOTS: readonly ChronicleSlot[] = ['overview', 'journey', 'landmark', 'closing'];
const SCOPES: readonly ChronicleScope[] = [
  'world',
  'region',
  'settlement',
  'route',
  'landform',
  'landmark',
];
const TERRAINS: readonly TerrainTextureKind[] = ['mountain', 'forest', 'water', 'farm'];
const BANDS: readonly ChronicleBand[] = ['low', 'mid', 'high'];
const ROUTE_KINDS = ['reference', 'hierarchy'] as const;
const LANDFORM_KINDS: readonly ChronicleLandformKind[] = ['range', 'river'];
const PLACEHOLDERS = new Set([
  'world',
  'regions',
  'anchor',
  'terrain',
  'terrainPhrase',
  'from',
  'to',
  'route',
  'name',
  'region',
]);
const MAX_TEMPLATE_LENGTH = 240;
const MAX_ATOM_LENGTH = 240;
const MAX_ATOMS = 240;
const MAX_TEXT_ITEMS = 40;

function record(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${path} 必须是对象`);
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, path: string, max = 80): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${path} 必须是非空字符串`);
  if (value.length > max) throw new Error(`${path} 超过 ${max} 个字符`);
  return value.trim();
}

function textList(
  value: unknown,
  path: string,
  options: { min?: number; max?: number; itemMax?: number } = {},
): string[] {
  const min = options.min ?? 1;
  const max = options.max ?? MAX_TEXT_ITEMS;
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw new Error(`${path} 必须包含 ${min}–${max} 项`);
  }
  return value.map((item, index) => text(item, `${path}[${index}]`, options.itemMax ?? 80));
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new Error(`${path} 必须是 ${allowed.join(' / ')} 之一`);
  }
  return value as T;
}

function placeholders(value: string, path: string): void {
  for (const match of value.matchAll(/\{([A-Za-z][A-Za-z0-9]*)\}/g)) {
    if (!PLACEHOLDERS.has(match[1])) throw new Error(`${path} 含未知占位符 {${match[1]}}`);
  }
}

function templateList(value: unknown, path: string): string[] {
  return textList(value, path, {
    min: 1,
    max: 12,
    itemMax: MAX_TEMPLATE_LENGTH,
  }).map((item, index) => {
    placeholders(item, `${path}[${index}]`);
    return item;
  });
}

function parseCondition(value: unknown, path: string): ChronicleCondition {
  const source = record(value, path);
  const known = new Set([
    'roles',
    'terrain',
    'tier',
    'age',
    'activity',
    'references',
    'routeKind',
    'landformKind',
  ]);
  for (const key of Object.keys(source)) {
    if (!known.has(key)) throw new Error(`${path}.${key} 不是允许的条件`);
  }
  const condition: ChronicleCondition = {};
  if (source.roles !== undefined) {
    condition.roles = textList(source.roles, `${path}.roles`, {
      min: 1,
      max: 8,
      itemMax: 40,
    });
  }
  if (source.terrain !== undefined) {
    condition.terrain = oneOf(source.terrain, TERRAINS, `${path}.terrain`);
  }
  if (source.tier !== undefined) {
    condition.tier = oneOf(source.tier, ['city', 'town'] as const, `${path}.tier`);
  }
  if (source.age !== undefined) condition.age = oneOf(source.age, BANDS, `${path}.age`);
  if (source.activity !== undefined)
    condition.activity = oneOf(source.activity, BANDS, `${path}.activity`);
  if (source.references !== undefined)
    condition.references = oneOf(source.references, BANDS, `${path}.references`);
  if (source.routeKind !== undefined)
    condition.routeKind = oneOf(source.routeKind, ROUTE_KINDS, `${path}.routeKind`);
  if (source.landformKind !== undefined)
    condition.landformKind = oneOf(source.landformKind, LANDFORM_KINDS, `${path}.landformKind`);
  if (!Object.keys(condition).length) throw new Error(`${path} 至少需要一个条件`);
  return condition;
}

function parseAtom(value: unknown, path: string, ids: Set<string>): ChronicleAtom {
  const source = record(value, path);
  const known = new Set(['id', 'scope', 'slot', 'when', 'weight', 'text']);
  for (const key of Object.keys(source)) {
    if (!known.has(key)) throw new Error(`${path}.${key} 不是允许的字段`);
  }
  const id = text(source.id, `${path}.id`, 80);
  if (ids.has(id)) throw new Error(`${path}.id 重复：${id}`);
  ids.add(id);
  const body = text(source.text, `${path}.text`, MAX_ATOM_LENGTH);
  placeholders(body, `${path}.text`);
  const weight =
    typeof source.weight === 'number' && Number.isFinite(source.weight) && source.weight > 0
      ? source.weight
      : 1;
  return {
    id,
    scope: oneOf(source.scope, SCOPES, `${path}.scope`),
    slot: oneOf(source.slot, SLOTS, `${path}.slot`),
    when: source.when === undefined ? undefined : parseCondition(source.when, `${path}.when`),
    weight,
    text: body,
  };
}

function parseNameBank(value: unknown, path: string): ChronicleNameBank {
  const source = record(value, path);
  return {
    prefix: textList(source.prefix, `${path}.prefix`, { min: 1, max: 80, itemMax: 16 }),
    suffix: textList(source.suffix, `${path}.suffix`, { min: 1, max: 40, itemMax: 16 }),
  };
}

/** Validate untrusted JSON from the editor or a future override file. */
export function parseChronicleConfig(value: unknown): ChronicleConfig {
  const source = record(value, 'worldChronicle');
  if (source.version !== 1) throw new Error('worldChronicle.version 必须是 1');
  const locale = text(source.locale, 'worldChronicle.locale', 24);
  const templateSource = record(source.templates, 'worldChronicle.templates');
  const templates = {} as Record<ChronicleTemplateKey, string[]>;
  for (const key of TEMPLATE_KEYS) {
    templates[key] = templateList(templateSource[key], `worldChronicle.templates.${key}`);
  }
  const bankSource = record(source.nameBanks, 'worldChronicle.nameBanks');
  const nameBanks = {
    range: parseNameBank(bankSource.range, 'worldChronicle.nameBanks.range'),
    river: parseNameBank(bankSource.river, 'worldChronicle.nameBanks.river'),
  };
  if (!Array.isArray(source.atoms) || source.atoms.length > MAX_ATOMS) {
    throw new Error(`worldChronicle.atoms 必须是不超过 ${MAX_ATOMS} 项的数组`);
  }
  const ids = new Set<string>();
  const atoms = source.atoms.map((atom, index) =>
    parseAtom(atom, `worldChronicle.atoms[${index}]`, ids),
  );
  return { version: 1, locale, templates, nameBanks, atoms };
}

/** Stable fingerprint for diagnostics and cache invalidation. */
export function chronicleConfigHash(config: ChronicleConfig): string {
  const source = JSON.stringify(config);
  let hash = 0x811c9dc5;
  for (let index = 0; index < source.length; index++) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
