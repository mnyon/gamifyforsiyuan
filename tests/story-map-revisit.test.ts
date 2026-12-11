import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_STORY_CONTENT } from '../src/features/story/application/DefaultStoryContent.js';
import { parseStoryContent } from '../src/features/story/application/ParseStoryContent.js';
import { Story } from '../src/features/story/application/Story.js';
import { EMPTY_STORY_PROGRESS } from '../src/features/story/domain/StoryProgress.js';

const location = (pageId: string, title: string, childCount = 0) => ({
  pageId,
  title,
  regionId: 'notebook',
  incomingReferences: 0,
  childCount,
});

test('reported agreements leave read-only revisits on their own starting pages', async () => {
  const draft = structuredClone(DEFAULT_STORY_CONTENT);
  draft.partner.map.revisit = '还记得「{title}」的那句话吗？';
  const later = draft.partner.followUps?.[0];
  assert.ok(later);
  later.map.revisit = '你给「{title}」留了一个问题。';
  const content = parseStoryContent(draft);
  const anchor = location('a', '相遇页', 2);
  const firstPage = location('b', '续读页');
  const secondPage = location('c', '问题页');
  const locations = [anchor, firstPage, secondPage];
  let progress = EMPTY_STORY_PROGRESS;
  const store = {
    read: () => progress,
    update: async (change: (current: typeof progress) => typeof progress) => {
      progress = change(progress);
    },
  };
  const story = new Story(store, content);

  const first = story.map(locations)[0];
  assert.equal(first.anchor.pageId, anchor.pageId);
  await story.select(first, firstPage.pageId);
  assert.deepEqual(story.mapRevisits(locations), []);
  await story.choose('trail-partner', 'partner-asks-about-the-trail', 'report');
  const next = story.map(locations)[0];
  assert.equal(next.anchor.pageId, secondPage.pageId);
  await story.select(next, secondPage.pageId);
  assert.deepEqual(
    story.mapRevisits(locations).map(({ page }) => page.pageId),
    ['b'],
  );
  await story.choose('trail-partner', 'partner-asks-about-the-question', 'report', later.id);

  const reopened = new Story(store, content);
  const renamedPage = { ...firstPage, title: '新标题' };
  const before = progress;
  assert.deepEqual(reopened.mapRevisits([renamedPage, secondPage]), [
    { page: renamedPage, speaker: '旅伴', text: '还记得「新标题」的那句话吗？' },
    { page: secondPage, speaker: '旅伴', text: '你给「问题页」留了一个问题。' },
  ]);
  assert.deepEqual(reopened.mapRevisits([anchor]), []);
  assert.strictEqual(progress, before);
});

test('a revisit line can be omitted, and explicitly blank copy fails validation', () => {
  const draft = structuredClone(DEFAULT_STORY_CONTENT);
  delete draft.partner.map.revisit;
  assert.equal(parseStoryContent(draft).partner.map.revisit, undefined);
  draft.partner.map.revisit = ' ';
  assert.throws(() => parseStoryContent(draft), /partner\.map\.revisit.*请填写文字/);
});
