import type { ActivityFlow } from '../../features/progress/domain/ActivityFlow.js';
import type { FlowProfile, FlowRange } from './profiles.js';

function clamp01(value: number) {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

function between(range: FlowRange, value: number) {
  return range.min + (range.max - range.min) * clamp01(value);
}

function rgba(hex: string, alpha: number) {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${clamp01(alpha)})`;
}

function mixHex(from: string, to: string, amount: number) {
  const a = Number.parseInt(from.replace('#', ''), 16);
  const b = Number.parseInt(to.replace('#', ''), 16);
  const t = clamp01(amount);
  const mix = (shift: number) =>
    Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
  return '#' + [16, 8, 0].map((shift) => mix(shift).toString(16).padStart(2, '0')).join('');
}

export interface WaveMotion {
  count: number;
  amplitude: number;
  speed: number;
  opacity: number;
  glow: number;
  spacing: number;
  ribbonWidth: number;
}

export function calculateMotion(profile: FlowProfile, flow: ActivityFlow): WaveMotion {
  const p = profile.motion;
  const intensity = flow.intensity;
  const richness = flow.richness;
  return {
    count: Math.round(between(p.ribbonCount, 0.25 * intensity + 0.75 * richness)),
    amplitude: between(p.amplitude, 0.25 * richness + 0.75 * intensity),
    speed: between(p.speed, 0.3 * richness + 0.7 * intensity),
    opacity: between(p.opacity, 0.35 * richness + 0.65 * intensity),
    glow: between(p.glow, 0.4 * richness + 0.6 * intensity),
    spacing: between(p.spacing, richness),
    ribbonWidth: between(p.ribbonWidth, 0.4 * richness + 0.6 * intensity),
  };
}

export function drawFlow(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
  flow: ActivityFlow,
  profile: FlowProfile,
  theme: 'light' | 'dark',
) {
  const palette = theme === 'light' ? profile.light : profile.dark;
  const motion = calculateMotion(profile, flow);
  const completion = clamp01(flow.completion);
  const mid = mixHex(palette.mid, palette.accent, completion * 0.34);
  const highlight = mixHex(palette.highlight, palette.accent, completion * 0.6);
  const glowColor = mixHex(palette.glow, palette.accent, completion * 0.25);
  const center = height * 0.52;
  ctx.clearRect(0, 0, width, height);
  const wash = ctx.createLinearGradient(0, 0, 0, height);
  wash.addColorStop(0, rgba(palette.background[0], 0.02));
  wash.addColorStop(0.52, rgba(palette.background[1], 0.06));
  wash.addColorStop(1, rgba(palette.background[2], 0.015));
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);
  const glow = ctx.createRadialGradient(width * 0.5, center, 0, width * 0.5, center, width * 0.62);
  glow.addColorStop(0, rgba(glowColor, motion.glow));
  glow.addColorStop(1, rgba(glowColor, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  const quiet = 1 - clamp01((flow.intensity - 0.12) / 0.26);
  if (quiet > 0) {
    ctx.beginPath();
    for (let x = 0; x <= width; x += 2) {
      const y = center + Math.sin((x / width) * Math.PI * 3 - time * 0.35) * 5;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const quietInk = theme === 'light' ? mixHex(palette.mid, '#24212e', 0.48) : palette.highlight;
    ctx.strokeStyle = rgba(quietInk, quiet * 0.9);
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  for (let i = motion.count - 1; i >= 0; i--) {
    const base = center + (i - (motion.count - 1) / 2) * motion.spacing;
    const points: Array<{ x: number; y: number; width: number }> = [];
    const step = Math.max(2.5, width / 150);
    for (let x = -10; x <= width + 10; x += step) {
      const nx = x / width;
      const wave =
        Math.sin(x * 0.015 - time * 0.7 + i * 0.72) * 8.5 +
        Math.sin(x * 0.031 - time * 0.32 + i * 1.08) * 3.1 +
        Math.sin(x * 0.006 + time * 0.18 + i * 0.46) * 6;
      const widthFactor = (0.5 + 0.5 * Math.sin(nx * 5.2 - time * 0.5 + i)) * motion.ribbonWidth;
      points.push({
        x,
        y: base + wave * motion.amplitude,
        width: motion.ribbonWidth * 0.58 + widthFactor,
      });
    }

    ctx.beginPath();
    points.forEach((point, index) => {
      const y = point.y - point.width;
      if (index === 0) ctx.moveTo(point.x, y);
      else ctx.lineTo(point.x, y);
    });
    for (let index = points.length - 1; index >= 0; index--) {
      const point = points[index];
      ctx.lineTo(point.x, point.y + point.width);
    }
    ctx.closePath();
    const gradient = ctx.createLinearGradient(0, center - 28, 0, center + 28);
    gradient.addColorStop(0, rgba(palette.deep, motion.opacity * 0.12));
    gradient.addColorStop(0.28, rgba(mid, motion.opacity * 0.34));
    gradient.addColorStop(0.5, rgba(highlight, motion.opacity * 0.58));
    gradient.addColorStop(0.72, rgba(mid, motion.opacity * 0.3));
    gradient.addColorStop(1, rgba(palette.shadow, motion.opacity * 0.1));
    ctx.fillStyle = gradient;
    ctx.fill();

    const edge = (offset: number) => {
      ctx.beginPath();
      points.forEach((point, index) => {
        const y = point.y + offset;
        if (index === 0) ctx.moveTo(point.x, y);
        else ctx.lineTo(point.x, y);
      });
      ctx.stroke();
    };
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = rgba(highlight, motion.opacity * 0.5);
    edge(-motion.ribbonWidth * 0.72);
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(palette.shadow, motion.opacity * 0.42);
    edge(motion.ribbonWidth * 0.72);
    ctx.lineWidth = 0.65;
    ctx.strokeStyle = rgba(highlight, motion.opacity * 0.2);
    ctx.beginPath();
    points.forEach((point, index) => {
      const y = point.y - point.width * 0.3;
      if (index === 0) ctx.moveTo(point.x, y);
      else ctx.lineTo(point.x, y);
    });
    ctx.stroke();
    if (completion > 0.01) {
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = rgba(palette.accent, motion.opacity * completion * 0.62);
      ctx.beginPath();
      points.forEach((point, index) => {
        const y = point.y - point.width * 0.04;
        if (index === 0) ctx.moveTo(point.x, y);
        else ctx.lineTo(point.x, y);
      });
      ctx.stroke();
    }
  }
}
