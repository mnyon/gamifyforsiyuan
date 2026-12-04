/**
 * The default terrain is a recipe of independent height primitives. A
 * replacement adapter may ignore these and write `map.height` directly
 * (noise, imported DEM, hand-authored terrain, ...).
 */
export interface ElevationRecipe {
  hillCount: readonly [min: number, max: number];
  coneChance: number;
  slopeChance: number;
  relaxIterations: number;
}
