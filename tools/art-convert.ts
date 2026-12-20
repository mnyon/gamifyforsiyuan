/**
 * Raster draft to palette-indexed character matrix converter.
 * Reads an exploratory PNG, removes its flat light background, downsamples to
 * the portrait canvas and quantizes opaque pixels to a compact colour palette.
 * The emitted TypeScript module is a code-only draft for further hand/AI edits.
 * With --background the flat-background removal and face/avatar split are
 * skipped: the whole image becomes one full-canvas PixelBackground matrix.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { pixelToneGlyphs } from '../src/features/story/domain/PixelCharacter.js';
import { writeBackgroundModule, writeModule } from './art-module-writer.js';
import { matrixRows, quantize } from './art-quantize.js';

interface Options {
  input: string;
  out: string;
  width: number;
  height: number;
  colors: number;
  avatarSize: number;
  avatarCrop: [number, number, number];
  tolerance: number;
  expressions: readonly { readonly id: string; readonly input: string }[];
  faceRect: readonly [number, number, number, number];
  blink?: string;
  background: boolean;
  name?: string;
}

function parseOptions(argv: readonly string[]): Options {
  const values = new Map<string, string>();
  let background = false;
  for (let index = 0; index < argv.length; index++) {
    const key = argv[index];
    if (!key?.startsWith('--')) continue;
    if (key === '--background') {
      background = true;
      continue;
    }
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
  const expressions = (values.get('expressions') ?? '')
    .split(',')
    .filter(Boolean)
    .map((entry) => {
      const [id, file] = entry.split('=');
      if (!id || !file) throw new Error('--expressions 需要 id=path,id=path 形式');
      return { id, input: path.resolve(file) };
    });
  const face = (values.get('face-rect') ?? '0.31,0.24,0.42,0.36').split(',').map(Number);
  if (face.length !== 4 || face.some((value) => !Number.isFinite(value)))
    throw new Error('--face-rect 需要 x,y,w,h 四个 0–1 数值');
  return {
    input: path.resolve(required('input')),
    out: path.resolve(required('out')),
    width: numberOption('width', background ? 480 : 192),
    height: numberOption('height', background ? 270 : 208),
    colors: numberOption('colors', 56),
    avatarSize: numberOption('avatar-size', 32),
    avatarCrop: [crop[0]!, crop[1]!, crop[2]!],
    tolerance: numberOption('background-tolerance', 48),
    expressions,
    faceRect: [face[0]!, face[1]!, face[2]!, face[3]!],
    ...(values.get('blink') ? { blink: path.resolve(values.get('blink')!) } : {}),
    background,
    ...(values.get('name') ? { name: values.get('name')! } : {}),
  };
}

async function extractPixels(
  options: Options,
  input: string,
): Promise<{ portrait: number[]; avatar: number[] }> {
  const dataUrl = `data:image/png;base64,${fs.readFileSync(input).toString('base64')}`;
  const browser = await chromium.launch({
    channel: process.env.GAMIFY_BROWSER_CHANNEL || 'chrome',
    headless: true,
  });
  try {
    const page = await browser.newPage();
    await page.evaluate('globalThis.__name = (fn) => fn;');
    return (await page.evaluate(
      async ({ dataUrl: source, width, height, avatarSize, avatarCrop, tolerance, faceRect }) => {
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
        const faceLeft = faceRect[0];
        const faceTop = faceRect[1];
        const faceRight = faceLeft + faceRect[2];
        const faceBottom = faceTop + faceRect[3];
        for (let y = 0; y < fullHeight; y++) {
          for (let x = 0; x < fullWidth; x++) {
            const normalizedX = x / fullWidth;
            const normalizedY = y / fullHeight;
            // Keep cream blouse, collar and book pages in the lower centre intact.
            if (normalizedX > 0.3 && normalizedX < 0.82 && normalizedY > 0.57) continue;
            // Keep teeth/eye whites inside the face rect intact; they share the
            // backdrop cream and would otherwise be punched into transparent holes.
            if (
              normalizedX > faceLeft &&
              normalizedX < faceRight &&
              normalizedY > faceTop &&
              normalizedY < faceBottom
            )
              continue;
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
        faceRect: options.faceRect,
      },
    )) as { portrait: number[]; avatar: number[] };
  } finally {
    await browser.close();
  }
}

/** Downsample a background exploration without transparency extraction. */
async function extractBackgroundPixels(options: Options): Promise<number[]> {
  const dataUrl = `data:image/png;base64,${fs.readFileSync(options.input).toString('base64')}`;
  const browser = await chromium.launch({
    channel: process.env.GAMIFY_BROWSER_CHANNEL || 'chrome',
    headless: true,
  });
  try {
    const page = await browser.newPage();
    return (await page.evaluate(
      async ({ dataUrl: source, width, height }) => {
        const image = new Image();
        image.src = source;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d', { willReadFrequently: true })!;
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, 0, 0, width, height);
        return Array.from(context.getImageData(0, 0, width, height).data);
      },
      { dataUrl, width: options.width, height: options.height },
    )) as number[];
  } finally {
    await browser.close();
  }
}

const options = parseOptions(process.argv.slice(2));
if (options.colors > pixelToneGlyphs.length)
  throw new Error(`最多支持 ${pixelToneGlyphs.length} 种颜色，当前请求 ${options.colors}`);

if (options.background) {
  const pixels = await extractBackgroundPixels(options);
  let palette = quantize(pixels, options.colors);
  palette = [...palette].sort(
    (a, b) =>
      0.2126 * a.r + 0.7152 * a.g + 0.0722 * a.b - (0.2126 * b.r + 0.7152 * b.g + 0.0722 * b.b),
  );
  const glyphs = pixelToneGlyphs.slice(0, palette.length).map(({ glyph }) => glyph);
  const rows = matrixRows(pixels, options.width, options.height, palette, glyphs);
  writeBackgroundModule({ options, palette, glyphs, rows });
  console.log(
    JSON.stringify({
      out: path.relative(path.resolve('.'), options.out),
      kind: 'background',
      width: options.width,
      height: options.height,
      colors: palette.length,
      rows: rows.length,
    }),
  );
} else {
  const basePixels = await extractPixels(options, options.input);
  let palette = quantize(basePixels.portrait, options.colors);
  palette = [...palette].sort(
    (a, b) =>
      0.2126 * a.r + 0.7152 * a.g + 0.0722 * a.b - (0.2126 * b.r + 0.7152 * b.g + 0.0722 * b.b),
  );
  const glyphs = pixelToneGlyphs.slice(0, palette.length).map(({ glyph }) => glyph);
  const faceX = Math.round(options.faceRect[0] * options.width);
  const faceY = Math.round(options.faceRect[1] * options.height);
  const faceWidth = Math.round(options.faceRect[2] * options.width);
  const faceHeight = Math.round(options.faceRect[3] * options.height);
  const baseFull = matrixRows(basePixels.portrait, options.width, options.height, palette, glyphs);
  const portrait = baseFull.map((row, y) =>
    y >= faceY && y < faceY + faceHeight
      ? row.slice(0, faceX) + '.'.repeat(faceWidth) + row.slice(faceX + faceWidth)
      : row,
  );
  const expressionList = options.expressions.length
    ? options.expressions
    : [{ id: 'quiet', input: options.input }];
  const faceParts: Record<string, readonly string[]> = {};
  const expressionIds: string[] = [];
  for (const expression of expressionList) {
    let pixels = basePixels.portrait;
    if (expression.input !== options.input)
      pixels = (await extractPixels(options, expression.input)).portrait;
    const fullRows = matrixRows(pixels, options.width, options.height, palette, glyphs);
    faceParts[`face-${expression.id}`] = fullRows
      .slice(faceY, faceY + faceHeight)
      .map((row) => row.slice(faceX, faceX + faceWidth));
    expressionIds.push(expression.id);
  }
  if (options.blink) {
    const blinkPixels = (await extractPixels(options, options.blink)).portrait;
    const blinkRows = matrixRows(blinkPixels, options.width, options.height, palette, glyphs);
    faceParts['face-blink'] = blinkRows
      .slice(faceY, faceY + faceHeight)
      .map((row) => row.slice(faceX, faceX + faceWidth));
  }
  const avatar = matrixRows(
    basePixels.avatar,
    options.avatarSize,
    options.avatarSize,
    palette,
    glyphs,
  );
  writeModule({
    options,
    palette,
    glyphs,
    faceRect: [faceX, faceY, faceWidth, faceHeight],
    portrait,
    faceParts,
    expressionIds,
    avatar,
    hasBlink: Boolean(options.blink),
  });
  console.log(
    JSON.stringify({
      out: path.relative(path.resolve('.'), options.out),
      width: options.width,
      height: options.height,
      colors: palette.length,
      portraitRows: portrait.length,
      faceRect: [faceX, faceY, faceWidth, faceHeight],
      expressions: expressionIds,
      hasBlink: Boolean(options.blink),
      avatarRows: avatar.length,
    }),
  );
}
