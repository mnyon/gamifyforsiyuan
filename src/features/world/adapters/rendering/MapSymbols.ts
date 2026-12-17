import { MAP_LANDMARK_SYMBOLS } from './MapLandmarkSymbols.js';

export interface MapSymbolAsset {
  id: string;
  viewBox: string;
  /** Inner SVG markup. Presentation attributes are inherited from <use>. */
  body: string;
}

const ID_PATTERN = /^[a-z0-9-]+$/;
const VIEW_BOX_PATTERN = /^-?[\d.\s]+$/;

// Kenney Cartography Pack (CC0), with the viewBox tightened to the icon bounds.
const KENNEY_TREE =
  '<g stroke-width="5">' +
  '<path d="M669.35 156 L671.5 156 673.55 156.05 675.7 156.1 677 156 678.7 156 M667.55 164 L669.4 163.8 671.55 164.15 673.4 164.2 675.4 163.85 Q676.55 163.7 677.75 163.85 L679.2 164.15 680.45 164 M665.8 172 L667.9 171.95 669.7 172 671.8 172 673.85 172 675.8 172 677.75 172.1 679.7 172.1 681.3 172.2 682.2 172.1 M672 180 L673.55 180.2 676 180"/>' +
  '<path d="M672 188 Q672.85 184 672.15 183.4 671.5 182.85 672 180 669.5 180.85 669.15 180.4 L664 180 Q663.8 177.9 664.55 176.4 L665.65 173.7 Q666 172.5 665.8 172 666.7 169.9 666.9 168 L667.2 165.15 Q667.3 164.15 667.55 164 667.45 161.4 668.15 159.75 L669.1 157.55 669.35 156 Q670.3 154.1 670.5 152.1 670.7 150.15 671.45 148.3 L672.4 145.45 Q672.6 144.45 672 144 L676 144 676.9 147.85 677.7 151.6 678.3 154.6 678.7 156 Q679.65 158 679.85 159.9 680.05 161.85 680.6 162.95 681.15 164.05 680.45 164 680.35 165.3 681.05 167.55 L682 171.2 682.2 172.1 682.25 172 Q683.1 173.65 683.15 175.7 683.25 177.75 684 178.95 684.8 180.15 684 180 L679.25 179.95 676 180 Q676.45 183.95 676 184.95 675.55 186 676 188"/>' +
  '</g>';

function relief(outline: string, facets: string, hatching: string): string {
  // The paper silhouette hides any peak farther back while leaving the base open.
  return (
    `<path d="${outline}Z" fill="var(--map-relief-paper)" stroke="none"/>` +
    `<path d="${outline}" fill="none" stroke-width="1.45"/>` +
    `<path d="${facets}" fill="none" stroke-width="0.9" stroke-opacity="0.8"/>` +
    `<path d="${hatching}" fill="none" stroke-width="0.7" style="stroke-opacity:var(--map-relief-hatch-opacity,0.62)"/>`
  );
}

/**
 * Built-in ink symbols. Future asset packs can pass the same shape to
 * MapSymbolLibrary without changing the drawing pipeline.
 */
export const INK_SYMBOLS: readonly MapSymbolAsset[] = [
  {
    id: 'peak',
    viewBox: '0 0 38 28',
    body: relief(
      'M1 26Q5 23 9 16L12 15L18 3L21 1.5L25 8L28 14L30 15L37 26',
      'M21 2L19 10L22 13L21 17L25 23L27 26 M10 19L15 16L17 12',
      'M20 9L24 11 M22 14L28 17 M22 18L31 22 M24 22L31 25',
    ),
  },
  {
    id: 'peak-crag',
    viewBox: '0 0 38 28',
    body: relief(
      'M1 26L6 21L10 20L14 11L18 9L24 2L29 9L31 17Q34 22 37 25',
      'M24 2L22 10L24 14L24 18L29 25 M8 22L14 19L17 14',
      'M23 10L29 13 M24 14L30 17 M24 18L33 22 M26 22L34 25',
    ),
  },
  {
    id: 'foothill',
    viewBox: '0 0 34 12',
    body: relief(
      'M1 10Q6 9 10 5Q14 1 18 3Q22 4 25 7Q29 10 33 10',
      'M17 3Q18 7 23 10',
      'M19 6L25 8 M21 8L27 10',
    ),
  },
  {
    id: 'ripple',
    viewBox: '0 0 20 8',
    body: '<path d="M1 5Q4 2 7 5T13 5T19 5"/>' + '<path d="M4 7Q6 5 8 7T12 7" opacity="0.45"/>',
  },
  {
    id: 'tree',
    viewBox: '662 142 25 48',
    body: KENNEY_TREE,
  },
  {
    id: 'tree-canopy',
    viewBox: '0 0 13 17',
    body: '<path d="M6.5 16L6.2 8M6.4 12L8.5 9 M4.1 12C0 12 0 7 2.6 6C2.2 1.3 8.1 0 9.4 3.9C13.7 5 13.2 11.5 9.2 12.2" stroke-width="1.35"/>',
  },
  ...MAP_LANDMARK_SYMBOLS,
] as const;

const PNG_IMAGE_TAG =
  /<image href="data:image\/png;base64,[A-Za-z0-9+/]+=*" width="\d+(?:\.\d+)?" height="\d+(?:\.\d+)?"\/>/g;

function safeBody(body: string): boolean {
  // Only self-contained PNG symbols may use <image>. Strip the canonical form
  // before checking so any other image or external href is still rejected.
  const withoutEmbeddedImages = body.replace(PNG_IMAGE_TAG, '');
  return (
    !/<script[\s/>]/i.test(body) &&
    !/<foreignObject[\s/>]/i.test(body) &&
    !/<image[\s/>]/i.test(withoutEmbeddedImages) &&
    !/\son[a-z]+\s*=/i.test(body) &&
    !/javascript:/i.test(body) &&
    !/href\s*=\s*["'](?!#)/i.test(withoutEmbeddedImages)
  );
}

export function parseMapSymbolPack(value: unknown): MapSymbolAsset[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const symbols: MapSymbolAsset[] = [];
  const ids = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return undefined;
    const record = item as Record<string, unknown>;
    if (
      typeof record.id !== 'string' ||
      !ID_PATTERN.test(record.id) ||
      ids.has(record.id) ||
      typeof record.viewBox !== 'string' ||
      !VIEW_BOX_PATTERN.test(record.viewBox) ||
      typeof record.body !== 'string' ||
      !safeBody(record.body)
    ) {
      return undefined;
    }
    ids.add(record.id);
    symbols.push({ id: record.id, viewBox: record.viewBox, body: record.body });
  }
  return symbols;
}

/** Reusable inline SVG symbol library; exported SVGs stay self-contained. */
export class MapSymbolLibrary {
  private readonly symbols: Map<string, MapSymbolAsset>;

  constructor(pack: readonly MapSymbolAsset[] = INK_SYMBOLS) {
    const parsed = parseMapSymbolPack(pack);
    if (!parsed) throw new Error('Invalid map symbol pack');
    this.symbols = new Map(parsed.map((symbol) => [symbol.id, symbol]));
  }

  has(id: string): boolean {
    return this.symbols.has(id);
  }

  defs(): string {
    return [...this.symbols.values()]
      .map(
        (symbol) =>
          `<symbol id="map-symbol-${symbol.id}" viewBox="${symbol.viewBox}" preserveAspectRatio="xMidYMid meet">${symbol.body}</symbol>`,
      )
      .join('');
  }

  use(
    id: string,
    x: number,
    y: number,
    width: number,
    height: number,
    rotate = 0,
    anchorX = 0.5,
    anchorY = 0.5,
    mirrorX = false,
  ): string {
    if (!this.symbols.has(id) || width <= 0 || height <= 0) return '';
    const mirror = mirrorX ? ' scale(-1 1)' : '';
    const transform = `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rotate.toFixed(2)})${mirror} translate(${(-width * anchorX).toFixed(2)} ${(-height * anchorY).toFixed(2)})`;
    return `<use href="#map-symbol-${id}" width="${width.toFixed(2)}" height="${height.toFixed(2)}" transform="${transform}"/>`;
  }
}
