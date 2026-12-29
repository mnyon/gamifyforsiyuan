import type { CafeNoticeStore } from '../features/story/application/CafeChatPorts.js';
import type { StoryRoom } from '../features/story/presentation/StoryRoom.js';

/** Reflects her unread notice on the desktop lamp, dashboard entry and open visit. */
export class CafeNoticeUi {
  constructor(
    private readonly store: CafeNoticeStore | undefined,
    private readonly root: ShadowRoot,
    private readonly storyRoom?: StoryRoom,
  ) {
    const cafe = root.querySelector<HTMLButtonElement>('.cafe-entry');
    if (cafe && storyRoom) {
      cafe.hidden = false;
      cafe.onclick = () => void storyRoom.open();
    }
    this.refresh();
  }

  refresh(): void {
    let unread = false;
    try {
      unread = !!this.store?.read().pending;
    } catch {
      unread = false;
    }
    this.storyRoom?.setCafeNotice(unread);
    const entry = this.root.querySelector('.cafe-entry');
    entry?.classList.toggle('cafe-entry--notice', unread);
    const invitation = entry?.querySelector('.cafe-invitation');
    const text = unread ? '她有话想说' : '窗边留了座';
    if (invitation && invitation.textContent !== text) invitation.textContent = text;
  }

  deliver(pending: { text: string; expression: string }): Promise<boolean> {
    return this.storyRoom?.deliverCafeNotice(pending) ?? Promise.resolve(false);
  }
}
