import { readRegionalMap } from '../../features/world/adapters/siyuan/ReadRegionalMap.js';
import type { NoteAtlas } from '../../features/world/domain/NoteAtlas.js';
import {
  createSiYuanPost,
  type GenerateWorldMapCommand,
  type WorldMapGenerator,
} from '../../features/world/index.js';
import { WorldMapGeneration } from '../../features/world/worker/WorldMapGeneration.js';

export function mappedRegions(command?: GenerateWorldMapCommand) {
  const settlements = new Set(command?.semantics?.settlements.map(({ regionId }) => regionId));
  const anchors = new Set(command?.layout?.regions.map(({ regionId }) => regionId));
  return (command?.semantics?.regions ?? []).filter(
    ({ id, pageCount }) => pageCount > 0 && (settlements.has(id) || anchors.has(id)),
  );
}

/** Shared regional generation with a Worker owned by the caller's view. */
export class MapRegionalLoader {
  private readonly generation: WorldMapGeneration;

  constructor(generator: WorldMapGenerator) {
    this.generation = new WorldMapGeneration(generator);
  }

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
    const generated = await this.generation.generate(command, { signal, region });
    return { ...generated, notes: region.notes, directoryPages: region.directoryPages ?? [] };
  }

  terminate(): void {
    this.generation.terminate();
  }
}
