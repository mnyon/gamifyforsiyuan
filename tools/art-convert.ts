/**
 * Raster draft to palette-indexed character matrix converter.
 * Reads an exploratory PNG, removes its flat light background, downsamples to
 * the portrait canvas and quantizes opaque pixels to a compact colour palette.
 * The emitted TypeScript module is a code-only draft for further hand/AI edits.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { pixelToneGlyphs } from '../src/features/story/domain/PixelCharacter.js';

interface Options {
  input: string;
  out: string;
  width: number;
  height: number;
  colors: number;
  avatarSize: number;
  avatarCrop: [number, number, number];
  tolerance: number;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface WeightedColour extends Rgb {
  weight: number;
}

function parseOptions(argv: readonly string[]): Options {
  const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index++) {
    const key = argv[index];
    if (!key?.startsWith('--')) continue;
    const value = argv[index + 1];
    if (value === undefined) throw new Error(`缺少 ${key} 的参数`);
    values.set(key.slice(2), value);
    index++;
  }
  const required = (key: string) => {
    const value = values.get(key);
    if (!value) throw new Error(`缺少参数 --${key}`);
    return value;
  };
  const numberOption = (key: string, fallback: number) =>
    values.has(key) ? Number(values.get(key)) : fallback;
  const crop = (values.get('avatar-crop') ?? '0.55,0.34,0.56').split(',').map(Number);
  if (crop.length !== 3 || crop.some((value) => !Number.isFinite(value)))
    throw new Error('--avatar-crop 需要 cx,cy,size 三个 0–1 数值');
  return {
    input: path.resolve(required('input')),
    out: path.resolve(required('out')),
    width: numberOption('width', 192),
    height: numberOption('height', 208),
    colors: numberOption('colors', 56),
    avatarSize: numberOption('avatar-size', 32),
    avatarCrop: [crop[0]!, crop[1]!, crop[2]!],
    tolerance: numberOption('background-tolerance', 48),
  };
}

async function extractPixels(options: Options): Promise<{ portrait: number[]; avatar: number[] }> {
  const dataUrl = `data:image/png;base64,${fs.readFileSync(options.input).toString('base64')}`;
  const browser = await chromium.launch({
    channel: process.env.GAMIFY_BROWSER_CHANNEL || 'chrome',
    headless: true,
  });
  try {
    const page = await browser.newPage();
    await page.evaluate('globalThis.__name = (fn) => fn;');
    return (await page.evaluate(
      async ({ dataUrl: source, width, height, avatarSize, avatarCrop, tolerance }) => {
        const image = new Image();
        image.src = source;
        await image.decode();
        const fullWidth = image.naturalWidth;
        const fullHeight = image.naturalHeight;
        const fullCanvas = document.createElement('canvas');
        fullCanvas.width = fullWidth;
        fullCanvas.height = fullHeight;
        const fullContext = fullCanvas.getContext('2d', { willReadFrequently: true })!;
        fullContext.drawImage(image, 0, 0);
        const full = fullContext.getImageData(0, 0, fullWidth, fullHeight);
        const data = full.data;
        const buckets = new Map<number, { r: number; g: number; b: number; count: number }>();
        const addBorderSample = (x: number, y: number) => {
          const index = (y * fullWidth + x) * 4;
          const r = data[index]!;
          const g = data[index + 1]!;
          const b = data[index + 2]!;
          const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
          const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, count: 0 };
          bucket.r += r;
          bucket.g += g;
          bucket.b += b;
          bucket.count++;
          buckets.set(key, bucket);
        };
        for (let x = 0; x < fullWidth; x++) {
          addBorderSample(x, 0);
          addBorderSample(x, fullHeight - 1);
        }
        for (let y = 1; y < fullHeight - 1; y++) {
          addBorderSample(0, y);
          addBorderSample(fullWidth - 1, y);
        }
        const dominant = [...buckets.values()].sort((a, b) => b.count - a.count)[0]!;
        const background = [dominant.r, dominant.g, dominant.b].map((sum) =>
          Math.round(sum / dominant.count),
        );
        const visited = new Uint8Array(fullWidth * fullHeight);
        const queue = new Int32Array(fullWidth * fullHeight);
        let head = 0;
        let tail = 0;
        const isBackground = (x: number, y: number) => {
          const index = (y * fullWidth + x) * 4;
          const dr = data[index]! - background[0]!;
          const dg = data[index + 1]! - background[1]!;
          const db = data[index + 2]! - background[2]!;
          return dr * dr + dg * dg + db * db <= tolerance * tolerance;
        };
        const enqueue = (x: number, y: number) => {
          const position = y * fullWidth + x;
          if (visited[position] || !isBackground(x, y)) return;
          visited[position] = 1;
          queue[tail++] = position;
        };
        for (let x = 0; x < fullWidth; x++) {
          enqueue(x, 0);
          enqueue(x, fullHeight - 1);
        }
        for (let y = 0; y < fullHeight; y++) {
          enqueue(0, y);
          enqueue(fullWidth - 1, y);
        }
        while (head < tail) {
          const position = queue[head++]!;
          const x = position % fullWidth;
          const y = Math.floor(position / fullWidth);
          if (x > 0) enqueue(x - 1, y);
          if (x + 1 < fullWidth) enqueue(x + 1, y);
          if (y > 0) enqueue(x, y - 1);
          if (y + 1 < fullHeight) enqueue(x, y + 1);
        }
        for (let position = 0; position < visited.length; position++)
          if (visited[position]) data[position * 4 + 3] = 0;
        // Enclosed background pockets (bow loops, gaps between curls) share
        // the exact backdrop colour; clear only near-exact matches globally so
        // warm cream blouse/skin highlights are preserved.
        const pocketLimit = Math.min(tolerance, 15);
        for (let y = 0; y < fullHeight; y++) {
          for (let x = 0; x < fullWidth; x++) {
            const normalizedX = x / fullWidth;
            const normalizedY = y / fullHeight;
            // Keep cream blouse, collar and book pages in the lower centre intact.
            if (normalizedX > 0.3 && normalizedX < 0.82 && normalizedY > 0.57) continue;
            const index = (y * fullWidth + x) * 4;
            const dr = data[index]! - background[0]!;
            const dg = data[index + 1]! - background[1]!;
            const db = data[index + 2]! - background[2]!;
            if (dr * dr + dg * dg + db * db <= pocketLimit * pocketLimit) data[index + 3] = 0;
          }
        }
        fullContext.putImageData(full, 0, 0);
        const samplePortrait = () => {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const context = canvas.getContext('2d', { willReadFrequently: true })!;
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          context.drawImage(fullCanvas, 0, 0, width, height);
          return Array.from(context.getImageData(0, 0, width, height).data);
        };
        const sampleAvatar = () => {
          const canvas = document.createElement('canvas');
          canvas.width = avatarSize;
          canvas.height = avatarSize;
          const context = canvas.getContext('2d', { willReadFrequently: true })!;
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          const size = avatarCrop[2]! * Math.min(fullWidth, fullHeight);
          const sx = avatarCrop[0]! * fullWidth - size / 2;
          const sy = avatarCrop[1]! * fullHeight - size / 2;
          context.drawImage(fullCanvas, sx, sy, size, size, 0, 0, avatarSize, avatarSize);
          return Array.from(context.getImageData(0, 0, avatarSize, avatarSize).data);
        };
        return { portrait: samplePortrait(), avatar: sampleAvatar() };
      },
      {
        dataUrl,
        width: options.width,
        height: options.height,
        avatarSize: options.avatarSize,
        avatarCrop: options.avatarCrop,
        tolerance: options.tolerance,
      },
    )) as { portrait: number[]; avatar: number[] };
  } finally {
    await browser.close();
  }
}

function distance(a: Rgb, b: Rgb): number {
  const mean = (a.r + b.r) / 2;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return ((512 + mean) * dr * dr) / 256 + 4 * dg * dg + ((767 - mean) * db * db) / 256;
}

function quantize(data: readonly number[], paletteSize: number): Rgb[] {
  const histogram = new Map<number, number>();
  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3]! < 128) continue;
    const key = (data[index]! << 16) | (data[index + 1]! << 8) | data[index + 2]!;
    histogram.set(key, (histogram.get(key) ?? 0) + 1);
  }
  const points: WeightedColour[] = [...histogram].map(([key, weight]) => ({
    r: (key >> 16) & 255,
    g: (key >> 8) & 255,
    b: key & 255,
    weight,
  }));
  if (!points.length) throw new Error('图片中没有可量化的不透明像素');
  const count = Math.min(paletteSize, points.length);
  const centers: Rgb[] = [{ r: points[0]!.r, g: points[0]!.g, b: points[0]!.b }];
  while (centers.length < count) {
    let best = points[0]!;
    let bestScore = -1;
    for (const point of points) {
      let nearest = Infinity;
      for (const center of centers) nearest = Math.min(nearest, distance(point, center));
      const score = nearest * Math.sqrt(point.weight);
      if (score > bestScore) {
        bestScore = score;
        best = point;
      }
    }
    centers.push({ r: best.r, g: best.g, b: best.b });
  }
  let assignments = new Int32Array(points.length);
  for (let iteration = 0; iteration < 18; iteration++) {
    const sums = centers.map(() => ({ r: 0, g: 0, b: 0, weight: 0 }));
    let moved = false;
    points.forEach((point, index) => {
      let bestIndex = 0;
      let bestDistance = Infinity;
      centers.forEach((center, centerIndex) => {
        const candidate = distance(point, center);
        if (candidate < bestDistance) {
          bestDistance = candidate;
          bestIndex = centerIndex;
        }
      });
      if (assignments[index] !== bestIndex) moved = true;
      assignments[index] = bestIndex;
      const sum = sums[bestIndex]!;
      sum.r += point.r * point.weight;
      sum.g += point.g * point.weight;
      sum.b += point.b * point.weight;
      sum.weight += point.weight;
    });
    sums.forEach((sum, index) => {
      if (sum.weight)
        centers[index] = {
          r: Math.round(sum.r / sum.weight),
          g: Math.round(sum.g / sum.weight),
          b: Math.round(sum.b / sum.weight),
        };
    });
    if (!moved && iteration > 0) break;
  }
  void assignments;
  return centers;
}

function nearestIndex(colour: Rgb, palette: readonly Rgb[]): number {
  let bestIndex = 0;
  let bestDistance = Infinity;
  palette.forEach((candidate, index) => {
    const value = distance(colour, candidate);
    if (value < bestDistance) {
      bestDistance = value;
      bestIndex = index;
    }
  });
  return bestIndex;
}

function matrixRows(
  data: readonly number[],
  width: number,
  height: number,
  palette: readonly Rgb[],
  glyphs: readonly string[],
): string[] {
  const rows: string[] = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 4;
      if (data[index + 3]! < 128) {
        row += '.';
        continue;
      }
      const colour = { r: data[index]!, g: data[index + 1]!, b: data[index + 2]! };
      row += glyphs[nearestIndex(colour, palette)]!;
    }
    rows.push(row);
  }
  return rows;
}

function hex(colour: Rgb): string {
  return (
    '#' +
    [colour.r, colour.g, colour.b].map((value) => value.toString(16).padStart(2, '0')).join('')
  );
}

function writeModule(
  options: Options,
  palette: readonly Rgb[],
  portrait: readonly string[],
  avatar: readonly string[],
  glyphs: readonly string[],
): void {
  const paletteEntries = palette
    .map(
      (colour, index) =>
        `    ${JSON.stringify('tone' + String(index).padStart(2, '0'))}: '${hex(colour)}',`,
    )
    .join('\n');
  const rows = (list: readonly string[]) => list.map((row) => `      '${row}',`).join('\n');
  const moduleText = `/**
 * Generated from an exploration draft by tools/art-convert.ts.
 * Edit the palette roles and matrix glyphs directly; this draft is not wired
 * into defaultStory until the window regular v2 passes visual acceptance.
 */
import type { PixelCharacter } from '../../domain/PixelCharacter.js';

export const cafeRegularV2Draft: PixelCharacter = {
  id: 'cafe-regular-v2-draft',
  name: '少女 v2 草稿',
  palette: {
${paletteEntries}
  },
  parts: {
    portrait: [
${rows(portrait)}
    ],
    avatar: [
${rows(avatar)}
    ],
  },
  poses: {
    bust: {
      width: ${options.width},
      height: ${options.height},
      layers: [{ slot: 'portrait', part: 'portrait', x: 0, y: 0, motion: 'static' }],
    },
  },
  expressions: { quiet: { overrides: {} } },
  avatar: {
    width: ${options.avatarSize},
    height: ${options.avatarSize},
    layers: [{ slot: 'avatar', part: 'avatar', x: 0, y: 0 }],
  },
};
`;
  fs.mkdirSync(path.dirname(options.out), { recursive: true });
  fs.writeFileSync(options.out, moduleText, 'utf8');
  const meta = {
    input: path.relative(path.resolve('.'), options.input).replaceAll('\\', '/'),
    width: options.width,
    height: options.height,
    colors: palette.length,
    glyphs: glyphs.slice(0, palette.length).join(''),
    palette: palette.map(hex),
    generatedAt: new Date().toISOString(),
  };
  const metaPath = path.resolve(
    '.local',
    'art-references',
    'conversions',
    path.basename(options.out) + '.meta.json',
  );
  fs.mkdirSync(path.dirname(metaPath), { recursive: true });
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n', 'utf8');
}

const options = parseOptions(process.argv.slice(2));
if (options.colors > pixelToneGlyphs.length)
  throw new Error(`最多支持 ${pixelToneGlyphs.length} 种颜色，当前请求 ${options.colors}`);
const pixels = await extractPixels(options);
let palette = quantize(pixels.portrait, options.colors);
palette = [...palette].sort(
  (a, b) =>
    0.2126 * a.r + 0.7152 * a.g + 0.0722 * a.b - (0.2126 * b.r + 0.7152 * b.g + 0.0722 * b.b),
);
const glyphs = pixelToneGlyphs.slice(0, palette.length).map(({ glyph }) => glyph);
const portrait = matrixRows(pixels.portrait, options.width, options.height, palette, glyphs);
const avatar = matrixRows(pixels.avatar, options.avatarSize, options.avatarSize, palette, glyphs);
writeModule(options, palette, portrait, avatar, glyphs);
console.log(
  JSON.stringify({
    out: path.relative(path.resolve('.'), options.out),
    width: options.width,
    height: options.height,
    colors: palette.length,
    portraitRows: portrait.length,
    avatarRows: avatar.length,
  }),
);
