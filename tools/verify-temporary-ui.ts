import type { Locator } from 'playwright-core';

/** Exercise a preserved internal control whose user-facing entry is temporarily hidden. */
export async function activateTemporarilyHidden(control: Locator): Promise<void> {
  await control.evaluate((element) => (element as HTMLElement).click());
}
