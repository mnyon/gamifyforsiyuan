// Single registry of platform knowledge. When a mobile issue surfaces, start
// here: detection, capabilities and WebView quirks are enumerated in one file.
// Probe capabilities, never sniff user agents. The presentation layer reads
// the .mobile class projection applied by the composition root instead of
// importing this module (no upward dependency).
import * as siyuan from 'siyuan';

/** Official frontend label, kept safe for diagnostics and capability decisions. */
export function frontendKind(): string {
  try {
    return siyuan.getFrontend();
  } catch {
    return 'unknown';
  }
}

/** SiYuan's official frontend detection: mobile app and mobile browser. */
export function isMobileFrontend(): boolean {
  return ['mobile', 'browser-mobile'].includes(siyuan.getFrontend());
}

/** Open in the running SiYuan client, including when it is hosted in a browser. */
export function openSiYuanBlock(app: siyuan.Plugin['app'], id: string): boolean {
  const globalOpen = (globalThis as { openTabById?: (id: string) => void }).openTabById;
  if (typeof globalOpen === 'function') {
    globalOpen(id);
    return true;
  }
  if (typeof siyuan.openTabById === 'function') {
    siyuan.openTabById(id);
    return true;
  }
  if (isMobileFrontend()) {
    if (typeof siyuan.openMobileFileById !== 'function') return false;
    void siyuan.openMobileFileById(app, id);
    return true;
  }
  if (typeof siyuan.openTab !== 'function') return false;
  siyuan.openTab({ app, doc: { id, action: ['cb-get-hl'] } });
  return true;
}

/** Some mobile WebViews do not expose Web Locks; without them we assume a
 * single active window and keep the plugin usable. */
export function supportsWebLocks(): boolean {
  return !!navigator.locks;
}

/** Probe whether local storage accepts writes (diagnostics keep an in-memory fallback). */
export function storageAvailable(key: string): boolean {
  try {
    localStorage.setItem(key, '1');
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** SiYuan may leave its presentation class behind after unchecking a task on
 * a mobile WebView. Follow the explicit blank marker without editing notes. */
export const MOBILE_TASK_QUIRK_CSS =
  '.protyle-wysiwyg .li[data-type="NodeListItem"][data-subtype="t"][data-task=" "].protyle-task--done > div[data-node-id].p { color: inherit; text-decoration: none; }';

export function applyMobileTaskQuirk(): HTMLStyleElement {
  const style = document.createElement('style');
  style.textContent = MOBILE_TASK_QUIRK_CSS;
  document.head.append(style);
  return style;
}
