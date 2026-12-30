import { toggleRightDock, type Plugin } from 'siyuan';
import { HABITICA_ICON } from '../presentation/icon.js';
import type { GamifyView } from '../presentation/GamifyView.js';

interface NavigationHost extends Pick<
  Plugin,
  'name' | 'setting' | 'addDock' | 'addIcons' | 'addTopBar'
> {
  disposed: boolean;
  isMobile: boolean;
  view: Pick<GamifyView, 'card' | 'close' | 'settings'>;
  dockClick?: (event: MouseEvent) => void;
  open(entry?: HTMLElement): void;
}

// The shutdown path removes the capture listener by its original identity.
export function registerNavigation(host: NavigationHost) {
  host.addIcons(
    HABITICA_ICON.replace('<svg ', '<symbol id="iconGamifyHabitica" ').replace(
      '</svg>',
      '</symbol>',
    ),
  );
  if (!host.isMobile) {
    host.dockClick = (event) => {
      const entry = (event.target instanceof Element ? event.target : null)?.closest<HTMLElement>(
        '.dock__item',
      );
      if (entry?.getAttribute('data-type') !== host.name + 'companion' || event.button > 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (host.view.card.hidden) host.open(entry);
      else host.view.close();
    };
    document.addEventListener('click', host.dockClick, true);
    host.addDock({
      type: 'companion',
      config: {
        position: 'RightBottom',
        size: { width: 0, height: 0 },
        icon: 'iconGamifyHabitica',
        title: 'Gamify for SiYuan',
        show: false,
      },
      data: {},
      init() {
        queueMicrotask(() => {
          if (!host.disposed) toggleRightDock(false);
        });
      },
    });
  } else {
    host.addTopBar({
      icon: 'iconGamifyHabitica',
      title: 'Gamify for SiYuan',
      position: 'right',
      callback: () => host.open(),
    });
  }
  host.setting = {
    open: () => {
      host.open();
      host.view.settings(true);
    },
  };
}
