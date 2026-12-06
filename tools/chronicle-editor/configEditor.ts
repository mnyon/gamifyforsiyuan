import type {
  ChronicleConfig,
  ChronicleLandformKind,
  ChronicleTemplateKey,
} from '../../src/features/world/application/chronicle/ChronicleConfig.js';
import { button, clear, el, labelled, textarea } from './dom.js';

const TEMPLATE_KEYS: readonly ChronicleTemplateKey[] = [
  'summary',
  'overview',
  'journey',
  'range',
  'river',
  'landmark',
  'closing',
];
const LANDFORMS: readonly ChronicleLandformKind[] = ['range', 'river'];

export function renderTemplates(
  container: HTMLElement,
  config: ChronicleConfig,
  changed: () => void,
): void {
  clear(container);
  for (const key of TEMPLATE_KEYS) {
    container.append(
      labelled(
        key,
        textarea(
          config.templates[key].join('\n'),
          (value) => {
            config.templates[key] = value
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean);
            changed();
          },
          5,
        ),
        'field wide-field',
      ),
    );
  }
}

export function renderNames(
  container: HTMLElement,
  config: ChronicleConfig,
  changed: () => void,
): void {
  clear(container);
  for (const kind of LANDFORMS) {
    const bank = config.nameBanks[kind];
    const section = el('section', 'bank');
    section.append(
      el('h3', undefined, kind === 'range' ? '山脉词库' : '河流词库'),
      labelled(
        '前缀',
        textarea(
          bank.prefix.join('\n'),
          (value) => {
            bank.prefix = value
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean);
            changed();
          },
          5,
        ),
      ),
      labelled(
        '后缀',
        textarea(
          bank.suffix.join('\n'),
          (value) => {
            bank.suffix = value
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean);
            changed();
          },
          5,
        ),
      ),
    );
    container.append(section);
  }
}

export function renderJson(
  container: HTMLElement,
  config: ChronicleConfig,
  apply: (text: string) => void,
): void {
  clear(container);
  const control = textarea(JSON.stringify(config, null, 2), () => undefined, 28);
  control.className = 'json-editor';
  const actions = el('div', 'mini-toolbar');
  actions.append(button('应用 JSON', () => apply(control.value)));
  container.append(actions, control);
}
