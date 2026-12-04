/**
 * Cross-cutting outbound ports. Application code only knows these
 * interfaces; concrete DeterministicRng/clock implementations live in the adapter layer.
 */
export interface RandomSource {
  next(): number;
  double(min: number, max: number): number;
  int(min: number, max: number): number;
  intInclusive(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  shuffle<T>(items: T[]): T[];
}

export interface RandomFactory {
  create(seed: number): RandomSource;
}

export interface Clock {
  /** Milliseconds since an arbitrary monotonic origin. */
  now(): number;
}
