import type { NoteAtlas } from '../../features/world/domain/NoteAtlas.js';
import {
  buildSemanticWorldGraph,
  DeterministicSemanticLayoutPlanner,
  UpdateSemanticLayoutUseCase,
  type GenerateWorldMapCommand,
  type SemanticLayout,
  type SemanticLayoutStore,
  type SemanticTerrainConstraints,
} from '../../features/world/index.js';
import { mapDebug } from '../MapDebug.js';

export type SemanticMapMode = 'seed' | 'semantic';

export interface SemanticMapCacheOptions {
  mode: SemanticMapMode;
  layoutDigest: string;
}

export interface SemanticMapPreparation {
  layout: SemanticLayout;
  constraints: SemanticTerrainConstraints;
  signature: string;
  cacheSignature: string;
}

/**
 * Optional presentation adapter for the semantic-first generation path.
 * Developers can switch back to Seed-first from the map console.
 */
export class SemanticMapFlow {
  private enabled = true;

  constructor(private readonly store?: SemanticLayoutStore) {}

  get mode(): SemanticMapMode {
    return this.enabled ? 'semantic' : 'seed';
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  async cacheOptions(): Promise<SemanticMapCacheOptions> {
    return { mode: this.mode, layoutDigest: await this.signature() };
  }

  async prepare(
    atlas: NoteAtlas,
    options: { persist?: boolean } = {},
  ): Promise<SemanticMapPreparation | undefined> {
    if (!this.enabled) return undefined;
    try {
      const graph = buildSemanticWorldGraph(atlas);
      const update = new UpdateSemanticLayoutUseCase(
        new DeterministicSemanticLayoutPlanner(),
        this.store,
      );
      const result = await update.execute(graph, { persist: options.persist });
      const cacheSignature = 'semantic:' + result.layout.graphDigest;
      const signature = result.persisted ? cacheSignature : await this.signature();
      mapDebug('semantic-layout', {
        digest: result.layout.graphDigest,
        persisted: result.persisted,
        continents: graph.continents.length,
      });
      return {
        layout: result.layout,
        constraints: result.constraints,
        signature,
        cacheSignature,
      };
    } catch (error) {
      mapDebug('semantic-layout-failed', {
        error: error instanceof Error ? error.name : 'unknown',
      });
      return undefined;
    }
  }

  apply(
    command: GenerateWorldMapCommand,
    preparation: SemanticMapPreparation | undefined,
  ): GenerateWorldMapCommand {
    if (!preparation) return command;
    return {
      ...command,
      layout: preparation.layout,
      terrainConstraints: preparation.constraints,
    };
  }

  private async signature(): Promise<string> {
    if (!this.enabled) return 'seed';
    if (!this.store) return 'semantic:no-store';
    try {
      const layout = await this.store.read();
      return layout ? 'semantic:' + layout.graphDigest : 'semantic:new';
    } catch {
      return 'semantic:unavailable';
    }
  }
}
