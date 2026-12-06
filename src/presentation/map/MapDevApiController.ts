import type { NoteAtlas } from '../../features/world/domain/NoteAtlas.js';
import { mapDebug } from '../MapDebug.js';
import type { MapFilterControls } from './MapFilterControls.js';
import type { MapDevApi } from './types.js';

export interface MapDevApiControllerOptions {
  refresh(): void;
  resetView(): void;
  exportSvg(): void;
  exportPng(): void;
  exportLarge(): void;
  exportSnapshot(): void;
  importSnapshot(value: unknown): void;
  print(): void;
  toggleFullscreen(): void;
  filters: MapFilterControls;
  getAtlas(): NoteAtlas | undefined;
  say(message: string): void;
  setMapMode(mode: 'seed' | 'semantic'): void;
  getMapMode(): 'seed' | 'semantic';
}

/** Installs the developer-only map API without keeping it in MapPanel. */
export function installMapDevApi(options: MapDevApiControllerOptions): MapDevApi {
  const api: MapDevApi = {
    refresh: options.refresh,
    resetView: options.resetView,
    exportSvg: options.exportSvg,
    exportPng: options.exportPng,
    exportLarge: options.exportLarge,
    exportSnapshot: options.exportSnapshot,
    importSnapshot: options.importSnapshot,
    print: options.print,
    toggleFullscreen: options.toggleFullscreen,
    showFilters: (show = true) => {
      options.filters.show(show);
      mapDebug('dev:show-filters', { show });
    },
    filters: () => {
      const atlas = options.getAtlas();
      return atlas ? options.filters.options(atlas) : null;
    },
    setFilters: (notebooks, tags) => {
      const atlas = options.getAtlas();
      if (!atlas) {
        options.say('请先生成或刷新地图。');
        return;
      }
      mapDebug('dev:set-filters', {
        notebooks: [...(notebooks ?? atlas.notebooks.map((notebook) => notebook.id))],
        tags: [...(tags ?? [])],
      });
      options.filters.set(atlas, notebooks, tags);
    },
    setMapMode: options.setMapMode,
    mapMode: options.getMapMode,
  };
  (globalThis as { __gamifyMapDev?: MapDevApi }).__gamifyMapDev = api;
  return api;
}
