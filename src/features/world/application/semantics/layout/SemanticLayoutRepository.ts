import type { SemanticWorldGraph } from '../graph/SemanticWorldGraph.js';
import type { SemanticLayout } from './SemanticLayout.js';

/** Outbound port for deterministic semantic layout. */
export interface SemanticLayoutPlanner {
  compute(graph: SemanticWorldGraph, previous?: SemanticLayout): SemanticLayout;
}

export interface SemanticLayoutStore {
  read(): Promise<SemanticLayout | undefined>;
  write(layout: SemanticLayout): Promise<void>;
}
