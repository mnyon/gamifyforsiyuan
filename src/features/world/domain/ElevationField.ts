import type { WorldGraph } from './WorldGraph.js';

/** Per-face scalar field with the operations used by the generator. */
export class ElevationField {
  readonly values: Float64Array;

  constructor(
    public readonly graph: WorldGraph,
    values?: Float64Array,
  ) {
    this.values = values ?? new Float64Array(graph.faces.length);
    if (this.values.length !== graph.faces.length) {
      throw new Error(
        `ElevationField length ${this.values.length} does not match ${graph.faces.length} faces`,
      );
    }
  }

  get length(): number {
    return this.values.length;
  }

  get(index: number): number {
    return this.values[index];
  }

  set(index: number, value: number): void {
    this.values[index] = value;
  }

  clone(): ElevationField {
    return new ElevationField(this.graph, new Float64Array(this.values));
  }

  min(): number {
    let v = Infinity;
    for (const x of this.values) if (x < v) v = x;
    return v;
  }

  max(): number {
    let v = -Infinity;
    for (const x of this.values) if (x > v) v = x;
    return v;
  }

  sum(): number {
    let v = 0;
    for (const x of this.values) v += x;
    return v;
  }

  mean(): number {
    return this.sum() / Math.max(1, this.length);
  }

  normalize(): this {
    let min = Infinity;
    let max = -Infinity;
    for (const x of this.values) {
      if (x < min) min = x;
      if (x > max) max = x;
    }
    const span = max - min;
    if (span < 1e-12) {
      this.values.fill(0.5);
      return this;
    }
    for (let i = 0; i < this.values.length; i++) {
      this.values[i] = (this.values[i] - min) / span;
    }
    return this;
  }

  /** Round features by normalising then taking the square root. */
  round(): this {
    this.normalize();
    for (let i = 0; i < this.values.length; i++) {
      this.values[i] = Math.sqrt(Math.max(0, this.values[i]));
    }
    return this;
  }

  /** Replace every value with the average of its Voronoi neighbours. */
  relax(iterations = 1): this {
    for (let iteration = 0; iteration < iterations; iteration++) {
      const next = new Float64Array(this.values.length);
      for (const face of this.graph.faces) {
        let total = 0;
        let count = 0;
        for (const neighbor of face.neighbors) {
          if (neighbor < 0) continue;
          total += this.values[neighbor];
          count++;
        }
        next[face.id] = count > 0 ? total / count : this.values[face.id];
      }
      this.values.set(next);
    }
    return this;
  }

  /** Translate the field so that `level` becomes the new zero. */
  setSeaLevel(level: number): this {
    for (let i = 0; i < this.values.length; i++) this.values[i] -= level;
    return this;
  }

  median(): number {
    const sorted = Array.from(this.values).sort((a, b) => a - b);
    if (sorted.length === 0) return 0;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) * 0.5 : sorted[mid];
  }

  setSeaLevelToMedian(): this {
    return this.setSeaLevel(this.median());
  }

  quantile(q: number): number {
    if (this.length === 0) return 0;
    const sorted = Array.from(this.values).sort((a, b) => a - b);
    const pos = (sorted.length - 1) * Math.min(1, Math.max(0, q));
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  }
}
