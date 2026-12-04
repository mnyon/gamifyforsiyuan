import type { WorldPoint, WorldRect } from './SpatialPrimitives.js';

export class Extent2d implements WorldRect {
  constructor(
    public minx: number,
    public miny: number,
    public maxx: number,
    public maxy: number,
  ) {
    if (maxx <= minx || maxy <= miny) {
      throw new Error(`Invalid extents: ${minx},${miny},${maxx},${maxy}`);
    }
  }

  get width(): number {
    return this.maxx - this.minx;
  }

  get height(): number {
    return this.maxy - this.miny;
  }

  get center(): WorldPoint {
    return {
      x: (this.minx + this.maxx) * 0.5,
      y: (this.miny + this.maxy) * 0.5,
    };
  }

  contains(p: WorldPoint, includeMax = false): boolean {
    if (includeMax) {
      return p.x >= this.minx && p.x <= this.maxx && p.y >= this.miny && p.y <= this.maxy;
    }
    return p.x >= this.minx && p.x < this.maxx && p.y >= this.miny && p.y < this.maxy;
  }

  expand(amount: number): Extent2d {
    return new Extent2d(
      this.minx - amount,
      this.miny - amount,
      this.maxx + amount,
      this.maxy + amount,
    );
  }

  normalized(p: WorldPoint): WorldPoint {
    return {
      x: (p.x - this.minx) / this.width,
      y: (p.y - this.miny) / this.height,
    };
  }

  toJSON(): WorldRect {
    return {
      minx: this.minx,
      miny: this.miny,
      maxx: this.maxx,
      maxy: this.maxy,
    };
  }
}

export function extentsAround(minx: number, miny: number, maxx: number, maxy: number): Extent2d {
  return new Extent2d(minx, miny, maxx, maxy);
}
