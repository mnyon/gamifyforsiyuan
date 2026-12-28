import type { WorldMap } from '../../application/map/WorldMap.js';
import type { MapDrawing } from '../../application/rendering/MapDrawing.js';
import type { GenerateWorldMapCommand } from '../../application/generation/ChartSpec.js';
import type { RegionalMapRequest } from '../../application/semantics/RegionalNotes.js';
import type { SemanticRoute } from '../../application/semantics/WorldSemantics.js';
import { DeterministicRng } from '../../domain/DeterministicRng.js';
import type { WorldPoint, WorldRect } from '../../domain/SpatialPrimitives.js';
import { placeMapLabels } from '../labels/AnnealingMapLabelPlacer.js';
import { ApproxFontMetricsRepository } from '../labels/ApproxFontMetricsRepository.js';
import { SemanticRoadPlanner } from '../roads/SemanticRoadPlanner.js';
import { SettlementSitePlanner } from '../sites/SettlementSitePlanner.js';
import { placeRegionalTowns } from './PlaceRegionalTowns.js';
import { placeRegionalDirectories } from './PlaceRegionalDirectories.js';

function pair(a: string, b: string): string {
  return a < b ? a + '|' + b : b + '|' + a;
}

export function regionalRoutes(
  request: RegionalMapRequest,
  pages: ReadonlySet<string>,
  existing: readonly SemanticRoute[],
): SemanticRoute[] {
  const published = new Set(existing.map((route) => pair(route.sourcePageId, route.targetPageId)));
  const allowed = (source: string, target: string) =>
    source !== target &&
    pages.has(source) &&
    pages.has(target) &&
    !published.has(pair(source, target));
  const citations: SemanticRoute[] = request.references
    .filter((link) => allowed(link.sourceId, link.targetId))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12)
    .map((link) => ({
      sourcePageId: link.sourceId,
      targetPageId: link.targetId,
      weight: link.count,
      kind: 'reference',
      directCount: link.directCount ?? 0,
    }));
  const directories: SemanticRoute[] = request.notes.flatMap(({ pageId, parentPageId }) =>
    parentPageId && allowed(parentPageId, pageId)
      ? [
          {
            sourcePageId: parentPageId,
            targetPageId: pageId,
            kind: 'hierarchy',
            weight: 1,
            directCount: 0,
          },
        ]
      : [],
  );
  return [...directories, ...citations];
}

/** Add regional drawing primitives over a completed world map. */
export function addRegionalDrawing(
  map: WorldMap,
  draw: MapDrawing,
  command: GenerateWorldMapCommand,
  request: RegionalMapRequest,
): { draw: MapDrawing; frame?: WorldRect } {
  if (!command.semantics?.regions.some((region) => region.id === request.regionId)) return { draw };
  const anchor = command.layout?.regions.find((region) => region.regionId === request.regionId);
  const towns = command.towns === false ? [] : placeRegionalTowns(map, request, anchor);
  const cities = map.cities.filter(({ regionId }) => regionId === request.regionId);
  const worldTowns = map.towns.filter(({ regionId }) => regionId === request.regionId);
  const pages = new Set(
    [...cities, ...worldTowns, ...towns].flatMap(({ pageId }) => (pageId ? [pageId] : [])),
  );
  const { land, flux } = map.requireHydrology();
  const graph = map.requireGraph();
  const normal = (point: WorldPoint) => map.extents.normalized(point);
  const roads =
    command.roads === false
      ? []
      : new SemanticRoadPlanner().plan({
          graph,
          land,
          flux,
          height: map.requireHeight(),
          landOnly: true,
          cities,
          towns: [...worldTowns, ...towns],
          routes: regionalRoutes(request, pages, command.semantics.routes),
        });
  const sites =
    command.sites === false
      ? []
      : new SettlementSitePlanner().plan({
          extents: map.extents,
          cities: [],
          towns,
          resources: [],
          landmarks: request.notes.flatMap(({ pageId, tags }) =>
            (tags ?? []).slice(0, 2).map((tag) => ({ pageId, tag })),
          ),
        });
  const labels =
    command.labels === false || !towns.length
      ? []
      : placeMapLabels(
          {
            graph,
            land,
            extents: map.extents,
            imgWidth: draw.width,
            imgHeight: draw.height,
            random: new DeterministicRng(command.seed),
            cities: [],
            towns,
            sites,
            owner: new Int32Array(0),
            contourPoints: map.contours.flat(),
            riverPoints: map.rivers.flat(),
            borderPoints: [],
            reservedLabels: [
              ...draw.label.map(({ extents }) => extents),
              ...[...draw.city, ...draw.town, ...draw.site].map(({ x, y }) => ({
                minx: x - 6 / draw.width,
                maxx: x + 6 / draw.width,
                miny: y - 6 / draw.height,
                maxy: y + 6 / draw.height,
              })),
            ],
          },
          new ApproxFontMetricsRepository(),
        );
  const directories = new Map(request.notes.map(({ pageId, directory }) => [pageId, directory]));
  const drawing: MapDrawing = {
    ...draw,
    town: [
      ...draw.town,
      ...towns.map((town) => ({
        ...normal(town.position),
        r: 1.9,
        name: town.name,
        pageId: town.pageId,
        detail: directories.get(town.pageId!) ?? '',
        regional: true,
      })),
    ],
    road: [
      ...draw.road,
      ...roads.map((road) => ({
        points: road.points.map(normal),
        weight: road.weight,
        direct: false,
        hierarchy: road.hierarchy,
        regional: true,
      })),
    ],
    site: [
      ...draw.site,
      ...sites.map((site) => ({
        ...normal(site.position),
        kind: site.kind,
        tag: site.tag,
        pageId: site.pageId,
        regional: true,
      })),
    ],
    label: [...draw.label, ...labels],
  };
  const points = [...cities, ...worldTowns, ...towns].map(({ position }) => normal(position));
  Object.assign(drawing, placeRegionalDirectories(map, drawing, request, anchor));
  points.push(...(drawing.directories ?? []));
  if (!points.length && anchor) points.push(anchor);
  const labelsInRegion = drawing.label.filter(({ pageId }) => pageId && pages.has(pageId));
  const frame = points.length
    ? {
        minx:
          Math.min(
            ...points.map(({ x }) => x),
            ...labelsInRegion.map(({ extents }) => extents.minx),
          ) - 0.035,
        maxx:
          Math.max(
            ...points.map(({ x }) => x),
            ...labelsInRegion.map(({ extents }) => extents.maxx),
          ) + 0.035,
        miny:
          Math.min(
            ...points.map(({ y }) => y),
            ...labelsInRegion.map(({ extents }) => extents.miny),
          ) - 0.05,
        maxy:
          Math.max(
            ...points.map(({ y }) => y),
            ...labelsInRegion.map(({ extents }) => extents.maxy),
          ) + 0.05,
      }
    : undefined;
  return { draw: drawing, frame };
}
