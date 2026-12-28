import type { SiteKind } from '../sites/MapSite.js';
import type { TerrainTextureKind } from '../texture/TerrainTexture.js';
import type { TagCategory } from './TagCategory.js';

export interface TagRule {
  pattern: RegExp;
  category: Exclude<TagCategory, 'other'>;
  site?: SiteKind;
  terrain?: TerrainTextureKind;
}

export interface SemanticProfile {
  rules: readonly TagRule[];
  terrainOrder: readonly TerrainTextureKind[];
}

const siteForCategory: Record<TagCategory, SiteKind> = {
  port: 'port',
  water: 'water',
  mountain: 'mountain',
  forest: 'forest',
  library: 'library',
  farm: 'farm',
  market: 'market',
  tower: 'tower',
  other: 'mark',
};

export const DEFAULT_SEMANTIC_PROFILE: SemanticProfile = {
  rules: [
    { pattern: /port|harbou?r|dock|港|码头/i, category: 'port', site: 'port' },
    {
      pattern: /water|river|lake|sea|ocean|coast|shore|水|河|湖|海|岸/i,
      category: 'water',
      site: 'water',
      terrain: 'water',
    },
    {
      pattern: /mountain|peak|hill|山|峰/i,
      category: 'mountain',
      site: 'mountain',
      terrain: 'mountain',
    },
    {
      pattern: /forest|wood|tree|林|森/i,
      category: 'forest',
      site: 'forest',
      terrain: 'forest',
    },
    { pattern: /^(?:archives?|档案(?:馆|室)?|卷宗)$/i, category: 'library', site: 'archive' },
    {
      pattern: /library|book|archive|read|书|档|阅读/i,
      category: 'library',
      site: 'library',
    },
    { pattern: /farm|field|agri|crop|农|田/i, category: 'farm', site: 'farm', terrain: 'farm' },
    { pattern: /market|trade|shop|commerce|商|市|贸/i, category: 'market', site: 'market' },
    { pattern: /tower|watch|塔|瞭望/i, category: 'tower', site: 'tower' },
  ],
  terrainOrder: ['mountain', 'forest', 'water', 'farm'],
};

function matches(pattern: RegExp, value: string): boolean {
  pattern.lastIndex = 0;
  return pattern.test(value);
}

export function classifyTag(
  tag: string,
  profile: SemanticProfile = DEFAULT_SEMANTIC_PROFILE,
): TagCategory {
  const value = tag.trim();
  for (const rule of profile.rules) {
    if (matches(rule.pattern, value)) return rule.category;
  }
  return 'other';
}

export function siteKindForTag(
  tag: string,
  profile: SemanticProfile = DEFAULT_SEMANTIC_PROFILE,
): SiteKind {
  const value = tag.trim();
  for (const rule of profile.rules) {
    if (matches(rule.pattern, value)) return rule.site ?? siteForCategory[rule.category];
  }
  return 'mark';
}

export interface RegionTexture {
  kind: TerrainTextureKind;
  strength: number;
}

export function terrainThemeFor(
  traits: Readonly<Record<TagCategory, number>>,
  pageCount: number,
  order: readonly TerrainTextureKind[] = DEFAULT_SEMANTIC_PROFILE.terrainOrder,
): RegionTexture | undefined {
  if (pageCount <= 0) return undefined;
  let kind: TerrainTextureKind | undefined;
  let count = 0;
  for (const candidate of order) {
    if (traits[candidate] > count) {
      count = traits[candidate];
      kind = candidate;
    }
  }
  if (!kind || count <= 0) return undefined;
  return {
    kind,
    strength: Math.min(1, count / pageCount),
  };
}
