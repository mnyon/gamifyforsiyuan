import type { ElevationField } from '../../domain/ElevationField.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { LandCover } from '../hydrology/Watershed.js';
import type { RandomSource } from '../shared/GenerationPorts.js';
import type { SettlementNames, SettlementPlan } from './Settlement.js';

export interface SettlementPlacementInput {
  graph: WorldGraph;
  height: ElevationField;
  flux: ElevationField;
  land: LandCover;
  cityCount: number;
  townCount: number;
  random: RandomSource;
}

/** Outbound port for choosing settlement sites. */
export interface SettlementPlanner {
  place(input: SettlementPlacementInput): SettlementPlan;
}

/** Outbound port for settlement/territory names (GeoNames adapter). */
export interface SettlementNamer {
  makeLabels(cityCount: number, townCount: number, random: RandomSource): SettlementNames;
}
