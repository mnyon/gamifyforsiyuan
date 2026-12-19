/** Deterministic colour quantization and palette-indexed matrix helpers for art drafts. */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface WeightedColour extends Rgb {
  weight: number;
}

export function colourDistance(a: Rgb, b: Rgb): number {
  const mean = (a.r + b.r) / 2;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return ((512 + mean) * dr * dr) / 256 + 4 * dg * dg + ((767 - mean) * db * db) / 256;
}

export function quantize(data: readonly number[], paletteSize: number): Rgb[] {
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
      for (const center of centers) nearest = Math.min(nearest, colourDistance(point, center));
      const score = nearest * Math.sqrt(point.weight);
      if (score > bestScore) {
        bestScore = score;
        best = point;
      }
    }
    centers.push({ r: best.r, g: best.g, b: best.b });
  }
  const assignments = new Int32Array(points.length);
  for (let iteration = 0; iteration < 18; iteration++) {
    const sums = centers.map(() => ({ r: 0, g: 0, b: 0, weight: 0 }));
    let moved = false;
    points.forEach((point, index) => {
      let bestIndex = 0;
      let bestDistance = Infinity;
      centers.forEach((center, centerIndex) => {
        const candidate = colourDistance(point, center);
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
  return centers;
}

function nearestIndex(colour: Rgb, palette: readonly Rgb[]): number {
  let bestIndex = 0;
  let bestDistance = Infinity;
  palette.forEach((candidate, index) => {
    const value = colourDistance(colour, candidate);
    if (value < bestDistance) {
      bestDistance = value;
      bestIndex = index;
    }
  });
  return bestIndex;
}

export function matrixRows(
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

export function hex(colour: Rgb): string {
  return (
    '#' +
    [colour.r, colour.g, colour.b].map((value) => value.toString(16).padStart(2, '0')).join('')
  );
}
