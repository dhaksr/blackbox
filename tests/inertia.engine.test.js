import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const sandbox = { module: { exports: {} } };
vm.runInNewContext(readFileSync(new URL('../src/inertia/engine.js', import.meta.url), 'utf8'), sandbox);
const I = sandbox.module.exports;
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

test('a slide ends at a wall, the edge, a stop or a mine, and passes gems', () => {
  const grid = 'o.*#' + '#...' + '.o.x' + '..*.';
  assert.deepEqual(plain(I.slide(4, grid, 0, 2)), { path: [1, 2], dead: false });
  assert.deepEqual(plain(I.slide(4, grid, 0, 0)), { path: [], dead: false });
  assert.deepEqual(plain(I.slide(4, grid, 0, 4)), { path: [], dead: false });
  assert.deepEqual(plain(I.slide(4, grid, 1, 4)), { path: [5, 9], dead: false });
  assert.deepEqual(plain(I.slide(4, grid, 9, 2)), { path: [10, 11], dead: true });
  assert.deepEqual(plain(I.slide(4, grid, 2, 4)), { path: [6, 10, 14], dead: false });
});

test('all eight directions go clockwise from up, and squeeze past corners', () => {
  const ends = [...Array(8).keys()].map((d) => I.slide(3, '....o....', 4, d).path[0]);
  assert.deepEqual(ends, [1, 2, 5, 8, 7, 6, 3, 0]);
  assert.deepEqual(plain(I.slide(2, 'o##.', 0, 3).path), [3]);
});

test('a mine on the last gem\'s slide loses, and impossible moves are refused', () => {
  assert.deepEqual(plain(I.play(3, 'o*x......', 0, [2])), { at: 2, left: [], dead: true, won: false });
  assert.equal(I.play(3, 'o*x......', 0, [2, 6]), null); // after the ball is lost
  assert.equal(I.play(3, 'o*o......', 0, [2, 2]), null); // after winning
  assert.equal(I.play(3, 'o*x......', 0, [0]), null); // into the edge
  assert.equal(I.play(3, 'o*x......', 0, [8]), null);
});

/** Checks solve() against trying every order of moves. */
function canWin(n, grid, start, left) {
  const seen = new Set(), queue = [[start, plain(left)]];
  while (queue.length) {
    const [at, gems] = queue.pop();
    if (!gems.length) return true;
    const key = at + ':' + gems.join();
    if (seen.has(key)) continue;
    seen.add(key);
    for (let d = 0; d < 8; d++) {
      const s = I.slide(n, grid, at, d);
      if (s.path.length && !s.dead) queue.push([s.path[s.path.length - 1], gems.filter((c) => !s.path.includes(c))]);
    }
  }
  return false;
}

test('solve finds a way exactly when there is one', () => {
  const random = seeded(7);
  const count = { yes: 0, no: 0 };
  for (let i = 0; i < 2500; i++) {
    const cells = Array.from({ length: 25 }, () => '....##xoo*'[Math.floor(random() * 10)]);
    cells[12] = 'o';
    const grid = cells.join(''), gems = I.gemsOf(grid);
    if (!gems.length || gems.length > 5) continue;
    const moves = I.solve(5, grid, 12, gems);
    assert.equal(!!moves, canWin(5, grid, 12, gems), grid);
    if (moves) assert.ok(I.play(5, grid, 12, moves).won, grid);
    count[moves ? 'yes' : 'no']++;
  }
  assert.ok(count.yes > 100 && count.no > 100, JSON.stringify(count));
});

for (const [level, lv] of Object.entries(I.LEVELS)) {
  test(`${level} puzzles can be solved, and are as hard as they should be`, () => {
    const random = seeded(3);
    for (let i = 0; i < 60; i++) {
      const p = I.generate(level, random), gems = I.gemsOf(p.grid);
      assert.equal(p.grid.length, lv.n * lv.n);
      assert.equal(p.grid[p.start], 'o');
      assert.equal(gems.length, lv.gems);
      const moves = I.solve(lv.n, p.grid, p.start, gems);
      assert.equal(moves.length, p.target);
      assert.ok(I.play(lv.n, p.grid, p.start, moves).won);
      if (level !== 'easy') continue;
      // On Easy, no safe move can ever spoil the puzzle.
      for (const at of Object.keys(I.survey(lv.n, p.grid, p.start).edges)) {
        assert.ok(I.solve(lv.n, p.grid, Number(at), gems), 'stuck at ' + at);
      }
    }
  });
}
