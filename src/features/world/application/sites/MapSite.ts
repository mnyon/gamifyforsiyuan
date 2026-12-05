import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

export type SiteKind =
  | 'port'
  | 'water'
  | 'mountain'
  | 'forest'
  | 'library'
  | 'farm'
  | 'market'
  | 'tower'
  | 'resource'
  | 'mark';

/** A small note-derived landmark drawn next to a settlement. */
export interface MapSite {
  id: number;
  pageId: string;
  tag: string;
  kind: SiteKind;
  position: WorldPoint;
}
