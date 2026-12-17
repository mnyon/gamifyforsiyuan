export interface FormContext {
  assets: readonly string[];
  changed(): void;
  render(): void;
}

type Option = readonly [value: string, label: string];

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = '',
  className = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function field(title: string, control: HTMLElement): HTMLLabelElement {
  const label = element('label', title);
  label.append(control);
  return label;
}

export function action(title: string, run: () => void): HTMLButtonElement {
  const button = element('button', title);
  button.type = 'button';
  button.onclick = run;
  return button;
}

export function textField(
  title: string,
  value: string,
  set: (text: string) => void,
  multiline = false,
) {
  const input = element(multiline ? 'textarea' : 'input');
  input.value = value;
  input.oninput = () => set(input.value);
  return field(title, input);
}

export function numberField(title: string, value: number, set: (number: number) => void) {
  const input = element('input');
  input.type = 'number';
  input.min = '0';
  input.max = '100';
  input.step = 'any';
  input.value = String(value);
  input.oninput = () => set(input.valueAsNumber);
  return field(title, input);
}

export function selectField(
  title: string,
  value: string,
  options: readonly Option[],
  set: (value: string) => void,
) {
  const select = element('select');
  if (!options.some(([key]) => key === value)) select.add(new Option(value || '请选择', value));
  for (const [key, label] of options) select.add(new Option(label, key));
  select.value = value;
  select.onchange = () => set(select.value);
  return field(title, select);
}

export function assetField(
  title: string,
  value: string,
  context: FormContext,
  set: (value: string) => void,
  optional = false,
) {
  const options: Option[] = context.assets.map((name) => [name, name]);
  if (optional) options.unshift(['', '沿用角色立绘']);
  return selectField(title, value, options, (next) => {
    set(next);
    context.changed();
  });
}

export function fieldset(title: string, ...items: HTMLElement[]) {
  const group = element('fieldset');
  group.append(element('legend', title), ...items);
  return group;
}
