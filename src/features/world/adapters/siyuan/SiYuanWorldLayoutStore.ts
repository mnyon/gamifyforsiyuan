import { JsonFileStore, type FileFetcher } from '../../../../adapters/siyuan/JsonFileStore.js';
import {
  parseSemanticLayout,
  type SemanticLayout,
} from '../../application/semantics/layout/SemanticLayout.js';
import type { SemanticLayoutStore } from '../../application/semantics/layout/SemanticLayoutRepository.js';

/** Workspace-local anchor state for gradual semantic-first evolution. */
export class SiYuanWorldLayoutStore implements SemanticLayoutStore {
  private readonly file: JsonFileStore;

  constructor(name: string, fetcher?: FileFetcher) {
    this.file = new JsonFileStore(name, 'world-layout.json', fetcher);
  }

  get path(): string {
    return this.file.path;
  }

  async read(): Promise<SemanticLayout | undefined> {
    const value = await this.file.read();
    return value === null ? undefined : parseSemanticLayout(value);
  }

  async write(layout: SemanticLayout): Promise<void> {
    const parsed = parseSemanticLayout(layout);
    if (!parsed) throw new Error('Invalid semantic layout');
    await this.file.write(parsed);
  }
}
