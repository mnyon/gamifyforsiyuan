import type { Timings } from '../../features/world/application/shared/GenerationTelemetry.js';
import type { WorldChronicle } from '../../features/world/application/chronicle/RenderWorldChronicle.js';

export interface MapPanelToggle {
  (open: boolean): void;
}

export interface MapDevApi {
  refresh(): void;
  resetView(): void;
  exportSvg(): void;
  exportPng(): void;
  exportLarge(): void;
  exportSnapshot(): void;
  importSnapshot(value: unknown): void;
  print(): void;
  toggleFullscreen(): void;
  showFilters(show?: boolean): void;
  filters(): unknown;
  setFilters(notebooks?: string[], tags?: string[]): void;
  setMapMode(mode: 'seed' | 'semantic'): void;
  mapMode(): 'seed' | 'semantic';
}

export interface MapSnapshot {
  svg: string;
  timings: Timings;
  pages: number;
  references: number;
  storedAt: number;
  summary?: string;
  chronicle?: WorldChronicle;
}
