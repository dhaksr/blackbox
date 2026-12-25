import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const box = {};
vm.runInNewContext(readFileSync(new URL('../src/two-at-once/engine.js', import.meta.url), 'utf8'), box);
const T = box.TwoAtOnce;
const plain = (x) => JSON.parse(JSON.stringify(x)); // the rules ran in their own context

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
const side = (start, home, more = {}) => ({ start, home, holes: [], right: [], down: [], ...more });
const pair = (a, b, mirror = false) => ({ n: 3, mirror, sides: [a, b] });
const go = (p, at, dir) => plain(T.step(p, at, dir));

test('one step each, stopped by edges and by walls from both sides', () => {
  const p = pair(side(0, 8), side(0, 8, { right: [3], down: [1] }));
  assert.deepEqual(go(p, [4, 0], 'up'), [1, 0]);
  assert.deepEqual(go(p, [2, 6], 'right'), [2, 7]);
  assert.deepEqual(go(p, [3, 3], 'right'), [4, 3]);
  assert.deepEqual(go(p, [4, 4], 'left'), [3, 4]);
  assert.deepEqual(go(p, [1, 1], 'down'), [4, 1]);
  assert.deepEqual(go(p, [4, 4], 'up'), [1, 4]);
  assert.deepEqual(go(p, [2, 2], 'right'), [2, 2]); // not on to the next row
});

test('a hole is a fall, unless a wall is in the way', () => {
  const p = pair(side(0, 8, { holes: [4] }), side(0, 8, { holes: [4], right: [3] }));
  assert.deepEqual(go(p, [3, 3], 'right'), [-1, 3]);
  assert.deepEqual(go(p, [1, 1], 'down'), [-1, -1]);
});

test('in a mirrored puzzle Moon swaps left and right only', () => {
  const p = pair(side(4, 8), side(4, 8), true);
  assert.deepEqual(['up', 'right', 'down', 'left'].map((d) => go(p, [4, 4], d)), [[1, 1], [5, 3], [7, 7], [3, 5]]);
});

test('home means both at once, and the shortest way is found', () => {
  const p = pair(side(6, 2, { holes: [4] }), side(3, 2, { holes: [1] }));
  assert.equal(T.isHome(p, [2, 2]), true);
  assert.equal(T.isHome(p, [2, 0]), false);
  assert.equal(T.solve(p, [6, 3]).length, 4); // How to play says so
  assert.equal(T.solve(pair(side(0, 1), side(0, 8, { right: [0, 1, 3, 4, 6, 7] })), [0, 0]), null);
});

test('200 puzzles of each level are solvable, right-sized, and cannot be spoiled', () => {
  for (const [level, lv] of Object.entries(T.LEVELS)) {
    const random = seeded(7);
    for (let i = 0; i < 200; i++) {
      const p = plain(T.generate(level, random));
      const start = p.sides.map((s) => s.start);
      const way = T.solve(p, start);
      assert.ok(way.length >= lv.moves[0] && way.length <= lv.moves[1], `${level} takes ${way.length}`);
      const end = way.reduce((at, dir) => {
        assert.ok(!T.isHome(p, at));
        const to = go(p, at, dir);
        assert.ok(!to.includes(-1));
        return to;
      }, start);
      assert.ok(T.isHome(p, end));
      p.sides.forEach((s) => assert.equal(new Set([s.start, s.home, ...s.holes]).size, lv.holes + 2));
      assert.ok(T.valid(p, level));
      // Wander about at random, without falling: there is always a way home.
      let at = start;
      for (let k = 0; k < 60; k++) {
        const to = go(p, at, T.DIRS[Math.floor(random() * 4)]);
        if (!to.includes(-1)) at = to;
      }
      assert.ok(T.isHome(p, at) || T.solve(p, at), level + ' got stuck');
    }
  }
});

test('damaged puzzles are refused', () => {
  const good = plain(T.generate('easy', seeded(1)));
  const spoil = (fn) => { const p = structuredClone(good); fn(p); return p; };
  for (const bad of [null, 5, {}, spoil((p) => { p.n = 5; }), spoil((p) => { p.mirror = true; }), spoil((p) => p.sides.pop()),
    spoil((p) => { p.sides[0].start = 16; }), spoil((p) => { p.sides[1].holes = [p.sides[1].home]; }),
    spoil((p) => { p.sides[1].right = 'x'; }), spoil((p) => { p.sides[0].down = Array.from({ length: 16 }, (_, i) => i); p.sides[0].right = p.sides[0].down; })]) {
    assert.equal(T.valid(bad, 'easy'), false);
  }
});
