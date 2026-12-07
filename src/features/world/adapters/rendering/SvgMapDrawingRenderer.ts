/**
 * Deterministic SVG renderer for the parchment-and-ink map drawing model.
 * Consumes `MapDrawing` only; note semantics are resolved before this layer.
 */
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { MapDrawing } from '../../application/rendering/MapDrawing.js';
import type { SvgMapRenderer } from '../../application/rendering/MapDrawingRepository.js';
import { PARCHMENT_INK, type MapTheme } from '../../application/rendering/MapTheme.js';
import type { SiteKind } from '../../application/sites/MapSite.js';
import type { TerrainTextureKind } from '../../application/texture/TerrainTexture.js';
import { MapSymbolLibrary } from './MapSymbols.js';
import { renderRangeLayer, renderRiverLayer } from './MapFeatureRenderer.js';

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

function siteShape(kind: SiteKind, x: number, y: number, size: number): string {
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

function textureShape(kind: TerrainTextureKind, x: number, y: number, size: number): string {
  switch (kind) {
    case 'mountain':
      return `<path d="M${x.toFixed(2)},${(y - size).toFixed(2)}L${(x + size).toFixed(2)},${(y + size).toFixed(2)}L${(x - size).toFixed(2)},${(y + size).toFixed(2)}Z"/>`;
    case 'forest':
      return `<path d="M${x.toFixed(2)},${(y - size).toFixed(2)}L${(x + size).toFixed(2)},${(y + size * 0.5).toFixed(2)}L${(x - size).toFixed(2)},${(y + size * 0.5).toFixed(2)}Z M${x.toFixed(2)},${(y + size * 0.5).toFixed(2)}L${x.toFixed(2)},${(y + size).toFixed(2)}"/>`;
    case 'water':
      return `<path d="M${(x - size).toFixed(2)},${y.toFixed(2)}Q${(x - size * 0.5).toFixed(2)},${(y - size * 0.7).toFixed(2)} ${x.toFixed(2)},${y.toFixed(2)}T${(x + size).toFixed(2)},${y.toFixed(2)}"/>`;
    case 'farm':
      return `<path d="M${(x - size).toFixed(2)},${(y + size).toFixed(2)}L${(x - size).toFixed(2)},${(y - size).toFixed(2)}M${x.toFixed(2)},${(y + size).toFixed(2)}L${x.toFixed(2)},${(y - size).toFixed(2)}M${(x + size).toFixed(2)},${(y + size).toFixed(2)}L${(x + size).toFixed(2)},${(y - size).toFixed(2)}"/>`;
  }
}

const SITE_LABELS: Record<SiteKind, string> = {
  port: '港口',
  water: '水域',
  mountain: '山地',
  forest: '森林',
  library: '图书',
  farm: '农田',
  market: '市场',
  tower: '塔楼',
  resource: '资源',
  mark: '地标',
};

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

function legendLayer(data: MapDrawing, theme: MapTheme): string {
  const PARCHMENT = theme.background;
  const INK = theme.ink;
  const scale = chromeScale(data.width);
  const kinds = [...new Set(data.site.map((site) => site.kind))].slice(0, 4);
  const left: { label: string; draw: (x: number, y: number) => string }[] = [];
  const right: { label: string; draw: (x: number, y: number) => string }[] = [];
  if (data.city.length) {
    left.push({
      label: '城市',
      draw: (x, y) => `<circle cx="${x}" cy="${y}" r="${(3 * scale).toFixed(1)}"/>`,
    });
  }
  if (data.town.length) {
    left.push({
      label: '城镇',
      draw: (x, y) => `<circle cx="${x}" cy="${y}" r="${(2.2 * scale).toFixed(1)}"/>`,
    });
  }
  const roadLine = (dash: string) => (x: number, y: number) =>
    `<line x1="${(x - 6 * scale).toFixed(1)}" y1="${y}" x2="${(x + 6 * scale).toFixed(1)}" y2="${y}"${dash}/>`;
  if (data.road.some((road) => !road.hierarchy && road.direct && road.weight >= 0.3)) {
    left.push({ label: '主干道', draw: roadLine('') });
  }
  if (data.road.some((road) => !road.hierarchy && (!road.direct || road.weight < 0.3))) {
    left.push({ label: '小径', draw: roadLine(' stroke-dasharray="2 2"') });
  }
  if (data.road.some((road) => road.hierarchy)) {
    left.push({ label: '层级路', draw: roadLine(' stroke-dasharray="1 2"') });
  }
  if (data.region.length) {
    left.push({
      label: '区域边界',
      draw: (x, y) =>
        `<line x1="${(x - 6 * scale).toFixed(1)}" y1="${y}" x2="${(x + 6 * scale).toFixed(1)}" y2="${y}" stroke-dasharray="4 2"/>`,
    });
  }
  if (data.territory.length) {
    left.push({
      label: '城市边界',
      draw: (x, y) =>
        `<line x1="${(x - 6 * scale).toFixed(1)}" y1="${y}" x2="${(x + 6 * scale).toFixed(1)}" y2="${y}" stroke-dasharray="2 2"/>`,
    });
  }
  for (const kind of kinds) {
    right.push({
      label: SITE_LABELS[kind],
      draw: (x, y) => siteShape(kind, x, y, 2.6 * scale),
    });
  }
  if (left.length + right.length < 2) return '';

  const rowHeight = 12 * scale;
  const titleHeight = 15 * scale;
  const padding = 8 * scale;
  const columns = right.length ? 2 : 1;
  const boxWidth = (columns === 2 ? 218 : 112) * scale;
  const boxHeight = padding * 2 + titleHeight + Math.max(left.length, right.length) * rowHeight;
  const x = 12;
  const y = data.height - boxHeight - 12;
  if (y < 40) return '';

  const rows: string[] = [];
  const renderColumn = (entries: typeof left, columnX: number): void => {
    entries.forEach((entry, index) => {
      const rowY = y + padding + titleHeight + index * rowHeight + rowHeight * 0.7;
      rows.push(
        `<g transform="translate(${(columnX + 6 * scale).toFixed(1)},${rowY.toFixed(1)})"><g fill="${PARCHMENT}" stroke="${INK}" stroke-width="${(0.9 * scale).toFixed(2)}">${entry.draw(0, 0)}</g><text x="${(12 * scale).toFixed(1)}" y="${(3 * scale).toFixed(1)}" font-size="${(9.5 * scale).toFixed(1)}">${entry.label}</text></g>`,
      );
    });
  };
  renderColumn(left, x + padding);
  if (columns === 2) renderColumn(right, x + padding + 112 * scale);
  return `<g fill="${INK}" font-family="${theme.fontFamily}">
    <rect x="${x}" y="${y.toFixed(1)}" width="${boxWidth.toFixed(1)}" height="${boxHeight.toFixed(1)}" rx="4" fill="${PARCHMENT}" opacity="0.93" stroke="${INK}" stroke-width="${(0.8 * scale).toFixed(2)}"/>
    <text x="${(x + padding).toFixed(1)}" y="${(y + padding + titleHeight * 0.7).toFixed(1)}" font-size="${(10 * scale).toFixed(1)}" letter-spacing="1">图例</text>
    ${rows.join('')}
  </g>`;
}

/**
 * Monochrome parchment-and-ink SVG: flat ink line work, light slope shading,
 * and a compact legend/compass/scale chrome.
 */
export function renderMapSvg(
  data: MapDrawing,
  theme: MapTheme = PARCHMENT_INK,
  symbols: MapSymbolLibrary = new MapSymbolLibrary(),
): string {
  const { width, height } = data;
  const scale = data.drawScale;
  const PARCHMENT = theme.background;
  const INK = theme.ink;
  const INK_RGB = theme.inkRgb;
  const out: string[] = [];

  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" shape-rendering="geometricPrecision">`,
  );
  out.push(paperDefs(theme, symbols));
  out.push(`<rect width="${width}" height="${height}" fill="${PARCHMENT}"/>`);
  if (theme.paperTexture) {
    out.push(
      `<rect width="${width}" height="${height}" fill="${PARCHMENT}" filter="url(#paper-grain)" opacity="0.55"/>`,
    );
  }
  out.push('<g stroke-linecap="round" stroke-linejoin="round">');

  // Slope shading first, underneath the line work.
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

  const hasTreeSymbol = symbols.has('tree');
  const forestMarks = hasTreeSymbol ? data.texture.filter((mark) => mark.kind === 'forest') : [];
  const textureMarks = hasTreeSymbol
    ? data.texture.filter((mark) => mark.kind !== 'forest')
    : data.texture;

  if (textureMarks.length > 0) {
    out.push(
      `<g fill="none" stroke="${INK}" stroke-width="${(0.55 * scale).toFixed(2)}" opacity="0.24">`,
    );
    for (const mark of textureMarks) {
      const size = 2.2 * scale * (0.75 + 0.35 * Math.max(0, Math.min(1, mark.strength)));
      out.push(textureShape(mark.kind, mark.x * width, mark.y * height, size));
    }
    out.push('</g>');
  }

  if (forestMarks.length > 0) {
    out.push(`<g class="map-forest-texture" fill="none" stroke="${INK}" opacity="0.5">`);
    for (const mark of forestMarks) {
      const size = 2.2 * scale * (0.75 + 0.35 * Math.max(0, Math.min(1, mark.strength)));
      out.push(
        symbols.use('tree', mark.x * width, mark.y * height, size * 1.64, size * 3, 0, 0.5, 1),
      );
    }
    out.push('</g>');
  }

  if (data.contour.length > 0) {
    out.push(`<g fill="none" stroke="${INK}" stroke-width="${(1 * scale).toFixed(2)}">`);
    for (const line of data.contour) {
      out.push(`<path d="${path(line, width, height)}"/>`);
    }
    out.push('</g>');
  }

  const featureScale = chromeScale(width);
  const rangeLayer = renderRangeLayer(data, symbols, featureScale);
  if (rangeLayer) {
    out.push(
      `<g fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">${rangeLayer}</g>`,
    );
  }

  const riverLayer = renderRiverLayer(data, symbols, featureScale);
  if (riverLayer) {
    out.push(
      `<g fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">${riverLayer}</g>`,
    );
  }

  if (data.road.length > 0) {
    out.push(`<g fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">`);
    for (const road of data.road) {
      const weight = Math.max(0, Math.min(1, road.weight));
      const strokeWidth = ((road.hierarchy ? 0.5 : 0.6) + 1.4 * weight) * scale;
      // Minor routes read as trails; important links read as solid roads.
      const dash = road.hierarchy
        ? ' stroke-dasharray="1 3"'
        : !road.direct || weight < 0.3
          ? ' stroke-dasharray="2 2"'
          : '';
      out.push(
        `<path d="${path(road.points, width, height)}" stroke-width="${strokeWidth.toFixed(2)}"${dash}/>`,
      );
    }
    out.push('</g>');
  }

  if (data.region.length > 0) {
    out.push(
      `<g fill="none" stroke="${INK}" stroke-width="${(2 * scale).toFixed(2)}" stroke-dasharray="8 4" opacity="0.75">`,
    );
    for (const line of data.region) {
      out.push(`<path d="${path(line, width, height)}"/>`);
    }
    out.push('</g>');
  }

  if (data.territory.length > 0) {
    out.push(
      `<g fill="none" stroke="${INK}" stroke-width="${(1 * scale).toFixed(2)}" stroke-dasharray="4 3">`,
    );
    for (const line of data.territory) {
      out.push(`<path d="${path(line, width, height)}"/>`);
    }
    out.push('</g>');
  }

  if (data.town.length > 0) {
    out.push(`<g fill="none" stroke="${INK}" stroke-width="${(1.2 * scale).toFixed(2)}">`);
    for (const town of data.town) {
      const radius = (town.r * scale).toFixed(2);
      const hitRadius = (town.r * scale + 4).toFixed(2);
      out.push(
        `<g class="map-hit"${hitAttributes(town.pageId, town.name, town.detail)}><title>${escapeXml(town.name)}</title><circle cx="${(town.x * width).toFixed(2)}" cy="${(town.y * height).toFixed(2)}" r="${hitRadius}" fill="transparent" stroke="none" pointer-events="all"/><circle cx="${(town.x * width).toFixed(2)}" cy="${(town.y * height).toFixed(2)}" r="${radius}"/></g>`,
      );
    }
    out.push('</g>');
  }

  if (data.city.length > 0) {
    out.push(`<g fill="none" stroke="${INK}" stroke-width="${(2 * scale).toFixed(2)}">`);
    for (const city of data.city) {
      const radius = (city.r * scale).toFixed(2);
      const hitRadius = (city.r * scale + 5).toFixed(2);
      out.push(
        `<g class="map-hit"${hitAttributes(city.pageId, city.name, city.detail)}><title>${escapeXml(city.name)}</title><circle cx="${(city.x * width).toFixed(2)}" cy="${(city.y * height).toFixed(2)}" r="${hitRadius}" fill="transparent" stroke="none" pointer-events="all"/><circle cx="${(city.x * width).toFixed(2)}" cy="${(city.y * height).toFixed(2)}" r="${radius}"/></g>`,
      );
    }
    out.push('</g>');
  }

  if (data.site.length > 0) {
    out.push(`<g fill="${PARCHMENT}" stroke="${INK}" stroke-width="${(0.8 * scale).toFixed(2)}">`);
    const size = Math.max(1.5, 3 * scale);
    for (const site of data.site) {
      const x = (site.x * width).toFixed(2);
      const y = (site.y * height).toFixed(2);
      out.push(
        `<g class="map-hit"${hitAttributes(site.pageId, site.tag, SITE_LABELS[site.kind])}><title>${escapeXml(site.tag)}</title><circle cx="${x}" cy="${y}" r="${(size + 3).toFixed(2)}" fill="transparent" stroke="none" pointer-events="all"/>${siteShape(site.kind, site.x * width, site.y * height, size)}</g>`,
      );
    }
    out.push('</g>');
  }

  if (data.label.length > 0) {
    out.push(`<g fill="${INK}" font-family="${theme.fontFamily}" text-anchor="middle">`);
    for (const label of data.label) {
      // Anchor on the measured text box, not the raw anchor point: glyph
      // bearings make the box asymmetric, and using `position` can push the
      // rendered glyphs past the canvas even when `extents` is clamped.
      const box = label.extents;
      const x = (((box.minx + box.maxx) / 2) * width).toFixed(2);
      const fontSize = label.fontsize * scale;
      const style =
        label.kind === 'area' ? ' font-style="italic" letter-spacing="2" opacity="0.82"' : '';
      // `<text>` positions the alphabetic baseline; offset by roughly the
      // cap height so the stored box centre is honoured by SVG renderers
      // that do not implement dominant-baseline.
      const y = (((box.miny + box.maxy) / 2) * height + fontSize * 0.35).toFixed(2);
      out.push(
        `<text x="${x}" y="${y}" font-size="${fontSize.toFixed(1)}"${style}>${escapeXml(label.text)}</text>`,
      );
    }
    out.push('</g>');
  }

  out.push('</g>');
  if (theme.vignette) {
    out.push(`<rect width="${width}" height="${height}" fill="url(#map-vignette)"/>`);
  }
  if (theme.chrome.title) out.push(titleLayer(data, theme));
  if (theme.chrome.compass) out.push(compassLayer(width, theme));
  if (theme.chrome.scale) out.push(scaleLayer(width, height, theme));
  if (theme.chrome.legend) out.push(legendLayer(data, theme));
  out.push('</svg>');
  return out.join('\n');
}

export class SvgMapDrawingRenderer implements SvgMapRenderer {
  constructor(
    private readonly theme: MapTheme = PARCHMENT_INK,
    private readonly symbols: MapSymbolLibrary = new MapSymbolLibrary(),
  ) {}

  render(data: MapDrawing): string {
    return renderMapSvg(data, this.theme, this.symbols);
  }
}
