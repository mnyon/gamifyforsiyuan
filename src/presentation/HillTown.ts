/**
 * A 180 × 106 pixel hillside shared by all daylight palettes.
 * Small silhouettes step down toward the central clearing; the striped
 * awning repeats the café sign. All drawing coordinates are local constants.
 */
function pine(x: number, y: number, size: number) {
  return `<g transform="translate(${x} ${y}) scale(${size})">
 <path fill="var(--pine)" d="M-1 0h2v-4h5v-2H4v-3H2v-1h2v-2H2v-3H1v-4h-2v4h-1v3h-2v2h2v1h-2v3h-2v2h5z"/>
 <path fill="var(--leaf)" d="M-1-16h1v5h-3v-1h2zm-1 8h2v2h-4v-1h2z"/></g>`;
}
function house(x: number, y: number, w: number, high: number) {
  return `<g transform="translate(${x} ${y})">
 <path fill="var(--wall)" d="M0 0h${w}v${high}H0z"/>
 <path fill="var(--roof)" d="M-1 0v-2h2v-2h2v-2h${w - 6}v2h2v2h2v3H-1z"/>
 <path fill="var(--glass)" d="M2 3h2v3H2zm${w - 6} 0h2v3h-2z"/></g>`;
}
const skyline = Array.from({ length: 18 }, (_, i) =>
  house(i * 11 - 5, 58 + ((i * 7) % 9), 9 + (i % 4), 15),
).join('');
const trees = Array.from({ length: 33 }, (_, i) =>
  pine(i * 6 - 5, 76 + ((i * 5) % 7), 0.6 + ((i * 3) % 7) * 0.09),
).join('');
const grass = Array.from(
  { length: 65 },
  (_, i) => `M${(i * 43) % 180} ${84 + ((i * 17) % 21)}h${(i % 4) + 1}v1h-${(i % 4) + 1}z`,
).join('');
const drops = Array.from(
  { length: 46 },
  (_, i) => `M${(i * 41) % 180} ${(i * 37) % 110}l-1 3`,
).join('');
export const HILL_TOWN = `
<svg aria-hidden="true" class="town" viewBox="0 0 180 106" preserveAspectRatio="none" shape-rendering="crispEdges">
 <g class="town-cloud" fill="var(--cloud)">
 <path d="M-5 25h7v-3h5v-2h9v2h6v3h9v2H-5zm28-12h9v-2h6V8h11v2h6v2h7v2H23zm91 14h6v-2h8v-4h15v3h6v2h5v2h-40zm42-17h5V7h10V5h9v7h-24z"/>
 </g>
 <g class="valley">
 <path fill="var(--far)" d="M0 34l9 6 10-6 8 7 14-13 12 12 7-3 11 9 18-10 13 8 13-9 9 4 14-13 13 12 8-5 21 11v45H0z"/>
 <path fill="var(--snow)" d="M31 37l10-9 11 11-8-4-1 3-4-5zm96 0 11-11 12 11-8-4-2 3-3-4z"/>
 <path fill="var(--ridge)" d="M0 38l23 13 11-4 10 5 23-6 31 9 16-4 16 2 15-10 9 4 26-12v50H0z"/>
 <g opacity=".76">${skyline}</g>
 <path fill="var(--leaf)" d="M0 60h10v-3h9v5h13v2h20v4h85v-5h9v-6h19v-4h15v36H0z"/>
 ${trees}
 <g transform="translate(137 43)">
 <path fill="var(--roof)" d="M3 10h22v18H3zM17-3h4V9h-4z"/>
 <path fill="var(--wall)" d="M4 9h20v18H4z"/>
 <path fill="var(--tile)" d="M0 10V8h3V5h3V2h3V0h10v2h2v3h3v3h3v3H0z"/>
 <path fill="var(--roof)" d="M10 5h7v6h-7zm-5 9h18v12H5z"/>
 <path fill="var(--glass)" d="M12 6h3v3h-3zM6 17h3v5H6zm4 0h3v5h-3zm6 0h5v9h-5z"/>
 <path fill="#d66951" d="M2 13h22v3H2z"/><path fill="#ffe7ad" d="M5 13h3v3H5zm6 0h3v3h-3zm6 0h3v3h-3z"/>
 <path fill="#fff5d5" opacity=".55" d="M18-5v-3h-3v-2h-3v-2h5v2h3v5z"/>
 </g>
 ${house(13, 48, 14, 21)}${house(26, 55, 15, 17)}
 <path fill="var(--roof)" d="M12 43h16l-5-7h-2v-7h-2v7h-2z"/>
 <path fill="var(--glass)" d="M17 47h6v6h-6z"/>
 ${pine(3, 73, 2)}${pine(174, 76, 2.3)}${pine(131, 79, 1.35)}
 <path fill="var(--pine)" d="M0 69h26v4h19v5h90v-3h13v-4h32v35H0z"/>
 </g>
 <path fill="var(--meadow)" d="M0 85h26v-3h19v-4h15v-2h59v2h19v3h16v3h26v22H0z"/>
 <path fill="var(--path)" d="M60 80h60v3h12v4h-11v2h-17v3H92v3h20v3h13v3h14v5H70v-5H59v-4h8v-4h11v-4H53v-3h-5v-3h12z"/>
 <path fill="var(--leaf)" opacity=".8" d="${grass}"/>
 <path fill="var(--glass)" d="M32 91h2v2h-2zm5-3h2v1h-2zm109 1h1v2h-1zm-4 7h2v2h-2zm-104 3h1v1h-1zm11-4h2v1h-2zm80-4h2v1h-2z"/>
 <path fill="var(--pine)" opacity=".52" d="M32 93h2v3h-2zm5-4h1v3h-1zm108 2h2v2h-2zm-3 7h2v3h-2zm-93-2h1v2h-1z"/>
 <g class="town-grove">${pine(11, 92, 2.75)}${pine(27, 85, 1.5)}${pine(167, 88, 2)}${pine(154, 90, 1)}</g>
 <g class="town-shore"><path fill="var(--ridge)" d="M0 74h32v4h15v7h-8v4H24v5H0zM180 72h-22v6h-18v6h12v6h28z"/><path fill="var(--snow)" d="M4 78h12v1H4zM20 82h14v1H20zM2 88h9v1H2zM159 81h12v1h-12z"/><path fill="var(--cloud)" d="M14 83V67L5 81h8v2z"/><path fill="var(--roof)" d="M4 83h18l-4 3H8z"/></g>
 <path fill="var(--roof)" d="M128 73V56h-2v-6h2v-2h1v2h2v6h-2v17z"/><path fill="var(--glass)" d="M127 51h3v4h-3z"/>
 <path class="town-snow" fill="#fffaf8" d="${Array.from({ length: 55 }, (_, i) => 'M' + ((i * 43) % 180) + ' ' + ((i * 17) % 110) + 'h1v1h-1z').join('')}"/>
 <path class="town-rain"  d="${drops}" fill="none" stroke="#ebefff" stroke-width=".5"/>
</svg>`;

export const SUN_ART = `<svg viewBox="0 0 32 32" shape-rendering="crispEdges">
<path fill="#ffda76" d="M15 0h2v5h-2zm0 27h2v5h-2zM0 15h5v2H0zm27 0h5v2h-5zM5 4h2v2h2v2H6V6H5zm20 0h2v2h-1v2h-3V6h2zM6 24h3v2H7v2H5v-2h1zm17 0h3v2h1v2h-2v-2h-2z"/>
<path fill="#f7a344" d="M12 6h8v2h4v4h2v8h-2v4h-4v2h-8v-2H8v-4H6v-8h2V8h4z"/>
<path fill="#ffe28a" d="M12 7h8v2h3v3h2v7h-3v3H10v-2H7v-8h2V9h3z"/>
<path fill="#fffbd0" d="M13 8h6v2h3v3h2v4H8v-4h2v-3h3zM11 19h7v1h-7z"/>
</svg>`;
