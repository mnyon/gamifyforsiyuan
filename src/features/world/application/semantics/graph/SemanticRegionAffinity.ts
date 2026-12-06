import type { NoteAtlas, NotePage, NoteRegionReference } from '../../../domain/NoteAtlas.js';
import type { WorldSemantics } from '../WorldSemantics.js';
import type { SemanticRegionEdge, SemanticRegionNode } from './SemanticWorldGraph.js';

const REFERENCE_WEIGHT = 0.8;
const TRAIT_WEIGHT = 0.2;
const COMPARE = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function regionRawWeight(region: WorldSemantics['regions'][number]): number {
  const tagCount = Object.values(region.traits).reduce((sum, value) => sum + value, 0);
  return (
    1 + Math.log1p(region.pageCount) + Math.log1p(region.characters) + 0.5 * Math.log1p(tagCount)
  );
}

export function traitSimilarity(
  left: WorldSemantics['regions'][number],
  right: WorldSemantics['regions'][number],
): number {
  let dot = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;
  for (const key of Object.keys(left.traits) as (keyof typeof left.traits)[]) {
    const a = left.traits[key];
    const b = right.traits[key];
    dot += a * b;
    leftMagnitude += a * a;
    rightMagnitude += b * b;
  }
  if (!leftMagnitude || !rightMagnitude) return 0;
  return dot / Math.sqrt(leftMagnitude * rightMagnitude);
}

export function regionReferenceCounts(
  atlas: NoteAtlas,
  pageById: ReadonlyMap<string, NotePage>,
): NoteRegionReference[] {
  if (atlas.regionReferences) return atlas.regionReferences;
  const counts = new Map<string, NoteRegionReference>();
  for (const reference of atlas.references) {
    const source = pageById.get(reference.sourceId)?.notebookId;
    const target = pageById.get(reference.targetId)?.notebookId;
    if (!source || !target || source === target) continue;
    const key = source + '\u0000' + target;
    const existing = counts.get(key);
    if (existing) existing.count++;
    else
      counts.set(key, {
        sourceNotebookId: source,
        targetNotebookId: target,
        count: 1,
      });
  }
  return [...counts.values()];
}

export function regionEdges(
  regions: readonly SemanticRegionNode[],
  references: readonly NoteRegionReference[],
  semantics: WorldSemantics,
): SemanticRegionEdge[] {
  const semanticsRegion = new Map(semantics.regions.map((region) => [region.id, region]));
  const known = new Set(regions.map((region) => region.id));
  const pageCount = new Map(regions.map((region) => [region.id, region.pageCount]));
  const edges = new Map<string, SemanticRegionEdge>();

  for (const reference of references) {
    if (reference.sourceNotebookId === reference.targetNotebookId) continue;
    if (!known.has(reference.sourceNotebookId) || !known.has(reference.targetNotebookId)) continue;
    const source = semanticsRegion.get(reference.sourceNotebookId);
    const target = semanticsRegion.get(reference.targetNotebookId);
    if (!source || !target) continue;
    const [first, second] =
      COMPARE(source.id, target.id) <= 0 ? [source, target] : [target, source];
    const key = first.id + '\u0000' + second.id;
    const affinity = Math.min(
      1,
      reference.count /
        Math.max(1, (pageCount.get(first.id) ?? 0) + (pageCount.get(second.id) ?? 0)),
    );
    const similarity = traitSimilarity(first, second);
    const existing = edges.get(key);
    if (existing) {
      existing.referenceCount += reference.count;
      const nextAffinity = Math.min(
        1,
        existing.referenceCount /
          Math.max(1, (pageCount.get(first.id) ?? 0) + (pageCount.get(second.id) ?? 0)),
      );
      existing.weight = REFERENCE_WEIGHT * nextAffinity + TRAIT_WEIGHT * similarity;
      continue;
    }
    edges.set(key, {
      sourceRegionId: first.id,
      targetRegionId: second.id,
      referenceCount: reference.count,
      traitSimilarity: similarity,
      weight: REFERENCE_WEIGHT * affinity + TRAIT_WEIGHT * similarity,
    });
  }

  for (let left = 0; left < regions.length; left++) {
    for (let right = left + 1; right < regions.length; right++) {
      const a = semanticsRegion.get(regions[left].id);
      const b = semanticsRegion.get(regions[right].id);
      if (!a || !b) continue;
      const key = COMPARE(a.id, b.id) <= 0 ? a.id + '\u0000' + b.id : b.id + '\u0000' + a.id;
      if (edges.has(key)) continue;
      const similarity = traitSimilarity(a, b);
      if (similarity < 0.6) continue;
      edges.set(key, {
        sourceRegionId: COMPARE(a.id, b.id) <= 0 ? a.id : b.id,
        targetRegionId: COMPARE(a.id, b.id) <= 0 ? b.id : a.id,
        referenceCount: 0,
        traitSimilarity: similarity,
        weight: TRAIT_WEIGHT * similarity,
      });
    }
  }

  return [...edges.values()].sort(
    (a, b) =>
      COMPARE(a.sourceRegionId, b.sourceRegionId) || COMPARE(a.targetRegionId, b.targetRegionId),
  );
}
