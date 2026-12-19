/** Expression parts and their fixed offsets on the window regular's portrait canvas. */
export interface CafeRegularFacePart {
  readonly rows: readonly string[];
  readonly x: number;
  readonly y: number;
}

export const cafeRegularEyes: Readonly<Record<string, CafeRegularFacePart>> = {
  quiet: {
    x: 33,
    y: 27,
    rows: [
      '..#####........#####..',
      '.#wwwww#......#wwwww#.',
      '#wwwwwww#....#wwwwwww#',
      '#wweeeww#....#wweeeww#',
      '#wwEeeew#....#wwEeeew#',
      '#wweeeew#....#wweeeew#',
      '.#weee#.......#weee#..',
      '..####.........####...',
    ],
  },
  smiling: {
    x: 34,
    y: 29,
    rows: [
      '..###..........###..',
      '.#...#........#...#.',
      '#.....#......#.....#',
      '#.....#......#.....#',
      '.#...#........#...#.',
    ],
  },
  looking: {
    x: 33,
    y: 27,
    rows: [
      '..#####........#####..',
      '.#wwwww#......#wwwww#.',
      '#wwwwwww#....#wwwwwww#',
      '#wweEeww#....#wweEeww#',
      '#wwEeeew#....#wwEeeew#',
      '#wweeeew#....#wweeeew#',
      '.#weee#.......#weee#..',
      '..####.........####...',
    ],
  },
  'looking-room': {
    x: 33,
    y: 27,
    rows: [
      '..#####........#####..',
      '.#wwwww#......#wwwww#.',
      '#wwwwwww#....#wwwwwww#',
      '#wwweeew#....#wwweeew#',
      '#wwwEeew#....#wwwEeew#',
      '#wwweeew#....#wwweeew#',
      '.#wweee#......#wweee#.',
      '..####.........####...',
    ],
  },
};

export const cafeRegularBrows: Readonly<Record<string, CafeRegularFacePart>> = {
  quiet: {
    x: 34,
    y: 24,
    rows: ['.xxxxx........xxxxx.', 'xx...xx......xx...xx'],
  },
  smiling: {
    x: 35,
    y: 23,
    rows: ['xxxxx........xxxxx', 'xxxxx........xxxxx'],
  },
  looking: {
    x: 35,
    y: 23,
    rows: ['xxxxx........xxxxx', 'xxxxx........xxxxx'],
  },
  'looking-room': {
    x: 34,
    y: 24,
    rows: ['.xxxxx........xxxxx.', 'xx...xx......xx...xx'],
  },
};

/** Blink overlay shares the open-eyes slot offset, so the closed arcs are padded to its grid. */
export const cafeRegularBlink: CafeRegularFacePart = {
  x: 33,
  y: 27,
  rows: [
    '......................',
    '......................',
    ...cafeRegularEyes.smiling!.rows.map((row) => `.${row}.`),
    '......................',
  ],
};

export const cafeRegularMouths: Readonly<Record<string, CafeRegularFacePart>> = {
  quiet: { x: 42, y: 38, rows: ['v...v', '.vvv.'] },
  smiling: { x: 42, y: 38, rows: ['vvvvv', 'vwwwv', '.vvv.'] },
  looking: { x: 43, y: 38, rows: ['vvv', '.v.'] },
  'looking-room': { x: 42, y: 38, rows: ['v..v', '.vv.'] },
};
