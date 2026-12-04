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
    for (const char of text) width += /[^\u0000-\u00ff]/.test(char) ? this.size : this.size * 0.55;
    return {
      width,
      height: this.size * 0.7,
      ascent: this.size * 0.5,
      descent: this.size * 0.2,
    };
  }
}

/** Approximate metrics so label layout runs without the bundled fontdata.json. */
export class ApproxFontMetricsRepository implements FontMetricsRepository {
  face(name?: string, size?: number): FontMetrics {
    return new ApproxFont(name, size);
  }
}
