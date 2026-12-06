import type { Timings } from '../../features/world/application/shared/GenerationTelemetry.js';
import type { ChronicleFacts } from '../../features/world/application/chronicle/ChronicleFacts.js';
import { createWorldSnapshot, type GenerateWorldMapCommand } from '../../features/world/index.js';
import { mapDebug } from '../MapDebug.js';

export interface MapExporterOptions {
  say(message: string): void;
  setLoading(value: boolean): void;
  currentSvg(): string | undefined;
  currentCommand(): GenerateWorldMapCommand | undefined;
  generate(
    command: GenerateWorldMapCommand,
    onProgress: (message: string) => void,
  ): Promise<{ svg: string; timings: Timings; chronicleFacts: ChronicleFacts }>;
}

/** User-facing SVG/PNG/snapshot export and print views. */
export class MapExporter {
  constructor(private readonly options: MapExporterOptions) {}

  exportImage(): void {
    if (!this.options.currentSvg()) {
      this.options.say('请先生成地图。');
      return;
    }
    if (this.options.currentCommand()) {
      void this.exportLargeSvg();
      return;
    }
    this.exportSvg();
  }

  exportSvg(): void {
    const svg = this.options.currentSvg();
    if (!svg) {
      this.options.say('请先生成地图。');
      return;
    }
    this.downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), 'note-world.svg');
    this.options.say('已导出 SVG。');
  }

  async exportPng(): Promise<void> {
    const svg = this.options.currentSvg();
    if (!svg) {
      this.options.say('请先生成地图。');
      return;
    }
    this.options.say('正在导出 PNG……');
    let source: string | undefined;
    try {
      source = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      const image = new Image();
      const loaded = new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('无法读取地图 SVG'));
      });
      image.src = source;
      await loaded;

      const match = /<svg[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"/.exec(svg);
      const width = Number(match?.[1] ?? 640);
      const height = Number(match?.[2] ?? 400);
      const canvas = document.createElement('canvas');
      const ratio = 2;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('浏览器不支持 PNG 导出');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG 编码失败');
      this.downloadBlob(blob, 'note-world.png');
      this.options.say('已导出 PNG。');
    } catch {
      this.options.say('PNG 导出失败，请改用 SVG。');
    } finally {
      if (source) URL.revokeObjectURL(source);
    }
  }

  async exportLargeSvg(): Promise<void> {
    const current = this.options.currentCommand();
    if (!current) {
      this.options.say('请先生成地图。');
      return;
    }
    this.options.say('正在生成大图……');
    this.options.setLoading(true);
    try {
      const command: GenerateWorldMapCommand = {
        ...current,
        width: 1280,
        height: 800,
      };
      const generated = await this.options.generate(command, (message) =>
        this.options.say(message),
      );
      this.downloadBlob(
        new Blob([generated.svg], { type: 'image/svg+xml' }),
        'note-world-large.svg',
      );
      this.options.say('已导出大图 SVG。');
    } catch {
      this.options.say('大图导出失败，请稍后重试。');
    } finally {
      this.options.setLoading(false);
    }
  }

  exportSnapshot(): void {
    const command = this.options.currentCommand();
    if (!command) {
      this.options.say('请先生成地图。');
      return;
    }
    const snapshot = createWorldSnapshot(command);
    this.downloadBlob(
      new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }),
      'note-world.snapshot.json',
    );
    mapDebug('snapshot-export', { seed: command.seed });
    this.options.say('已导出快照（seed + semantics + options）。');
  }

  printMap(): void {
    const svg = this.options.currentSvg();
    if (!svg) {
      this.options.say('请先生成地图。');
      return;
    }
    const win = window.open('', '_blank');
    if (!win) {
      this.options.say('浏览器阻止了打印窗口，请允许弹出窗口。');
      return;
    }
    const rawTitle = this.options.currentCommand()?.title ?? '笔记世界';
    const title = escapeHtml(rawTitle);
    win.document.open();
    win.document.write(`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${title}</title>
<style>
  @page { size: A4 landscape; margin: 8mm; }
  html, body { margin: 0; padding: 0; background: #f4ecd8; }
  body { display: flex; align-items: center; justify-content: center; min-height: 100vh; }
  svg { display: block; width: 100%; height: auto; max-height: 100vh; }
</style>
</head>
<body>${svg}</body>
</html>`);
    win.document.close();
    win.focus();
    mapDebug('print', { title: rawTitle });
    setTimeout(() => win.print(), 300);
    this.options.say('已打开打印视图。');
  }

  private downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&apos;',
      })[char]!,
  );
}
