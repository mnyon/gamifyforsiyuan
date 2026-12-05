import type { NoteAtlas } from '../domain/NoteAtlas.js';
import type { GenerateWorldMapCommand } from './generation/ChartSpec.js';
import { projectNoteAtlas } from './semantics/ProjectNoteAtlas.js';
import type { SemanticProfile } from './semantics/SemanticRules.js';
import { worldScale } from './semantics/WorldScale.js';

export interface MapPreviewOptions {
  width?: number;
  height?: number;
  seed?: number;
  profile?: SemanticProfile;
}

/** FNV-1a, folded into a 32-bit integer seed so the same atlas is reproducible. */
export function atlasSeed(atlas: NoteAtlas): number {
  const references = atlas.referenceCount ?? atlas.references.length;
  const source = atlas.pages.map((page) => page.id).join('|') + '#' + references;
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
  const scale = worldScale(atlas);

  return {
    seed: options.seed ?? atlasSeed(atlas),
    resolution: 0.16,
    width: options.width ?? 640,
    height: options.height ?? 400,
    erosionIterations: 2,
    cityCount: scale.cityCount,
    townCount: scale.townCount,
    labels: true,
    areaLabels: true,
    semantics: projectNoteAtlas(atlas, { ...scale, profile: options.profile }),
  };
}
