import type { FontMetrics, MapLabelContext, MapLabel } from './MapLabel.js';

/** Outbound port for font metrics (bundled JSON adapter by default). */
export interface FontMetricsRepository {
  face(name?: string, size?: number): FontMetrics;
}

/** Outbound port for candidate generation + layout optimisation. */
export interface MapLabelPlacer {
  place(context: MapLabelContext): MapLabel[];
  cull(labels: readonly MapLabel[]): MapLabel[];
}
