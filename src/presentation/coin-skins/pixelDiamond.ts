// Pet Currency Gem, 15 × 13. Each character selects a facet color.
const grid = [
  '...KKKKKKKKK...',
  '..KbWWWWWWWbK..',
  '.KWWlWWWWWbclK.',
  'KWWccbblbbclllK',
  'KbbcbcWWccblddK',
  'KllblcWcccldbbK',
  '.KblbllllldbbK.',
  '..KblbllldbbK..',
  '...KbbllldbK...',
  '....KlbldbK....',
  '.....KbldK.....',
  '......KdK......',
  '.......K.......',
];
const facets = 'KblcWd';

interface Palette {
  id: string;
  label: string;
  swatch: string;
  ink: string;
  colors: readonly [string, string, string, string, string, string];
}

export const pixelPalettes: readonly [Palette, ...Palette[]] = [
  {
    id: 'blue',
    label: '蓝',
    swatch: '#a4cdf8',
    ink: '#eafcff',
    colors: ['#535669', '#7c94e1', '#89a6e8', '#a4cdf8', '#d4dbe1', '#7082da'],
  },
  {
    id: 'cyan',
    label: '青',
    swatch: '#8fe9dd',
    ink: '#e7fff9',
    colors: ['#305858', '#55aeaa', '#72c9bd', '#8fe9dd', '#d9f6ef', '#438c91'],
  },
  {
    id: 'violet',
    label: '紫',
    swatch: '#d6b1ff',
    ink: '#f5eaff',
    colors: ['#534267', '#936cc9', '#b18ce3', '#d6b1ff', '#efe1fc', '#7457af'],
  },
  {
    id: 'pink',
    label: '粉',
    swatch: '#f7a9b0',
    ink: '#ffe8ee',
    colors: ['#5c2635', '#c1415a', '#e0677a', '#f7a9b0', '#ffe3e4', '#8e2a44'],
  },
  {
    id: 'amber',
    label: '琥珀',
    swatch: '#ffe9a3',
    ink: '#fff7dc',
    colors: ['#6b4a1e', '#d9a234', '#efc35c', '#ffe9a3', '#fff7dc', '#a8741f'],
  },
];

const sprites = new Map<Palette, HTMLCanvasElement>();

export function pixelDiamond(doc: Document, palette: Palette): HTMLElement {
  const face = doc.createElement('span');
  let sprite = sprites.get(palette);
  if (!sprite) {
    const canvas = doc.createElement('canvas');
    canvas.width = 15;
    canvas.height = 13;
    const ctx = canvas.getContext('2d');
    if (!ctx) return face;
    grid.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const color = palette.colors[facets.indexOf(row[x])];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    });
    sprite = canvas;
    sprites.set(palette, sprite);
  }
  const canvas = doc.createElement('canvas');
  canvas.width = sprite.width;
  canvas.height = sprite.height;
  canvas.getContext('2d')?.drawImage(sprite, 0, 0);
  face.append(canvas);
  return face;
}
