import Delaunator from './DelaunatorBundle.js';
import type { Extent2d } from './Extent2d.js';
import type { WorldPoint } from './SpatialPrimitives.js';
import { circumcenter, polygonArea, polygonCentroid } from './SpatialPrimitives.js';

export interface WorldVertex {
  id: number;
  position: WorldPoint;
  faces: number[];
}

export interface WorldEdge {
  id: number;
  v1: number;
  v2: number;
  /** Face on one side; always >= 0. */
  f1: number;
  /** Face on the other side, or -1 when the edge borders a skipped cell. */
  f2: number;
}

export interface WorldFace {
  id: number;
  siteIndex: number;
  site: WorldPoint;
  /** Vertex ids in counter-clockwise order. */
  vertices: number[];
  /** Face ids; -1 marks an open boundary (outside the generated map). */
  neighbors: number[];
  /** Edge ids; parallel to `neighbors`. */
  edges: number[];
  centroid: WorldPoint;
  area: number;
}

export interface WorldGraph {
  vertices: WorldVertex[];
  faces: WorldFace[];
  edges: WorldEdge[];
  /** All Poisson sites, including ones outside the requested extents. */
  sites: WorldPoint[];
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

/**
 * Build the Voronoi dual of a Delaunay triangulation as a lightweight
 * planar graph.
 *
 * Delaunay triangles become Voronoi vertices (their circumcentres).
 * A site's incident triangles, sorted by angle, become its Voronoi cell.
 * Hull sites have unbounded cells and are skipped. The sampling extents
 * are padded by the caller, so every cell that overlaps the visible map
 * is normally bounded.
 */
export function buildVoronoiGraph(sites: readonly WorldPoint[], extents: Extent2d): WorldGraph {
  if (sites.length < 3) {
    return { vertices: [], faces: [], edges: [], sites: [...sites] };
  }

  const coords = new Float64Array(sites.length * 2);
  for (let i = 0; i < sites.length; i++) {
    coords[i * 2] = sites[i].x;
    coords[i * 2 + 1] = sites[i].y;
  }

  const delaunay = new Delaunator(coords) as unknown as {
    triangles: Uint32Array;
    hull: Uint32Array;
  };
  const triangles = delaunay.triangles;
  const triangleCount = Math.floor(triangles.length / 3);
  const hull = new Set<number>(Array.from(delaunay.hull));

  // One Voronoi vertex per Delaunay triangle.
  const vertices: WorldVertex[] = new Array(triangleCount);
  const margin = Math.min(extents.width, extents.height) * 0.1;
  for (let t = 0; t < triangleCount; t++) {
    const ia = triangles[t * 3];
    const ib = triangles[t * 3 + 1];
    const ic = triangles[t * 3 + 2];
    const a = sites[ia];
    const b = sites[ib];
    const c = sites[ic];
    let position = circumcenter(a, b, c);
    // Sliver triangles can have circumcentres arbitrarily far outside the
    // map, which makes coastlines shoot off-canvas. Fall back to the
    // centroid whenever the result is not plausibly local.
    if (
      !Number.isFinite(position.x) ||
      !Number.isFinite(position.y) ||
      position.x < extents.minx - margin ||
      position.x > extents.maxx + margin ||
      position.y < extents.miny - margin ||
      position.y > extents.maxy + margin
    ) {
      position = {
        x: (a.x + b.x + c.x) / 3,
        y: (a.y + b.y + c.y) / 3,
      };
    }
    vertices[t] = { id: t, position, faces: [] };
  }

  // Site -> incident triangle ids.
  const incident: number[][] = Array.from({ length: sites.length }, () => []);
  for (let t = 0; t < triangleCount; t++) {
    incident[triangles[t * 3]].push(t);
    incident[triangles[t * 3 + 1]].push(t);
    incident[triangles[t * 3 + 2]].push(t);
  }

  const faces: WorldFace[] = [];
  const faceBySite = new Map<number, number>();

  for (let siteIndex = 0; siteIndex < sites.length; siteIndex++) {
    const site = sites[siteIndex];
    if (hull.has(siteIndex)) continue;
    if (!extents.contains(site)) continue;

    const tris = incident[siteIndex];
    if (tris.length < 3) continue;

    const sorted = [...tris].sort((a, b) => {
      const pa = vertices[a].position;
      const pb = vertices[b].position;
      return Math.atan2(pa.y - site.y, pa.x - site.x) - Math.atan2(pb.y - site.y, pb.x - site.x);
    });

    // Collapse coincident circumcentres (cocircular input points).
    const cellVertices: number[] = [];
    for (const t of sorted) {
      const v = vertices[t];
      if (cellVertices.length === 0 || cellVertices[cellVertices.length - 1] !== v.id) {
        cellVertices.push(v.id);
      }
    }
    if (cellVertices.length > 2 && cellVertices[0] === cellVertices[cellVertices.length - 1]) {
      cellVertices.pop();
    }
    if (cellVertices.length < 3) continue;

    const polygon = cellVertices.map((id) => vertices[id].position);
    if (polygonArea(polygon) < 0) {
      cellVertices.reverse();
      polygon.reverse();
    }

    const id = faces.length;
    faces.push({
      id,
      siteIndex,
      site,
      vertices: cellVertices,
      neighbors: [],
      edges: [],
      centroid: polygonCentroid(polygon),
      area: Math.abs(polygonArea(polygon)),
    });
    faceBySite.set(siteIndex, id);
  }

  // Build shared edges and the face adjacency lists.
  const edges: WorldEdge[] = [];
  const edgeLookup = new Map<string, number>();

  for (const face of faces) {
    for (let i = 0; i < face.vertices.length; i++) {
      const a = face.vertices[i];
      const b = face.vertices[(i + 1) % face.vertices.length];
      const key = edgeKey(a, b);
      const existing = edgeLookup.get(key);

      if (existing === undefined) {
        const edge: WorldEdge = {
          id: edges.length,
          v1: a,
          v2: b,
          f1: face.id,
          f2: -1,
        };
        edgeLookup.set(key, edge.id);
        edges.push(edge);
        face.edges.push(edge.id);
        vertices[a].faces.push(face.id);
        vertices[b].faces.push(face.id);
        continue;
      }

      const edge = edges[existing];
      if (edge.f2 === -1) {
        edge.f2 = face.id;
        face.edges.push(edge.id);

        const other = faces[edge.f1];
        if (!other.neighbors.includes(face.id)) other.neighbors.push(face.id);
        if (!face.neighbors.includes(other.id)) face.neighbors.push(other.id);
      }
    }
  }

  // Ensure each face's edges align with its neighbor list. Rebuild both
  // deterministically from the edge table.
  for (const face of faces) {
    face.neighbors = [];
    face.edges = [];
  }
  for (const edge of edges) {
    if (edge.f1 >= 0) {
      const f = faces[edge.f1];
      f.edges.push(edge.id);
      f.neighbors.push(edge.f2);
    }
    if (edge.f2 >= 0) {
      const f = faces[edge.f2];
      f.edges.push(edge.id);
      f.neighbors.push(edge.f1);
    }
  }

  return { vertices, faces, edges, sites: [...sites] };
}
