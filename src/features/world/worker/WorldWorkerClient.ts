import type { GenerateWorldMapCommand } from '../application/generation/ChartSpec.js';
import type { ChronicleFacts } from '../application/chronicle/ChronicleFacts.js';
import type { Timings } from '../application/shared/GenerationTelemetry.js';
import type { RegionalMapRequest } from '../application/semantics/RegionalNotes.js';
import type { WorldRect } from '../domain/SpatialPrimitives.js';
import type { WorldEvolutionSummary } from '../application/snapshot/WorldEvolution.js';

declare const __WORLD_WORKER_SOURCE__: string | undefined;

export interface WorkerGenerateOptions {
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
  region?: RegionalMapRequest;
  before?: GenerateWorldMapCommand;
}

export interface WorkerGenerateResult {
  svg: string;
  timings: Timings;
  chronicleFacts: ChronicleFacts;
  regionalFrame?: WorldRect;
  evolution?: WorldEvolutionSummary;
}

interface Pending {
  resolve: (result: WorkerGenerateResult) => void;
  reject: (error: Error) => void;
  onProgress?: (message: string) => void;
  signal?: AbortSignal;
  abort?: () => void;
}

function abortError(): Error {
  const error = new Error('地图生成已取消');
  error.name = 'AbortError';
  return error;
}

/**
 * Generates the map in a Blob Worker when the environment allows it. The
 * caller must keep the synchronous fallback: the source is injected at build
 * time, but Worker or Blob URLs can still be blocked by the host.
 */
export class WorldWorkerClient {
  private worker?: Worker;
  private url?: string;
  private sequence = 0;
  private readonly pending = new Map<number, Pending>();
  private readonly supported =
    typeof Worker !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof __WORLD_WORKER_SOURCE__ === 'string';

  async generate(
    command: GenerateWorldMapCommand,
    options: WorkerGenerateOptions = {},
  ): Promise<WorkerGenerateResult | undefined> {
    if (!this.supported) return undefined;
    const worker = this.ensureWorker();
    if (!worker) return undefined;
    if (options.signal?.aborted) throw abortError();

    const id = ++this.sequence;
    return new Promise<WorkerGenerateResult>((resolve, reject) => {
      const pending: Pending = {
        resolve,
        reject,
        onProgress: options.onProgress,
        signal: options.signal,
      };
      const abort = () => {
        this.terminate();
        reject(abortError());
      };
      pending.abort = abort;
      options.signal?.addEventListener('abort', abort, { once: true });
      this.pending.set(id, pending);
      try {
        worker.postMessage({ id, command, region: options.region, before: options.before });
      } catch (error) {
        this.cleanup(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  terminate(): void {
    for (const pending of this.pending.values()) {
      pending.signal?.removeEventListener('abort', pending.abort!);
      pending.reject(abortError());
    }
    this.pending.clear();
    this.worker?.terminate();
    this.worker = undefined;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = undefined;
  }

  private ensureWorker(): Worker | undefined {
    if (this.worker) return this.worker;
    const source =
      typeof __WORLD_WORKER_SOURCE__ === 'string' ? __WORLD_WORKER_SOURCE__ : undefined;
    if (!source) return undefined;
    try {
      this.url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      const worker = new Worker(this.url);
      worker.onmessage = (event: MessageEvent) => this.handle(event.data);
      worker.onerror = () => this.fail(new Error('地图 Worker 执行失败'));
      this.worker = worker;
      return worker;
    } catch {
      if (this.url) URL.revokeObjectURL(this.url);
      this.url = undefined;
      return undefined;
    }
  }

  private handle(message: {
    id: number;
    type: 'progress' | 'result' | 'error';
    message?: string;
    svg?: string;
    timings?: Timings;
    chronicleFacts?: ChronicleFacts;
    regionalFrame?: WorldRect;
    evolution?: WorldEvolutionSummary;
    error?: string;
  }): void {
    const pending = this.pending.get(message.id);
    if (!pending) return;
    if (message.type === 'progress') {
      pending.onProgress?.(message.message ?? '');
      return;
    }
    this.cleanup(message.id);
    if (
      message.type === 'result' &&
      message.svg !== undefined &&
      message.timings &&
      message.chronicleFacts
    ) {
      pending.resolve({
        svg: message.svg,
        timings: message.timings,
        chronicleFacts: message.chronicleFacts,
        regionalFrame: message.regionalFrame,
        evolution: message.evolution,
      });
    } else {
      pending.reject(new Error(message.error ?? '地图 Worker 返回了无效结果'));
    }
  }

  private fail(error: Error): void {
    for (const pending of this.pending.values()) {
      pending.signal?.removeEventListener('abort', pending.abort!);
      pending.reject(error);
    }
    this.pending.clear();
    this.terminate();
  }

  private cleanup(id: number): void {
    const pending = this.pending.get(id);
    if (!pending) return;
    pending.signal?.removeEventListener('abort', pending.abort!);
    this.pending.delete(id);
  }
}
