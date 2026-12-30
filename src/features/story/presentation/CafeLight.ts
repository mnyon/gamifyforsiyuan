// Re-light the original pixel runs. Cool window glass and warm wood receive
// different light, preserving the lamps, furniture and street silhouettes.
export function cafePeriod(hour: number) {
  return hour < 5
    ? 'midnight'
    : hour < 8
      ? 'dawn'
      : hour < 12
        ? 'morning'
        : hour < 16
          ? 'afternoon'
          : hour < 19
            ? 'dusk'
            : hour < 23
              ? 'night'
              : 'midnight';
}
const light = {
  midnight: ['#101337', 0.38, '#201937', 0.24],
  dawn: ['#f5bdd0', 0.55, '#f79e88', 0.13],
  morning: ['#a5e2ff', 0.64, '#ffdf9c', 0.19],
  afternoon: ['#88cbf5', 0.52, '#ffbf6d', 0.16],
  dusk: ['#f58078', 0.46, '#eb632e', 0.1],
  night: ['#000000', 0, '#000000', 0],
} as const;
export function lightCafe(scene: Element, now: Date, weather: string) {
  const bg = scene.querySelector<SVGSVGElement>('[data-background="cafe-night"]');
  if (!bg) return;
  const period = cafePeriod(now.getHours());
  if (bg.dataset.period === period && scene.getAttribute('data-weather') === weather) return;
  bg.dataset.period = period;
  scene.setAttribute('data-weather', weather);
  const [sky, day, wood, warm] = light[period];
  for (const path of bg.querySelectorAll('path')) {
    const base = path.dataset.original ?? path.getAttribute('fill')!;
    path.dataset.original = base;
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const [r, g, b] = rgb(base);
    const glass = b > r + 9 && b > g;
    const hue = rgb(glass ? sky : wood);
    const amount = glass ? day * Math.min(1, b / 100) : warm * Math.min(1, r / 105);
    path.setAttribute(
      'fill',
      '#' +
        [r, g, b]
          .map((v, i) =>
            Math.round(v * (1 - amount) + hue[i] * amount)
              .toString(16)
              .padStart(2, '0'),
          )
          .join(''),
    );
  }
}
