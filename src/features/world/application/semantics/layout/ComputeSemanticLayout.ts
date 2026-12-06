import type { SemanticWorldGraph } from '../graph/SemanticWorldGraph.js';
import type { SemanticLayout } from './SemanticLayout.js';
import type { SemanticLayoutPlanner } from './SemanticLayoutRepository.js';

export class ComputeSemanticLayoutUseCase {
  constructor(private readonly planner: SemanticLayoutPlanner) {}

  execute(graph: SemanticWorldGraph, previous?: SemanticLayout): SemanticLayout {
    return this.planner.compute(graph, previous);
  }
}
