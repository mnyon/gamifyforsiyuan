import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { WorldMap } from '../../application/map/WorldMap.js';
import type { MapDrawing, MapDrawingOptions } from '../../application/rendering/MapDrawing.js';
import type { MapDrawingProjector } from '../../application/rendering/MapDrawingRepository.js';
import { projectOcean } from './MapOceanProjector.js';

const markerSize = (weight: number | undefined): number =>
  0.6 + 0.4 * Math.max(0, Math.min(1, weight ?? 1));

const detailFor = (item: {
  regionName?: string;
  incomingReferences?: number;
  characters?: number;
  tags?: readonly string[];
  updated?: string;
}): string =>
  [
    item.regionName,
    item.incomingReferences !== undefined ? `${item.incomingReferences} 入链` : '',
    item.characters !== undefined ? `${item.characters} 字` : '',
    item.tags?.length ? item.tags.map((tag) => '#' + tag).join(' ') : '',
    item.updated && /^\d{8}/.test(item.updated)
      ? `更新 ${item.updated.slice(0, 4)}-${item.updated.slice(4, 6)}-${item.updated.slice(6, 8)}`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

/**
 * Projects the aggregate into normalised primitive arrays. Keeping this in
 * the adapter layer means the application never depends on SVG/JSON shape.
 */
export class DefaultMapDrawingProjector implements MapDrawingProjector {
  project(map: WorldMap, options: MapDrawingOptions = {}): MapDrawing {
    const drawScale = options.drawScale ?? 1;
    const normalize = (points: readonly WorldPoint[]): WorldPoint[] =>
      points.map((p) => map.extents.normalized(p));

    const contour = options.contours === false ? [] : map.contours.map(normalize);
    const ocean =
      options.textures === false || options.contours === false
        ? undefined
        : projectOcean(map.requireGraph(), map.requireHydrology().land, map.extents);
    const river = options.rivers === false ? [] : map.rivers.map(normalize);
    const slope =
      options.slopes === false
        ? []
        : map.slopePolygons.map((s) => ({
            points: normalize(s.points),
            value: s.value,
          }));
    const territory =
      options.borders === false ? [] : (map.territory?.borders ?? []).map(normalize);
    const region =
      options.regionBorders === false ? [] : (map.territory?.regionBorders ?? []).map(normalize);
    const road =
      options.roads === false
        ? []
        : map.roads.map((item) => ({
            points: normalize(item.points),
            weight: item.weight,
            direct: item.direct,
            hierarchy: item.hierarchy,
          }));
    const site =
      options.sites === false
        ? []
        : map.sites.map((item) => ({
            ...map.extents.normalized(item.position),
            kind: item.kind,
            tag: item.tag,
            pageId: item.pageId,
          }));
    const texture =
      options.textures === false
        ? []
        : map.terrainTextures.map(({ position, id: _id, ...mark }) => ({
            ...mark,
            ...map.extents.normalized(position),
            ...(mark.kind === 'water' && { strokes: mark.strokes.map(normalize) }),
          }));
    const feature =
      options.landforms === false
        ? []
        : map.landforms.map((landform) => ({
            kind: landform.kind,
            points: normalize(landform.points),
            importance: landform.importance,
            regionId: landform.regionId,
            regionName: landform.regionName,
            label:
              [landform.anchorAName, landform.anchorBName].filter(Boolean).join(' — ') ||
              landform.regionName,
            dominantTag: landform.dominantTag,
          }));

    const markerScale = Math.max(0.45, Math.min(1.5, map.imgWidth / 1920));
    const city =
      options.cities === false
        ? []
        : map.cities.map((c) => ({
            x: map.extents.normalized(c.position).x,
            y: map.extents.normalized(c.position).y,
            r: 10 * markerScale * markerSize(c.weight),
            name: c.fullTitle ?? c.name,
            pageId: c.pageId,
            detail: detailFor(c),
          }));
    const town =
      options.towns === false
        ? []
        : map.towns.map((t) => ({
            x: map.extents.normalized(t.position).x,
            y: map.extents.normalized(t.position).y,
            r: 5 * markerScale * markerSize(t.weight),
            name: t.fullTitle ?? t.name,
            pageId: t.pageId,
            detail: detailFor(t),
          }));

    const labels =
      options.labels === false
        ? []
        : map.labels.filter((label) => options.areaLabels !== false || label.kind !== 'area');

    return {
      title: options.title ?? '笔记世界',
      width: map.imgWidth,
      height: map.imgHeight,
      drawScale,
      contour,
      ...(ocean && { ocean }),
      river,
      slope,
      city,
      town,
      road,
      region,
      territory,
      site,
      texture,
      feature,
      label: labels,
    };
  }
}
