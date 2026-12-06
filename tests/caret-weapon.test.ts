import test from 'node:test';
import assert from 'node:assert/strict';
import { caretWeapon, caretWeaponSvg, type CaretWeapon } from '../src/presentation/caretWeapon.js';

test('caret weapons follow the official Habitica class keys', () => {
  assert.equal(caretWeapon('warrior'), 'sword');
  assert.equal(caretWeapon('rogue'), 'dagger');
  assert.equal(caretWeapon('wizard'), 'staff');
  assert.equal(caretWeapon('healer'), 'scepter');
  assert.equal(caretWeapon(undefined), 'spark');
  assert.equal(caretWeapon('adventurer'), 'spark');
});

test('every caret weapon finial carries the shared glowing gem', () => {
  const weapons: CaretWeapon[] = ['sword', 'dagger', 'staff', 'scepter', 'spark'];
  for (const weapon of weapons) {
    const svg = caretWeaponSvg(weapon);
    assert.match(svg, /^<svg/);
    assert.match(svg, /class="caret-gem"/);
    assert.doesNotMatch(svg, /<script|\son\w+=/i);
  }
});
