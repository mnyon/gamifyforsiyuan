import type { MapTheme } from '../../application/rendering/MapTheme.js';

const buildings = {
  town: ['M-.96 .54V-.06L-.57 -.46-.18 -.06V.54Z', 'M-.32 .54V-.15L.31 -.68 .94 -.15V.54Z'],
  city: [
    'M-.96 .62V-.06L-.65 -.39-.28 -.06V.62Z M.28 .62V-.12L.65 -.47 .96 -.12V.62Z',
    'M-.36 .62V-.41L0 -.82 .36 -.41V.62Z',
  ],
};

export function settlementSymbol(
  kind: keyof typeof buildings,
  x: number,
  y: number,
  radius: number,
  theme: MapTheme,
): string {
  const door = kind === 'city' ? 'M-0.14 0.62V0.23H0.14V0.62Z' : 'M0.18 0.54V0.17H0.44V0.54Z';
  const outline = buildings[kind].map((d) => `<path d="${d}"/>`).join('');
  return `<g class="map-settlement-symbol map-settlement-${kind}" transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${radius.toFixed(2)})" fill="${theme.background}" stroke="${theme.ink}" stroke-width="0.22" stroke-linejoin="round" pointer-events="none" aria-hidden="true">${outline}<path d="${door}" fill="${theme.ink}" stroke="none"/></g>`;
}
