import type { Timings } from '../../features/world/application/shared/GenerationTelemetry.js';
import type { GenerateWorldMapCommand } from '../../features/world/index.js';
import { parseWorldSnapshot } from '../../features/world/index.js';
import type { WorldMapGenerator } from '../../features/world/index.js';
import type { WorldWorkerClient } from '../../features/world/worker/WorldWorkerClient.js';
import { mapDebug } from '../MapDebug.js';
import type { WorldChronicle } from '../../features/world/application/chronicle/RenderWorldChronicle.js';
import { renderMapChronicle } from './chronicle.js';
import type { MapSnapshot } from './types.js';

export interface MapSnapshotImporterOptions {
  isBusy(): boolean;
  say(message: string): void;
  abortFilters(): void;
  clearAtlas(): void;
  hideFilters(): void;
  setLoading(value: boolean): void;
  worker: WorldWorkerClient;
  generator: WorldMapGenerator;
  setCommand(value: GenerateWorldMapCommand): void;
  setSnapshot(value: MapSnapshot): void;
  show(
    svg: string,
    pages: number,
    references: number,
    timings: Timings,
    cached: boolean,
    summary?: string,
    chronicle?: WorldChronicle,
  ): void;
}

/** Loads a previously exported map snapshot without re-reading SiYuan. */
export class MapSnapshotImporter {
  constructor(private readonly options: MapSnapshotImporterOptions) {}

  async import(value: unknown): Promise<void> {
    const options = this.options;
    if (options.isBusy()) {
      options.say('正在读取笔记，请稍后再载入快照。');
      return;
    }
    let parsed = value;
    if (typeof value === 'string') {
      try {
        parsed = JSON.parse(value);
      } catch {
        options.say('快照不是有效的 JSON 文件。');
        return;
      }
    }
    const snapshot = parseWorldSnapshot(parsed);
    if (!snapshot) {
      options.say('快照格式或版本不正确。');
      return;
    }

    options.abortFilters();
    options.clearAtlas();
    options.hideFilters();
    options.setLoading(true);
    options.say('正在载入快照……');
    const progress = (message: string) => options.say(message);
    try {
      let generated = await options.worker.generate(snapshot.command, {
        onProgress: progress,
      });
      if (!generated) {
        generated = await options.generator.generateAsync(snapshot.command, {
          onProgress: progress,
        });
      }
      const { svg, timings } = generated;
      const chronicle = renderMapChronicle(generated.chronicleFacts);
      const pages = snapshot.command.semantics?.settlements.length ?? 0;
      const references = snapshot.command.semantics?.routes.length ?? 0;
      const summary = `已载入快照 · ${pages} 聚落 · ${references} 路线`;
      options.setCommand(snapshot.command);
      options.setSnapshot({
        svg,
        timings,
        pages,
        references,
        storedAt: Date.now(),
        summary,
        chronicle,
      });
      options.show(svg, pages, references, timings, false, summary, chronicle);
      mapDebug('snapshot-import', {
        seed: snapshot.command.seed,
        pages,
        references,
      });
    } catch (error) {
      options.setLoading(false);
      options.say('快照载入失败：' + (error instanceof Error ? error.message : String(error)));
    }
  }
}
