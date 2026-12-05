import test from 'node:test';
import assert from 'node:assert/strict';
import content from '../src/presentation/pet-chat.json';
import {
  PET_CHAT_MAX_LENGTH,
  PET_CHAT_PHRASES,
  PhraseBag,
  petChatPhrases,
  validatePetChatContent,
} from '../src/presentation/PetChat.ts';

test('pet chat content is concise, normalized and unique', () => {
  assert.doesNotThrow(() => validatePetChatContent(content));
  const phrases = petChatPhrases(content);
  assert.ok(phrases.length > 0);
  assert.deepEqual(phrases, PET_CHAT_PHRASES);
  for (const phrase of phrases) {
    assert.ok(phrase.length > 0);
    assert.ok(Array.from(phrase).length <= PET_CHAT_MAX_LENGTH, phrase);
    assert.equal(phrase.trim(), phrase);
    assert.doesNotMatch(phrase, /\s{2,}/);
  }
  assert.equal(new Set(phrases).size, phrases.length);
});

test('pet chat ignores malformed, duplicate and overlong content', () => {
  assert.deepEqual(petChatPhrases(null), []);
  assert.deepEqual(petChatPhrases({ version: 2, phrases: ['hello'] }), []);
  assert.deepEqual(petChatPhrases({ version: 1, phrases: 'hello' }), []);
  assert.deepEqual(
    petChatPhrases({
      version: 1,
      phrases: ['  A   B  ', 'A B', '', 7, 'x'.repeat(PET_CHAT_MAX_LENGTH + 1)],
    }),
    ['A B'],
  );
});

test('pet chat validator rejects overlong and duplicate entries', () => {
  assert.throws(
    () => validatePetChatContent({ version: 1, phrases: ['x'.repeat(PET_CHAT_MAX_LENGTH + 1)] }),
    /超过/,
  );
  assert.throws(() => validatePetChatContent({ version: 1, phrases: ['same', 'same'] }), /重复/);
});

test('phrase bag uses every phrase before refilling without immediate repeats', () => {
  let seed = 7;
  const random = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  const bag = new PhraseBag(['a', 'b', 'c'], random);
  const counts = { a: 0, b: 0, c: 0 };
  let last: string | undefined;
  for (let index = 0; index < 60; index++) {
    const phrase = bag.next()!;
    assert.notEqual(phrase, last);
    last = phrase;
    counts[phrase as keyof typeof counts]++;
  }
  assert.deepEqual(counts, { a: 20, b: 20, c: 20 });
  assert.equal(new PhraseBag([]).next(), undefined);
});
