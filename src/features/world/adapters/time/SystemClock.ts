import type { Clock } from '../../application/shared/GenerationPorts.js';

export class SystemClock implements Clock {
  now(): number {
    return performance.now();
  }
}
