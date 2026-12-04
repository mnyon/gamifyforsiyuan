/**
 * Small, fully deterministic PRNG (mulberry32).
 *
 * The original C++ project used the platform `rand()`, which produces
 * different sequences on MSVC and glibc. A local generator makes a seed
 * reproduce the same map everywhere.
 */
export class DeterministicRng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Uniform float in [0, 1). */
  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Uniform float in [min, max). */
  double(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Uniform integer in [min, maxExclusive). */
  int(min: number, maxExclusive: number): number {
    return min + Math.floor(this.next() * (maxExclusive - min));
  }

  /** Uniform integer in [min, max] inclusive. */
  intInclusive(min: number, max: number): number {
    return this.int(min, max + 1);
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('DeterministicRng.pick called with an empty array');
    return items[this.int(0, items.length)];
  }

  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = this.int(0, i + 1);
      const tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }
    return items;
  }
}
