import { required } from '../elements.js';

/** Keeps the map actions disclosure and its keyboard focus in sync. */
export class MapActions {
  private readonly details: HTMLDetailsElement;
  private readonly summary: HTMLElement;

  constructor(panel: HTMLElement, exportImage: () => void, compare: () => void) {
    this.details = required(panel, '.map-actions') as HTMLDetailsElement;
    this.summary = required(this.details, 'summary');
    required(this.details, '[data-export-image]').onclick = () => {
      this.close(true);
      exportImage();
    };
    required(this.details, '[data-compare-world]').onclick = () => {
      this.close(true);
      compare();
    };
    this.details.addEventListener('focusout', (event) => this.dismissOutside(event.relatedTarget));
    panel.addEventListener('pointerdown', (event) => this.dismissOutside(event.target));
  }

  close(restoreFocus = false): boolean {
    if (!this.details.open) return false;
    this.details.open = false;
    if (restoreFocus) this.summary.focus({ preventScroll: true });
    return true;
  }

  private dismissOutside(target: EventTarget | null): void {
    if (target instanceof Node && !this.details.contains(target)) this.close();
  }
}
