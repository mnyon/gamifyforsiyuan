import type { Extent2d } from './Extent2d.js';
import type { WorldPoint } from './SpatialPrimitives.js';
import { distanceSq } from './SpatialPrimitives.js';

/** Minimal random contract; `DeterministicRng` and application `RandomSource` satisfy it. */
export interface RngLike {
  next(): number;
  double(min: number, max: number): number;
  int(min: number, maxExclusive: number): number;
}

interface Grid {
  cellSize: number;
  width: number;
  height: number;
  points: WorldPoint[];
  cells: Int32Array;
}

function gridIndex(grid: Grid, ix: number, iy: number): number {
  return ix + iy * grid.width;
}

/**
 * Bridson's fast Poisson-disk sampling (SIGGRAPH 2007).
 *
 * This mirrors the C++ `PoissonDiscSampler` implementation: a background
 * grid of cell size r/sqrt(2), an active list, and 25 candidate attempts
 * per active point. The resulting points have a guaranteed minimum
 * distance of `radius`.
 */
export function samplePoissonDisk(
  extents: Extent2d,
  radius: number,
  rng: RngLike,
  attempts = 25,
): WorldPoint[] {
  if (!(radius > 0)) throw new Error('Poisson radius must be greater than zero');
  const cellSize = radius / Math.SQRT2;
  const width = Math.max(1, Math.ceil(extents.width / cellSize));
  const height = Math.max(1, Math.ceil(extents.height / cellSize));

  const grid: Grid = {
    cellSize,
    width,
    height,
    points: [],
    cells: new Int32Array(width * height).fill(-1),
  };

  const first: WorldPoint = {
    x: rng.double(extents.minx, extents.maxx),
    y: rng.double(extents.miny, extents.maxy),
  };
  grid.points.push(first);
  const fi = Math.floor((first.x - extents.minx) / cellSize);
  const fj = Math.floor((first.y - extents.miny) / cellSize);
  if (fi >= 0 && fi < width && fj >= 0 && fj < height) {
    grid.cells[gridIndex(grid, fi, fj)] = 0;
  }

  const active: number[] = [0];
  const r2 = radius * radius;
  const twoR = radius * 2;

  while (active.length > 0) {
    const activeIndex = rng.int(0, active.length);
    const pointIndex = active[activeIndex];
    const origin = grid.points[pointIndex];
    let accepted = false;

    for (let k = 0; k < attempts; k++) {
      const angle = rng.next() * Math.PI * 2;
      const dist = radius + rng.next() * radius;
      const candidate: WorldPoint = {
        x: origin.x + Math.cos(angle) * dist,
        y: origin.y + Math.sin(angle) * dist,
      };

      if (!extents.contains(candidate, true)) continue;

      const ci = Math.floor((candidate.x - extents.minx) / cellSize);
      const cj = Math.floor((candidate.y - extents.miny) / cellSize);
      let ok = true;

      for (let i = Math.max(0, ci - 2); i <= Math.min(width - 1, ci + 2) && ok; i++) {
        for (let j = Math.max(0, cj - 2); j <= Math.min(height - 1, cj + 2); j++) {
          const neighbor = grid.cells[gridIndex(grid, i, j)];
          if (neighbor < 0) continue;
          if (distanceSq(candidate, grid.points[neighbor]) < r2) {
            ok = false;
            break;
          }
        }
      }

      if (!ok) continue;

      const newIndex = grid.points.length;
      grid.points.push(candidate);
      grid.cells[gridIndex(grid, ci, cj)] = newIndex;
      active.push(newIndex);
      accepted = true;
      break;
    }

    if (!accepted) {
      active[activeIndex] = active[active.length - 1];
      active.pop();
    }
  }

  // Bridson starts from an arbitrary point. Sorting makes downstream
  // triangulation order stable for a given seed.
  grid.points.sort((a, b) => a.x - b.x || a.y - b.y);
  return grid.points;
}

/** Minimum nearest-neighbour distance; used by tests and diagnostics. */
export function minimumSeparation(points: readonly WorldPoint[]): number {
  let best = Infinity;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const d = distanceSq(points[i], points[j]);
      if (d < best) best = d;
    }
  }
  return Math.sqrt(best);
}
