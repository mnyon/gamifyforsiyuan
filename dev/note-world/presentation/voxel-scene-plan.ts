import { stableHash } from '../domain/stable-hash.js';
import { climateAt, elevationAt } from '../domain/terrain.js';
import type { Climate, Note, Point, Position, TerrainSurface, World } from '../domain/world.js';
import { rasterizeCitationTracks } from './voxel-routes.js';

export interface VoxelTerrain extends TerrainSurface {
  tracks: Uint8Array;
}

export type FeatureKind =
  | 'library'
  | 'house'
  | 'barn'
  | 'cottage'
  | 'path'
  | 'lighthouse'
  | 'windmill'
  | 'tree'
  | 'pine'
  | 'farm'
  | 'fence'
  | 'pond'
  | 'rock'
  | 'shrub'
  | 'flower'
  | 'bridge';
export interface Feature extends Position {
  kind: FeatureKind;
  size?: number;
  scale?: number;
  angle?: number;
  climate?: Climate;
  pathType?: 'stone' | 'dirt';
  note?: Note;
}
const placement = (kind: FeatureKind, size?: number): Feature => ({ kind, size, x: 0, y: 0, z: 0 });
function place(feature: Feature, x: number, y: number, z: number) {
  Object.assign(feature, { x, y, z });
}

export function createVoxelScenePlan(world: World, landmarkBooks = 16) {
  const { cellSize } = world.terrain;
  const surface = {
    ...world.terrain,
    heights: Float32Array.from(world.terrain.heights, (y) =>
      y > 0 ? Math.max(1, Math.round(y / cellSize)) * cellSize : 0,
    ),
  };
  const terrain: VoxelTerrain = {
    ...surface,
    tracks: rasterizeCitationTracks(world.citations, world.notes, surface),
  };
  const groundAt = (x: number, z: number) => elevationAt(terrain, x, z);
  const features: Feature[] = [];
  const labels: (Position & { name: string })[] = [];
  const markers = world.notes.map((marker) => {
    const height = Math.min(1.6, 0.25 + Math.log10(marker.note.chars + 10) * 0.14);
    return { ...marker, height, y: groundAt(marker.x, marker.z) + height / 2 };
  });
  const byPage = new Map(markers.map((marker) => [marker.note.id, marker]));
  const occupied: Point[] = [];
  for (const city of world.cities.slice(0, landmarkBooks)) {
    const pages = city.notes;
    const ranked = [...pages].sort((a, b) => b.chars - a.chars);
    let placed = 0;
    for (const page of ranked) {
      const { x: px, z: pz } = byPage.get(page.id)!;
      const ground = groundAt(px, pz);
      if (ground <= 0 || occupied.some((p) => Math.hypot(px - p.x, pz - p.z) < 8)) continue;
      const climate = climateAt(px, pz, ground);
      const asset =
        placed === 0
          ? placement('library', 0.9)
          : climate === 'dry'
            ? placement('barn')
            : climate === 'alpine' || climate === 'snow'
              ? placement('cottage')
              : placement('house', 0.68);
      asset.scale = 3.8;
      place(asset, px, ground + 3.1, pz);
      asset.note = page;
      features.push(asset);
      const path = {
        ...placement('path', 2.6),
        pathType: placed % 3 === 0 ? ('stone' as const) : ('dirt' as const),
      };
      place(path, px, ground + 0.18, pz + 1.7);
      path.angle = Math.PI / 2;
      features.push(path);
      occupied.push({ x: px, z: pz });
      if (placed === 0) {
        labels.push({
          x: px,
          y: ground + 7,
          z: pz,
          name: city.name ?? '未分类',
        });
        const landmark =
          stableHash(page.book) > 0.78
            ? placement('lighthouse', 3.2)
            : stableHash(page.book) > 0.58
              ? placement('windmill')
              : null;
        if (landmark) {
          place(landmark, px + 4, ground + 0.2, pz - 2);
          features.push(landmark);
        }
        const cityTree = placement('tree');
        place(cityTree, px - 3.2, ground + 0.2, pz - 1.2);
        cityTree.scale = 2.4;
        features.push(cityTree);
        const cityPath = { ...placement('path', 2.8), pathType: 'stone' as const };
        place(cityPath, px, ground + 0.2, pz + 2.2);
        cityPath.angle = Math.PI / 2;
        cityPath.scale = 2.4;
        features.push(cityPath);
      }
      if (placed === 1 && climate === 'dry') {
        const farm = placement('farm', 2.2);
        place(farm, px + 3, ground + 0.4, pz);
        features.push(farm);
        const fence = placement('fence', 2.4);
        place(fence, px + 3, ground + 0.42, pz + 1.5);
        fence.angle = Math.PI / 2;
        features.push(fence);
      } else if (placed === 1 && climate === 'temperate') {
        const pond = placement('pond', 2.4);
        place(pond, px - 3, ground + 0.2, pz + 2);
        features.push(pond);
      }
      if (++placed >= Math.min(9, 2 + Math.floor(Math.log10(pages.length) * 1.7))) break;
    }
    const cityGround = groundAt(city.x, city.z);
    if (cityGround > 0) {
      const cityTree = placement('tree');
      place(cityTree, city.x - 5, cityGround, city.z - 3);
      cityTree.scale = 3.2;
      features.push(cityTree);
      const cityPath = { ...placement('path', 4.5), pathType: 'stone' as const };
      place(cityPath, city.x, cityGround + 0.2, city.z + 2.8);
      cityPath.angle = Math.PI / 2;
      cityPath.scale = 2.2;
      features.push(cityPath);
      const cityClimate = climateAt(city.x, city.z, cityGround);
      const feature =
        cityClimate === 'dry'
          ? placement('farm', 3.5)
          : cityClimate === 'alpine' || cityClimate === 'snow'
            ? placement('rock')
            : placement('pond', 3.2);
      place(feature, city.x + 5, cityGround + 0.25, city.z + 1);
      feature.scale = 1.8;
      features.push(feature);
    }
  }
  for (let z = -170; z <= 170; z += 9) {
    for (let x = -170; x <= 170; x += 9) {
      const tx = x + Math.sin(z * 7 + x) * 3;
      const tz = z + Math.cos(x * 7 + z) * 3;
      const y = groundAt(tx, tz);
      const worldX = tx;
      const worldZ = tz;
      if (y < 5 || y > 42 || Math.sin(tx * 0.09) * Math.cos(tz * 0.06) < 0.28) continue;
      if (occupied.some((p) => Math.hypot(p.x - worldX, p.z - worldZ) < 6)) continue;
      const climate = climateAt(tx, tz, y);
      const tree =
        climate === 'alpine' || climate === 'snow' ? placement('pine') : placement('tree');
      place(tree, worldX, y, worldZ);
      tree.scale = 1.5 + 0.55 * Math.cos(tx + tz);
      features.push(tree);
      if (climate === 'dry') {
        const shrub = placement('shrub');
        place(shrub, worldX + 1.4, y, worldZ - 0.8);
        features.push(shrub);
      } else if (climate === 'alpine' || climate === 'snow') {
        const rock = { ...placement('rock'), climate };
        place(rock, worldX - 1.2, y, worldZ + 1.1);
        features.push(rock);
      } else if (climate === 'temperate' && Math.sin(tx * 0.13 + tz) > 0.82) {
        const flower = placement('flower');
        place(flower, worldX + 0.8, y, worldZ + 0.6);
        features.push(flower);
      }
    }
  }
  return { terrain, features, labels, markers };
}
