import { MAP_LANDMARK_SYMBOLS } from './MapLandmarkSymbols.js';

export interface MapSymbolAsset {
  id: string;
  viewBox: string;
  /** Inner SVG markup. Presentation attributes are inherited from <use>. */
  body: string;
}

const ID_PATTERN = /^[a-z0-9-]+$/;
const VIEW_BOX_PATTERN = /^-?[\d.\s]+$/;

/**
 * Kenney Cartography Pack (CC0). The vector sheet is split into per-icon path
 * data; symbols keep no colours of their own so they inherit the themed ink.
 */
const KENNEY_MOUNTAIN =
  '<g stroke-width="2.8">' +
  '<path d="M100 232 Q100.5 230.85 101.15 229.9 L102.4 228.35 103.5 226.9 104.25 225.4 105.3 223.7 106.6 221.9 107.55 220.65 108 220 109.5 220.05 112 220"/>' +
  '<path d="M97.45 214.2 L98.6 216.05 99.5 217.75 100.7 219.25 102 220.85 102.75 222.1 104 224"/>' +
  '<path d="M76 224 L78.7 223.9 80 224 81.3 222.2 82.3 220.7 83.3 218.85 Q83.85 217.75 84.35 217.25 L85.5 215.75 86.75 214 87.7 212.75 88 212"/>' +
  '<path d="M80 224 L80.7 225.8 81.1 227.9 81.5 229.65 81.95 231.65 82.45 233.75 83.05 235.65 83.6 237.6 83.85 239.1 Q83.85 239.7 84 240"/>' +
  '<path d="M68 240 L69 235.7 Q69.4 233.35 69.9 232.1 70.45 230.9 70.7 228.6 70.95 226.3 71.7 225.4 72.5 224.55 72 224 72.3 224.25 76 224 76.8 222.3 77.15 220.2 L77.8 216.3 78.3 212.1 78.75 208.9 Q79 208.05 80 208 82.35 208.95 82.95 208.45 L88 208 Q88.8 209.2 88.9 210.55 L89 212 92.2 212 96 212 Q95.45 212.3 97.45 214.2 L98.5 210.6 Q99.05 209.05 98.8 207.7 98.6 206.4 100 204 L103.2 203.9 Q104.45 203.05 108 204 108.5 206.7 109.2 207.8 109.95 208.9 109.7 211.35 109.45 213.8 110.9 215.3 112.35 216.85 111.7 218.2 111.05 219.6 112 220 112 220.75 116 220 117.1 221.1 118.15 223.05 L120.25 226.75 Q121.35 228.5 122 228.95 122.7 229.4 124 232"/>' +
  '<path d="M88 212 L89 212"/>' +
  '<path d="M84 248 Q85.05 247.15 86.2 245.1 L88.35 241.7 89.95 239.25 92 236 Q93.45 235.55 94.7 236.25 L100 236 Q100.5 238.25 101.6 240 L104.1 243.5 106.05 245.55 Q106.6 245.9 108 248"/>' +
  '</g>';
const KENNEY_TREE =
  '<g stroke-width="5">' +
  '<path d="M669.35 156 L671.5 156 673.55 156.05 675.7 156.1 677 156 678.7 156 M667.55 164 L669.4 163.8 671.55 164.15 673.4 164.2 675.4 163.85 Q676.55 163.7 677.75 163.85 L679.2 164.15 680.45 164 M665.8 172 L667.9 171.95 669.7 172 671.8 172 673.85 172 675.8 172 677.75 172.1 679.7 172.1 681.3 172.2 682.2 172.1 M672 180 L673.55 180.2 676 180"/>' +
  '<path d="M672 188 Q672.85 184 672.15 183.4 671.5 182.85 672 180 669.5 180.85 669.15 180.4 L664 180 Q663.8 177.9 664.55 176.4 L665.65 173.7 Q666 172.5 665.8 172 666.7 169.9 666.9 168 L667.2 165.15 Q667.3 164.15 667.55 164 667.45 161.4 668.15 159.75 L669.1 157.55 669.35 156 Q670.3 154.1 670.5 152.1 670.7 150.15 671.45 148.3 L672.4 145.45 Q672.6 144.45 672 144 L676 144 676.9 147.85 677.7 151.6 678.3 154.6 678.7 156 Q679.65 158 679.85 159.9 680.05 161.85 680.6 162.95 681.15 164.05 680.45 164 680.35 165.3 681.05 167.55 L682 171.2 682.2 172.1 682.25 172 Q683.1 173.65 683.15 175.7 683.25 177.75 684 178.95 684.8 180.15 684 180 L679.25 179.95 676 180 Q676.45 183.95 676 184.95 675.55 186 676 188"/>' +
  '</g>';

/**
 * Built-in ink symbols. Future asset packs can pass the same shape to
 * MapSymbolLibrary without changing the drawing pipeline.
 */
export const INK_SYMBOLS: readonly MapSymbolAsset[] = [
  {
    id: 'peak',
    viewBox: '66 202 60 48',
    body: KENNEY_MOUNTAIN,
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
