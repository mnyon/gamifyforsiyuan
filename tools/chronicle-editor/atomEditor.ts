import type {
  ChronicleAtom,
  ChronicleBand,
  ChronicleConfig,
  ChronicleCondition,
  ChronicleLandformKind,
  ChronicleScope,
  ChronicleSlot,
} from '../../src/features/world/application/chronicle/ChronicleConfig.js';
import { button, clear, el, input, labelled, select, textarea } from './dom.js';

export interface AtomEditorOptions {
  container: HTMLElement;
  config(): ChronicleConfig;
  selectedId(): string | undefined;
  select(id: string | undefined): void;
  changed(): void;
}

const SCOPES: readonly ChronicleScope[] = [
  'world',
  'region',
  'settlement',
  'route',
  'landform',
  'landmark',
];
const SLOTS: readonly ChronicleSlot[] = ['overview', 'journey', 'landmark', 'closing'];
const BANDS: readonly ChronicleBand[] = ['low', 'mid', 'high'];
const LANDFORMS: readonly ChronicleLandformKind[] = ['range', 'river'];

function optionalOptions(
  values: readonly string[],
  labels?: Readonly<Record<string, string>>,
): { value: string; label: string }[] {
  return [
    { value: '', label: '不限' },
    ...values.map((value) => ({ value, label: labels?.[value] ?? value })),
  ];
}

function setOptional(
  condition: ChronicleCondition,
  key: keyof ChronicleCondition,
  value: string,
): void {
  if (!value) {
    delete condition[key];
    return;
  }
  (condition as Record<string, unknown>)[key] = value;
}

function withoutEmpty(condition: ChronicleCondition): ChronicleCondition | undefined {
  const entries = Object.entries(condition).filter(([, value]) =>
    Array.isArray(value) ? value.length > 0 : value !== undefined && value !== '',
  );
  return entries.length ? (Object.fromEntries(entries) as ChronicleCondition) : undefined;
}

function newAtom(config: ChronicleConfig): ChronicleAtom {
  let index = config.atoms.length + 1;
  while (config.atoms.some((atom) => atom.id === `atom-${index}`)) index++;
  return {
    id: `atom-${index}`,
    scope: 'settlement',
    slot: 'overview',
    when: { roles: ['library'] },
    weight: 1,
    text: '{name}的故事还没有写完。',
  };
}

export class AtomEditor {
  constructor(private readonly options: AtomEditorOptions) {}

  render(): void {
    clear(this.options.container);
    const layout = el('div', 'atom-layout');
    const list = el('div', 'atom-list');
    const form = el('div', 'atom-form');
    const config = this.options.config();
    const selectedId = this.options.selectedId() ?? config.atoms[0]?.id;

    const toolbar = el('div', 'mini-toolbar');
    toolbar.append(
      button('新增原子', () => {
        const atom = newAtom(config);
        config.atoms.push(atom);
        this.options.select(atom.id);
        this.render();
        this.options.changed();
      }),
    );
    list.append(toolbar);

    for (const atom of config.atoms) {
      const row = button(
        atom.id,
        () => {
          this.options.select(atom.id);
          this.render();
        },
        'atom-row' + (atom.id === selectedId ? ' selected' : ''),
      );
      row.append(el('small', undefined, `${atom.slot} · ${atom.scope} · x${atom.weight}`));
      list.append(row);
    }

    const atom = config.atoms.find((item) => item.id === selectedId);
    if (!atom) {
      form.append(el('p', 'empty', '还没有叙事原子。新增一条开始编辑。'));
    } else {
      this.renderForm(form, atom);
    }
    layout.append(list, form);
    this.options.container.append(layout);
  }

  private renderForm(container: HTMLElement, atom: ChronicleAtom): void {
    const config = this.options.config();
    const actions = el('div', 'mini-toolbar');
    actions.append(
      button('复制', () => {
        let id = atom.id + '-copy';
        let index = 2;
        while (config.atoms.some((item) => item.id === id)) id = atom.id + '-copy-' + index++;
        const copy = structuredClone(atom);
        copy.id = id;
        config.atoms.push(copy);
        this.options.select(id);
        this.render();
        this.options.changed();
      }),
      button(
        '删除',
        () => {
          const index = config.atoms.indexOf(atom);
          config.atoms.splice(index, 1);
          this.options.select(config.atoms[Math.max(0, index - 1)]?.id);
          this.render();
          this.options.changed();
        },
        'danger',
      ),
    );
    container.append(actions);

    container.append(
      labelled(
        'id',
        input(atom.id, (value) => {
          atom.id = value;
          this.options.changed();
        }),
      ),
      labelled(
        'scope',
        select(optionalOptions(SCOPES).slice(1), atom.scope, (value) => {
          atom.scope = value as ChronicleScope;
          this.options.changed();
        }),
      ),
      labelled(
        'slot',
        select(optionalOptions(SLOTS).slice(1), atom.slot, (value) => {
          atom.slot = value as ChronicleSlot;
          this.options.changed();
        }),
      ),
      labelled(
        '权重',
        input(
          String(atom.weight),
          (value) => {
            atom.weight = Number(value) || 1;
            this.options.changed();
          },
          'number',
        ),
      ),
      labelled(
        '文案',
        textarea(
          atom.text,
          (value) => {
            atom.text = value;
            this.options.changed();
          },
          3,
        ),
      ),
    );

    const conditions = el('fieldset', 'condition-grid');
    conditions.append(el('legend', undefined, '条件（全部满足）'));
    const current = atom.when ?? {};
    const update = (): void => {
      atom.when = withoutEmpty(current);
      this.options.changed();
    };

    conditions.append(
      labelled(
        'roles',
        input(current.roles?.join(', ') ?? '', (value) => {
          const roles = value
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean);
          if (roles.length) current.roles = roles;
          else delete current.roles;
          update();
        }),
      ),
      labelled(
        'terrain',
        select(
          optionalOptions(['mountain', 'forest', 'water', 'farm'], {
            mountain: '山地',
            forest: '森林',
            water: '水域',
            farm: '农田',
          }),
          current.terrain ?? '',
          (value) => {
            setOptional(current, 'terrain', value);
            update();
          },
        ),
      ),
      labelled(
        'tier',
        select(
          optionalOptions(['city', 'town'], { city: '城市', town: '城镇' }),
          current.tier ?? '',
          (value) => {
            setOptional(current, 'tier', value);
            update();
          },
        ),
      ),
      labelled(
        'age',
        select(optionalOptions(BANDS), current.age ?? '', (value) => {
          setOptional(current, 'age', value);
          update();
        }),
      ),
      labelled(
        'activity',
        select(optionalOptions(BANDS), current.activity ?? '', (value) => {
          setOptional(current, 'activity', value);
          update();
        }),
      ),
      labelled(
        'references',
        select(optionalOptions(BANDS), current.references ?? '', (value) => {
          setOptional(current, 'references', value);
          update();
        }),
      ),
      labelled(
        'routeKind',
        select(
          optionalOptions(['reference', 'hierarchy'], {
            reference: '引用',
            hierarchy: '层级',
          }),
          current.routeKind ?? '',
          (value) => {
            setOptional(current, 'routeKind', value);
            update();
          },
        ),
      ),
      labelled(
        'landformKind',
        select(
          optionalOptions(LANDFORMS, { range: '山脉', river: '河流' }),
          current.landformKind ?? '',
          (value) => {
            setOptional(current, 'landformKind', value);
            update();
          },
        ),
      ),
    );
    container.append(conditions);
  }
}
