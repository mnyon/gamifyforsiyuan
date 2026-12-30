/**
 * Code-only ambience overlay for the rainy-night cafe background: falling rain
 * and glass trails inside the window, breathing lamp glows and cup steam.
 * Coordinates share the 480×270 background canvas; CSS drives the motion.
 */
const svgNamespace = 'http://www.w3.org/2000/svg';

const rainDrops: readonly { x: number; length: number; delay: number; duration: number }[] = [
  { x: 18, length: 12, delay: 0, duration: 1.05 },
  { x: 44, length: 15, delay: -0.4, duration: 1.2 },
  { x: 71, length: 10, delay: -0.8, duration: 0.95 },
  { x: 96, length: 14, delay: -0.2, duration: 1.3 },
  { x: 122, length: 11, delay: -0.6, duration: 1.0 },
  { x: 149, length: 16, delay: -1.0, duration: 1.25 },
  { x: 173, length: 10, delay: -0.3, duration: 0.9 },
  { x: 199, length: 13, delay: -0.7, duration: 1.15 },
  { x: 224, length: 12, delay: -0.1, duration: 1.05 },
  { x: 247, length: 15, delay: -0.9, duration: 1.3 },
  { x: 259, length: 9, delay: -0.5, duration: 0.95 },
];

const glassTrails: readonly { x: number; delay: number; duration: number }[] = [
  { x: 58, delay: -1, duration: 7 },
  { x: 152, delay: -4, duration: 8.5 },
  { x: 231, delay: -2.5, duration: 6.5 },
];

const steamWisps: readonly { x: number; y: number; delay: number }[] = [
  { x: 241, y: 192, delay: 0 },
  { x: 247, y: 190, delay: -1.9 },
  { x: 382, y: 182, delay: -0.9 },
  { x: 378, y: 180, delay: -2.8 },
];

function element<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Readonly<Record<string, string>>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(svgNamespace, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

export function cafeAmbience(idPrefix = 'cafe-ambience'): SVGSVGElement {
  const windowClip = `${idPrefix}-window`;
  const lampGlow = `${idPrefix}-lamp`;
  const steamFill = `${idPrefix}-steam`;
  const svg = element('svg', {
    class: 'story-ambience',
    viewBox: '0 0 480 270',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  const defs = element('defs', {});
  const clip = element('clipPath', { id: windowClip });
  clip.append(element('path', { d: 'M0 0 H211 Q266 8 266 60 V184 H0 Z' }));
  const lamp = element('radialGradient', { id: lampGlow });
  lamp.append(
    element('stop', { offset: '0%', 'stop-color': '#ffcf8a', 'stop-opacity': '0.55' }),
    element('stop', { offset: '55%', 'stop-color': '#ffb45e', 'stop-opacity': '0.2' }),
    element('stop', { offset: '100%', 'stop-color': '#ffb45e', 'stop-opacity': '0' }),
  );
  const steam = element('radialGradient', { id: steamFill });
  steam.append(
    element('stop', { offset: '0%', 'stop-color': '#fff6e6', 'stop-opacity': '0.7' }),
    element('stop', { offset: '100%', 'stop-color': '#fff6e6', 'stop-opacity': '0' }),
  );
  defs.append(clip, lamp, steam);
  svg.append(defs);

  const weather = element('g', { 'clip-path': `url(#${windowClip})` });
  const rain = element('g', { class: 'story-ambience__rain' });
  for (const drop of rainDrops) {
    const line = element('line', {
      class: 'story-ambience__drop',
      x1: String(drop.x),
      y1: '-18',
      x2: String(drop.x - 2),
      y2: String(-18 + drop.length),
    });
    line.style.animationDelay = `${drop.delay}s`;
    line.style.animationDuration = `${drop.duration}s`;
    rain.append(line);
  }
  const trails = element('g', { class: 'story-ambience__trails' });
  for (const trail of glassTrails) {
    const bead = element('ellipse', {
      class: 'story-ambience__trail',
      cx: String(trail.x),
      cy: '-6',
      rx: '1.3',
      ry: '3.2',
    });
    bead.style.animationDelay = `${trail.delay}s`;
    bead.style.animationDuration = `${trail.duration}s`;
    trails.append(bead);
  }
  const snow = element('g', { class: 'story-snow' });
  for (let i = 0; i < 36; i++) {
    const flake = element('rect', {
      x: String((i * 97) % 260),
      y: String((i * 37) % 185),
      width: String(1 + (i % 3)),
      height: String(1 + (i % 3)),
      fill: '#fffbea',
    });
    flake.style.animationDelay = '-' + i * 1.31 + 's';
    flake.style.animationDuration = 6 + (i % 5) + 's';
    snow.append(flake);
  }
  weather.append(rain, trails, snow);
  svg.append(weather);

  const glows: readonly { className: string; cx: number; cy: number; r: number }[] = [
    { className: 'story-ambience__glow--street', cx: 84, cy: 65, r: 30 },
    { className: 'story-ambience__glow--pendant', cx: 360, cy: 54, r: 46 },
    { className: 'story-ambience__glow--candle', cx: 101, cy: 181, r: 13 },
  ];
  for (const glow of glows) {
    svg.append(
      element('circle', {
        class: `story-ambience__glow ${glow.className}`,
        cx: String(glow.cx),
        cy: String(glow.cy),
        r: String(glow.r),
        fill: `url(#${lampGlow})`,
      }),
    );
  }

  const steamGroup = element('g', { class: 'story-ambience__steam' });
  for (const wisp of steamWisps) {
    const puff = element('ellipse', {
      cx: String(wisp.x),
      cy: String(wisp.y),
      rx: '3.4',
      ry: '6.5',
      fill: `url(#${steamFill})`,
    });
    puff.style.animationDelay = `${wisp.delay}s`;
    steamGroup.append(puff);
  }
  svg.append(steamGroup);
  return svg;
}

/** Ambience is composed for a specific background; other scenes stay static. */
export function backgroundAmbience(backgroundId: string): SVGSVGElement | undefined {
  return backgroundId === 'cafe-night' ? cafeAmbience() : undefined;
}
