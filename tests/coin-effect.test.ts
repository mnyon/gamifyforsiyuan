import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  COIN_SELECTORS,
  COIN_TIMING,
  coinDestination,
  coinLanes,
  coinLifetimeMs,
} from '../src/presentation/CoinEffect.js';

test('coin lanes are a fixed, deterministic fan of at most sixteen coins', () => {
  const lanes = coinLanes();
  assert.equal(lanes.length, 16);
  assert.equal(COIN_TIMING.maxCoins, 16);
  assert.deepEqual(coinLanes(0), []);
  assert.equal(coinLanes(2.7).length, 2);

  // Lane 0 sits at radius 32 and is lifted by 45px.
  assert.equal(lanes[0].burstX, 32);
  assert.equal(lanes[0].burstY, -45);
  assert.equal(lanes[0].delayMs, 0);
  // Radius cycles through five rings: 32, 44, 56, 68, 80.
  assert.deepEqual(
    lanes.slice(0, 5).map((lane) => Math.round(Math.hypot(lane.burstX, lane.burstY + 45))),
    [32, 44, 56, 68, 80],
  );
  // Every lane is staggered by one step, so coins never fire in unison.
  lanes.forEach((lane, index) => assert.equal(lane.delayMs, index * COIN_TIMING.staggerMs));
  // Lane order must be stable: identical input, identical output.
  assert.deepEqual(coinLanes(), lanes);
});

test('a coin lives until its own animation ends plus the cleanup margin', () => {
  const lanes = coinLanes();
  assert.equal(coinLifetimeMs(lanes[0]), COIN_TIMING.flightMs + COIN_TIMING.cleanupMarginMs);
  assert.ok(coinLifetimeMs(lanes.at(-1)!) > coinLifetimeMs(lanes[0]));
  assert.ok(
    coinLifetimeMs(lanes.at(-1)!) >= COIN_TIMING.flightMs + COIN_TIMING.staggerMs * 15,
    'cleanup must never cut a staggered coin short',
  );
});

test('the loot label and the counter flash keep their original order', () => {
  // The counter only lights up after the coins have finished their flight, so
  // retiming the flight has to move the flash delay with it.
  assert.ok(COIN_TIMING.flashDelayMs + COIN_TIMING.flashMs >= COIN_TIMING.flightMs);
  assert.ok(
    COIN_TIMING.lootMs < coinLifetimeMs(coinLanes().at(-1)!),
    'loot label is cleaned up independently of the coins',
  );
});

test('coin destination falls back to the bottom-right corner without a box', () => {
  const saved = {
    width: globalThis.innerWidth,
    height: globalThis.innerHeight,
    document: (globalThis as { document?: unknown }).document,
  };
  Object.assign(globalThis, {
    innerWidth: 1000,
    innerHeight: 800,
    document: { querySelector: () => null },
  });
  try {
    assert.deepEqual(coinDestination(null), { x: 975, y: 740 });
  } finally {
    Object.assign(globalThis, saved);
    if (saved.document === undefined) delete (globalThis as { document?: unknown }).document;
  }
});

test('the coin stylesheet is bundled with the plugin CSS and reads the shared clocks', () => {
  const css = fs.readFileSync('src/presentation/styles.coin.css', 'utf8');
  for (const selector of [COIN_SELECTORS.loot, COIN_SELECTORS.coin]) {
    assert.ok(css.includes(selector), selector);
    const base = [
      'styles.shell.css',
      'styles.controls.css',
      'styles.scene.css',
      'styles.avatar.css',
      'styles.adventure.css',
      'styles.adventure.details.css',
      'styles.layout.css',
    ]
      .map((file) => fs.readFileSync('src/presentation/' + file, 'utf8'))
      .join('\n');
    assert.ok(base.includes(selector) === false);
  }
  for (const name of [COIN_SELECTORS.toast, 'coin-collect', 'coin-spin', 'loot-rise'])
    assert.ok(css.includes(name), name);
  assert.ok(css.includes('var(--coin-flight-duration'), 'flight duration comes from TypeScript');
  assert.ok(css.includes('var(--coin-loot-duration'), 'loot duration comes from TypeScript');
  assert.match(css, /prefers-reduced-motion[\s\S]*\.particles \.loot-number/);
  assert.ok(fs.readFileSync('src/presentation/css.ts', 'utf8').includes('styles.coin.css'));
});
