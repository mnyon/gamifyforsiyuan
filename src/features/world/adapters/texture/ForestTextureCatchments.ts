import type { TerrainTextureInput } from '../../application/texture/TerrainTextureRepository.js';
import { distanceSq } from '../../domain/SpatialPrimitives.js';

/**
 * Extend a strongly tagged but undersized stand near its settlement.
 * This ownership array is used only to place field and forest illustrations.
 */
export function forestTextureCatchments(
  input: TerrainTextureInput,
  strengths: readonly number[],
): { owner: Int32Array; influence: Float32Array } {
  const { graph, land, regionOwner } = input;
  const scale = Math.min(input.extents.width, input.extents.height);
  const radius = scale * 0.115;
  const islandRadius = scale * 0.26;
  const owner = new Int32Array(regionOwner);
  const influence = new Float32Array(owner.length);
  const anchors = new Map<string, number>();
  for (const { regionId, faceId } of input.settlements) {
    if (!regionId || anchors.has(regionId) || !land[faceId]) continue;
    anchors.set(regionId, faceId);
  }

  const sparseForests = input.regionIds.flatMap((id, region) => {
    const anchor = anchors.get(id);
    return anchor !== undefined && strengths[region] >= 0.5 ? [{ region, anchor }] : [];
  });
  if (!sparseForests.length) return { owner, influence };

  const unclaimed = graph.faces.filter(
    (face) => land[face.id] && regionOwner[face.id] < 0 && input.extents.contains(face.centroid),
  );
  for (const { region, anchor } of sparseForests) {
    const center = graph.faces[anchor].centroid;
    const visited = new Set([anchor]);
    const queue = [anchor];
    let owned = 0;
    for (let head = 0; head < queue.length; head++) {
      const faceId = queue[head];
      if (regionOwner[faceId] === region) owned++;
      for (const neighbor of graph.faces[faceId].neighbors) {
        if (neighbor < 0 || !land[neighbor] || visited.has(neighbor)) continue;
        visited.add(neighbor);
        if (distanceSq(center, graph.faces[neighbor].centroid) < radius * radius) {
          queue.push(neighbor);
        }
      }
    }
    if (owned >= 32) continue;

    for (const faceId of queue) {
      const originalOwner = regionOwner[faceId];
      if (originalOwner !== region && strengths[originalOwner] > 0) continue;
      const distance = Math.sqrt(distanceSq(center, graph.faces[faceId].centroid));
      const weight = strengths[region] * (1 - distance / radius);
      if (weight <= influence[faceId]) continue;
      owner[faceId] = region;
      influence[faceId] = weight;
    }

    // A harbor settlement can occupy a narrow spit. Allow its woodland on
    // nearby unclaimed land as well, where another region has no visual claim.
    for (const face of unclaimed) {
      const distance = Math.sqrt(distanceSq(center, face.centroid));
      if (distance >= islandRadius) continue;
      const weight = strengths[region] * (1 - distance / islandRadius);
      if (weight <= influence[face.id]) continue;
      owner[face.id] = region;
      influence[face.id] = weight;
    }
  }
  return { owner, influence };
}
