import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/galaxies/engine.js';

const G = globalThis.Galaxies;
// BBAA / CBBC / CCCC / CDDC
const DOTS = [5, 9, 31, 45];
const ANSWER = [1, 1, 0, 0, 2, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 2];

function random(seed) {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

/** Counts answers by trying every galaxy for every square, sharing no reasoning with the game's solver. */
function countAnswers(n, dots, limit = 2) {
  const cells = G.start(n, dots);
  let found = 0;
  (function fill(c) {
    while (c < n * n && cells[c] >= 0) c++;
    if (c === n * n) { if (G.isSolved(n, dots, cells)) found++; return; }
    for (let g = 0; g < dots.length && found < limit; g++) {
      const m = G.mirror(n, dots[g], c);
      if (m < 0 || cells[m] >= 0) continue;
      cells[c] = cells[m] = g;
      // Every galaxy must still have a way to its squares over free ones.
      const open = cells.map((v) => (v < 0 ? g : v));
      if (!G.loose(n, [dots[g]], open.map((v) => (v === g ? 0 : -1))).some((s) => cells[s] === g)) fill(c + 1);
      cells[c] = cells[m] = -1;
    }
  })(0);
  return found;
}

test('dots sit in squares, on lines and on corners', () => {
  assert.deepEqual(G.core(4, 0), [0]);
  assert.deepEqual(G.core(4, 1), [0, 1]);
  assert.deepEqual(G.core(4, 7), [0, 4]);
  assert.deepEqual(G.core(4, 8), [0, 1, 4, 5]);
  assert.equal(G.mirror(4, 16, 6), 4);
  assert.equal(G.mirror(4, 16, 7), -1);
});

test('squares join in opposite pairs, next to their galaxy', () => {
  const cells = G.start(4, DOTS), before = cells.slice();
  assert.equal(G.blocked(4, DOTS, cells, 1, 3), 'taken');
  assert.equal(G.blocked(4, DOTS, cells, 1, 12), 'far');
  assert.equal(G.blocked(4, DOTS, cells, 0, 6), 'edge');
  assert.equal(G.blocked(4, DOTS, cells, 2, 6), 'dot');
  assert.ok(!G.add(4, DOTS, cells, 1, 12));
  assert.deepEqual(cells, before);
  assert.ok(G.add(4, DOTS, cells, 1, 0));
  assert.equal(cells[6], 1);
  assert.ok(!G.remove(4, DOTS, cells, 9), 'a dot keeps its own square');
});

test('taking a square out also takes out what it cuts off', () => {
  const cells = G.start(4, DOTS), before = cells.slice();
  for (const c of [8, 4]) assert.ok(G.add(4, DOTS, cells, 2, c));
  assert.deepEqual([cells[11], cells[15]], [2, 2]);
  assert.ok(G.remove(4, DOTS, cells, 11));
  assert.deepEqual(cells, before);
});

test('knows when nothing can grow', () => {
  assert.ok(G.canGrow(4, DOTS, G.start(4, DOTS)));
  assert.ok(!G.canGrow(4, DOTS, ANSWER));
});

test('solved means full, in opposite pairs, and in one piece', () => {
  assert.ok(G.isSolved(4, DOTS, ANSWER));
  assert.ok(!G.isSolved(4, DOTS, G.start(4, DOTS)));
  assert.equal(countAnswers(4, DOTS), 1);
  const torn = G.start(4, DOTS);
  torn[4] = torn[15] = 2;
  assert.deepEqual(G.loose(4, DOTS, torn), [4, 15]);
  assert.ok(!G.soundCells(4, DOTS, torn));
});

test('unsound dots and cells are refused', () => {
  for (const dots of [null, [], [-1], [49], [1.5], ['5'], [0, 1], [5, 5]]) assert.ok(!G.soundDots(4, dots), JSON.stringify(dots));
  const lone = G.start(4, DOTS);
  lone[0] = 1;
  for (const cells of [null, [], ANSWER.slice(1), ANSWER.map(String), ANSWER.map(() => 9), ANSWER.map(() => -1), lone]) {
    assert.ok(!G.soundCells(4, DOTS, cells), JSON.stringify(cells));
  }
});

for (const [level, count] of [['easy', 150], ['medium', 60], ['hard', 25]]) {
  test(`${level} puzzles are sound, need no guessing, and are as hard as the level`, () => {
    const lv = G.LEVELS[level], n = lv.n;
    let right = 0;
    for (let seed = 1; seed <= count; seed++) {
      const p = G.generate(level, random(seed));
      assert.ok(G.soundDots(n, p.dots) && G.isSolved(n, p.dots, p.answer), 'seed ' + seed);
      assert.ok(G.start(n, p.dots).filter((g) => g < 0).length > 2 * n, 'enough to do, seed ' + seed);
      const r = G.solve(n, p.dots, G.start(n, p.dots), lv.tier);
      assert.ok(r.done, 'seed ' + seed);
      assert.deepEqual(r.may.map((m) => 31 - Math.clz32(m)), p.answer, 'seed ' + seed);
      if (r.tier === lv.tier) right++;
    }
    assert.ok(right >= count * 0.9, right + ' of ' + count);
  });
}

test('trying everything also finds exactly one answer to easy puzzles', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const p = G.generate('easy', random(seed));
    assert.equal(countAnswers(5, p.dots), 1, 'seed ' + seed);
  }
});

test('hints are right and lead to the answer', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    const n = G.LEVELS[level].n;
    for (let seed = 1; seed <= 5; seed++) {
      const p = G.generate(level, random(seed)), cells = G.start(n, p.dots);
      for (let h; (h = G.hint(n, p.dots, cells));) {
        assert.equal(h.galaxy, p.answer[h.cell]);
        assert.ok(h.tier <= G.LEVELS[level].tier);
        assert.ok(G.add(n, p.dots, cells, h.galaxy, h.cell));
      }
      assert.deepEqual(cells, p.answer);
    }
  }
});
