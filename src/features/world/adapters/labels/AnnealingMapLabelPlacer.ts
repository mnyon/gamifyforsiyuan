import type { WorldPoint, WorldRect } from '../../domain/SpatialPrimitives.js';
import { rectsOverlap } from '../../domain/SpatialPrimitives.js';
import { PointGrid } from '../../domain/SpatialHash.js';
import {
  cullOverlappingLabels,
  mapLabelPriority,
  type FontMetrics,
  type MapLabelContext,
  type MapLabel,
} from '../../application/labels/MapLabel.js';
import type {
  FontMetricsRepository,
  MapLabelPlacer,
} from '../../application/labels/MapLabelRepository.js';
import type { RandomSource } from '../../application/shared/GenerationPorts.js';
import { layoutMapLabelText } from './MapLabelText.js';

interface Candidate {
  position: WorldPoint;
  anchor?: WorldPoint;
  box: WorldRect;
  base: number;
}

interface LabelSpec {
  text: string;
  pageId?: string;
  font: FontMetrics;
  area: number;
  kind: 'city' | 'town' | 'area';
  weight: number;
}

const MARKER_OFFSETS: { x: number; y: number; score: number }[] = [
  { x: 1, y: 0, score: 0.41 },
  { x: -1, y: 0, score: 0.33 },
  { x: 0, y: -1, score: 0 },
  { x: 0, y: 1, score: 0.04 },
  { x: 1, y: -1, score: 0.3 },
  { x: -1, y: -1, score: 0.12 },
  { x: 1, y: 1, score: 0.59 },
  { x: -1, y: 1, score: 0.63 },
  { x: 2, y: 0, score: 0.44 },
  { x: -2, y: 0, score: 0.07 },
  { x: 0, y: -2, score: 0.1 },
  { x: 0, y: 2, score: 0.02 },
  { x: 2, y: -1, score: 0.37 },
  { x: -2, y: -1, score: 0.7 },
  { x: 2, y: 1, score: 0.74 },
  { x: -2, y: 1, score: 0.67 },
  { x: 1, y: -2, score: 0.89 },
  { x: -1, y: -2, score: 0.74 },
  { x: 1, y: 2, score: 1.0 },
];

const AREA_SAMPLE_LIMIT = 60;
const OVERLAP_PENALTY = 20;

const weightFraction = (weight: number | undefined): number =>
  Math.max(0, Math.min(1, weight ?? 1));
const markerSize = (weight: number | undefined): number => 0.6 + 0.4 * weightFraction(weight);
const fontScale = (weight: number | undefined): number => 0.85 + 0.15 * weightFraction(weight);

function textBox(position: WorldPoint, width: number, height: number): WorldRect {
  return {
    minx: position.x - width / 2,
    maxx: position.x + width / 2,
    miny: position.y - height / 2,
    maxy: position.y + height / 2,
  };
}

function fitPosition(
  position: WorldPoint,
  width: number,
  height: number,
  bounds: WorldRect,
): WorldPoint {
  return {
    x: Math.max(bounds.minx + width / 2, Math.min(bounds.maxx - width / 2, position.x)),
    y: Math.max(bounds.miny + height / 2, Math.min(bounds.maxy - height / 2, position.y)),
  };
}

function linePenalty(grid: PointGrid | null, box: WorldRect): number {
  if (!grid) return 0;
  const count = grid.count(box);
  return -Math.min(10, count * 0.25);
}

/**
 * Place settlement and territory labels. Candidates are scored for map
 * edge, marker collisions and line clutter, then a small simulated
 * annealing pass removes text-on-text overlaps.
 */
export function placeMapLabels(ctx: MapLabelContext, fonts: FontMetricsRepository): MapLabel[] {
  const { graph, extents, imgWidth, imgHeight, random, cities, towns } = ctx;
  const rng: RandomSource = random;
  const scaleX = extents.width / imgWidth;
  const scaleY = extents.height / imgHeight;
  // The C++ renderer's 35/25 px sizes assume a 1920 px-wide image. Keep
  // labels proportional when generating smaller previews.
  const pixelScale = Math.max(0.4, Math.min(1.5, imgWidth / 1920));

  const font = (size: number): FontMetrics => fonts.face('Times New Roman', size);

  const specs: LabelSpec[] = [];
  const cityIndex = new Map<number, number>();
  for (const city of cities) {
    cityIndex.set(city.id, specs.length);
    specs.push({
      text: city.fullTitle ?? city.name,
      pageId: city.pageId,
      font: font(35 * fontScale(city.weight)),
      area: 0,
      kind: 'city',
      weight: weightFraction(city.weight),
    });
  }
  const townIndex = new Map<number, number>();
  for (const town of towns) {
    townIndex.set(town.id, specs.length);
    specs.push({
      text: town.fullTitle ?? town.name,
      pageId: town.pageId,
      font: font(25 * fontScale(town.weight)),
      area: 0,
      kind: 'town',
      weight: weightFraction(town.weight),
    });
  }
  const areaNames = new Set<string>();
  for (const city of cities) {
    const areaName = city.territoryName.trim().toLowerCase();
    if (!areaName || areaNames.has(areaName)) continue;
    areaNames.add(areaName);
    specs.push({
      text: city.territoryName.toUpperCase(),
      font: font(28),
      area: city.id + 1,
      kind: 'area',
      weight: 0,
    });
  }

  const markerBoxes: WorldRect[] = (ctx.reservedLabels ?? []).map((box) => ({
    minx: extents.minx + box.minx * extents.width,
    miny: extents.miny + box.miny * extents.height,
    maxx: extents.minx + box.maxx * extents.width,
    maxy: extents.miny + box.maxy * extents.height,
  }));
  const markerScale = Math.max(0.45, pixelScale);
  for (const city of cities) {
    const r = 10 * markerScale * markerSize(city.weight) + 1;
    markerBoxes.push(textBox(city.position, 2 * r * scaleX, 2 * r * scaleY));
  }
  for (const town of towns) {
    const r = 5 * markerScale * markerSize(town.weight) + 1;
    markerBoxes.push(textBox(town.position, 2 * r * scaleX, 2 * r * scaleY));
  }
  const siteRadius = 7 * Math.max(0.72, Math.min(2.5, imgWidth / 640));
  const siteWidth = siteRadius * scaleX * 2;
  const siteHeight = siteRadius * scaleY * 2;
  for (const site of ctx.sites ?? []) {
    markerBoxes.push(textBox(site.position, siteWidth, siteHeight));
  }

  const cell = Math.max(1e-6, extents.width / 120);
  const contourGrid = new PointGrid(ctx.contourPoints, cell);
  const riverGrid = new PointGrid(ctx.riverPoints, cell);
  const borderGrid = new PointGrid(ctx.borderPoints, cell);

  // Build candidates.
  const candidates: Candidate[][] = specs.map(() => []);
  const textLayouts = specs.map((spec) =>
    layoutMapLabelText(spec.text, spec.kind, spec.font, pixelScale, imgWidth),
  );

  for (let index = 0; index < specs.length; index++) {
    const spec = specs[index];
    const width = textLayouts[index].width * scaleX;
    const height = textLayouts[index].height * scaleY;
    const margin = Math.max(8, spec.font.size * pixelScale * 1.4);
    const bounds = {
      minx: extents.minx + margin * scaleX,
      maxx: extents.maxx - margin * scaleX,
      miny: extents.miny + margin * scaleY,
      maxy: extents.maxy - margin * scaleY,
    };
    if (width > bounds.maxx - bounds.minx || height > bounds.maxy - bounds.miny) continue;

    if (spec.area > 0) {
      const territory = spec.area - 1;
      let faces = graph.faces.filter((f) => ctx.owner[f.id] === territory);
      if (faces.length === 0) continue;
      if (faces.length > AREA_SAMPLE_LIMIT) {
        faces = [...faces].sort(() => rng.next() - 0.5).slice(0, AREA_SAMPLE_LIMIT);
      }

      for (const face of faces) {
        const position = fitPosition(face.centroid, width, height, bounds);
        const rect = textBox(position, width, height);
        if (markerBoxes.some((marker) => rectsOverlap(rect, marker))) continue;
        let same = 0;
        let other = 0;
        let water = 0;
        for (const f of graph.faces) {
          if (
            f.centroid.x < rect.minx ||
            f.centroid.x > rect.maxx ||
            f.centroid.y < rect.miny ||
            f.centroid.y > rect.maxy
          ) {
            continue;
          }
          if (!ctx.land[f.id]) water++;
          else if (ctx.owner[f.id] === territory) same++;
          else other++;
        }
        const total = Math.max(1, same + other + water);
        const orientation = ((same + water * 0.15 - other) / total) * 50;
        const base =
          (linePenalty(contourGrid, rect) +
            linePenalty(riverGrid, rect) +
            linePenalty(borderGrid, rect) +
            orientation +
            spec.weight * 24) /
          6;
        candidates[index].push({
          position,
          box: rect,
          base,
        });
      }
      continue;
    }

    // Marker label: city or town.
    let marker: WorldPoint | undefined;
    let markerRadius = 0;
    for (const city of cities) {
      if (cityIndex.get(city.id) === index) {
        marker = city.position;
        markerRadius = 10 * scaleX * markerScale * markerSize(city.weight);
      }
    }
    for (const town of towns) {
      if (townIndex.get(town.id) === index) {
        marker = town.position;
        markerRadius = 5 * scaleX * markerScale * markerSize(town.weight);
      }
    }
    if (!marker) continue;

    for (const offset of MARKER_OFFSETS) {
      const length = Math.hypot(offset.x, offset.y);
      if (length < 1e-9) continue;
      const dx = offset.x / length;
      const dy = offset.y / length;
      const labelClearance = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
      const gap = markerRadius + scaleX * (2 + (length - 1) * 8);
      const distance = labelClearance + gap;
      const proposed = { x: marker.x + dx * distance, y: marker.y + dy * distance };
      const position = fitPosition(proposed, width, height, bounds);
      const rect = textBox(position, width, height);
      if (markerBoxes.some((box) => rectsOverlap(rect, box))) continue;
      const shift = Math.hypot(
        (position.x - proposed.x) / scaleX,
        (position.y - proposed.y) / scaleY,
      );
      const base =
        (-shift * 0.25 +
          linePenalty(contourGrid, rect) +
          linePenalty(riverGrid, rect) +
          linePenalty(borderGrid, rect) +
          offset.score * 5 +
          spec.weight * 24) /
        6;
      candidates[index].push({
        position,
        anchor: marker,
        box: rect,
        base,
      });
    }
  }

  if (specs.length === 0) return [];

  // Annealing over candidate choices.
  const current = new Int32Array(specs.length).fill(0);
  const best = new Int32Array(specs.length);
  for (let i = 0; i < specs.length; i++) {
    if (candidates[i].length === 0) continue;
    let min = 0;
    for (let c = 1; c < candidates[i].length; c++) {
      if (candidates[i][c].base > candidates[i][min].base) min = c;
    }
    current[i] = min;
    best[i] = min;
  }

  const pairScore = (): number => {
    let total = 0;
    for (let i = 0; i < specs.length; i++) {
      if (candidates[i].length === 0) continue;
      total -= candidates[i][current[i]].base;
      for (let j = i + 1; j < specs.length; j++) {
        if (candidates[j].length === 0) continue;
        if (rectsOverlap(candidates[i][current[i]].box, candidates[j][current[j]].box)) {
          total += OVERLAP_PENALTY;
        }
      }
    }
    return total;
  };

  let currentScore = pairScore();
  let bestScore = currentScore;
  best.set(current);
  let temperature = 20;
  const iterations = 12_000;
  const cooling = Math.pow(0.05 / temperature, 1 / iterations);

  for (let iteration = 0; iteration < iterations; iteration++) {
    const label = rng.int(0, specs.length);
    if (candidates[label].length < 2) continue;
    const oldCandidate = current[label];
    let newCandidate = rng.int(0, candidates[label].length);
    if (newCandidate === oldCandidate) {
      newCandidate = (newCandidate + 1) % candidates[label].length;
    }

    const oldBox = candidates[label][oldCandidate].box;
    const newBox = candidates[label][newCandidate].box;
    let delta = candidates[label][oldCandidate].base - candidates[label][newCandidate].base;

    for (let j = 0; j < specs.length; j++) {
      if (j === label || candidates[j].length === 0) continue;
      const other = candidates[j][current[j]].box;
      if (rectsOverlap(newBox, other)) delta += OVERLAP_PENALTY;
      if (rectsOverlap(oldBox, other)) delta -= OVERLAP_PENALTY;
    }

    if (delta <= 0 || rng.next() < Math.exp(-delta / temperature)) {
      current[label] = newCandidate;
      currentScore += delta;
      if (currentScore < bestScore - 1e-9) {
        bestScore = currentScore;
        best.set(current);
      }
    }

    temperature *= cooling;
  }

  // A blocked label gets another candidate before giving up its place on the map.
  const chosen = specs
    .map((spec, index) => ({ spec, index, preferred: candidates[index][best[index]] }))
    .filter(({ preferred }) => preferred !== undefined)
    .sort(
      (a, b) =>
        mapLabelPriority(a.spec.kind) - mapLabelPriority(b.spec.kind) ||
        b.preferred.base - a.preferred.base,
    );
  const occupied: WorldRect[] = [];
  const output: MapLabel[] = [];
  for (const { spec, index, preferred } of chosen) {
    const isClear = (candidate: Candidate): boolean =>
      !occupied.some((box) => rectsOverlap(candidate.box, box));
    const c = isClear(preferred)
      ? preferred
      : candidates[index].sort((a, b) => b.base - a.base).find(isClear);
    if (!c) continue;
    occupied.push(c.box);
    const nw = extents.normalized({ x: c.box.minx, y: c.box.miny });
    const ne = extents.normalized({ x: c.box.maxx, y: c.box.maxy });
    output.push({
      text: spec.text,
      ...(spec.pageId ? { pageId: spec.pageId } : {}),
      lines: textLayouts[index].lines,
      fontface: spec.font.name,
      fontsize: spec.font.size * pixelScale,
      position: extents.normalized(c.position),
      ...(c.anchor ? { anchor: extents.normalized(c.anchor) } : {}),
      extents: {
        minx: Math.min(nw.x, ne.x),
        miny: Math.min(nw.y, ne.y),
        maxx: Math.max(nw.x, ne.x),
        maxy: Math.max(nw.y, ne.y),
      },
      score: c.base,
      kind: spec.kind,
    });
  }

  return output;
}

export class AnnealingMapLabelPlacer implements MapLabelPlacer {
  constructor(private readonly fonts: FontMetricsRepository) {}

  place(context: MapLabelContext): MapLabel[] {
    return placeMapLabels(context, this.fonts);
  }

  cull(labels: readonly MapLabel[]): MapLabel[] {
    return cullOverlappingLabels(labels);
  }
}
