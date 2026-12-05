import type { Extent2d } from '../../domain/Extent2d.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { MapSite, SiteKind } from '../../application/sites/MapSite.js';
import type { SiteInput, SitePlanner } from '../../application/sites/SiteRepository.js';
import { siteKindForTag } from '../../application/semantics/SemanticRules.js';

const MAX_SITES = 80;
const MAX_PER_SETTLEMENT = 4;

export function classifySiteKind(tag: string): SiteKind {
  return siteKindForTag(tag);
}

function hash(text: string): number {
  let value = 0 >>> 0;
  for (let index = 0; index < text.length; index++) {
    value = (Math.imul(value, 31) + text.charCodeAt(index)) >>> 0;
  }
  return value;
}

function clampPoint(point: WorldPoint, extents: Extent2d, margin: number): WorldPoint {
  return {
    x: Math.max(extents.minx + margin, Math.min(extents.maxx - margin, point.x)),
    y: Math.max(extents.miny + margin, Math.min(extents.maxy - margin, point.y)),
  };
}

/**
 * Place one small landmark per distinct tag kind around a settlement. Sites
 * are limited so a heavily tagged page cannot flood the preview.
 */
export class SettlementSitePlanner implements SitePlanner {
  plan(input: SiteInput): MapSite[] {
    const settlementByPage = new Map<string, { position: WorldPoint; weight: number }>();
    for (const city of input.cities) {
      if (city.pageId) {
        settlementByPage.set(city.pageId, { position: city.position, weight: city.weight });
      }
    }
    for (const town of input.towns) {
      if (town.pageId) {
        settlementByPage.set(town.pageId, { position: town.position, weight: town.weight });
      }
    }

    const tagsByPage = new Map<string, { tag: string; kind: SiteKind }[]>();
    for (const landmark of input.landmarks) {
      if (!settlementByPage.has(landmark.pageId)) continue;
      const tags = tagsByPage.get(landmark.pageId) ?? [];
      tags.push({
        tag: landmark.tag,
        kind: landmark.kind ?? classifySiteKind(landmark.tag),
      });
      tagsByPage.set(landmark.pageId, tags);
    }

    const resourcesByPage = new Map<string, string[]>();
    for (const resource of input.resources) {
      if (!settlementByPage.has(resource.pageId)) continue;
      const paths = resourcesByPage.get(resource.pageId) ?? [];
      paths.push(resource.path);
      resourcesByPage.set(resource.pageId, paths);
    }
    const pagesWithSites = new Set([...tagsByPage.keys(), ...resourcesByPage.keys()]);
    if (!pagesWithSites.size) return [];

    const radius = Math.min(input.extents.width, input.extents.height) * 0.025;
    const margin = Math.min(input.extents.width, input.extents.height) * 0.02;
    const pages = [...pagesWithSites].sort((a, b) => {
      const delta = (settlementByPage.get(b)?.weight ?? 0) - (settlementByPage.get(a)?.weight ?? 0);
      return delta !== 0 ? delta : a < b ? -1 : a > b ? 1 : 0;
    });

    const sites: MapSite[] = [];
    for (const pageId of pages) {
      if (sites.length >= MAX_SITES) break;
      const settlement = settlementByPage.get(pageId)!;
      const kinds = new Set<SiteKind>();
      const tags = [...(tagsByPage.get(pageId) ?? [])].sort((a, b) =>
        a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0,
      );
      let placed = 0;
      for (const entry of tags) {
        if (placed >= MAX_PER_SETTLEMENT || sites.length >= MAX_SITES) break;
        const kind = entry.kind;
        if (kinds.has(kind)) continue;
        kinds.add(kind);
        const angle = ((hash(pageId + '#' + kind) % 360) * Math.PI) / 180;
        const position = clampPoint(
          {
            x: settlement.position.x + Math.cos(angle) * radius,
            y: settlement.position.y + Math.sin(angle) * radius,
          },
          input.extents,
          margin,
        );
        sites.push({ id: sites.length, pageId, tag: entry.tag, kind, position });
        placed++;
      }

      const resourcePath = resourcesByPage.get(pageId)?.[0];
      if (resourcePath && placed < MAX_PER_SETTLEMENT && sites.length < MAX_SITES) {
        const angle = ((hash(pageId + '#resource') % 360) * Math.PI) / 180;
        const position = clampPoint(
          {
            x: settlement.position.x + Math.cos(angle) * radius,
            y: settlement.position.y + Math.sin(angle) * radius,
          },
          input.extents,
          margin,
        );
        sites.push({
          id: sites.length,
          pageId,
          tag: resourcePath,
          kind: 'resource',
          position,
        });
      }
    }
    return sites;
  }
}
