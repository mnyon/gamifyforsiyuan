import type { SemanticRegion } from '../../application/semantics/WorldSemantics.js';
import { terrainThemeFor } from '../../application/semantics/SemanticRules.js';
import type {
  TerrainTexture,
  TerrainTextureKind,
} from '../../application/texture/TerrainTexture.js';
import type {
  TerrainTextureInput,
  TerrainTexturePlanner,
} from '../../application/texture/TerrainTextureRepository.js';

const MAX_TEXTURES = 480;

function noise(value: number): number {
  let x = value | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
}

interface RegionTheme {
  kind: TerrainTextureKind;
  strength: number;
  density: number;
}

function themeFor(region: SemanticRegion | undefined): RegionTheme | null {
  if (!region || region.pageCount <= 0) return null;
  const texture = region.texture ?? terrainThemeFor(region.traits, region.pageCount);
  if (!texture) return null;
  return {
    kind: texture.kind,
    strength: texture.strength,
    density: Math.min(0.09, 0.012 + texture.strength * 0.12),
  };
}

/**
 * Deterministic, budgeted terrain marks. Each semantic region contributes the
 * strongest natural tag category; water marks stay near coastlines.
 */
export class RegionTraitTexturePlanner implements TerrainTexturePlanner {
  place(input: TerrainTextureInput): TerrainTexture[] {
    const regionById = new Map(input.regions.map((region) => [region.id, region]));
    const themes = input.regionIds.map((id) => themeFor(regionById.get(id)));
    const textures: TerrainTexture[] = [];

    for (const face of input.graph.faces) {
      if (textures.length >= MAX_TEXTURES) break;
      if (!input.land[face.id]) continue;
      const region = input.regionOwner[face.id];
      if (region < 0 || region >= themes.length) continue;
      const theme = themes[region];
      if (!theme) continue;
      if (
        theme.kind === 'water' &&
        !face.neighbors.some((neighbor) => neighbor >= 0 && !input.land[neighbor])
      ) {
        continue;
      }
      const roll = noise(face.id * 31 + region * 131 + theme.kind.length * 17) / 0xffffffff;
      if (roll >= theme.density) continue;
      textures.push({
        id: textures.length,
        kind: theme.kind,
        position: { ...face.centroid },
        strength: theme.strength,
      });
    }
    return textures;
  }
}
