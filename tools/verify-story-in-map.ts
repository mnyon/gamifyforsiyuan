// Story scenarios for the map browser harness, using its fictional notes and workspace stores.
import assert from 'node:assert/strict';
import path from 'node:path';
import type { Page } from 'playwright-core';

interface StoryMapFixture {
  pages: readonly { id: string; title: string }[];
  notebooks: string[];
  partnerAnchor: { id: string; title: string };
  previewDirectory: string;
}

interface StoryMapWindow {
  __remountMapView(workspace?: string): void;
  __mapOpenedNotes: string[];
  __allowMapNoteOpening(allowed: boolean): void;
}

export async function verifyStoryInMap(
  page: Page,
  { pages, notebooks, partnerAnchor, previewDirectory }: StoryMapFixture,
): Promise<void> {
  const panel = page.locator('.map-panel');
  const stage = panel.locator('.map-stage');
  const remount = (workspace?: string) =>
    page.evaluate((key) => (window as unknown as StoryMapWindow).__remountMapView(key), workspace);
  const lastOpenedNote = () =>
    page.evaluate(() => (window as unknown as StoryMapWindow).__mapOpenedNotes.at(-1));
  const openedNoteCount = () =>
    page.evaluate(() => (window as unknown as StoryMapWindow).__mapOpenedNotes.length);
  const waitForNoteOpening = (previousCount: number) =>
    page.waitForFunction(
      (count) => (window as unknown as StoryMapWindow).__mapOpenedNotes.length === count + 1,
      previousCount,
    );
  const allowNoteOpening = (allowed: boolean) =>
    page.evaluate(
      (value) => (window as unknown as StoryMapWindow).__allowMapNoteOpening(value),
      allowed,
    );
  await panel.locator('[data-close]').click();
  const lamp = page.getByRole('button', { name: '进入咖啡屋' });
  const room = page.getByRole('dialog', { name: '咖啡屋' });
  const regular = room.getByRole('button', { name: '和窗边的常客交谈' });
  const sheep = room.getByRole('button', { name: '和羊女士交谈' });
  const partner = room.getByRole('button', { name: '和旅伴交谈' });
  const secondCup = room.locator('.story-prop[src$="story-second-cup.png"]');
  const cafeEntry = page.getByRole('button', { name: '去咖啡屋' });
  assert.equal(await page.locator('.settings').isVisible(), false);
  await cafeEntry.press('Enter');
  await sheep.click();
  await room.getByText('我在叠餐巾。', { exact: false }).waitFor();
  assert.equal(await room.locator('.story-speaker').textContent(), '羊女士');
  await partner.click();
  await room.getByText('这边暖一点。我把椅子挪过来了，来坐吧。').waitFor();
  assert.equal(await room.locator('.story-speaker').textContent(), '旅伴');
  const cafeOpenNote = room.getByRole('button', { name: '打开起点笔记' });
  assert.equal(await cafeOpenNote.count(), 0);
  await regular.click();
  await room.getByText('这边还有个空位。').waitFor();
  assert.match((await regular.locator('img').getAttribute('src')) ?? '', /story-regular-looking/);
  await room.getByRole('button', { name: '再坐一会儿' }).click();
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByRole('button', { name: '收起对话' }).click();
  assert.equal(await secondCup.count(), 0);
  await regular.click();
  await room.getByText('这边还有个空位。').waitFor();
  await room
    .locator('img')
    .evaluateAll((images) =>
      Promise.all(images.map((image) => (image as HTMLImageElement).decode())),
    );
  await room.screenshot({ path: path.join(previewDirectory, 'story-cafe-first.png') });
  await room.getByRole('button', { name: '出门' }).click();
  assert.equal(
    await cafeEntry.evaluate(
      (control) => control === (control.getRootNode() as ShadowRoot).activeElement,
    ),
    true,
  );
  await page.locator('.map-toggle').click();
  const avatar = stage.getByRole('button', { name: '查看羊女士' });
  const marker = stage.locator('[data-story-visitor="map-visitor"]');
  const partnerAvatar = stage.getByRole('button', { name: '查看旅伴' });
  const partnerMarker = stage.locator('[data-story-visitor="trail-partner"]');
  const strongestPage = pages.at(-1)!;
  assert.equal(await marker.getAttribute('data-anchor-page-id'), strongestPage.id);
  await avatar.locator('img').evaluate((image: HTMLImageElement) => image.decode());
  await avatar.click();
  await avatar.getByText('羊女士', { exact: true }).waitFor();
  await panel.getByText(`好几处引用都指向「${strongestPage.title}」。`, { exact: false }).waitFor();
  const sheepAgreement = panel.getByText('把这一页的一小段压缩一下，至少减少 40 字，意思不变。');
  await sheepAgreement.waitFor();
  const startingPage = panel.getByRole('combobox', { name: '选一篇起点笔记' });
  assert.equal(await startingPage.inputValue(), strongestPage.id);
  assert.equal(await partnerMarker.getAttribute('data-anchor-page-id'), partnerAnchor.id);
  await partnerAvatar.getByText('旅伴', { exact: true }).waitFor({ state: 'visible' });
  await partnerAvatar.click();
  await panel.getByText(`我走到「${partnerAnchor.title}」`, { exact: false }).waitFor();
  assert.equal(await panel.locator('.map-story-card .story-speaker').textContent(), '旅伴');
  assert.equal(await avatar.getAttribute('aria-expanded'), 'false');
  assert.equal(await partnerAvatar.getAttribute('aria-expanded'), 'true');
  assert.equal(await startingPage.inputValue(), partnerAnchor.id);
  const agreementCopy = '在这页里删掉一个已经多余或重复的块。文本、列表项或空块都可以。';
  const agreement = panel.getByText(agreementCopy);
  await agreement.waitFor();
  const availablePages = await startingPage
    .locator('option')
    .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
  const partnerPage = pages.find(
    (note) => note.id !== partnerAnchor.id && availablePages.includes(note.id),
  );
  assert.ok(partnerPage, 'The map offers a visible starting page beside the encounter anchor');
  const revisit = stage.getByRole('button', { name: `重访「${partnerPage.title}」的旧约定` });
  const revisitLine = panel.getByText(`又走到「${partnerPage.title}」了。`, { exact: false });
  await startingPage.selectOption(partnerPage.id);
  await panel.getByRole('button', { name: '就从这页开始' }).click();
  await panel.getByText('好，我记住这条路了。', { exact: false }).waitFor();
  const openStartingNote = panel.getByRole('button', {
    name: `打开起点笔记「${partnerPage.title}」`,
  });
  await agreement.waitFor();
  await openStartingNote.click();
  assert.equal(await lastOpenedNote(), partnerPage.id);
  assert.equal(await revisit.count(), 0);
  await panel.locator('.map-story-card').screenshot({
    path: path.join(previewDirectory, 'story-map-agreement.png'),
  });
  await avatar.click();
  assert.equal(await startingPage.inputValue(), strongestPage.id);
  await panel.getByRole('button', { name: '就从这页开始' }).click();
  await panel.getByText('好，就从这一页开始。等你想歇歇了，到屋里找我。').waitFor();
  await sheepAgreement.waitFor();
  const setNotebooks = (notebookIds: string[]) =>
    page.evaluate((ids) => {
      (
        window as unknown as { __gamifyMapDev: { setFilters(notebooks: string[]): void } }
      ).__gamifyMapDev.setFilters(ids);
    }, notebookIds);
  await setNotebooks([notebooks[0]]);
  await panel.locator('.map-status').filter({ hasText: '3 篇笔记' }).waitFor();
  assert.equal(await avatar.count(), 0);
  assert.equal(await partnerMarker.getAttribute('data-anchor-page-id'), partnerAnchor.id);
  await setNotebooks([notebooks[1]]);
  await avatar.waitFor();
  assert.equal(await partnerAvatar.count(), 0);
  await setNotebooks(notebooks);
  await avatar.waitFor();
  await partnerAvatar.waitFor();
  assert.equal(await marker.getAttribute('data-anchor-page-id'), strongestPage.id);
  // Regenerate through the full open path so it saves a fresh fingerprint cache entry.
  await page.evaluate(async () => {
    const { mapPanel } = (
      window as unknown as { __mapView: { mapPanel: { open(force: boolean): Promise<void> } } }
    ).__mapView;
    await mapPanel.open(true);
  });
  assert.equal(await marker.getAttribute('data-anchor-page-id'), strongestPage.id);
  await panel.locator('[data-fullscreen]').click();
  await panel.locator('[data-close]').click();
  await page.locator('.map-toggle').click();
  await avatar.click();
  await panel.getByText('我还记得我们挑的那一页。待会儿到屋里坐吧。').waitFor();

  await lamp.click();
  await partner.click();
  await room.getByText(agreementCopy).waitFor();
  const beforeFirstNote = await openedNoteCount();
  await allowNoteOpening(false);
  await cafeOpenNote.click();
  await room.getByText('暂时无法打开这篇笔记。').waitFor();
  assert.equal(await openedNoteCount(), beforeFirstNote);
  assert.ok(await panel.isVisible());
  await allowNoteOpening(true);
  await cafeOpenNote.click();
  await waitForNoteOpening(beforeFirstNote);
  await room.waitFor({ state: 'hidden' });
  await panel.waitFor({ state: 'hidden' });
  assert.equal(await lastOpenedNote(), partnerPage.id);
  await lamp.click();
  await partner.click();
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByRole('button', { name: '我想先坐一会儿' }).click();
  await room.getByText('好。我坐旁边。等你想说的时候再说。').waitFor();
  await room.getByRole('button', { name: '出门' }).click();
  await page.locator('.map-toggle').click();
  await partnerAvatar.click();
  await openStartingNote.waitFor();
  await agreement.waitFor();
  assert.equal(await revisit.count(), 0);
  await panel.locator('[data-close]').click();
  await page.evaluate(() => {
    const editable = document.createElement('div');
    editable.className = 'protyle-wysiwyg';
    editable.contentEditable = 'true';
    editable.textContent = '一段未完成的笔记';
    document.body.append(editable);
    editable.focus();
    document.getSelection()?.selectAllChildren(editable);
  });
  await lamp.click();
  await partner.click();
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByRole('button', { name: '我删好了' }).click();
  await room.getByText('那页清出来一块地方。', { exact: false }).waitFor();
  assert.equal(await room.getByRole('button', { name: '我想再一起走一段' }).count(), 0);
  assert.equal(await room.getByText('新约定', { exact: false }).count(), 0);
  assert.equal(await cafeOpenNote.count(), 0);
  await sheep.click();
  await sheep.locator('img').evaluate((image: HTMLImageElement) => image.decode());
  assert.match((await sheep.locator('img').getAttribute('src')) ?? '', /story-sheep-seated/);
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByRole('button', { name: '我想先坐一会儿' }).click();
  await room.getByText('好，先坐。我也正想把手上的活儿放一放。').waitFor();
  await room.getByRole('button', { name: '收起对话' }).click();
  await sheep.click();
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByRole('button', { name: '我精简好了' }).click();
  await room.getByText('理出来了呀。好，我把这页的书签夹好。来坐吧。').waitFor();
  assert.match((await sheep.locator('img').getAttribute('src')) ?? '', /story-sheep-smiling/);
  await sheep.locator('img').evaluate((image: HTMLImageElement) => image.decode());
  await room.screenshot({ path: path.join(previewDirectory, 'story-sheep-room.png') });
  await page.keyboard.press('Escape');
  assert.ok(await room.isVisible());
  await page.keyboard.press('Escape');
  await room.waitFor({ state: 'hidden' });
  await page.waitForFunction(
    () =>
      document.activeElement?.classList.contains('protyle-wysiwyg') &&
      document.getSelection()?.toString() === '一段未完成的笔记',
  );
  await remount();
  await page.locator('.map-toggle').click();
  await panel.locator('.map-status').filter({ hasText: '已从缓存加载' }).waitFor();
  assert.equal(await marker.getAttribute('data-anchor-page-id'), strongestPage.id);
  await avatar.click();
  await panel.getByText('这段我们收紧了。下次翻到这里，应该更容易读完。').waitFor();
  await panel.locator('[data-close]').click();
  await lamp.click();
  await partner.click();
  await room.getByText('上次那一页，我还记得。', { exact: false }).waitFor();
  await room.getByRole('button', { name: '今天就在这里坐坐' }).click();
  await room.getByText('好。我把杯子往里挪一点，给你腾个地方。').waitFor();
  assert.equal(await room.getByText('新约定', { exact: false }).count(), 0);
  await room.getByRole('button', { name: '出门' }).click();
  await lamp.click();
  await partner.click();
  await room.getByRole('button', { name: '我想再一起走一段' }).click();
  await room.getByText('找我头像旁的「新约定」', { exact: false }).waitFor();
  await room.getByRole('button', { name: '收起对话' }).click();
  await sheep.click();
  await room.getByText('那一页我记得。今天先歇一会儿？我给你留了个位子。').waitFor();
  await room.getByRole('button', { name: '出门' }).click();
  await page.locator('.map-toggle').click();
  await partnerAvatar.getByText('新约定').waitFor();
  const nextAnchor = await partnerMarker.getAttribute('data-anchor-page-id');
  assert.notEqual(nextAnchor, partnerAnchor.id);
  assert.notEqual(nextAnchor, partnerPage.id);
  const host = page.locator('#gamify-for-siyuan-view');
  await host.evaluate((element: HTMLElement) => (element.dataset.theme = 'light'));
  await revisit.click();
  await revisitLine.waitFor();
  assert.equal(
    await revisitLine.evaluate((line) => getComputedStyle(line).color),
    'rgb(250, 235, 208)',
  );
  assert.equal(
    await revisit.evaluate((button) => button.parentElement?.getAttribute('data-anchor-page-id')),
    partnerPage.id,
  );
  assert.equal(await startingPage.count(), 0);
  await openStartingNote.click();
  assert.equal(await lastOpenedNote(), partnerPage.id);
  await panel.locator('.map-story-card').screenshot({
    path: path.join(previewDirectory, 'story-map-revisit.png'),
  });
  await host.evaluate((element: HTMLElement) => delete element.dataset.theme);
  await partnerAvatar.click();
  assert.equal(await revisit.getAttribute('aria-expanded'), 'false');
  const nextAgreement = panel.getByText('把这页的一段话压短，至少减少 40 字，保留原意。');
  await nextAgreement.waitFor();
  await panel.locator('.map-story-card').screenshot({
    path: path.join(previewDirectory, 'story-map-follow-up.png'),
  });
  const nextPage = pages.find(({ id }) => id === nextAnchor);
  assert.ok(nextPage);
  assert.equal(await startingPage.inputValue(), nextPage.id);
  assert.equal(await startingPage.locator(`option[value="${partnerPage.id}"]`).count(), 0);
  await panel.getByRole('button', { name: '就从这页开始' }).click();
  await partnerAvatar.getByText('新约定').waitFor({ state: 'hidden' });
  await panel.getByRole('button', { name: `打开起点笔记「${nextPage.title}」` }).click();
  assert.equal(await lastOpenedNote(), nextPage.id);
  await panel.locator('[data-close]').click();
  await lamp.click();
  await partner.click();
  await room.getByText('把这页的一段话压短，至少减少 40 字，保留原意。').waitFor();
  const beforeSecondNote = await openedNoteCount();
  await cafeOpenNote.click();
  await waitForNoteOpening(beforeSecondNote);
  await room.waitFor({ state: 'hidden' });
  assert.equal(await lastOpenedNote(), nextPage.id);
  await lamp.click();
  await partner.click();
  await room.getByRole('button', { name: '我压缩好了' }).click();
  await room.getByText('句子短一点，路也会清楚一点。', { exact: false }).waitFor();
  await room.getByRole('button', { name: '出门' }).click();
  await remount();
  await page.locator('.map-toggle').click();
  await partnerAvatar.click();
  assert.equal(await partnerMarker.getAttribute('data-anchor-page-id'), nextAnchor);
  assert.equal(await partnerAvatar.getByText('新约定').count(), 0);
  await panel.getByText('那段已经收紧了。', { exact: false }).waitFor();
  await revisit.click();
  await revisitLine.waitFor();
  await panel.locator('[data-close]').click();
  await lamp.click();
  await partner.click();
  await room.getByText('句子短一点，路也会清楚一点。', { exact: false }).waitFor();
  await regular.click();
  await room.getByText('这边还有个空位。').waitFor();
  await room.getByRole('button', { name: '再坐一会儿' }).click();
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByRole('button', { name: '那就再等一盏灯' }).click();
  await room.getByText('嗯。下次你来，这个位子也留给你。').waitFor();
  assert.equal(await secondCup.count(), 0);
  await room.getByRole('button', { name: '出门' }).click();
  await remount();
  await lamp.click();
  await secondCup.waitFor({ state: 'visible' });
  assert.match((await regular.locator('img').getAttribute('src')) ?? '', /story-regular-smiling/);
  await regular.click();
  await room.getByText('还是坐这儿吗？').waitFor();
  await room
    .locator('img')
    .evaluateAll((images) =>
      Promise.all(images.map((image) => (image as HTMLImageElement).decode())),
    );
  await room.screenshot({ path: path.join(previewDirectory, 'story-cafe-reunion.png') });
  await page.setViewportSize({ width: 390, height: 740 });
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByText('我多拿了一个杯子。刚才在想，要是你正好来了呢。').waitFor();
  await room.getByRole('button', { name: '那我就坐这儿了' }).click();
  await room.getByText('我刚才在想，等你来了该怎么打招呼。', { exact: false }).waitFor();
  assert.match((await regular.locator('img').getAttribute('src')) ?? '', /story-regular-quiet/);
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByText('你来，我挺高兴的。', { exact: false }).waitFor();
  assert.match((await regular.locator('img').getAttribute('src')) ?? '', /story-regular-smiling/);
  const narrowRoom = await room.boundingBox();
  assert.ok(narrowRoom && narrowRoom.x >= 0 && narrowRoom.x + narrowRoom.width <= 390);
  await room.screenshot({ path: path.join(previewDirectory, 'story-cafe-narrow.png') });
  await room.getByRole('button', { name: '出门' }).click();

  await page.setViewportSize({ width: 1280, height: 1000 });
  await remount('verify-map-sheep-first');
  await page.locator('.map-toggle').click();
  await partnerAvatar.getByText('旅伴', { exact: true }).waitFor({ state: 'visible' });
  await partnerAvatar.click();
  await panel.getByText(`我走到「${partnerAnchor.title}」`, { exact: false }).waitFor();
  await panel.getByText('我常坐在咖啡屋的炉边', { exact: false }).waitFor();
  await panel.locator('[data-close]').click();
  await lamp.click();
  await partner.click();
  await room.getByText('这边暖一点。我把椅子挪过来了，来坐吧。').waitFor();
  await room.getByRole('button', { name: '出门' }).click();

  await page.locator('.map-toggle').click();
  await avatar.click();
  await panel.getByRole('button', { name: '就从这页开始' }).click();
  await panel.getByText('好，就从这一页开始。等你想歇歇了，到屋里找我。').waitFor();
  await panel.locator('[data-close]').click();
  await lamp.click();
  await sheep.click();
  await room.getByText('我把本子带进来了。外头那条路，我还记得。').waitFor();
  await room.getByRole('button', { name: '收起对话' }).click();
  await regular.click();
  await room.getByText('这边还有个空位。').waitFor();
  assert.equal(await secondCup.count(), 0);
  await room.getByRole('button', { name: '出门' }).click();

  // A remembered anchor can be shared even when the roles use different placement signals.
  await page.evaluate((anchorPageId) => {
    localStorage.setItem(
      'verify-map-shared-anchor:story',
      JSON.stringify({
        version: 3,
        encounters: {
          'trail-partner': { anchorPageId, pageId: anchorPageId, reported: false },
        },
        completedConversations: [],
      }),
    );
  }, strongestPage.id);
  await remount('verify-map-shared-anchor');
  await page.locator('.map-toggle').click();
  assert.equal(await marker.getAttribute('data-anchor-page-id'), strongestPage.id);
  assert.equal(await partnerMarker.getAttribute('data-anchor-page-id'), strongestPage.id);
  assert.notEqual(await marker.getAttribute('y'), await partnerMarker.getAttribute('y'));
  await partnerAvatar.click();
  await panel.getByText('我们挑的路还在这儿。想歇脚的话，我在屋里。').waitFor();
  await avatar.click();
  await panel.getByText(`好几处引用都指向「${strongestPage.title}」。`, { exact: false }).waitFor();
  await panel.locator('[data-close]').click();
}
