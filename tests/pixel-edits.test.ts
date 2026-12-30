import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyFix } from '../tools/pixel-audit.js';

test('the production portrait entry routes validated edits to the matching part only', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'portrait-edits-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const base = 'src/features/story/application/characters/cafeRegularV2';
  const entry = path.join(root, 'cafeRegularV2.ts');
  const parts = path.join(root, 'cafeRegularV2');
  fs.copyFileSync(base + '.ts', entry);
  fs.cpSync(base, parts, { recursive: true });
  const read = (file: string) => fs.readFileSync(file, 'utf8');
  const avatar = path.join(parts, 'avatar.ts');
  const face = path.join(parts, 'face-quiet.ts');
  const original = read(avatar);
  const edits = [
    { part: 'avatar', x: 0, y: 0, glyph: 'h' },
    { part: 'face-quiet', x: 0, y: 0, glyph: 'H' },
  ];
  assert.throws(() => applyFix(entry, [edits[0], { ...edits[1], y: 9999 }]));
  assert.equal(read(avatar), original);
  assert.equal(applyFix(entry, edits), 2);
  assert.equal(read(entry), read(base + '.ts'));
  assert.equal(read(avatar), original.replace(/(avatar: \[\s*')./, '$1h'));
  assert.equal(read(face), read(base + '/face-quiet.ts').replace(/('face-quiet': \[\s*')./, '$1H'));
  assert.equal(applyFix(avatar, [{ ...edits[0], glyph: 'a' }]), 1);
  assert.match(read(avatar), /avatar: \[\s*'a/);
});
