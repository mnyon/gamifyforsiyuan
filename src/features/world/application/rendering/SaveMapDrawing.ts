import type { MapDrawing, MapOutputTarget } from './MapDrawing.js';
import type { MapDrawingOutput } from './MapDrawingRepository.js';

/** Persist already-projected draw data through the configured output port. */
export class SaveMapDrawingUseCase {
  constructor(private readonly output: MapDrawingOutput) {}

  async execute(draw: MapDrawing, target: MapOutputTarget): Promise<void> {
    await this.output.write(target, draw);
  }
}
