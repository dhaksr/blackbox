import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const sandbox = { module: { exports: {} } };
vm.runInNewContext(readFileSync(new URL('../src/bluff-the-box/engine.js', import.meta.url), 'utf8'), sandbox);
const BB = sandbox.module.exports;
const plain = (v) => JSON.parse(JSON.stringify(v)); // the sandbox has its own Array

// Small repeatable random numbers, so that a failure can be reproduced.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A game on easy with chosen dice. */
const table = (hands, first = 0) => ({ ...plain(BB.newGame('easy', seeded(1))), hands, first });

/** Plays a whole game; the person's seat plays like a computer player without a habit. */
function playOut(level, rnd, each = () => {}) {
  const g = BB.newGame(level, rnd);
  for (let steps = 0; ; steps++) {
    assert.ok(steps < 2000, 'the game ends');
    assert.ok(BB.valid(plain(g)), 'every position can be saved');
    if (g.called) {
      each(g);
      if (BB.result(g).over) return g;
      const before = BB.totalDice(g);
      BB.nextRound(g, rnd);
      assert.equal(BB.totalDice(g), before - 1);
    } else if (BB.turn(g) === 0) {
      const d = BB.decide(BB.viewFor(g, 0), 'none', rnd);
      assert.ok(d.call ? BB.call(g) : BB.bid(g, d.n, d.f, d.says));
    } else assert.ok(BB.act(g, rnd), 'a computer player always has a legal move');
  }
}

test('a bid must beat the last one, and fit the dice in play', () => {
  const g = table([[2, 5, 5], [1, 4, 4], [2, 3, 6], [3, 4, 6]], 1);
  assert.ok(!BB.call(g), 'nothing to call yet');
  assert.ok(BB.bid(g, 2, 4));
  assert.ok(!BB.canBid(g, 2, 3) && !BB.canBid(g, 1, 6) && !BB.canBid(g, 2, 4));
  assert.ok(BB.canBid(g, 2, 5) && BB.canBid(g, 3, 1) && BB.canBid(g, 12, 1));
  assert.ok(!BB.canBid(g, 13, 1) && !BB.canBid(g, 3, 7) && !BB.canBid(g, 2.5, 5));
  assert.equal(BB.turn(g), 2);
});

test('whoever is wrong loses a die and starts the next round', () => {
  const hands = () => [[2, 5, 5], [1, 5, 6], [2, 3, 4], [3, 4, 6]];
  const exact = table(hands());
  BB.bid(exact, 3, 5);
  BB.call(exact);
  assert.deepEqual([BB.result(exact).count, BB.result(exact).wasTrue, BB.result(exact).loser], [3, true, 1]);
  const high = table(hands());
  BB.bid(high, 4, 5);
  BB.call(high);
  assert.equal(BB.result(high).loser, 0);
  BB.nextRound(high, seeded(3));
  assert.deepEqual(high.hands.map((h) => h.length), [2, 3, 3, 3]);
  assert.equal(BB.turn(high), 0);
});

test('a player without dice is skipped, and the last one with dice wins', () => {
  const g = table([[5], [1], [2], []], 1);
  BB.bid(g, 2, 1);
  BB.call(g);
  assert.ok(BB.result(g).out && !BB.result(g).over);
  BB.nextRound(g, seeded(4));
  assert.equal(BB.turn(g), 2);
  g.hands = [[5], [], [2], []];
  BB.bid(g, 2, 6);
  assert.equal(BB.turn(g), 0);
  BB.call(g);
  assert.ok(BB.result(g).won && BB.result(g).place === 1);
  const lost = table([[5], [1, 2], [2], []]);
  BB.bid(lost, 3, 5);
  BB.call(lost);
  assert.ok(BB.result(lost).over && !BB.result(lost).won && BB.result(lost).place === 3);
});

test('chances', () => {
  assert.equal(BB.atLeast(0, 5), 1);
  assert.equal(BB.atLeast(3, 2), 0);
  assert.ok(Math.abs(BB.atLeast(1, 2) - 11 / 36) < 1e-9);
  assert.ok(Math.abs(BB.atLeast(2, 2) - 1 / 36) < 1e-9);
});

test('computer players see only their own dice', () => {
  const g = table([[1, 1, 1], [2, 2, 2], [3, 3, 3], [4, 4, 4]]);
  BB.bid(g, 2, 1);
  const before = plain(BB.viewFor(g, 1));
  g.hands[0] = [6, 6, 6];
  g.hands[2] = [6, 6, 6];
  assert.deepEqual(plain(BB.viewFor(g, 1)), before);
  assert.deepEqual(before.dice, [2, 2, 2]);
});

test('on hard, being caught bluffing makes your bids less believed', () => {
  const g = BB.newGame('hard', seeded(5));
  BB.bid(g, 4, 6);
  const believed = (bids, held) => {
    Object.assign(g.stats[0], { bids, held });
    return BB.chance(BB.viewFor(g, 1), { n: 4, f: 6 });
  };
  assert.ok(believed(8, 8) > believed(8, 0) + 0.1);
});

for (const level of ['easy', 'medium', 'hard']) {
  test(`${level}: 300 whole games keep the rules, and every habit is kept without exception`, () => {
    const rnd = seeded(level.length);
    let bluffs = 0, bids = 0;
    for (let i = 0; i < 300; i++) {
      const g = playOut(level, rnd, (t) => {
        const r = BB.result(t);
        t.bids.forEach((b, k) => {
          if (!b.p) return;
          const habit = t.habits[b.p - 1], held = t.hands[b.p].includes(b.f), prev = t.bids[k - 1];
          if (habit === 'honest') assert.ok(held);
          if (habit === 'backwards') assert.ok(!held);
          if (habit === 'copycat' && prev) assert.equal(b.f, prev.f);
          if (habit === 'chatty') assert.equal(!!b.says, !held);
          if (habit === 'showoff' && prev && held) assert.ok(b.n < prev.n + 2);
          if (habit === 'showoff' && prev && !held && prev.n + 2 <= BB.totalDice(t)) assert.ok(b.n >= prev.n + 2);
        });
        if (r.caller && t.habits[r.caller - 1] === 'trusting') {
          const own = BB.countOf(t.hands[r.caller], r.bid.f), rest = BB.totalDice(t) - t.hands[r.caller].length;
          assert.ok(r.bid.n - own > rest || r.bid.n === BB.totalDice(t));
        }
      });
      assert.equal(new Set(g.habits).size, 3);
      g.stats.slice(1).forEach((s) => { bids += s.bids; bluffs += s.bids - s.held; });
    }
    assert.ok(bluffs / bids > 0.25 && bluffs / bids < 0.75);
  });
}

test('a suspicious player calls bluff clearly more often', () => {
  const rnd = seeded(9), seen = {};
  for (let i = 0; i < 300; i++) {
    const g = playOut('medium', rnd);
    g.habits.forEach((h, k) => {
      const t = seen[h] = seen[h] || [0, 0];
      t[0] += g.stats[k + 1].calls;
      t[1] += g.stats[k + 1].turns;
    });
  }
  const rate = (h) => seen[h][0] / seen[h][1];
  for (const h of ['honest', 'backwards', 'copycat']) assert.ok(rate('suspicious') > rate(h) * 1.5, h);
  assert.ok(rate('trusting') < 0.05);
});
