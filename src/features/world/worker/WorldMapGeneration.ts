import type { GenerateWorldMapCommand } from '../application/generation/ChartSpec.js';
import type { WorldMapGenerator } from '../createWorldMapGenerator.js';
import {
  WorldWorkerClient,
  type WorkerGenerateOptions,
  type WorkerGenerateResult,
} from './WorldWorkerClient.js';

/** Executes a map command in a Worker when available, with a main-thread fallback. */
export class WorldMapGeneration {
  constructor(
    private readonly mainThread: Pick<WorldMapGenerator, 'generateAsync'>,
    private readonly worker: Pick<
      WorldWorkerClient,
      'generate' | 'terminate'
    > = new WorldWorkerClient(),
  ) {}

  async generate(
    command: GenerateWorldMapCommand,
    options: WorkerGenerateOptions = {},
  ): Promise<WorkerGenerateResult> {
    options.signal?.throwIfAborted();
    let drawing: WorkerGenerateResult | undefined;
    try {
      drawing = await this.worker.generate(command, options);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error;
    }
    options.signal?.throwIfAborted();
    return drawing ?? this.mainThread.generateAsync(command, options);
  }

  terminate(): void {
    this.worker.terminate();
  }
}
