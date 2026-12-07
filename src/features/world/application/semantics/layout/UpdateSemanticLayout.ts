import type { SemanticTerrainConstraints } from '../../terrain/SemanticTerrainConstraints.js';
import { buildSemanticTerrainConstraints } from '../../terrain/BuildSemanticTerrainConstraints.js';
import type { SemanticWorldGraph } from '../graph/SemanticWorldGraph.js';
import type { SemanticLayout } from './SemanticLayout.js';
import type { SemanticLayoutPlanner, SemanticLayoutStore } from './SemanticLayoutRepository.js';

export interface SemanticWorldLayoutUpdate {
  layout: SemanticLayout;
  constraints: SemanticTerrainConstraints;
  persisted: boolean;
}

export interface UpdateSemanticLayoutOptions {
  /** Filters can compute an ephemeral layout without replacing the workspace one. */
  persist?: boolean;
}

/**
 * Loads the previous workspace anchors, computes a locally stable layout and
 * writes the result back. A layout write failure never prevents generation.
 */
export class UpdateSemanticLayoutUseCase {
  constructor(
    private readonly planner: SemanticLayoutPlanner,
    private readonly store?: SemanticLayoutStore,
  ) {}

  async execute(
    graph: SemanticWorldGraph,
    options: UpdateSemanticLayoutOptions = {},
  ): Promise<SemanticWorldLayoutUpdate> {
    const previous = await this.store?.read().catch(() => undefined);
    const layout = this.planner.compute(graph, previous);
    let persisted = false;
    if (this.store && options.persist !== false) {
      if (previous?.graphDigest === layout.graphDigest) {
        persisted = true;
      } else {
        try {
          await this.store.write(layout);
          persisted = true;
        } catch {
          persisted = false;
        }
      }
    }
    return {
      layout,
      constraints: buildSemanticTerrainConstraints(graph, layout),
      persisted,
    };
  }
}
