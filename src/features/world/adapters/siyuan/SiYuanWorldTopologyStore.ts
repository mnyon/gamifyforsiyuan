import { JsonFileStore, type FileFetcher } from '../../../../adapters/siyuan/JsonFileStore.js';
import {
  parseSemanticTopology,
  type SemanticTopologyConfig,
  type SemanticTopologyStore,
} from '../../application/semantics/graph/SemanticTopology.js';

/** Workspace-local manual continent grouping. */
export class SiYuanWorldTopologyStore implements SemanticTopologyStore {
  private readonly file: JsonFileStore;

  constructor(name: string, fetcher?: FileFetcher) {
    this.file = new JsonFileStore(name, 'world-topology.json', fetcher);
  }

  get path(): string {
    return this.file.path;
  }

  async read(): Promise<SemanticTopologyConfig | undefined> {
    const value = await this.file.read();
    return value === null ? undefined : parseSemanticTopology(value);
  }

  async write(config: SemanticTopologyConfig): Promise<void> {
    const parsed = parseSemanticTopology(config);
    if (!parsed) throw new Error('Invalid semantic topology');
    await this.file.write(parsed);
  }
}
