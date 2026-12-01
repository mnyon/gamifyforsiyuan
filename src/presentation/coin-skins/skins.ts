import { pixelDiamond, pixelPalettes } from './pixelDiamond.js';

type Variables = Record<string, string>;
export type CoinSkinOptions = Record<string, string>;
export interface CoinSkinPreference {
  id: string;
  options: CoinSkinOptions;
}

interface Choice {
  id: string;
  label: string;
  swatch?: string;
}
interface SkinOption {
  id: string;
  label: string;
  defaultValue: string;
  choices: readonly Choice[];
}
interface Appearance {
  flash: string;
  accent: string;
  sparkles?: readonly string[];
  variables?: Variables;
  createFace(doc: Document, index: number): HTMLElement;
  faceAccents?: readonly string[];
}
interface CoinSkin {
  id: string;
  label: string;
  controls?: readonly SkinOption[];
  appearance(options: CoinSkinOptions): Appearance;
}

const sizes = ['小', '标准', '大'];
const size = (values: number[]): SkinOption => ({
  id: 'size',
  label: '尺寸',
  defaultValue: String(values[1]),
  choices: values.map((value, index) => ({ id: String(value), label: sizes[index] })),
});
const mixedPalette = {
  id: 'mixed',
  label: '混色',
  swatch: `linear-gradient(90deg, ${pixelPalettes.map(({ swatch }) => swatch).join(', ')})`,
};

function glyph(doc: Document): HTMLElement {
  const face = doc.createElement('span');
  face.textContent = '✧';
  return face;
}

function crystal(flash: string, accent: string) {
  return {
    flash,
    accent,
    variables: {
      '--coin-ink': flash,
      '--coin-shadow': '#17405c',
      '--coin-glow': accent + '99',
      '--coin-toast-background': 'linear-gradient(110deg,#1b2b36f5,#141c22fa)',
    },
  };
}

export const coinSkins: readonly [CoinSkin, ...CoinSkin[]] = [
  {
    id: 'gold',
    label: '金币',
    appearance: () => ({
      flash: '#fff2bb',
      accent: '#ffd166',
      sparkles: ['#ffe7a0', '#ffd166', '#fff9d4'],
      createFace: glyph,
    }),
  },
  {
    id: 'gem',
    label: '晶面钻石',
    appearance: () => ({ ...crystal('#eafcff', '#8fe3ff'), createFace: glyph }),
  },
  {
    id: 'pixel',
    label: '像素钻石',
    controls: [
      size([1, 2, 3]),
      {
        id: 'palette',
        label: '颜色',
        defaultValue: 'blue',
        choices: [...pixelPalettes, mixedPalette],
      },
    ],
    appearance: ({ size, palette }) => {
      const colors = pixelPalettes.find(({ id }) => id === palette) ?? pixelPalettes[0];
      const scale = Number(size) * 0.8;
      const variants = palette === mixedPalette.id ? pixelPalettes : [colors];
      const theme = crystal(colors.ink, colors.swatch);
      return {
        ...theme,
        variables: {
          ...theme.variables,
          '--coin-width': `${Math.round(15 * scale)}px`,
          '--coin-height': `${Math.round(13 * scale)}px`,
        },
        faceAccents: variants.map(({ swatch }) => swatch),
        sparkles: variants.length > 1 ? variants.map(({ swatch }) => swatch) : undefined,
        createFace: (doc, index) => pixelDiamond(doc, variants[index % variants.length]),
      };
    },
  },
  {
    id: 'ice',
    label: '冰晶',
    controls: [size([20, 24, 28])],
    appearance: ({ size }) => {
      const theme = crystal('#eafcff', '#8fe3ff');
      return {
        ...theme,
        variables: {
          ...theme.variables,
          '--coin-width': `${Number(size) - 4}px`,
          '--coin-height': `${Number(size) - 4}px`,
        },
        createFace(doc) {
          const face = doc.createElement('span');
          for (let side = 0; side < 6; side++) face.append(doc.createElement('i'));
          return face;
        },
      };
    },
  },
];

function skinFor(id: unknown): CoinSkin {
  return coinSkins.find((skin) => skin.id === id) ?? coinSkins[0];
}

export function normalizeCoinSkin(value?: unknown): CoinSkinPreference {
  const { id, options } = (value ?? {}) as Partial<CoinSkinPreference>;
  const skin = skinFor(id);
  const valid: CoinSkinOptions = {};
  for (const control of skin.controls ?? []) {
    const selected = options?.[control.id];
    valid[control.id] =
      control.choices.find((choice) => choice.id === selected)?.id ?? control.defaultValue;
  }
  return { id: skin.id, options: valid };
}

export function resolveCoinSkin(value?: CoinSkinPreference) {
  const { id, options } = normalizeCoinSkin(value);
  const appearance = skinFor(id).appearance(options);
  const variables = { ...appearance.variables, '--coin-accent': appearance.accent };
  return {
    ...appearance,
    variantCount: appearance.faceAccents?.length ?? 1,
    sparkles: appearance.sparkles ?? [appearance.flash, appearance.accent, appearance.flash],
    decorate(element: HTMLElement, index?: number) {
      element.dataset.coinSkin = id;
      for (const key of decorated.get(element) ?? []) element.style.removeProperty(key);
      const accents = appearance.faceAccents;
      const accent = index === undefined || !accents ? undefined : accents[index % accents.length];
      const overrides = accent ? { ...variables, '--coin-glow': accent + '99' } : variables;
      for (const [key, color] of Object.entries(overrides)) element.style.setProperty(key, color);
      decorated.set(element, Object.keys(overrides));
    },
  };
}

const decorated = new WeakMap<HTMLElement, string[]>();

export type ResolvedCoinSkin = ReturnType<typeof resolveCoinSkin>;
