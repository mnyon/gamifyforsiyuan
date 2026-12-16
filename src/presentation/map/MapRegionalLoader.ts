import { readRegionalMap } from '../../features/world/adapters/siyuan/ReadRegionalMap.js';
import type { NoteAtlas } from '../../features/world/domain/NoteAtlas.js';
import {
  createSiYuanPost,
  WorldWorkerClient,
  type GenerateWorldMapCommand,
  type WorldMapGenerator,
} from '../../features/world/index.js';

export function mappedRegions(command?: GenerateWorldMapCommand) {
  const settlements = new Set(command?.semantics?.settlements.map(({ regionId }) => regionId));
  const anchors = new Set(command?.layout?.regions.map(({ regionId }) => regionId));
  return (command?.semantics?.regions ?? []).filter(
    ({ id, pageCount }) => pageCount > 0 && (settlements.has(id) || anchors.has(id)),
  );
}

/** Shared regional generation with a Worker owned by the caller's view. */
export class MapRegionalLoader {
  private readonly worker = new WorldWorkerClient();

  constructor(private readonly generator: WorldMapGenerator) {}

  async load(
    command: GenerateWorldMapCommand,
    regionId: string,
    atlas: NoteAtlas | undefined,
    signal: AbortSignal,
  ) {
    const region = await readRegionalMap(
      createSiYuanPost(),
      regionId,
      command.semantics?.settlements ?? [],
      atlas,
      { shouldStop: () => signal.aborted },
    );
    const options = { signal, region };
    try {
      const generated = await this.worker.generate(command, options);
      if (generated) return { ...generated, notes: region.notes };
    } catch (error) {
      if (signal.aborted) throw error;
    }
    const generated = await this.generator.generateAsync(command, options);
    return { ...generated, notes: region.notes };
  }

  terminate(): void {
    this.worker.terminate();
  }
}
