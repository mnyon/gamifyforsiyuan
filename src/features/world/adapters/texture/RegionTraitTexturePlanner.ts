import type { SemanticRegion } from '../../application/semantics/WorldSemantics.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import { terrainThemeFor } from '../../application/semantics/SemanticRules.js';
import type {
  TerrainTexture,
  TerrainTextureMark,
} from '../../application/texture/TerrainTexture.js';
import type {
  TerrainTextureInput,
  TerrainTexturePlanner,
} from '../../application/texture/TerrainTextureRepository.js';

import { placeFarmTextures, placeShoreTextures } from './RegionalFieldAndShoreTextures.js';
import { forestTextureCatchments } from './ForestTextureCatchments.js';

const MAX_TEXTURES = 480;
const MAX_TREES = 300;

function noise(value: number): number {
  let x = value | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
}

function regionSeed(id: string): number {
  let seed = 0;
  for (let index = 0; index < id.length; index++) {
    seed = Math.imul(seed, 31) + id.charCodeAt(index);
  }
  return seed;
}

function textureStrength(
  region: SemanticRegion | undefined,
  kind: 'forest' | 'farm' | 'water',
): number {
  if (!region || region.pageCount <= 0) return 0;
  if (region.texture?.kind === kind) return region.texture.strength;
  return Math.min(1, region.traits[kind] / region.pageCount);
}

/** Interpolate between nearby sites of varying density so trees form stands with ragged edges. */
function forestCover(point: WorldPoint, patchSize: number, seed: number): number {
  const x = point.x / patchSize;
  const y = point.y / patchSize;
  const column = Math.floor(x);
  const row = Math.floor(y);
  const blend = (t: number) => t * t * (3 - 2 * t);
  const u = blend(x - column);
  const v = blend(y - row);
  const sample = (i: number, j: number) =>
    noise(seed ^ Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) / 0xffffffff;
  const near = sample(column, row) * (1 - u) + sample(column + 1, row) * u;
  const far = sample(column, row + 1) * (1 - u) + sample(column + 1, row + 1) * u;
  return near * (1 - v) + far * v;
}

/**
 * Project regional tag evidence into budgeted landscape textures.
 * Forests, fields and shore marks can coexist with the dominant relief.
 */
export class RegionTraitTexturePlanner implements TerrainTexturePlanner {
  place(input: TerrainTextureInput): TerrainTexture[] {
    const regionById = new Map(input.regions.map((region) => [region.id, region]));
    const regions = input.regionIds.map((id) => regionById.get(id));
    const mountainThemes = regions.map((region) =>
      region && region.pageCount > 0
        ? (region.texture ?? terrainThemeFor(region.traits, region.pageCount))
        : undefined,
    );
    const forests = regions.map((region) => ({
      strength: textureStrength(region, 'forest'),
      seed: regionSeed(region?.id ?? ''),
    }));
    const woodland = forestTextureCatchments(
      input,
      forests.map(({ strength }) => strength),
    );
    const farms = placeFarmTextures(
      { ...input, regionOwner: woodland.owner },
      regions.map((region) => ({
        strength: textureStrength(region, 'farm'),
        seed: regionSeed(region?.id ?? ''),
      })),
    );
    const shores = placeShoreTextures(
      input,
      regions.map((region) => textureStrength(region, 'water')),
    );
    const patchSize = Math.min(input.extents.width, input.extents.height) * 0.19;
    const trees: { mark: TerrainTextureMark; rank: number }[] = [];
    const mountains: TerrainTextureMark[] = [];

    for (const face of input.graph.faces) {
      if (!input.land[face.id]) continue;
      const forest = forests[woodland.owner[face.id]];
      if (forest && forest.strength > 0) {
        const cover = forestCover(face.centroid, patchSize, forest.seed);
        const density = Math.min(
          0.8,
          Math.max(
            (cover - 0.53 + forest.strength * 0.18) * 3.4,
            woodland.influence[face.id] * 0.8,
          ),
        );
        const roll = noise(Math.imul(face.id, 257) ^ forest.seed) / 0xffffffff;
        if (roll < density) {
          trees.push({
            mark: { kind: 'forest', position: face.centroid, strength: forest.strength },
            rank: roll / density,
          });
        }
      }
      const region = input.regionOwner[face.id];
      const theme = mountainThemes[region];
      if (theme?.kind !== 'mountain' || mountains.length >= MAX_TEXTURES) continue;
      const roll = noise(face.id * 31 + region * 131 + theme.kind.length * 17) / 0xffffffff;
      if (roll >= Math.min(0.09, 0.012 + theme.strength * 0.12)) continue;
      mountains.push({
        kind: theme.kind,
        position: face.centroid,
        strength: theme.strength,
      });
    }
    trees.sort((a, b) => a.rank - b.rank);
    const forestMarks = trees.slice(0, MAX_TREES).map(({ mark }) => mark);
    const reliefBudget = MAX_TEXTURES - forestMarks.length - farms.length - shores.length;
    return [...mountains.slice(0, reliefBudget), ...shores, ...farms, ...forestMarks].map(
      (mark, id) => ({ ...mark, id, position: { ...mark.position } }),
    );
  }
}
