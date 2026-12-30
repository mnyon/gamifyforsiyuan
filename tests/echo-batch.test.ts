import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestVariants } from '../tools/studio/batch.js';
import { parsePack } from '../src/features/story/domain/StoryPack.js';

const pack = parsePack({
  kind: 'vast-soul',
  version: 1,
  name: '叶片',
  beats: [{ theme: 'press', words: '风把它吹过来了。', action: '她把叶子夹进书里。' }],
});
test('the optional batch tool sends only validated material to loopback and returns unchecked drafts', async () => {
  const draft = await suggestVariants(pack, 'local', async (url, init) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/generate');
    assert.equal(init?.redirect, 'error');
    const data = JSON.parse(String(init?.body));
    assert.equal(data.stream, false);
    assert.ok(data.prompt.endsWith(JSON.stringify(pack)));
    return Response.json({ response: JSON.stringify(pack) });
  });
  assert.equal(draft.kind, 'vast-draft');
  assert.equal(draft.fragments[0].include, false);
});
test('an extra scene, a different trigger or injected code is rejected before saving', async () => {
  for (const reply of [
    { ...pack, beats: [...pack.beats, ...pack.beats] },
    { ...pack, beats: [{ ...pack.beats[0], theme: 'threads' }] },
    { ...pack, script: 'bad' },
    { ...pack, beats: [{ ...pack.beats[0], words: 'https://example.invalid/' }] },
    { ...pack, beats: [{ ...pack.beats[0], action: '<script>bad</script>' }] },
  ]) {
    await assert.rejects(
      suggestVariants(pack, 'model', async () =>
        Response.json({ response: JSON.stringify(reply) }),
      ),
    );
  }
});
