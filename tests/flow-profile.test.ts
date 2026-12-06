import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FLOW_PROFILE_ID,
  FLOW_PROFILES,
  resolveFlowProfile,
} from '../src/presentation/flow/profiles.js';

test('flow profiles expose complete dark and light palettes with ordered ranges', () => {
  assert.ok(FLOW_PROFILES.length >= 3);
  for (const profile of FLOW_PROFILES) {
    assert.match(profile.id, /^[a-z][a-z-]+$/);
    for (const theme of [profile.dark, profile.light]) {
      assert.equal(theme.background.length, 3);
      for (const color of [
        ...theme.background,
        theme.glow,
        theme.deep,
        theme.mid,
        theme.highlight,
        theme.accent,
        theme.shadow,
      ])
        assert.match(color, /^#[0-9a-f]{6}$/i);
    }
    for (const range of Object.values(profile.motion)) assert.ok(range.min <= range.max);
  }
});

test('unknown or missing profile ids resolve to the default profile', () => {
  assert.equal(resolveFlowProfile(DEFAULT_FLOW_PROFILE_ID).id, DEFAULT_FLOW_PROFILE_ID);
  assert.equal(resolveFlowProfile('missing').id, DEFAULT_FLOW_PROFILE_ID);
  assert.equal(resolveFlowProfile().id, DEFAULT_FLOW_PROFILE_ID);
});
