/**
 * Side-view iron streetlamp used by the desktop cafe entry and reused inside
 * the mobile "去咖啡屋" button. Pure inline SVG; no bitmap assets.
 * The whole lamp is mirrored horizontally so the pole hugs the right-hand
 * dock while the lantern reaches into the screen; the hover label stays on
 * the screen side via CSS.
 * Lit parts (glow, cone, glass, filament) are classed so the desktop entry
 * can stay dark until hover/focus, while the small mobile button icon keeps
 * its steady glow.
 */
export function storyLampIcon(idPrefix = 'story-lamp', className = 'story-lamp-icon'): string {
  const glow = `${idPrefix}-glow`;
  const cone = `${idPrefix}-cone`;
  const glass = `${idPrefix}-glass`;
  return `<svg class="${className}" viewBox="0 0 76 108" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="${glow}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffe8b0" stop-opacity="0.9"/>
      <stop offset="45%" stop-color="#ffc978" stop-opacity="0.42"/>
      <stop offset="100%" stop-color="#ffb45e" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${cone}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffd88e" stop-opacity="0.36"/>
      <stop offset="100%" stop-color="#ffc36e" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="${glass}" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#d98245"/>
      <stop offset="35%" stop-color="#ffe3a3"/>
      <stop offset="62%" stop-color="#fff3c8"/>
      <stop offset="100%" stop-color="#e79a52"/>
    </linearGradient>
  </defs>
  <g transform="translate(76 0) scale(-1 1)">
  <ellipse class="story-lamp__glow" cx="59" cy="32" rx="34" ry="34" fill="url(#${glow})"/>
  <path class="story-lamp__cone" d="M53 43 H67 L78 102 H31 Z" fill="url(#${cone})"/>
  <ellipse cx="17" cy="103" rx="13" ry="3.2" fill="#130d16" opacity="0.6"/>
  <path d="M7 103 H25 L22 96 H10 Z" fill="#221823"/>
  <rect x="13" y="24" width="5" height="80" rx="2" fill="#241a26"/>
  <rect x="14" y="26" width="1.4" height="76" rx="0.7" fill="#594052" opacity="0.8"/>
  <rect x="11.5" y="70" width="8" height="2.2" rx="1" fill="#362737"/>
  <rect x="11.5" y="88" width="8" height="2.2" rx="1" fill="#362737"/>
  <path d="M15.5 29 C15.5 15 26 12 39 12 H55" fill="none" stroke="#241a26" stroke-width="4.2" stroke-linecap="round"/>
  <path d="M15.5 28 C15.5 15.8 26 13.2 39 13.2 H55" fill="none" stroke="#5a4052" stroke-width="1.2" stroke-linecap="round" opacity="0.75"/>
  <path d="M31 12 C31 20 24 19 24 13" fill="none" stroke="#362737" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M56 13 V21" stroke="#3b2a38" stroke-width="1.6"/>
  <path d="M56 18 H63" stroke="#3b2a38" stroke-width="1.4"/>
  <rect x="56" y="21" width="14" height="2.6" rx="1" fill="#2a1d2b"/>
  <path d="M55 24 H71 L68 38 H58 Z" fill="#3b2d35"/>
  <path d="M58 26 L57.4 35.5" stroke="#6b535d" stroke-width="0.9" opacity="0.55"/>
  <path class="story-lamp__glass" d="M55 24 H71 L68 38 H58 Z" fill="url(#${glass})"/>
  <path d="M55 24 H71 L68 38 H58 Z" fill="none" stroke="#2a1d2b" stroke-width="1.8" stroke-linejoin="round"/>
  <path class="story-lamp__filament" d="M59 26 V36" stroke="#fff7d6" stroke-width="1.2"/>
  <rect x="57.5" y="37" width="11" height="2.4" rx="1" fill="#2a1d2b"/>
  <path d="M61 40 H65 L63 44 Z" fill="#2a1d2b"/>
  <path d="M31 14 V23 M43 14 V23" stroke="#4b3445" stroke-width="1.2"/>
  <rect x="26" y="23" width="21" height="15" rx="2.5" fill="#6d4938" stroke="#2d1d25" stroke-width="1.8"/>
  <path d="M28 25.5 H45" stroke="#b9825c" stroke-width="1.2" opacity="0.75"/>
  <path d="M34 27.5 H41 V32.5 A3.5 3.5 0 0 1 34 32.5 Z" fill="#ffe4ae"/>
  <path d="M41.5 28.5 H43.5 A1.8 1.8 0 0 1 41.5 32" fill="none" stroke="#ffe4ae" stroke-width="1.3"/>
  <path d="M33 35.5 H42" stroke="#ffd694" stroke-width="1.2" stroke-linecap="round"/>
  <path d="M36 25.5 C34.8 24.5 37.2 23.8 36 22.6 M39 25.5 C37.8 24.5 40.2 23.8 39 22.6" fill="none" stroke="#ffe4ae" stroke-width="0.9" stroke-linecap="round" opacity="0.85"/>
  </g>
</svg>`;
}
