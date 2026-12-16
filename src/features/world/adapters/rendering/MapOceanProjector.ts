import type { LandCover } from '../../application/hydrology/Watershed.js';
import type { MapOcean } from '../../application/rendering/MapDrawing.js';
import type { Extent2d } from '../../domain/Extent2d.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import { extractCoastlines } from '../features/PolylineLandmarkExtractor.js';

/** The ocean is water reachable from the outside of the terrain mesh. */
export function projectOcean(
  graph: WorldGraph,
  land: LandCover,
  extents: Extent2d,
): MapOcean | undefined {
  const ocean = new Uint8Array(graph.faces.length);
  const queue: number[] = [];
  for (const face of graph.faces) {
    if (land[face.id] || !face.neighbors.includes(-1)) continue;
    ocean[face.id] = 1;
    queue.push(face.id);
  }
  if (!queue.length) return undefined;

  for (let head = 0; head < queue.length; head++) {
    for (const neighbor of graph.faces[queue[head]].neighbors) {
      if (neighbor < 0 || land[neighbor] || ocean[neighbor]) continue;
      ocean[neighbor] = 1;
      queue.push(neighbor);
    }
  }

  return {
    outlines: extractCoastlines(graph, ocean, true).map((line) =>
      line.map((point) => extents.normalized(point)),
    ),
    shores: extractCoastlines(graph, ocean).map((line) =>
      line.map((point) => extents.normalized(point)),
    ),
  };
}
