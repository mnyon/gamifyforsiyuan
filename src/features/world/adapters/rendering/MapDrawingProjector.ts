import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { WorldMap } from '../../application/map/WorldMap.js';
import { cullOverlappingLabels } from '../../application/labels/MapLabel.js';
import type { MapDrawing, MapDrawingOptions } from '../../application/rendering/MapDrawing.js';
import type { MapDrawingProjector } from '../../application/rendering/MapDrawingRepository.js';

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
        : map.terrainTextures.map((item) => ({
            ...map.extents.normalized(item.position),
            kind: item.kind,
            strength: item.strength,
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
            name: c.name,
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
            name: t.name,
            pageId: t.pageId,
            detail: detailFor(t),
          }));

    let labels = options.labels === false ? [] : [...map.labels];
    if (options.areaLabels === false) {
      labels = labels.filter((l) => l.kind !== 'area');
    }

    // Keep text boxes inside the canvas even when every candidate was
    // rejected because the marker sits on the border.
    labels = labels.map((label) => {
      const box = label.extents;
      const marginX = (label.fontsize / map.imgWidth) * 2.0;
      const marginY = (label.fontsize / map.imgHeight) * 2.2;
      let dx = 0;
      let dy = 0;
      if (box.minx < marginX) dx = marginX - box.minx;
      else if (box.maxx > 1 - marginX) dx = 1 - marginX - box.maxx;
      if (box.miny < marginY) dy = marginY - box.miny;
      else if (box.maxy > 1 - marginY) dy = 1 - marginY - box.maxy;
      if (dx === 0 && dy === 0) return label;
      return {
        ...label,
        position: { x: label.position.x + dx, y: label.position.y + dy },
        extents: {
          minx: box.minx + dx,
          miny: box.miny + dy,
          maxx: box.maxx + dx,
          maxy: box.maxy + dy,
        },
      };
    });
    // Clamping can push two edge labels into each other; cull again.
    labels = cullOverlappingLabels(labels);

    return {
      title: options.title ?? '笔记世界',
      width: map.imgWidth,
      height: map.imgHeight,
      drawScale,
      contour,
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
