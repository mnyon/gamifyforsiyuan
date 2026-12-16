import type { Extent2d } from '../../domain/Extent2d.js';
import type { WorldPoint, WorldRect } from '../../domain/SpatialPrimitives.js';
import { rectsOverlap } from '../../domain/SpatialPrimitives.js';
import type { WorldGraph } from '../../domain/WorldGraph.js';
import type { LandCover } from '../hydrology/Watershed.js';
import type { MapSite } from '../sites/MapSite.js';
import type { City, Town } from '../settlements/Settlement.js';

export type MapLabelKind = 'city' | 'town' | 'area';

export const MAP_AREA_LABEL_TRACKING = 2;
export const MAP_LABEL_LINE_HEIGHT = 1.18;

export interface MapLabel {
  text: string;
  lines?: readonly string[];
  fontface: string;
  fontsize: number;
  /** Normalised map position (0..1). */
  position: WorldPoint;
  /** Normalised settlement marker location, when applicable. */
  anchor?: WorldPoint;
  /** Note displayed by this settlement label. */
  pageId?: string;
  /** Normalised text box. */
  extents: WorldRect;
  score: number;
  kind: MapLabelKind;
}

export interface TextMetricsBox {
  width: number;
  height: number;
  ascent: number;
  descent: number;
}

/** Structural view of a font face; the adapter owns the metrics file. */
export interface FontMetrics {
  readonly name: string;
  readonly size: number;
  layout(text: string): TextMetricsBox;
}

export interface MapLabelContext {
  graph: WorldGraph;
  extents: Extent2d;
  imgWidth: number;
  imgHeight: number;
  random: import('../shared/GenerationPorts.js').RandomSource;
  cities: readonly City[];
  towns: readonly Town[];
  sites?: readonly MapSite[];
  /** Already occupied rectangles in normalised map coordinates. */
  reservedLabels?: readonly WorldRect[];
  owner: Int32Array;
  land: LandCover;
  contourPoints: readonly WorldPoint[];
  riverPoints: readonly WorldPoint[];
  borderPoints: readonly WorldPoint[];
}

/**
 * Greedy de-overlap policy: keep the most important label of each colliding
 * group. City and territory names outrank town names; within a class the
 * annealing score decides. Kept in the application layer because it is a
 * presentation-independent rule, reused by the draw-data projector.
 */
export function mapLabelPriority(kind: MapLabelKind): number {
  return kind === 'city' ? 0 : kind === 'area' ? 1 : 2;
}

export function cullOverlappingLabels(labels: readonly MapLabel[]): MapLabel[] {
  const sorted = [...labels].sort(
    (a, b) => mapLabelPriority(a.kind) - mapLabelPriority(b.kind) || b.score - a.score,
  );
  const kept: MapLabel[] = [];
  for (const label of sorted) {
    if (kept.some((other) => rectsOverlap(label.extents, other.extents))) {
      continue;
    }
    kept.push(label);
  }
  return kept;
}
