import type { WorldPoint, WorldRect } from './SpatialPrimitives.js';

/**
 * Uniform grid for point-in-rectangle counting. Used by label scoring to
 * avoid rescanning every contour/river/border vertex for every candidate.
 */
export class PointGrid {
  private readonly cells = new Map<string, WorldPoint[]>();
  private readonly cellSize: number;

  constructor(points: readonly WorldPoint[], cellSize: number) {
    this.cellSize = Math.max(1e-6, cellSize);
    for (const p of points) this.add(p);
  }

  private key(ix: number, iy: number): string {
    return `${ix},${iy}`;
  }

  private add(p: WorldPoint): void {
    const ix = Math.floor(p.x / this.cellSize);
    const iy = Math.floor(p.y / this.cellSize);
    const key = this.key(ix, iy);
    const cell = this.cells.get(key);
    if (cell) cell.push(p);
    else this.cells.set(key, [p]);
  }

  count(rect: WorldRect): number {
    const minX = Math.floor(rect.minx / this.cellSize);
    const maxX = Math.floor(rect.maxx / this.cellSize);
    const minY = Math.floor(rect.miny / this.cellSize);
    const maxY = Math.floor(rect.maxy / this.cellSize);
    let count = 0;
    for (let ix = minX; ix <= maxX; ix++) {
      for (let iy = minY; iy <= maxY; iy++) {
        const cell = this.cells.get(this.key(ix, iy));
        if (!cell) continue;
        for (const p of cell) {
          if (p.x >= rect.minx && p.x <= rect.maxx && p.y >= rect.miny && p.y <= rect.maxy) {
            count++;
          }
        }
      }
    }
    return count;
  }
}
