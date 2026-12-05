export interface MapTheme {
  id: string;
  background: string;
  ink: string;
  inkRgb: string;
  fontFamily: string;
  paperTexture: boolean;
  vignette: boolean;
  grainSeed: number;
  chrome: {
    title: boolean;
    compass: boolean;
    scale: boolean;
    legend: boolean;
  };
}

/** Locked visual direction: parchment paper and ink, no colour themes. */
export const PARCHMENT_INK: MapTheme = {
  id: 'parchment-ink',
  background: '#f4ecd8',
  ink: '#2b241c',
  inkRgb: '43,36,28',
  fontFamily: 'Times New Roman, serif',
  paperTexture: true,
  vignette: true,
  grainSeed: 9,
  chrome: {
    title: true,
    compass: true,
    scale: true,
    legend: true,
  },
};
