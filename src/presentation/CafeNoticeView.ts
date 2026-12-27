import type { CafeNoticeStore } from '../features/story/application/CafeChatPorts.js';
import type { StoryRoom } from '../features/story/presentation/StoryRoom.js';

/** Reflects her unread notice on the desktop lamp, mobile entry and open visit. */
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
    this.root
      .querySelector<HTMLElement>('.cafe-entry')
      ?.classList.toggle('cafe-entry--notice', unread);
  }

  deliver(pending: { text: string; expression: string }): Promise<boolean> {
    return this.storyRoom?.deliverCafeNotice(pending) ?? Promise.resolve(false);
  }
}
