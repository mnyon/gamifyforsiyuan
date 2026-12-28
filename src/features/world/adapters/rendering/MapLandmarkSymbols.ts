import type { SiteKind } from '../../application/sites/MapSite.js';
import type { MapSymbolAsset } from './MapSymbols.js';

// Original ink drawings. Keep the outer silhouettes distinct at sidebar size.
const LANDMARK_PATHS: Record<Exclude<SiteKind, 'archive'>, string> = {
  port: 'M2 11H14L11 14H5ZM7 10V2L12 9H7M2 16Q4 14 6 16T10 16T14 16',
  water: 'M1 6Q3 3 5 6T9 6T13 6L15 5M1 10Q3 7 5 10T9 10T13 10L15 9',
  mountain: 'M1 14L6 3L10 11L12 7L15 14ZM4 8L6 9L8 7',
  forest: 'M2 12L4 8H3L6 2L9 8H8L10 12ZM6 12V15M10 7L12 4L15 11H11M13 11V14',
  library: 'M8 5Q4 2 1 4V12Q4 11 8 14Q12 11 15 12V4Q12 2 8 5ZM8 5V14',
  farm: 'M8 15V2M8 7Q3 7 3 3Q7 3 8 7M8 10Q13 10 13 6Q9 6 8 10M8 13Q4 13 4 9Q7 9 8 13',
  market: 'M1 7L3 3H13L15 7ZM2 7V14M14 7V14M2 11H14M5 3L4 7M11 3L12 7',
  tower: 'M4 14V7L2 4V2H5V4H7V2H9V4H11V2H14V4L12 7V14ZM7 14V10Q8 8 9 10V14',
  resource: 'M2 13L5 6L9 2L13 5L15 13ZM5 6L8 8L9 13M8 8L13 5',
  mark: 'M4 15L5 4L8 2L11 4L12 15ZM6 15L7 8L10 6',
};

export const ARCHIVE_LANDMARK_PATH =
  'M1 3H15V14H1ZM1 8H15M4 5H7M9 5H12M4 11H7M9 11H12M3 14V16M13 14V16';

export const MAP_LANDMARK_SYMBOLS: readonly MapSymbolAsset[] = Object.entries(LANDMARK_PATHS).map(
  ([kind, path]) => ({
    id: `landmark-${kind}`,
    viewBox: '0 0 16 17',
    body: `<path stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" d="${path}"/>`,
  }),
);
