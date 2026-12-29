import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOutfit } from '../src/features/companion/application/applyOutfit.js';
import { LocalOutfits } from '../src/features/companion/adapters/LocalOutfits.js';
import {
  currentOutfit,
  outfitProblem,
  statChanges,
  tryGear,
  type OutfitPlan,
} from '../src/features/companion/domain/Outfit.js';
import type { ExecuteActionPorts } from '../src/features/companion/application/ports.js';
import type { CompanionUser } from '../src/features/companion/domain/types.js';
const content = {
  gear: {
    flat: {
      weapon_staff: { type: 'weapon', twoHanded: true, int: 10 },
      shield_buckler: { type: 'shield', int: 2 },
      head_hat: { type: 'head', int: 3 },
    },
  },
};
const plan: OutfitPlan = {
  set: 'costume',
  original: { shield: 'shield_buckler' },
  desired: { weapon: 'weapon_staff', head: 'head_hat' },
};
function fixture() {
  const user: CompanionUser = {
    items: {
      gear: {
        equipped: { head: 'head_hat' },
        costume: { ...plan.original },
        owned: { weapon_staff: true, shield_buckler: true, head_hat: true },
      },
    },
  };
  const writes: string[] = [];
  let pending = false;
  const ports: ExecuteActionPorts = {
    gateway: {
      loadCatalog: async () => ({
        skillFor: () => undefined,
        productFor: () => undefined,
        gearFor: (_, key) => ({ key, equipped: false }),
      }),
      readPlayer: async () => user,
      execute: async (action) => {
        if (action.kind !== 'equip' || action.set !== 'costume') throw new Error();
        assert.ok(pending);
        writes.push(action.key);
        user.items!.gear!.costume = tryGear(currentOutfit(user, action.set), action.key, content);
      },
      invalidateUser() {},
      invalidateShops() {},
    },
    journal: {
      hasPending: () => pending,
      begin() {
        pending = true;
      },
      clear() {
        pending = false;
      },
    },
    isCurrent: () => true,
    onStatus() {},
    onUser() {},
    onShopsInvalidated() {},
    now: () => 10,
  };
  return { user, ports, writes };
}
test('two-handed changes replace conflicting equipment without mutating the battle set', () => {
  const desired = tryGear(plan.original, 'weapon_staff', content);
  assert.deepEqual(desired, { weapon: 'weapon_staff' });
  assert.deepEqual(tryGear(desired, 'shield_buckler', content), plan.original);
  assert.deepEqual(statChanges(plan, content), []);
  assert.deepEqual(statChanges({ ...plan, set: 'equipped' }, content), [null, 11, null, null]);
});
test('a confirmed costume uses one verified toggle per changed slot and preserves battle gear', async () => {
  const { user, ports, writes } = fixture();
  const progress: number[] = [];
  await applyOutfit(plan, content, ports, (n) => progress.push(n));
  assert.deepEqual(progress, [0, 1, 2, 3]);
  assert.deepEqual(writes, ['shield_buckler', 'weapon_staff', 'head_hat']);
  assert.deepEqual(currentOutfit(user, 'costume'), plan.desired);
  assert.deepEqual(currentOutfit(user, 'equipped'), { head: 'head_hat' });
  assert.equal(ports.journal.hasPending(), false);
});
test('missing items and stale previews prevent even the first write', async () => {
  const { user, ports, writes } = fixture();
  user.items!.gear!.owned!.head_hat = false;
  assert.ok(outfitProblem(plan, user, content));
  await assert.rejects(
    applyOutfit(plan, content, ports, () => {}),
    /未持有/,
  );
  user.items!.gear!.costume = {};
  await assert.rejects(
    applyOutfit(plan, content, ports, () => {}),
    /已变化/,
  );
  assert.deepEqual(writes, []);
});
test('a changed account stops the next step and never replays the verified removal', async () => {
  const { ports, writes } = fixture();
  await assert.rejects(
    applyOutfit(plan, content, ports, (n) => {
      if (n === 1) ports.isCurrent = () => false;
    }),
    /连接已改变/,
  );
  assert.deepEqual(writes, ['shield_buckler']);
});
test('an ambiguous second write or an inconsistent read-back pauses all subsequent changes', async () => {
  for (const failure of ['timeout', 'mismatch', 'read']) {
    const { ports, writes } = fixture();
    const execute = ports.gateway.execute;
    let attempts = 0;
    ports.gateway.execute = async (action) => {
      attempts++;
      if (attempts === 1) return execute(action);
      if (failure === 'timeout') throw Object.assign(new Error(), { uncertain: true });
      if (failure === 'read')
        ports.gateway.readPlayer = async () => {
          throw new Error();
        };
    };
    await assert.rejects(
      applyOutfit(plan, content, ports, () => {}),
      /尚未确认/,
    );
    assert.equal(ports.journal.hasPending(), true);
    await assert.rejects(
      applyOutfit(plan, content, ports, () => {}),
      /尚未确认/,
    );
    assert.equal(attempts, 2);
    assert.deepEqual(writes, ['shield_buckler']);
  }
});
test('named sets stay account-local and never overwrite corrupt or duplicate records', () => {
  const db = new Map<string, string>();
  const storage = {
    getItem: (k: string) => db.get(k) ?? null,
    setItem: (k: string, v: string) => db.set(k, v),
  };
  const one = new LocalOutfits('space:A', storage);
  const other = new LocalOutfits('space:B', storage);
  const preset = { name: '雨夜', set: plan.set, items: plan.desired };
  one.save(preset);
  assert.throws(() => one.save(preset));
  assert.deepEqual(other.list(), []);
  assert.deepEqual(one.list(), [preset]);
  one.remove(preset);
  assert.deepEqual(one.list(), []);
  const key = [...db.keys()][0];
  db.set(key, 'broken');
  assert.throws(() => one.save(preset));
  assert.equal(db.get(key), 'broken');
});
