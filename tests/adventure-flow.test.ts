import test from 'node:test';
import assert from 'node:assert/strict';
import { clientStub, plugin } from './plugin-harness.js';

test('adventure task skill is rejected before mutation for every class', async () => {
  for (const klass of ['rogue', 'warrior', 'wizard', 'healer']) {
    const p = plugin(false);
    p.active = true;
    p.storeKey = 'guard';
    p.credentials = { userId: 'account' };
    p.engine.state.rewards = [];
    p.content = {
      spells: {
        [klass]: {
          targeted: { key: 'targeted', text: 'Target', target: 'task', mana: 10, lvl: 11 },
        },
      },
    };
    p.loadAdventure = async () => {};
    let calls = 0;
    p.client = clientStub({
      user: async () => ({ stats: { class: klass, lvl: 90, hp: 50, mp: 100 } }),
      cast: async () => {
        calls++;
        return {};
      },
    });
    await assert.rejects(p.adventureAction('cast', 'targeted'), /需指定任务的技能，暂时不支持释放/);
    assert.equal(calls, 0);
  }
});

test('adventure mutations serialize, persist ambiguity, and cannot be replayed after a timeout', async () => {
  const p = plugin(false);
  p.active = true;
  p.storeKey = 'action';
  p.credentials = { userId: 'account' };
  p.engine.state.rewards = [];
  p.content = {
    spells: {
      rogue: { stealth: { key: 'stealth', text: 'Stealth', target: 'self', mana: 45, lvl: 14 } },
    },
  };
  p.loadAdventure = async () => {};
  let calls = 0,
    release!: () => void;
  p.client = clientStub({
    user: async () => ({ stats: { class: 'rogue', lvl: 90, hp: 50, mp: 100 } }),
    invalidateUser: () => {},
    cast: async () => {
      calls++;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      throw Object.assign(new Error('timeout'), { uncertain: true });
    },
  });
  const first = p.adventureAction('cast', 'stealth');
  await new Promise<void>((resolve) => setImmediate(resolve));
  await assert.rejects(p.adventureAction('cast', 'stealth'), /正在同步/);
  release!();
  await assert.rejects(first, /不会自动重发/);
  assert.equal(calls, 1);
  assert.ok(p.adventureUncertain);
  await assert.rejects(p.adventureAction('cast', 'stealth'), /尚未确认/);
  assert.equal(calls, 1);
});

test('successful armoire purchase returns the server result, refreshes inventory and is submitted once', async () => {
  const p = plugin(false);
  p.active = true;
  p.storeKey = 'purchase';
  p.credentials = { userId: 'account' };
  p.engine.state.rewards = [];
  p.content = { gear: { flat: {} }, armoire: { value: 100, text: '宝箱' } };
  p.shops = { market: {}, gear: {}, seasonal: {} };
  p.loadAdventure = async () => {};
  let mutations = 0,
    reads = 0,
    invalidations = 0,
    shopReads = 0;
  const result = { armoire: { type: 'experience', value: 31 } };
  p.client = clientStub({
    user: async () => {
      reads++;
      return { stats: { gp: 200, hp: 32 }, flags: { armoireEnabled: true }, items: {} };
    },
    shop: async (kind: string) => {
      shopReads++;
      return { kind, items: [{ key: 'sword', currency: 'gold', value: 20 }] };
    },
    buy: async (key: string) => {
      assert.equal(key, 'armoire');
      mutations++;
      return result;
    },
    invalidateUser: () => invalidations++,
    invalidateShops: () => invalidations++,
  });
  const returned = await p.adventureAction('buy', 'armoire');
  assert.equal(returned, result);
  assert.equal(mutations, 1);
  assert.equal(reads, 2);
  assert.equal(invalidations, 2);
  assert.equal(p.adventureUncertain, '');
  assert.equal(p.adventureBusy, false);
  // The shop cache is emptied by every purchase; the shelf is refilled at once
  // so the shop never shows a blank panel until the player leaves and returns.
  // The snapshots are asserted field by field: they cross the VM realm boundary,
  // so their prototypes never match a deepStrictEqual from this realm.
  assert.equal(shopReads, 3);
  assert.equal(p.shops?.market?.kind, 'market');
  assert.equal(p.shops?.gear?.kind, 'market-gear');
  assert.equal(p.shops?.seasonal?.kind, 'seasonal');
});

test('a shop refresh failure after a settled purchase reports nothing and keeps the purchase result', async () => {
  const p = plugin(false);
  p.active = true;
  p.storeKey = 'purchase-refresh-failure';
  p.credentials = { userId: 'account' };
  p.engine.state.rewards = [];
  p.content = { gear: { flat: {} }, armoire: { value: 100, text: '宝箱' } };
  p.shops = { market: {}, gear: {}, seasonal: {} };
  p.loadAdventure = async () => {};
  const result = { armoire: { type: 'experience', value: 31 } };
  p.client = clientStub({
    user: async () => ({ stats: { gp: 200, hp: 32 }, flags: { armoireEnabled: true }, items: {} }),
    shop: async () => {
      throw new Error('offline');
    },
    buy: async () => result,
    invalidateUser: () => {},
    invalidateShops: () => {},
  });
  assert.equal(await p.adventureAction('buy', 'armoire'), result);
  assert.equal(p.adventureUncertain, '');
  assert.equal(p.adventureBusy, false);
  assert.equal(p.shops, null);
});

test('ambiguous purchase persists a marker and rejects further actions without a second mutation', async () => {
  const p = plugin(false);
  p.active = true;
  p.storeKey = 'ambiguous';
  p.credentials = { userId: 'account' };
  p.engine.state.rewards = [];
  p.content = { gear: { flat: {} }, armoire: { value: 100, text: '宝箱' } };
  p.shops = { market: {}, gear: {}, seasonal: {} };
  p.loadAdventure = async () => {};
  let mutations = 0;
  p.client = clientStub({
    user: async () => ({ stats: { gp: 200, hp: 32 }, flags: { armoireEnabled: true }, items: {} }),
    buy: async () => {
      mutations++;
      throw Object.assign(new Error('timeout'), { uncertain: true });
    },
    invalidateUser: () => {},
  });
  await assert.rejects(p.adventureAction('buy', 'armoire'), /不会自动重发/);
  assert.ok(p.adventureUncertain);
  assert.equal(p.adventureBusy, false);
  await assert.rejects(p.adventureAction('buy', 'armoire'), /尚未确认/);
  assert.equal(mutations, 1);
});

test('mutating adventure requests never overlap a reward transaction or another action', async () => {
  const p = plugin(false);
  p.active = true;
  p.client = clientStub({});
  p.sending = true;
  await assert.rejects(p.adventureAction('cast', 'stealth'), /正在同步/);
  p.sending = false;
  p.adventureBusy = true;
  await assert.rejects(p.adventureAction('buy', 'armoire'), /正在同步/);
});

test('successful purchase with failed local cleanup stays blocked instead of replaying', async () => {
  let marker: string | null = null,
    mutations = 0;
  const p = plugin(false, {
    localStorage: {
      getItem: () => marker,
      setItem: (_key: string, value: string) => (marker = value),
      removeItem: () => {
        throw Error('quota');
      },
    },
  });
  p.active = true;
  p.storeKey = 'cleanup';
  p.credentials = { userId: 'account' };
  p.content = {};
  p.shops = { market: {}, gear: {}, seasonal: {} };
  p.loadAdventure = async () => {};
  p.client = clientStub({
    user: async () => ({ stats: { hp: 32, gp: 200 }, flags: { armoireEnabled: true } }),
    buy: async () => {
      mutations++;
      return { armoire: { type: 'experience', value: 31 } };
    },
    invalidateUser() {},
    invalidateShops() {},
  });
  await assert.rejects(p.adventureAction('buy', 'armoire'), /操作已成功/);
  assert.ok(marker);
  assert.equal(p.adventureUncertain, 'pending');
  await assert.rejects(p.adventureAction('buy', 'armoire'), /尚未确认/);
  assert.equal(mutations, 1);
});

test('plugin manual reconciliation preserves confirmation and mutation exclusion', async () => {
  let confirmations = 0,
    marker: string | null = 'legacy',
    reads = 0,
    mutations = 0;
  const p = plugin(false, {
    confirm: () => {
      confirmations++;
      return true;
    },
    localStorage: { getItem: () => marker, setItem() {}, removeItem: () => (marker = null) },
  });
  p.active = true;
  p.storeKey = 'reconcile';
  p.credentials = { userId: 'account' };
  p.adventureUncertain = 'pending';
  p.client = clientStub({
    user: async () => {
      reads++;
      return { stats: { hp: 32 } };
    },
    buy: async () => {
      mutations++;
      return {};
    },
    cast: async () => {
      mutations++;
      return {};
    },
    invalidateUser() {},
    invalidateShops() {},
  });
  p.sending = true;
  await p.reconcileAdventure();
  assert.equal(confirmations, 0);
  p.sending = false;
  await p.reconcileAdventure();
  assert.equal(confirmations, 1);
  assert.equal(reads, 1);
  assert.equal(mutations, 0);
  assert.equal(marker, null);
  assert.equal(p.adventureUncertain, '');
  assert.equal(p.adventureBusy, false);
});
