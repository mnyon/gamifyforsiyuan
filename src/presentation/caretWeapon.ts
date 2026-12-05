export type CaretWeapon = 'sword' | 'dagger' | 'staff' | 'scepter' | 'spark';

export function caretWeapon(className: unknown): CaretWeapon {
  switch (className) {
    case 'warrior':
      return 'sword';
    case 'rogue':
      return 'dagger';
    case 'wizard':
      return 'staff';
    case 'healer':
      return 'scepter';
    default:
      return 'spark';
  }
}

const svg: Record<CaretWeapon, string> = {
  sword: `<svg viewBox="0 0 20 20" aria-hidden="true">
    <rect x="9.2" y="1" width="1.6" height="8" rx=".8" fill="#cdbd98"/>
    <circle cx="10" cy="2.2" r="2.1" class="caret-gem"/>
    <rect x="3" y="9" width="14" height="1.8" rx=".9" fill="#cdbd98"/>
    <path d="M10 11v9" stroke="#e8dcc1" stroke-width="1" opacity=".55"/>
  </svg>`,
  dagger: `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M10 1l2.3 2.3L10 5.6 7.7 3.3z" class="caret-gem"/>
    <rect x="9.2" y="5" width="1.6" height="5" rx=".8" fill="#cdbd98"/>
    <path d="M5 9.5q5 2.6 10 0" fill="none" stroke="#cdbd98" stroke-width="1.5"/>
    <circle cx="10" cy="10" r="1.2" class="caret-gem"/>
    <path d="M10 10v10" stroke="#e8dcc1" stroke-width="1" opacity=".55"/>
  </svg>`,
  staff: `<svg viewBox="0 0 20 20" aria-hidden="true">
    <circle cx="10" cy="7.5" r="5.2" fill="none" stroke="#cdbd98" stroke-width="1.3"/>
    <circle cx="10" cy="7.5" r="3.4" class="caret-gem"/>
    <path d="M5.4 11.3q4.6 3 9.2 0" fill="none" stroke="#cdbd98" stroke-width="1.1"/>
    <path d="M10 13v7" stroke="#cdbd98" stroke-width="1.2"/>
  </svg>`,
  scepter: `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M10 1l4 4-4 4-4-4z" fill="none" stroke="#cdbd98" stroke-width="1.2"/>
    <path d="M10 3.4l2 1.8-2 1.8-2-1.8z" class="caret-gem"/>
    <path d="M10 9v11" stroke="#cdbd98" stroke-width="1.2"/>
    <circle cx="10" cy="12.3" r="1.2" class="caret-gem"/>
  </svg>`,
  spark: `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M10 1.8l1.3 5.1 4.8 1.3-4.8 1.2-1.3 5.2-1.2-5.2L4 8.2l4.8-1.3z" class="caret-gem"/>
  </svg>`,
};

export function caretWeaponSvg(weapon: CaretWeapon): string {
  return svg[weapon];
}
