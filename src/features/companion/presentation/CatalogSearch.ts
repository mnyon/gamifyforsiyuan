/** Keep the input mounted while results change, including during IME composition. */
export class CatalogSearch {
  private readonly bar = document.createElement('div');
  private readonly input = document.createElement('input');
  private readonly clear = document.createElement('button');
  private readonly count = document.createElement('span');
  private readonly toggle = document.createElement('button');
  private query = '';

  constructor(
    anchor: HTMLElement,
    label: string,
    private readonly refresh: () => void,
    filter?: string,
  ) {
    this.bar.className = 'catalog-search';
    this.bar.innerHTML =
      '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10" cy="10" r="6.5"/><path d="M15 15l6 6"/></svg>';
    this.input.type = 'search';
    this.input.placeholder = label;
    this.input.setAttribute('aria-label', label);
    this.input.autocomplete = 'off';
    this.input.spellcheck = false;
    this.input.oninput = (event) => {
      if (!(event as InputEvent).isComposing) this.apply();
    };
    this.input.addEventListener('compositionend', () => this.apply());
    this.input.onkeydown = (event) => {
      if (event.isComposing) return;
      if (event.key === 'Escape' && this.input.value) {
        event.preventDefault();
        event.stopPropagation();
        this.reset();
      }
    };
    this.clear.type = 'button';
    this.clear.className = 'catalog-clear';
    this.clear.setAttribute('aria-label', '清空搜索');
    this.clear.textContent = '×';
    this.clear.hidden = true;
    this.clear.onclick = () => this.reset();
    this.count.setAttribute('role', 'status');
    this.bar.append(this.input, this.clear, this.count);
    if (filter) {
      this.toggle.type = 'button';
      this.toggle.textContent = filter;
      this.toggle.setAttribute('aria-pressed', 'false');
      this.toggle.onclick = () => {
        this.toggle.setAttribute('aria-pressed', String(!this.filtered));
        refresh();
      };
      this.bar.append(this.toggle);
    }
    anchor.before(this.bar);
  }

  get filtered() {
    return this.toggle.getAttribute('aria-pressed') === 'true';
  }

  get searching() {
    return !!this.query;
  }

  private apply() {
    this.clear.hidden = !this.input.value;
    const query = this.input.value.trim().normalize('NFKC').toLowerCase();
    if (query === this.query) return;
    this.query = query;
    this.refresh();
  }

  private reset() {
    this.input.value = '';
    this.apply();
    this.input.focus();
  }

  matches(item: { name: string; key: string }) {
    return (
      !this.query ||
      [item.name, item.key].some((value) =>
        value.normalize('NFKC').toLowerCase().includes(this.query),
      )
    );
  }

  showResults(count: number | null) {
    this.bar.hidden = count === null;
    const text = count === null ? '' : count + ' 件';
    if (this.count.textContent !== text) this.count.textContent = text;
  }
}
