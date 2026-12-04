import { DeterministicRng } from '../../domain/DeterministicRng.js';
import type { RandomFactory, RandomSource } from '../../application/shared/GenerationPorts.js';

/** Deterministic, platform-independent DeterministicRng adapter. */
export class DeterministicRngFactory implements RandomFactory {
  create(seed: number): RandomSource {
    return new DeterministicRng(seed);
  }
}
