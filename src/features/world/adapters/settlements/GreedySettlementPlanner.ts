import type { ElevationField } from '../../domain/ElevationField.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { City, SettlementPlan, Town } from '../../application/settlements/Settlement.js';
import type {
  SettlementPlacementInput,
  SettlementPlanner,
} from '../../application/settlements/SettlementRepository.js';
import { isCoast } from '../hydrology/DefaultWatershed.js';

const CITY_SEPARATION = 5;
const TOWN_SEPARATION = 3;

function boundaryDistance(graph: WorldGraph): Int32Array {
  const distance = new Int32Array(graph.faces.length).fill(-1);
  const queue: number[] = [];
  for (const face of graph.faces) {
    if (face.neighbors.some((n) => n < 0)) {
      distance[face.id] = 0;
      queue.push(face.id);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head];
    for (const neighbor of graph.faces[id].neighbors) {
      if (neighbor < 0 || distance[neighbor] >= 0) continue;
      distance[neighbor] = distance[id] + 1;
      queue.push(neighbor);
    }
  }
  return distance;
}

/**
 * Greedy settlement placement, matching the original's "best score wins,
 * then penalise the neighbourhood" behaviour.
 */
export function planSettlements(
  graph: WorldGraph,
  height: ElevationField,
  flux: ElevationField,
  land: Uint8Array,
  cityCount: number,
  townCount: number,
): SettlementPlan {
  void height;
  const count = graph.faces.length;
  const relaxedFlux = flux.clone().relax(2);
  const edgeDistance = boundaryDistance(graph);

  const base = new Float64Array(count);
  for (const face of graph.faces) {
    if (!land[face.id]) {
      base[face.id] = -1e9;
      continue;
    }
    let score = 100;
    if (isCoast(face.id, graph, land)) score -= 30;
    score += 45 * Math.sqrt(Math.max(0, relaxedFlux.values[face.id]));
    score += Math.min(6, edgeDistance[face.id]) * 4;
    base[face.id] = score;
  }

  const cityPenalty = new Float64Array(count);
  const townPenalty = new Float64Array(count);
  const cities: City[] = [];
  const towns: Town[] = [];
  const cityFaces: number[] = [];
  const townFaces: number[] = [];

  const pick = (penalty: Float64Array): number => {
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < count; i++) {
      if (base[i] < -1e8) continue;
      const score = base[i] - penalty[i];
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  };

  const penalise = (
    target: Float64Array,
    point: WorldPoint,
    radius: number,
    weight: number,
  ): void => {
    for (const face of graph.faces) {
      const d = Math.hypot(face.centroid.x - point.x, face.centroid.y - point.y);
      if (d < radius) target[face.id] += weight * (1 - d / radius);
    }
  };

  for (let i = 0; i < cityCount; i++) {
    const faceId = pick(cityPenalty);
    if (faceId < 0) break;
    const face = graph.faces[faceId];
    cityFaces.push(faceId);
    cities.push({
      id: cities.length,
      name: '',
      territoryName: '',
      faceId,
      position: { ...face.site },
      weight: 1,
    });
    penalise(cityPenalty, face.site, CITY_SEPARATION, 30);
    penalise(townPenalty, face.site, CITY_SEPARATION * 0.6, 20);
  }

  // Towns avoid cities strongly and each other weakly.
  const townBasePenalty = new Float64Array(count);
  for (const city of cities) {
    penalise(townBasePenalty, city.position, CITY_SEPARATION, 25);
  }

  for (let i = 0; i < townCount; i++) {
    let best = -1;
    let bestScore = -Infinity;
    for (let f = 0; f < count; f++) {
      if (base[f] < -1e8) continue;
      const score = base[f] - townBasePenalty[f] - townPenalty[f] * 0.4;
      if (score > bestScore) {
        bestScore = score;
        best = f;
      }
    }
    if (best < 0) break;
    const face = graph.faces[best];
    townFaces.push(best);
    towns.push({
      id: towns.length,
      name: '',
      faceId: best,
      position: { ...face.site },
      weight: 1,
    });
    penalise(townPenalty, face.site, TOWN_SEPARATION, 18);
    penalise(townBasePenalty, face.site, TOWN_SEPARATION, 10);
  }

  return { cities, towns, cityFaces, townFaces };
}

export class GreedySettlementPlanner implements SettlementPlanner {
  place(input: SettlementPlacementInput): SettlementPlan {
    const plan = planSettlements(
      input.graph,
      input.height,
      input.flux,
      input.land,
      input.cityCount,
      input.townCount,
    );
    void input.random;
    return plan;
  }
}
