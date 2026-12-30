import { lightCafe } from '../features/story/presentation/CafeLight.js';
import { required } from './elements.js';
import type { GamifyView } from './GamifyView.js';

export const DAY_START_MINUTES = 9 * 60;
export const DAY_END_MINUTES = 17 * 60;
const SYNODIC_MONTH_DAYS = 29.530588853;
const NEW_MOON_EPOCH = Date.UTC(2000, 0, 6, 18, 14);
const DAY_MS = 86400000;

export interface SkyState {
  sunVisible: number;
  sunX: number;
  sunY: number;
  moonVisible: number;
  moonPhase: number;
  moonPath: string;
  day: number;
  dusk: number;
  stars: number;
}

export function moonPhase(now: Date): number {
  const days = (now.getTime() - NEW_MOON_EPOCH) / DAY_MS;
  return (((days / SYNODIC_MONTH_DAYS) % 1) + 1) % 1;
}

/** SVG path for the illuminated portion of a moon disc. Northern-hemisphere orientation. */
export function moonPhasePath(phase: number, radius = 10): string {
  const p = ((phase % 1) + 1) % 1;
  const waxing = p < 0.5;
  const cosine = Math.cos(2 * Math.PI * p);
  const rx = Math.abs(radius * cosine);
  const outerSweep = waxing ? 1 : 0;
  const innerSweep = waxing ? (cosine >= 0 ? 0 : 1) : cosine > 0 ? 1 : 0;
  const top = -radius;
  const bottom = radius;
  const terminator =
    rx < 0.01 ? `L 0 ${top}` : `A ${rx.toFixed(3)} ${radius} 0 0 ${innerSweep} 0 ${top}`;
  return `M 0 ${top} A ${radius} ${radius} 0 0 ${outerSweep} 0 ${bottom} ${terminator}`;
}

function smooth(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function dayLight(minutes: number) {
  if (minutes < 8 * 60) return 0;
  if (minutes < DAY_START_MINUTES) return smooth((minutes - 8 * 60) / 60) * 0.62;
  if (minutes < 16 * 60) return 0.62;
  if (minutes < 18 * 60) return (1 - smooth((minutes - 16 * 60) / 120)) * 0.62;
  return 0;
}

function duskLight(minutes: number) {
  if (minutes < 7 * 60) return 0;
  if (minutes < DAY_START_MINUTES) return (1 - smooth((minutes - 7 * 60) / 120)) * 0.42;
  if (minutes < 16 * 60) return 0;
  if (minutes < DAY_END_MINUTES) return smooth((minutes - 16 * 60) / 60) * 0.78;
  if (minutes < 18.5 * 60) return (1 - smooth((minutes - DAY_END_MINUTES) / 90)) * 0.78;
  return 0;
}

export function skyState(now: Date): SkyState {
  const minutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const daylight = minutes >= DAY_START_MINUTES && minutes < DAY_END_MINUTES;
  const progress = daylight
    ? (minutes - DAY_START_MINUTES) / (DAY_END_MINUTES - DAY_START_MINUTES)
    : 0;
  const day = dayLight(minutes);
  const dusk = duskLight(minutes);
  const stars = Math.max(0, 1 - Math.min(1, (day / 0.62) * 1.1 + dusk * 0.45));
  const phase = moonPhase(now);
  return {
    sunVisible: daylight ? 1 : 0,
    sunX: 12 + progress * 76,
    sunY: 42 + Math.sin(Math.PI * progress) * 34,
    moonVisible: daylight ? 0 : 1,
    moonPhase: phase,
    moonPath: moonPhasePath(phase),
    day,
    dusk,
    stars,
  };
}

// One local forecast per calendar day. No location or remote weather service.
export function townWeather(now: Date, scope: string) {
  let n = 0;
  for (const c of scope) n = (Math.imul(31, n) + c.charCodeAt(0)) >>> 0;
  const date = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS;
  const roll = (Math.imul(date + n, 2654435761) >>> 0) % 100;
  return roll < 18 ? 'rain' : roll < 49 ? 'cloudy' : 'clear';
}
export function regionalCamp(id?: string) {
  if (!id) return 'hill';
  let hash = 0;
  for (const char of id) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return hash % 2 ? 'grove' : 'shore';
}
export class SceneSky {
  get weather() {
    return this.scene.dataset.weather ?? 'clear';
  }
  visitRegion(id?: string) {
    this.scene.dataset.camp = regionalCamp(id);
  }
  private readonly scene: HTMLElement;
  private readonly moon: SVGPathElement;
  private stopped = false;

  constructor(
    private readonly host: GamifyView,
    private readonly scope = 'preview',
  ) {
    this.scene = required(host.root, '.scene');
    const moon = host.root.querySelector<SVGPathElement>('.moon-lit');
    if (!moon) throw new Error('缺少界面元素：.moon-lit');
    this.moon = moon;
    this.refresh();
    this.schedule();
  }

  refresh(now = new Date()) {
    this.render(now);
  }

  destroy() {
    this.stopped = true;
  }

  private schedule() {
    if (this.stopped || this.host.destroyed) return;
    const now = Date.now();
    this.host.later(
      () => {
        if (this.stopped || this.host.destroyed) return;
        this.render(new Date());
        this.schedule();
      },
      60000 - (now % 60000) + 50,
    );
  }

  private render(now: Date) {
    const state = skyState(now);
    const hour = now.getHours();
    this.scene.dataset.time =
      hour >= 18 || hour < 7 ? 'night' : hour < 9 ? 'dawn' : hour >= 16 ? 'dusk' : 'day';
    const forecast = townWeather(now, this.scope);
    this.scene.dataset.weather =
      forecast === 'rain' && [11, 0, 1].includes(now.getMonth()) && now.getDate() % 2 === 0
        ? 'snow'
        : forecast;
    const cafe = this.host.root.querySelector('.story-room[open] .story-room-scene');
    if (cafe) lightCafe(cafe, now, this.weather);
    this.scene.style.setProperty('--sun-visible', state.sunVisible.toFixed(2));
    this.scene.style.setProperty('--sun-x', `${state.sunX.toFixed(2)}%`);
    // Lift the middle of the arc above tall mounts and the edges above rooftops.
    const top = 9 + (76 - state.sunY) * 0.98;
    this.scene.style.setProperty('--sun-top', `${top.toFixed(1)}px`);
    this.scene.style.setProperty('--moon-visible', state.moonVisible.toFixed(2));
    this.scene.style.setProperty('--stars', state.stars.toFixed(3));
    this.moon.setAttribute('d', state.moonPath);
  }
}
