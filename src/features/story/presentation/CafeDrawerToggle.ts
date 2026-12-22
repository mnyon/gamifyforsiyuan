/** Small edge handle that hides and restores the cafe conversation drawer. */
export class CafeDrawerToggle {
  readonly element: HTMLButtonElement;
  private readonly label = document.createElement('span');

  constructor(
    private readonly room: HTMLElement,
    private readonly dialogue: HTMLElement,
  ) {
    this.element = document.createElement('button');
    this.element.type = 'button';
    this.element.className = 'cafe-drawer-toggle';
    this.element.hidden = true;
    this.element.innerHTML =
      '<svg class="cafe-drawer-icon" viewBox="0 0 12 20" aria-hidden="true">' +
      '<path d="M2.5 2.5 9 10l-6.5 7.5"></path></svg>';
    this.label.className = 'cafe-drawer-label';
    this.label.setAttribute('aria-hidden', 'true');
    this.element.append(this.label);
    this.element.onclick = () => this.toggle();
  }

  enable(): void {
    this.room.classList.remove('cafe-panel-hidden');
    this.dialogue.inert = false;
    this.dialogue.removeAttribute('aria-hidden');
    this.element.hidden = false;
    this.setOpen(true);
  }

  reset(): void {
    this.room.classList.remove('cafe-panel-hidden');
    this.dialogue.inert = false;
    this.dialogue.removeAttribute('aria-hidden');
    this.element.hidden = true;
  }

  private toggle(): void {
    if (!this.room.classList.contains('story-room-conversing')) return;
    const hidden = this.room.classList.toggle('cafe-panel-hidden');
    this.dialogue.inert = hidden;
    if (hidden) this.dialogue.setAttribute('aria-hidden', 'true');
    else this.dialogue.removeAttribute('aria-hidden');
    this.setOpen(!hidden);
  }

  private setOpen(open: boolean): void {
    const label = open ? '看全景' : '继续交谈';
    this.element.setAttribute('aria-label', label);
    this.element.setAttribute('aria-expanded', String(open));
    this.element.title = label;
    this.label.textContent = label;
  }
}
