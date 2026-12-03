export interface Point {
  x: number;
  z: number;
}
export interface Position extends Point {
  y: number;
}
export interface Note {
  id: string;
  title: string;
  book: string;
  chars: number;
}
export interface Citation {
  source: string;
  target: string;
  weight: number;
}
export interface WorldInput {
  notes: readonly Note[];
  bookNames: ReadonlyMap<string, string>;
  citations: readonly Citation[];
}
export type Climate = 'snow' | 'alpine' | 'dry' | 'boreal' | 'temperate';
export interface WorldRules {
  seaLevel: number;
  landThreshold: number;
  extent: number;
  gridSize: number;
}
export const defaultRules: Readonly<WorldRules> = {
  seaLevel: -0.3,
  landThreshold: 0.25,
  extent: 400,
  gridSize: 192,
};
export interface TerrainSurface {
  size: number;
  extent: number;
  cellSize: number;
  seaLevel: number;
  heights: Float32Array;
  climates: Climate[];
}
export interface World {
  terrain: TerrainSurface;
  cities: readonly City[];
  notes: readonly NotePlacement[];
  citations: readonly Citation[];
}
export interface City extends Point {
  book: string;
  name?: string;
  notes: Note[];
}
export interface NotePlacement extends Position {
  note: Note;
  onLand: boolean;
}
