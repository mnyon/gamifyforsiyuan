import type { NoteAtlas } from '../domain/NoteAtlas.js';
import type { GenerateWorldMapCommand } from './generation/ChartSpec.js';

export interface MapPreviewOptions {
  width?: number;
  height?: number;
  seed?: number;
}

/** FNV-1a, folded into a 32-bit integer seed so the same atlas is reproducible. */
export function atlasSeed(atlas: NoteAtlas): number {
  const source = atlas.pages.map((page) => page.id).join('|') + '#' + atlas.references.length;
  let hash = 0x811c9dc5;
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Project a note atlas into the smallest command that produces a readable map. */
export function toWorldMapCommand(
  atlas: NoteAtlas,
  options: MapPreviewOptions = {},
): GenerateWorldMapCommand {
  const notebookCount = new Set(atlas.pages.map((page) => page.notebookId)).size;
  const cityCount = Math.max(1, Math.min(6, Math.round(notebookCount * 1.5)));
  const townCount = Math.max(2, Math.min(24, Math.round(atlas.pages.length / 40)));

  return {
    seed: options.seed ?? atlasSeed(atlas),
    resolution: 0.16,
    width: options.width ?? 640,
    height: options.height ?? 400,
    erosionIterations: 2,
    cityCount,
    townCount,
    labels: true,
    areaLabels: false,
  };
}
