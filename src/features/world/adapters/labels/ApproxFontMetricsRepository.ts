import type { FontMetrics, TextMetricsBox } from '../../application/labels/MapLabel.js';
import type { FontMetricsRepository } from '../../application/labels/MapLabelRepository.js';

class ApproxFont implements FontMetrics {
  readonly name: string;
  readonly size: number;

  constructor(name?: string, size?: number) {
    this.name = name ?? 'Times New Roman';
    this.size = size ?? 12;
  }

  layout(text: string): TextMetricsBox {
    let width = 0;
    for (const char of text) {
      // Allow for full-width fallback glyphs, including supplementary ideographs.
      const advance = /[^\u0000-\u00ff]/.test(char) ? 1.05 : /[MW@%]/.test(char) ? 0.95 : 0.64;
      width += this.size * advance;
    }
    return {
      width,
      height: this.size * 1.25,
      ascent: this.size * 0.9,
      descent: this.size * 0.35,
    };
  }
}

/** Approximate metrics so label layout runs without the bundled fontdata.json. */
export class ApproxFontMetricsRepository implements FontMetricsRepository {
  face(name?: string, size?: number): FontMetrics {
    return new ApproxFont(name, size);
  }
}
