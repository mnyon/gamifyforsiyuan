import { createWorldMapGenerator } from '../createWorldMapGenerator.js';
import type { GenerateWorldMapCommand } from '../application/generation/ChartSpec.js';
import type { ChronicleFacts } from '../application/chronicle/ChronicleFacts.js';
import type { Timings } from '../application/shared/GenerationTelemetry.js';
import type { RegionalMapRequest } from '../application/semantics/RegionalNotes.js';
import type { WorldRect } from '../domain/SpatialPrimitives.js';

interface WorkerRequest {
  id: number;
  command: GenerateWorldMapCommand;
  region?: RegionalMapRequest;
}

type WorkerResponse =
  | { id: number; type: 'progress'; message: string }
  | {
      id: number;
      type: 'result';
      svg: string;
      timings: Timings;
      chronicleFacts: ChronicleFacts;
      regionalFrame?: WorldRect;
    }
  | { id: number; type: 'error'; error: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
};

const generator = createWorldMapGenerator();

scope.onmessage = (event) => {
  const request = event.data;
  try {
    const result = generator.generate(
      request.command,
      (message) => scope.postMessage({ id: request.id, type: 'progress', message }),
      request.region,
    );
    scope.postMessage({
      id: request.id,
      type: 'result',
      svg: result.svg,
      timings: result.timings,
      chronicleFacts: result.chronicleFacts,
      regionalFrame: result.regionalFrame,
    });
  } catch (error) {
    scope.postMessage({
      id: request.id,
      type: 'error',
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
