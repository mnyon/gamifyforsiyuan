/**
 * Deterministic SVG renderer for the parchment-and-ink map drawing model.
 * Consumes `MapDrawing` only; note semantics are resolved before this layer.
 */
import {
  MAP_AREA_LABEL_TRACKING,
  MAP_LABEL_LINE_HEIGHT,
} from '../../application/labels/MapLabel.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { MapDrawing } from '../../application/rendering/MapDrawing.js';
import type { SvgMapRenderer } from '../../application/rendering/MapDrawingRepository.js';
import { PARCHMENT_INK, type MapTheme } from '../../application/rendering/MapTheme.js';
import type { SiteKind } from '../../application/sites/MapSite.js';
import type { WorldEvolution } from '../../application/snapshot/WorldEvolution.js';
import { MapSymbolLibrary } from './MapSymbols.js';
import { renderLabelLeader } from './MapLabelLeader.js';
import { renderRangeLayer, renderRiverLayer } from './MapFeatureRenderer.js';
import { renderForestLayer } from './MapForestRenderer.js';
import { renderFarmLayer, renderShoreLayer } from './MapFieldAndShoreRenderer.js';
import { renderOceanLayer } from './MapOceanRenderer.js';
import {
  renderEvolutionFeatures,
  renderEvolutionImprint,
  renderEvolutionRegions,
} from './MapEvolutionRenderer.js';
import { createTerrainClearance } from './MapTerrainClearance.js';
import { settlementSymbol } from './MapSettlementSymbol.js';
import { ARCHIVE_LANDMARK_PATH } from './MapLandmarkSymbols.js';
import {
  renderBoundaries,
  renderRoads,
  renderNetworkLegend,
  roadKind,
} from './MapNetworkRenderer.js';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function path(points: readonly WorldPoint[], width: number, height: number): string {
  if (points.length === 0) return '';
  const coords = points.map((p) => `${(p.x * width).toFixed(2)},${(p.y * height).toFixed(2)}`);
  return `M${coords.join('L')}`;
}

function hitAttributes(pageId: string | undefined, title: string, detail?: string): string {
  const id = pageId ? ` data-page-id="${escapeXml(pageId)}"` : '';
  const meta = detail ? ` data-meta="${escapeXml(detail)}"` : '';
  return `${id} data-title="${escapeXml(title)}"${meta}`;
}

function siteShape(
  symbols: MapSymbolLibrary,
  kind: SiteKind,
  x: number,
  y: number,
  size: number,
): string {
  const illustration = symbols.use(`landmark-${kind}`, x, y, size * 2, size * 2);
  if (illustration) return illustration;
  const sx = x.toFixed(2);
  const sy = y.toFixed(2);
  const s = size.toFixed(2);
  switch (kind) {
    case 'port':
    case 'market':
      return `<path d="M${sx},${(y - size).toFixed(2)}L${(x + size).toFixed(2)},${sy}L${sx},${(y + size).toFixed(2)}L${(x - size).toFixed(2)},${sy}Z"/>`;
    case 'mountain':
    case 'forest':
      return `<path d="M${sx},${(y - size).toFixed(2)}L${(x + size).toFixed(2)},${(y + size).toFixed(2)}L${(x - size).toFixed(2)},${(y + size).toFixed(2)}Z"/>`;
    case 'library':
    case 'farm':
      return `<rect x="${(x - size).toFixed(2)}" y="${(y - size).toFixed(2)}" width="${(size * 2).toFixed(2)}" height="${(size * 2).toFixed(2)}"/>`;
    case 'archive':
      return `<svg x="${x - size}" y="${y - size}" width="${size * 2}" height="${size * 2}" viewBox="0 0 16 17"><path stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" d="${ARCHIVE_LANDMARK_PATH}"/></svg>`;
    case 'resource':
      return `<path d="M${(x - size).toFixed(2)},${sy}L${(x + size).toFixed(2)},${sy}M${sx},${(y - size).toFixed(2)}L${sx},${(y + size).toFixed(2)}"/>`;
    case 'tower':
      return `<path d="M${(x - size).toFixed(2)},${(y + size).toFixed(2)}L${(x - size).toFixed(2)},${sy}L${sx},${(y - size).toFixed(2)}L${(x + size).toFixed(2)},${sy}L${(x + size).toFixed(2)},${(y + size).toFixed(2)}Z"/>`;
    case 'water':
    case 'mark':
      return `<circle cx="${sx}" cy="${sy}" r="${(size * 0.8).toFixed(2)}"/>`;
    default:
      return `<circle cx="${sx}" cy="${sy}" r="${s}"/>`;
  }
}

function paperNote(x: number, y: number, scale: number, theme: MapTheme): string {
  const width = 4 * scale;
  const height = 5 * scale;
  return `<g fill="${theme.background}" stroke="${theme.ink}" stroke-width="${(0.8 * scale).toFixed(2)}"><path d="M${(x - width).toFixed(2)} ${(y - height).toFixed(2)}H${(x + width - 2 * scale).toFixed(2)}L${(x + width).toFixed(2)} ${(y - height + 2 * scale).toFixed(2)}V${(y + height).toFixed(2)}H${(x - width).toFixed(2)}Z"/><path d="M${(x - width + 3 * scale).toFixed(2)} ${(y - 3 * scale).toFixed(2)}H${(x + width - 3 * scale).toFixed(2)}M${(x - width + 3 * scale).toFixed(2)} ${(y + 1 * scale).toFixed(2)}H${(x + width - 3 * scale).toFixed(2)}"/></g>`;
}

function hillStroke(x: number, y: number, size: number): string {
  return `<path d="M${(x - size * 1.4).toFixed(2)},${y.toFixed(2)}q${size.toFixed(2)},-${(size * 1.3).toFixed(2)} ${(size * 1.7).toFixed(2)},-${(size * 0.65).toFixed(2)}t${(size * 1.1).toFixed(2)},${(size * 0.65).toFixed(2)}"/>`;
}

const SITE_LABELS: Record<SiteKind, string> = {
  port: '港口',
  water: '水域',
  mountain: '山地',
  forest: '森林',
  library: '图书',
  archive: '档案馆',
  farm: '农田',
  market: '市场',
  tower: '塔楼',
  resource: '资源',
  mark: '地标',
};

function displaySiteKind(data: MapDrawing, kind: SiteKind): SiteKind {
  return kind === 'archive' && !data.directories ? 'library' : kind;
}

function directoryLayer(data: MapDrawing, theme: MapTheme, scale: number): string {
  return (data.directories ?? [])
    .map((directory) => {
      const x = directory.x * data.width + (directory.shared ? 11 * scale : 0);
      const y = directory.y * data.height + (directory.shared ? -9 * scale : 0);
      const shortName = Array.from(directory.title);
      const name = shortName.length > 9 ? shortName.slice(0, 8).join('') + '…' : directory.title;
      const title = escapeXml(`查看子目录：${directory.title}，${directory.count} 篇笔记`);
      const label = escapeXml(
        directory.shared ? String(directory.count) : `${name} · ${directory.count}`,
      );
      const art = directory.shared
        ? '<path d="M-4 -3H-1L1 -1H5V4H-4Z" stroke-width="1"/>'
        : '<path d="M-9 5V-1L-5 -5L-1 -1V5ZM-2 5V-4L2 -8L6 -4V5ZM6 5V0L9 -3L12 0V5ZM0 5V1H3V5" stroke-width="1.1"/>';
      return `<g class="map-directory-marker" data-map-directory="${escapeXml(directory.id)}" role="button" tabindex="0" aria-label="${title}" transform="translate(${x} ${y}) scale(${scale})" fill="${theme.background}" stroke="${theme.ink}"><title>${title}</title><circle r="${directory.shared ? 7 : 12}" fill="transparent" stroke="none" pointer-events="all"/>${art}<text class="map-directory-caption" y="${directory.shared ? -6 : 15}" text-anchor="middle" font-size="8" font-family="${theme.fontFamily}" fill="${theme.ink}" stroke="${theme.background}" stroke-width="2.8" paint-order="stroke">${label}</text></g>`;
    })
    .join('');
}

function chromeScale(width: number): number {
  return Math.max(0.72, Math.min(2.5, width / 640));
}

function paperDefs(theme: MapTheme, symbols: MapSymbolLibrary): string {
  const defs: string[] = [];
  const symbolDefs = symbols.defs();
  if (symbolDefs) defs.push(symbolDefs);
  if (theme.paperTexture) {
    defs.push(`<filter id="paper-grain" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="${theme.grainSeed}" stitchTiles="stitch"/>
    <feColorMatrix type="saturate" values="0"/>
    <feComponentTransfer><feFuncA type="table" tableValues="0 0.055"/></feComponentTransfer>
  </filter>`);
  }
  if (theme.vignette) {
    defs.push(`<radialGradient id="map-vignette" cx="50%" cy="45%" r="72%">
    <stop offset="0%" stop-color="${theme.ink}" stop-opacity="0"/>
    <stop offset="100%" stop-color="${theme.ink}" stop-opacity="0.12"/>
  </radialGradient>`);
  }
  return defs.length ? `<defs>\n${defs.join('\n')}\n</defs>` : '';
}

function titleLayer(data: MapDrawing, theme: MapTheme): string {
  const PARCHMENT = theme.background;
  const INK = theme.ink;
  const title = data.title.trim();
  if (!title) return '';
  const scale = chromeScale(data.width);
  const fontSize = 15 * scale;
  const x = 12;
  const y = 12;
  const boxWidth = Math.min(data.width * 0.55, Array.from(title).length * fontSize * 0.95 + 20);
  return `<g fill="${INK}" font-family="${theme.fontFamily}">
    <rect x="${x - 4}" y="${y - 4}" width="${boxWidth.toFixed(1)}" height="${(fontSize + 12).toFixed(1)}" rx="4" fill="${PARCHMENT}" opacity="0.82"/>
    <text x="${x}" y="${(y + fontSize).toFixed(1)}" font-size="${fontSize.toFixed(1)}" letter-spacing="1.2">${escapeXml(title)}</text>
  </g>`;
}

function compassLayer(width: number, theme: MapTheme): string {
  const INK = theme.ink;
  const scale = chromeScale(width);
  const cx = width - 26 * scale;
  const cy = 28 * scale;
  const r = 12 * scale;
  return `<g fill="none" stroke="${INK}" stroke-width="${(1 * scale).toFixed(2)}">
    <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}"/>
    <path d="M${cx.toFixed(1)},${(cy - r * 0.7).toFixed(1)}L${(cx + r * 0.3).toFixed(1)},${(cy + r * 0.25).toFixed(1)}L${cx.toFixed(1)},${cy.toFixed(1)}L${(cx - r * 0.3).toFixed(1)},${(cy + r * 0.25).toFixed(1)}Z" fill="${INK}" stroke="none"/>
    <text x="${cx.toFixed(1)}" y="${(cy - r - 4).toFixed(1)}" text-anchor="middle" font-size="${(9 * scale).toFixed(1)}" fill="${INK}" stroke="none" font-family="${theme.fontFamily}">N</text>
  </g>`;
}

function scaleLayer(width: number, height: number, theme: MapTheme): string {
  const INK = theme.ink;
  const scale = chromeScale(width);
  const units = 5;
  const bar = (height / 20) * units;
  const x2 = width - 14;
  const x1 = x2 - bar;
  const y = height - 14;
  return `<g stroke="${INK}" fill="${INK}" stroke-width="${Math.max(0.7, scale).toFixed(2)}">
    <line x1="${x1.toFixed(1)}" y1="${y}" x2="${x2.toFixed(1)}" y2="${y}"/>
    <line x1="${x1.toFixed(1)}" y1="${(y - 4).toFixed(1)}" x2="${x1.toFixed(1)}" y2="${(y + 4).toFixed(1)}"/>
    <line x1="${x2.toFixed(1)}" y1="${(y - 4).toFixed(1)}" x2="${x2.toFixed(1)}" y2="${(y + 4).toFixed(1)}"/>
    <text x="${((x1 + x2) / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="${(9 * scale).toFixed(1)}" stroke="none" font-family="${theme.fontFamily}">${units}</text>
  </g>`;
}

function legendLayer(
  data: MapDrawing,
  theme: MapTheme,
  symbols: MapSymbolLibrary,
): { markup: string; height: number } | undefined {
  const PARCHMENT = theme.background;
  const INK = theme.ink;
  const scale = chromeScale(data.width);
  const kinds = [...new Set(data.site.map((site) => displaySiteKind(data, site.kind)))];
  const left: { label: string; draw: (x: number, y: number) => string }[] = [];
  const right: { label: string; draw: (x: number, y: number) => string }[] = [];
  if (data.city.length) {
    left.push({
      label: '城市',
      draw: (x, y) => settlementSymbol('city', x, y, 4.4 * scale, theme),
    });
  }
  if (data.town.length) {
    left.push({
      label: '城镇',
      draw: (x, y) => settlementSymbol('town', x, y, 3.4 * scale, theme),
    });
  }
  for (const [kind, label, present] of [
    ['main', '主干道', data.road.some((road) => roadKind(road) === 'main')],
    ['trail', '小径', data.road.some((road) => roadKind(road) === 'trail')],
    ['hierarchy', '层级路', data.road.some((road) => road.hierarchy)],
    ['region', '区域边界', data.region.length > 0],
    ['territory', '城市边界', data.territory.length > 0],
  ] as const) {
    if (present)
      left.push({ label, draw: (x, y) => renderNetworkLegend(kind, x, y, scale, theme) });
  }
  for (const kind of kinds) {
    right.push({
      label: SITE_LABELS[kind],
      draw: (x, y) => siteShape(symbols, kind, x, y, 4.4 * scale),
    });
  }
  if (!left.length && !right.length) return undefined;

  const rowHeight = 12 * scale;
  const titleHeight = 15 * scale;
  const padding = 8 * scale;
  const columns = [left, right.slice(0, 5), right.slice(5)].filter((entries) => entries.length);
  const boxWidth = (8 + columns.length * 104) * scale;
  const boxHeight =
    padding * 2 + titleHeight + Math.max(...columns.map((entries) => entries.length)) * rowHeight;
  if (data.width <= 16) return undefined;
  const width = Math.min(boxWidth, data.width - 16);
  const height = boxHeight * (width / boxWidth);

  const rows: string[] = [];
  const renderColumn = (entries: typeof left, columnX: number): void => {
    entries.forEach((entry, index) => {
      const rowY = padding + titleHeight + index * rowHeight + rowHeight * 0.7;
      rows.push(
        `<g transform="translate(${(columnX + 6 * scale).toFixed(1)},${rowY.toFixed(1)})"><g fill="${PARCHMENT}" stroke="${INK}" stroke-width="${(0.9 * scale).toFixed(2)}">${entry.draw(0, 0)}</g><text x="${(12 * scale).toFixed(1)}" y="${(3 * scale).toFixed(1)}" font-size="${(9.5 * scale).toFixed(1)}">${entry.label}</text></g>`,
      );
    });
  };
  columns.forEach((entries, index) => renderColumn(entries, padding + index * 104 * scale));
  return {
    height,
    markup: `<svg class="map-legend-sheet" x="8" y="${data.height + 4}" width="${width.toFixed(2)}" height="${height.toFixed(2)}" viewBox="0 0 ${boxWidth} ${boxHeight}" fill="${INK}" font-family="${theme.fontFamily}">
    <rect width="100%" height="100%" rx="4" fill="${PARCHMENT}"/>
    <text class="map-legend-title" x="${padding.toFixed(1)}" y="${(padding + titleHeight * 0.7).toFixed(1)}" font-size="${(10 * scale).toFixed(1)}" letter-spacing="1">图例</text>
    ${rows.join('')}
  </svg>`,
  };
}

/**
 * Monochrome parchment-and-ink SVG: flat ink line work, light slope shading,
 * and a compact legend/compass/scale chrome.
 */
export function renderMapSvg(
  data: MapDrawing,
  theme: MapTheme = PARCHMENT_INK,
  symbols: MapSymbolLibrary = new MapSymbolLibrary(),
  evolution?: WorldEvolution,
): string {
  const { width, height } = data;
  const scale = data.drawScale;
  const PARCHMENT = theme.background;
  const INK = theme.ink;
  const INK_RGB = theme.inkRgb;
  const legend = theme.chrome.legend && !evolution ? legendLayer(data, theme, symbols) : undefined;
  const sheetHeight = height + (legend ? Math.ceil(legend.height) + 8 : 0);
  const out: string[] = [];

  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${sheetHeight}" viewBox="0 0 ${width} ${sheetHeight}" data-map-height="${height}" shape-rendering="geometricPrecision">`,
  );
  out.push(paperDefs(theme, symbols));
  out.push(`<rect width="${width}" height="${sheetHeight}" fill="${PARCHMENT}"/>`);
  out.push(
    `<defs><clipPath id="map-drawing-bounds"><rect width="${width}" height="${height}"/></clipPath></defs>`,
    '<g clip-path="url(#map-drawing-bounds)">',
  );
  if (theme.paperTexture) {
    out.push(
      `<rect width="${width}" height="${height}" fill="${PARCHMENT}" filter="url(#paper-grain)" opacity="0.55"/>`,
    );
  }
  out.push('<g stroke-linecap="round" stroke-linejoin="round">');

  const featureScale = chromeScale(width);
  const ocean = renderOceanLayer(data, INK, featureScale);
  if (ocean) out.push(ocean);

  // Slope shading underneath the line work.
  if (data.slope.length > 0) {
    out.push(`<g stroke="none">`);
    for (const slope of data.slope) {
      const opacity = (0.03 * slope.value).toFixed(3);
      out.push(
        `<path d="${path(slope.points, width, height)}" fill="rgba(${INK_RGB},${opacity})"/>`,
      );
    }
    out.push('</g>');
  }

  const isClear = data.texture.some(({ kind }) => kind !== 'water')
    ? createTerrainClearance(data, featureScale)
    : undefined;
  if (isClear) {
    const hills: string[] = [];
    for (const mark of data.texture) {
      if (mark.kind !== 'mountain') continue;
      const size = 2.2 * scale * (0.75 + 0.35 * Math.max(0, Math.min(1, mark.strength)));
      const x = mark.x * width;
      const y = mark.y * height;
      const padding = 2 * featureScale;
      if (
        isClear({
          minx: x - size * 1.55 - padding,
          miny: y - size * 1.45 - padding,
          maxx: x + size * 1.55 + padding,
          maxy: y + padding,
        })
      )
        hills.push(hillStroke(x, y, size));
    }
    if (hills.length)
      out.push(
        `<g class="map-hill-texture" fill="none" stroke="${INK}" stroke-width="${(0.55 * scale).toFixed(2)}" opacity="0.24">${hills.join('')}</g>`,
      );
  }

  const shoreLayer = renderShoreLayer(data, featureScale);
  if (shoreLayer) out.push(`<g fill="none" stroke="${INK}">${shoreLayer}</g>`);
  if (isClear) {
    const farms = renderFarmLayer(data, featureScale, isClear);
    const forest = renderForestLayer(data, symbols, featureScale, isClear, farms.occupied);
    if (farms.svg || forest) out.push(`<g fill="none" stroke="${INK}">${farms.svg}${forest}</g>`);
  }

  if (data.contour.length > 0) {
    out.push(`<g fill="none" stroke="${INK}" stroke-width="${(1 * scale).toFixed(2)}">`);
    for (const line of data.contour) {
      out.push(`<path d="${path(line, width, height)}"/>`);
    }
    out.push('</g>');
  }

  const rangeLayer = renderRangeLayer(data, symbols, featureScale);
  if (rangeLayer) {
    out.push(
      `<g fill="none" style="--map-relief-paper:${PARCHMENT}" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">${rangeLayer}</g>`,
    );
  }

  const toPath = (points: readonly WorldPoint[]) => path(points, width, height);
  if (evolution) {
    out.push(renderEvolutionRegions(evolution, toPath));
    out.push(renderEvolutionImprint(evolution, toPath));
  }
  out.push(renderBoundaries(data, theme, toPath));
  const riverLayer = renderRiverLayer(data, symbols, featureScale);
  if (riverLayer) {
    out.push(
      `<g fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">${riverLayer}</g>`,
    );
  }

  out.push(renderRoads(data, theme, toPath));
  if (evolution) out.push(renderEvolutionFeatures(evolution, width, height, toPath));

  for (const kind of ['town', 'city'] as const) {
    const isCity = kind === 'city';
    for (const marker of data[kind]) {
      const x = marker.x * width;
      const y = marker.y * height;
      const center = `cx="${x.toFixed(2)}" cy="${y.toFixed(2)}"`;
      const radius = marker.r * scale;
      const hitRadius = radius + (isCity ? 5 : 4);
      const regional = 'regional' in marker && marker.regional;
      out.push(
        `<g class="map-hit${regional ? ' map-regional-town' : ''}"${hitAttributes(marker.pageId, marker.name, marker.detail)}><title>${escapeXml(marker.name)}</title><circle ${center} r="${hitRadius.toFixed(2)}" fill="transparent" stroke="none" pointer-events="all"/><circle class="map-settlement-focus-ring" ${center} r="${(hitRadius - 1.5).toFixed(2)}" fill="none" stroke="none" pointer-events="none"/>${regional ? paperNote(x, y, featureScale, theme) : settlementSymbol(kind, x, y, radius * 0.9, theme)}</g>`,
      );
    }
  }

  if (data.site.length > 0) {
    out.push(`<g fill="${PARCHMENT}" stroke="${INK}" stroke-width="${(0.8 * scale).toFixed(2)}">`);
    const size = 5.5 * featureScale;
    for (const site of data.site) {
      const kind = displaySiteKind(data, site.kind);
      const x = (site.x * width).toFixed(2);
      const y = (site.y * height).toFixed(2);
      out.push(
        `<g class="map-hit map-site${site.regional ? ' map-regional-site' : ''}"${hitAttributes(site.pageId, site.tag, SITE_LABELS[kind])}><title>${escapeXml(site.tag)}</title><circle cx="${x}" cy="${y}" r="${(size + 3).toFixed(2)}" fill="transparent" stroke="none" pointer-events="all"/>${siteShape(symbols, kind, site.x * width, site.y * height, size)}</g>`,
      );
    }
    out.push('</g>');
  }

  if (data.directories?.length) out.push(directoryLayer(data, theme, scale));
  for (const note of data.directoryNotes ?? []) {
    const x = note.x * width;
    const y = note.y * height;
    out.push(
      `<g class="map-hit map-directory-note" data-directory-owner="${escapeXml(note.directoryId)}" display="none"${hitAttributes(note.pageId, note.title)}><title>${escapeXml(note.title)}</title><circle cx="${x}" cy="${y}" r="${11 * featureScale}" fill="transparent" pointer-events="all"/>${paperNote(x, y, featureScale / 2, theme)}</g>`,
    );
  }
  if (data.label.length > 0) {
    const settlements = new Map(
      [...data.town, ...data.city].map((settlement) => [settlement.pageId, settlement]),
    );
    out.push(`<g fill="${INK}" font-family="${theme.fontFamily}" text-anchor="middle">`);
    for (const label of data.label) {
      // Anchor on the measured text box, not the raw anchor point: glyph
      // bearings make the box asymmetric, and using `position` can push the
      // rendered glyphs past the canvas even when `extents` is clamped.
      const box = label.extents;
      const x = (((box.minx + box.maxx) / 2) * width).toFixed(2);
      const fontSize = label.fontsize * scale;
      const style =
        label.kind === 'area'
          ? ` font-style="italic" letter-spacing="${MAP_AREA_LABEL_TRACKING}" opacity="0.82"`
          : '';
      // `<text>` positions the alphabetic baseline; offset by roughly the
      // cap height so the stored box centre is honoured by SVG renderers
      // that do not implement dominant-baseline.
      const lines = label.lines ?? [label.text];
      const lineHeight = fontSize * MAP_LABEL_LINE_HEIGHT;
      const y = ((box.miny + box.maxy) / 2) * height + fontSize * 0.35;
      const firstBaseline = y - ((lines.length - 1) * lineHeight) / 2;
      const className = `map-label-${label.kind}`;
      const settlement = label.pageId ? settlements.get(label.pageId) : undefined;
      const note = settlement
        ? hitAttributes(settlement.pageId, settlement.name, settlement.detail)
        : '';
      const text =
        lines.length === 1 && lines[0] === label.text
          ? escapeXml(label.text)
          : `<title>${escapeXml(label.text)}</title>` +
            lines
              .map(
                (line, index) =>
                  `<tspan x="${x}" y="${(firstBaseline + index * lineHeight).toFixed(2)}">${escapeXml(line)}</tspan>`,
              )
              .join('');
      out.push(renderLabelLeader(data, label, theme, className));
      out.push(
        `<text class="map-label ${className}" x="${x}" y="${firstBaseline.toFixed(2)}" font-size="${fontSize.toFixed(1)}" stroke="${PARCHMENT}" stroke-width="${(2.4 * scale).toFixed(2)}" paint-order="stroke" pointer-events="none"${style}${note}>${text}</text>`,
      );
    }
    out.push('</g>');
  }

  out.push('</g>');
  if (theme.vignette) {
    out.push(
      `<rect width="${width}" height="${height}" fill="url(#map-vignette)" pointer-events="none"/>`,
    );
  }
  if (theme.chrome.title) out.push(titleLayer(data, theme));
  if (theme.chrome.compass) out.push(compassLayer(width, theme));
  if (theme.chrome.scale) out.push(scaleLayer(width, height, theme));
  out.push('</g>');
  if (legend) {
    out.push(
      `<path class="map-legend-divider" d="M8 ${height}H${width - 8}" stroke="${INK}" opacity="0.25"/>`,
      legend.markup,
    );
  }
  out.push('</svg>');
  return out.join('\n');
}

export class SvgMapDrawingRenderer implements SvgMapRenderer {
  constructor(
    private readonly theme: MapTheme = PARCHMENT_INK,
    private readonly symbols: MapSymbolLibrary = new MapSymbolLibrary(),
  ) {}

  render(data: MapDrawing, evolution?: WorldEvolution): string {
    return renderMapSvg(data, this.theme, this.symbols, evolution);
  }
}
