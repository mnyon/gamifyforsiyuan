export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function labelled(
  labelText: string,
  control: HTMLElement,
  className = 'field',
): HTMLLabelElement {
  const label = el('label', className);
  label.append(el('span', 'field-label', labelText), control);
  return label;
}

export function input(
  value: string,
  onInput: (value: string) => void,
  type = 'text',
): HTMLInputElement {
  const control = el('input');
  control.type = type;
  control.value = value;
  control.oninput = () => onInput(control.value);
  return control;
}

export function textarea(
  value: string,
  onInput: (value: string) => void,
  rows = 4,
): HTMLTextAreaElement {
  const control = el('textarea');
  control.rows = rows;
  control.value = value;
  control.oninput = () => onInput(control.value);
  return control;
}

export function select(
  options: readonly { value: string; label: string }[],
  value: string,
  onChange: (value: string) => void,
): HTMLSelectElement {
  const control = el('select');
  for (const option of options) {
    const node = el('option', undefined, option.label);
    node.value = option.value;
    control.append(node);
  }
  control.value = value;
  control.onchange = () => onChange(control.value);
  return control;
}

export function button(label: string, onClick: () => void, className = ''): HTMLButtonElement {
  const control = el('button', className, label);
  control.type = 'button';
  control.onclick = onClick;
  return control;
}

export function clear(node: HTMLElement): void {
  node.replaceChildren();
}
