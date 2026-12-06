export interface FlowRange {
  min: number;
  max: number;
}

export interface FlowTheme {
  background: readonly [string, string, string];
  glow: string;
  deep: string;
  mid: string;
  highlight: string;
  accent: string;
  shadow: string;
}

export interface FlowMotion {
  ribbonCount: FlowRange;
  amplitude: FlowRange;
  speed: FlowRange;
  opacity: FlowRange;
  glow: FlowRange;
  spacing: FlowRange;
  ribbonWidth: FlowRange;
}

export interface FlowProfile {
  id: string;
  label: string;
  dark: FlowTheme;
  light: FlowTheme;
  motion: FlowMotion;
}

export const DEFAULT_FLOW_PROFILE_ID = 'silk-tide';

export const FLOW_PROFILES = [
  {
    id: 'silk-tide',
    label: '深海丝绸',
    dark: {
      background: ['#0d1824', '#102b3a', '#09131f'],
      glow: '#4d9fbd',
      deep: '#1f5f83',
      mid: '#5bb2cf',
      highlight: '#d8f3f7',
      accent: '#f0cf9a',
      shadow: '#123c58',
    },
    light: {
      background: ['#eef8f7', '#e2f0f1', '#f8fbfa'],
      glow: '#76b7c2',
      deep: '#9bcad3',
      mid: '#5da9b8',
      highlight: '#ffffff',
      accent: '#c88f55',
      shadow: '#b6dce1',
    },
    motion: {
      ribbonCount: { min: 4, max: 9 },
      amplitude: { min: 0.5, max: 1.25 },
      speed: { min: 0.24, max: 0.82 },
      opacity: { min: 0.3, max: 0.72 },
      glow: { min: 0.03, max: 0.12 },
      spacing: { min: 3.2, max: 6.4 },
      ribbonWidth: { min: 2.4, max: 6.2 },
    },
  },
  {
    id: 'jade-current',
    label: '青玉暗流',
    dark: {
      background: ['#0d1b18', '#122c28', '#091713'],
      glow: '#5fbf9e',
      deep: '#236b58',
      mid: '#62c7a7',
      highlight: '#d9f8e9',
      accent: '#e7d39b',
      shadow: '#174d3e',
    },
    light: {
      background: ['#eff8f1', '#e1f0e8', '#fafcf9'],
      glow: '#8ac5a6',
      deep: '#a4d4b9',
      mid: '#5ea886',
      highlight: '#ffffff',
      accent: '#b58e4f',
      shadow: '#c7e4d3',
    },
    motion: {
      ribbonCount: { min: 3, max: 8 },
      amplitude: { min: 0.46, max: 1.18 },
      speed: { min: 0.2, max: 0.72 },
      opacity: { min: 0.28, max: 0.68 },
      glow: { min: 0.03, max: 0.11 },
      spacing: { min: 3.4, max: 6.8 },
      ribbonWidth: { min: 2.2, max: 5.8 },
    },
  },
  {
    id: 'evening-amber',
    label: '暮色琥珀',
    dark: {
      background: ['#1b1515', '#2e201a', '#120e10'],
      glow: '#c98b62',
      deep: '#7b4741',
      mid: '#d59a68',
      highlight: '#ffe5bd',
      accent: '#f3d7a5',
      shadow: '#56302d',
    },
    light: {
      background: ['#fbf4ec', '#f2e5d8', '#fffaf4'],
      glow: '#d4a174',
      deep: '#e2bd97',
      mid: '#bd7b52',
      highlight: '#ffffff',
      accent: '#9f6c3f',
      shadow: '#ecd2b9',
    },
    motion: {
      ribbonCount: { min: 5, max: 10 },
      amplitude: { min: 0.54, max: 1.32 },
      speed: { min: 0.28, max: 0.88 },
      opacity: { min: 0.32, max: 0.74 },
      glow: { min: 0.04, max: 0.13 },
      spacing: { min: 3, max: 6.1 },
      ribbonWidth: { min: 2.6, max: 6.6 },
    },
  },
] as const satisfies readonly FlowProfile[];

export function resolveFlowProfile(id?: string | null): FlowProfile {
  return FLOW_PROFILES.find((profile) => profile.id === id) ?? FLOW_PROFILES[0];
}
