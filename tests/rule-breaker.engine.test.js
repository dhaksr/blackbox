import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const sandbox = { module: { exports: {} } };
vm.runInNewContext(readFileSync(new URL('../src/rule-breaker/engine.js', import.meta.url), 'utf8'), sandbox);
const RB = sandbox.module.exports;
const LEVELS = Object.keys(RB.LEVELS);

// Small repeatable random numbers, so that a failure can be reproduced.
function seeded(seed) {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}
const O = 0, B = 3, W = 6, circle = 0, square = 1, triangle = 2;

test('rules do what their words say', () => {
  const cases = [
    ['easy', 'has0', 'At least one tile is orange', [B, O + square, W], [B, W, W]],
    ['easy', 'no3', 'No tile is a circle', [O + square, B + triangle, B + square], [O + square, B + circle, B + square]],
    ['easy', 'all1', 'All three tiles are different shapes', [O, O + square, O + triangle], [O, B, W + square]],
    ['easy', 'mid1', 'The middle tile is blue', [O, B, O], [B, O, B]],
    ['medium', 'apart0', 'No two tiles next to each other are the same colour', [O, B, O, B], [O, B, B, O]],
    ['medium', 'more01', 'There are more orange tiles than blue tiles', [O, O, B, W], [O, B, W, W]],
    ['medium', 'even4', 'The number of squares is even (none is fine too)', [O, O, O, O], [O, O, O, O + square]],
    ['medium', 'only30', 'Every circle is orange (no circles is fine too)', [B + square, O, O, W + square], [O, O, O, B]],
    ['medium', 'only15', 'Every blue tile is a triangle (no blue tiles is fine too)', [B + triangle, O, O, O], [B, O, O, O]],
    ['medium', 'tile13', 'At least one tile is a blue circle', [O, O, O, B], [O, O, B + square, O]],
    ['medium', 'next04', 'An orange tile is next to a square', [O, B + square, W, W], [O + square, W, W, B + square]],
    ['hard', 'first0&has4', 'The first tile is orange, and at least one tile is a square', [O, W + square, O, O], [B, W + square, O, O]],
    ['hard', 'first0|two5', 'The first tile is orange, or at least two tiles are triangles (or both)', [B + triangle, W + triangle, O, O], [B, W + triangle, O, O]]
  ];
  for (const [level, id, text, yes, no] of cases) {
    const l = RB.find(level, id);
    assert.ok(l, id);
    assert.equal(l.text, text);
    assert.equal(l.test(yes), true, text);
    assert.equal(l.test(no), false, text);
  }
});

test('no two rules of a level are the same rule in other words', () => {
  for (const level of LEVELS) {
    const all = RB.rows(RB.LEVELS[level].n), seen = new Map(), laws = RB.laws(level);
    assert.ok(laws.length >= 40, `${level}: ${laws.length} rules`);
    assert.equal(new Set(laws.map((l) => l.id)).size, laws.length);
    for (const l of laws) {
      const sig = all.map((r) => (l.test(r) ? 1 : 0)).join('');
      assert.ok(!seen.has(sig), `${l.text} = ${seen.get(sig)}`);
      seen.set(sig, l.text);
      const share = all.filter(l.test).length / all.length;
      assert.ok(Math.abs(share - l.share) < 1e-9 && share >= 0.15 && share <= 0.8, l.text);
      assert.ok(RB.hintFor(l).length > 10);
    }
  }
});

test('hard rules need both of their parts', () => {
  const all = RB.rows(4), sig = (l) => all.map((r) => (l.test(r) ? 1 : 0)).join('');
  const plain = new Set(RB.laws('medium').map(sig));
  for (const l of RB.laws('hard')) assert.ok(!plain.has(sig(l)), l.text);
});

test('every rule gets fair starting rows and a balanced final test', () => {
  const rnd = seeded(11);
  for (const level of LEVELS) for (const l of RB.laws(level)) {
    const { n, start } = RB.LEVELS[level];
    const first = RB.starters(level, l, rnd);
    assert.deepEqual([...first.map(l.test)], [...Array(start).fill(true), ...Array(start).fill(false)]);
    const q = RB.questions(level, l, first, rnd);
    assert.equal(q.length, 6);
    assert.equal(new Set([...first, ...q].map(String)).size, q.length + first.length, 'no row twice');
    assert.ok(q.every((r) => r.length === n));
    const yes = q.filter(l.test).length;
    assert.ok(yes >= 2 && yes <= 4, `${l.text}: ${yes}`);
  }
});

test('a wrong idea that fits the evidence rarely passes the final test', () => {
  const rnd = seeded(5);
  for (const level of LEVELS) {
    let passed = 0, ideas = 0;
    for (let i = 0; i < 60; i++) {
      const l = RB.choose(level, [], rnd);
      const seen = RB.starters(level, l, rnd);
      for (let k = 0; k < 5; k++) seen.push(Array.from({ length: RB.LEVELS[level].n }, () => Math.floor(rnd() * 9)));
      const rivals = RB.laws(level).filter((o) => o !== l && seen.every((r) => o.test(r) === l.test(r)));
      const q = RB.questions(level, l, seen, rnd);
      ideas += rivals.length;
      passed += rivals.filter((o) => q.every((r) => o.test(r) === l.test(r))).length;
    }
    assert.ok(passed <= ideas * 0.03, `${level}: ${passed} of ${ideas}`);
  }
});

test('recent rules are not repeated', () => {
  const ids = [...RB.laws('easy')].map((l) => l.id);
  const last = ids.pop();
  assert.equal(RB.choose('easy', ids).id, last);
  assert.ok(RB.choose('easy', [...ids, last]));
});
