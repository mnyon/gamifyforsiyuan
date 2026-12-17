import type { NoteAtlas, NotePage } from '../../domain/NoteAtlas.js';
import type { TagCategory } from './TagCategory.js';
import {
  classifyTag,
  DEFAULT_SEMANTIC_PROFILE,
  siteKindForTag,
  terrainThemeFor,
  type SemanticProfile,
} from './SemanticRules.js';
import { worldScale } from './WorldScale.js';
import type {
  SemanticRegion,
  SemanticResource,
  SemanticRoute,
  SemanticSettlement,
  WorldSemantics,
} from './WorldSemantics.js';

export interface ProjectionOptions {
  cityCount?: number;
  townCount?: number;
  profile?: SemanticProfile;
}

const MAX_TITLE_LENGTH = 24;
const MAX_RESOURCES = 120;
const MAX_RESOURCES_PER_PAGE = 3;

const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function settlementTitles(page: NotePage): Pick<SemanticSettlement, 'title' | 'fullTitle'> {
  const fullTitle = page.title.trim().replace(/\s+/g, ' ');
  if (!fullTitle) {
    const leaf = page.path?.split('/').filter(Boolean).at(-1)?.trim();
    return { title: leaf || 'Page ' + page.id.slice(-7) };
  }
  const characters = Array.from(fullTitle);
  if (characters.length <= MAX_TITLE_LENGTH) return { title: fullTitle };
  return {
    title:
      characters
        .slice(0, MAX_TITLE_LENGTH - 3)
        .join('')
        .trimEnd() + '...',
    fullTitle,
  };
}

function timestamp(value: string | undefined): number | undefined {
  return value && /^\d{14}$/.test(value) ? Number(value) : undefined;
}

function normalize(value: number, min: number, max: number): number {
  return max > min ? (value - min) / (max - min) : 0;
}

function emptyTraits(): Record<TagCategory, number> {
  return {
    port: 0,
    water: 0,
    mountain: 0,
    forest: 0,
    library: 0,
    farm: 0,
    market: 0,
    tower: 0,
    other: 0,
  };
}

interface PageFacts {
  childCount: number;
  depth: number;
  age: number;
  activity: number;
}

function importance(page: NotePage, inbound: number, facts: PageFacts): number {
  return (
    1 +
    3 * Math.log1p(inbound) +
    2 * Math.log1p(page.characters) +
    Math.log1p(page.bodyBlocks ?? 0) +
    2 * Math.log1p(facts.childCount) +
    1.5 * facts.activity
  );
}

/**
 * Pure projection from the collected note atlas to world semantics. The
 * result is deterministic for the same atlas and does not touch the DOM,
 * network or the generator.
 */
export function projectNoteAtlas(
  atlas: NoteAtlas,
  options: ProjectionOptions = {},
): WorldSemantics {
  if (!atlas.pages.length) {
    return {
      version: 1,
      regions: [],
      settlements: [],
      routes: [],
      landmarks: [],
      resources: [],
    };
  }

  const scale = worldScale(atlas);
  const profile = options.profile ?? DEFAULT_SEMANTIC_PROFILE;
  const cityCount = Math.max(0, options.cityCount ?? scale.cityCount);
  const townCount = Math.max(0, options.townCount ?? scale.townCount);
  const pageById = new Map(atlas.pages.map((page) => [page.id, page]));

  const childCount = new Map<string, number>();
  for (const page of atlas.pages) {
    if (!page.parentPageId) continue;
    childCount.set(page.parentPageId, (childCount.get(page.parentPageId) ?? 0) + 1);
  }

  const depthCache = new Map<string, number>();
  const depthOf = (pageId: string): number => {
    const cached = depthCache.get(pageId);
    if (cached !== undefined) return cached;
    let depth = 0;
    let current = pageId;
    const seen = new Set<string>([pageId]);
    for (;;) {
      const parent = pageById.get(current)?.parentPageId;
      if (!parent || seen.has(parent) || !pageById.has(parent)) break;
      seen.add(parent);
      current = parent;
      depth++;
      if (depth >= 64) break;
    }
    depthCache.set(pageId, depth);
    return depth;
  };

  let minCreated = Infinity;
  let maxCreated = -Infinity;
  let minUpdated = Infinity;
  let maxUpdated = -Infinity;
  for (const page of atlas.pages) {
    const created = timestamp(page.created);
    const updated = timestamp(page.updated);
    if (created !== undefined) {
      minCreated = Math.min(minCreated, created);
      maxCreated = Math.max(maxCreated, created);
    }
    if (updated !== undefined) {
      minUpdated = Math.min(minUpdated, updated);
      maxUpdated = Math.max(maxUpdated, updated);
    }
  }

  const regionDrafts = atlas.notebooks
    .map((notebook) => ({
      id: notebook.id,
      name: notebook.name.trim() || 'Notebook ' + notebook.id.slice(-7),
      pageCount: 0,
      characters: 0,
      traits: emptyTraits(),
    }))
    .sort((a, b) => compareIds(a.id, b.id));
  const regionById = new Map(regionDrafts.map((region) => [region.id, region]));
  const tagCounts = new Map<string, Map<string, number>>();

  const incoming = new Map<string, number>();
  const hasIncomingSummary = atlas.pages.some((page) => page.incomingReferences !== undefined);
  if (hasIncomingSummary) {
    for (const page of atlas.pages) {
      incoming.set(page.id, page.incomingReferences ?? 0);
    }
  } else {
    for (const reference of atlas.references) {
      incoming.set(reference.targetId, (incoming.get(reference.targetId) ?? 0) + reference.count);
    }
  }

  const facts = new Map<string, PageFacts>();
  for (const page of atlas.pages) {
    const region = regionById.get(page.notebookId);
    if (region) {
      region.pageCount++;
      region.characters += page.characters;
      const counts = tagCounts.get(page.notebookId) ?? new Map<string, number>();
      for (const rawTag of page.tags ?? []) {
        const tag = rawTag.trim();
        if (!tag) continue;
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
        region.traits[classifyTag(tag, profile)]++;
      }
      tagCounts.set(page.notebookId, counts);
    }
    const created = timestamp(page.created);
    const updated = timestamp(page.updated);
    facts.set(page.id, {
      childCount: childCount.get(page.id) ?? 0,
      depth: depthOf(page.id),
      age: created === undefined ? 0 : 1 - normalize(created, minCreated, maxCreated),
      activity: updated === undefined ? 0 : normalize(updated, minUpdated, maxUpdated),
    });
  }

  const scores = new Map<string, number>();
  for (const page of atlas.pages) {
    scores.set(page.id, importance(page, incoming.get(page.id) ?? 0, facts.get(page.id)!));
  }
  let maxScore = 1;
  for (const score of scores.values()) {
    if (score > maxScore) maxScore = score;
  }

  const ranked = [...atlas.pages].sort((a, b) => {
    const delta = (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0);
    return delta !== 0 ? delta : compareIds(a.id, b.id);
  });

  const cityPages: NotePage[] = [];
  const cityIds = new Set<string>();
  const bestByNotebook = new Map<string, NotePage>();
  for (const page of ranked) {
    if (!bestByNotebook.has(page.notebookId)) bestByNotebook.set(page.notebookId, page);
  }
  const notebookBest = [...bestByNotebook.values()].sort((a, b) => {
    const delta = (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0);
    return delta !== 0 ? delta : compareIds(a.id, b.id);
  });
  for (const page of notebookBest) {
    if (cityPages.length >= cityCount) break;
    cityPages.push(page);
    cityIds.add(page.id);
  }
  for (const page of ranked) {
    if (cityPages.length >= cityCount) break;
    if (cityIds.has(page.id)) continue;
    cityPages.push(page);
    cityIds.add(page.id);
  }
  cityPages.sort((a, b) => {
    const delta = (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0);
    return delta !== 0 ? delta : compareIds(a.id, b.id);
  });

  const townPages = ranked.filter((page) => !cityIds.has(page.id)).slice(0, townCount);
  const settlements: SemanticSettlement[] = [
    ...cityPages.map((page) => ({ page, tier: 'city' as const })),
    ...townPages.map((page) => ({ page, tier: 'town' as const })),
  ].map(({ page, tier }) => {
    const pageFacts = facts.get(page.id)!;
    return {
      pageId: page.id,
      ...settlementTitles(page),
      regionId: page.notebookId,
      tier,
      weight: (scores.get(page.id) ?? 0) / maxScore,
      incomingReferences: incoming.get(page.id) ?? 0,
      characters: page.characters,
      parentPageId: page.parentPageId ?? null,
      childCount: pageFacts.childCount,
      depth: pageFacts.depth,
      created: page.created,
      updated: page.updated,
      tags: (page.tags ?? [])
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 3),
      age: pageFacts.age,
      activity: pageFacts.activity,
      assetCount: (page.assets ?? []).reduce((sum, asset) => sum + asset.count, 0),
    };
  });

  const selected = new Set(settlements.map((settlement) => settlement.pageId));
  const referenceRoutes: SemanticRoute[] = atlas.references
    .filter(
      (reference) =>
        selected.has(reference.sourceId) &&
        selected.has(reference.targetId) &&
        reference.sourceId !== reference.targetId,
    )
    .map((reference) => ({
      sourcePageId: reference.sourceId,
      targetPageId: reference.targetId,
      weight: reference.count,
      directCount: reference.directCount ?? 0,
      kind: 'reference',
    }));
  const hierarchyRoutes: SemanticRoute[] = [];
  for (const settlement of settlements) {
    if (!settlement.parentPageId || !selected.has(settlement.parentPageId)) continue;
    hierarchyRoutes.push({
      sourcePageId: settlement.parentPageId,
      targetPageId: settlement.pageId,
      weight: 1,
      directCount: 0,
      kind: 'hierarchy',
    });
  }
  const routes = [...referenceRoutes, ...hierarchyRoutes].sort(
    (a, b) =>
      compareIds(a.sourcePageId, b.sourcePageId) ||
      compareIds(a.targetPageId, b.targetPageId) ||
      compareIds(a.kind, b.kind),
  );

  const landmarks = atlas.pages
    .filter((page) => selected.has(page.id))
    .flatMap((page) =>
      (page.tags ?? []).map((tag) => ({
        pageId: page.id,
        tag,
        kind: siteKindForTag(tag, profile),
      })),
    )
    .filter((landmark) => landmark.tag.trim().length > 0)
    .sort((a, b) => compareIds(a.pageId, b.pageId) || compareIds(a.tag, b.tag));

  const resources: SemanticResource[] = [];
  for (const settlement of settlements) {
    if (resources.length >= MAX_RESOURCES) break;
    const page = pageById.get(settlement.pageId);
    const assets = [...(page?.assets ?? [])]
      .sort((a, b) => compareIds(a.path, b.path))
      .slice(0, MAX_RESOURCES_PER_PAGE);
    for (const asset of assets) {
      if (resources.length >= MAX_RESOURCES) break;
      resources.push({ pageId: settlement.pageId, path: asset.path, count: asset.count });
    }
  }
  resources.sort((a, b) => compareIds(a.pageId, b.pageId) || compareIds(a.path, b.path));

  const regions: SemanticRegion[] = regionDrafts.map((region) => {
    const counts = tagCounts.get(region.id) ?? new Map<string, number>();
    const dominantTags = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || compareIds(a[0], b[0]))
      .slice(0, 3)
      .map(([tag]) => tag);
    return {
      ...region,
      dominantTags,
      texture: terrainThemeFor(region.traits, region.pageCount, profile.terrainOrder),
    };
  });

  return { version: 1, regions, settlements, routes, landmarks, resources };
}
