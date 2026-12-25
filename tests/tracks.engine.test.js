import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const sandbox = { module: { exports: {} } };
vm.runInNewContext(readFileSync(new URL('../src/tracks/engine.js', import.meta.url), 'utf8'), sandbox);
const T = sandbox.module.exports;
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

const small = { n: 4, path: [4, 5, 1, 2, 3, 7, 11, 10, 14], fixed: [4, 14] };

test('edges are shared by the two squares beside them', () => {
  assert.equal(T.edge(4, 5, 1), T.edge(4, 6, 3));
  assert.equal(T.edge(4, 5, 2), T.edge(4, 9, 0));
  assert.equal(new Set([...Array(16).keys()].flatMap((c) => [0, 1, 2, 3].map((d) => T.edge(4, c, d)))).size, 40);
  assert.equal(T.next(4, 3, 1), -1);
  assert.equal(T.next(4, 4, 3), -1);
  assert.equal(T.toward(4, 3, 4), -1);
});

test('numbers count the squares with track', () => {
  assert.deepEqual(plain(T.counts(small)), [3, 3, 2, 1, 1, 2, 3, 3]);
});

test('only one whole line with every number right is a solution', () => {
  const all = plain(T.answer(small));
  assert.ok(T.inspect(small, all).solved);
  assert.ok(!T.inspect(small, all.slice(0, -2).concat(all.slice(-1))).joined);
  // Straight there: joined, but the numbers are wrong.
  const short = { n: 4, path: [4, 5, 6, 10, 14], fixed: [4, 14] };
  const r = T.inspect(small, plain(T.answer(short)));
  assert.ok(r.joined && r.whole && !r.match && !r.solved);
  // A loop beside a finished line is not part of it.
  const line = { n: 5, path: [15, 20], fixed: [15, 20] };
  const loop = [[2, 1], [2, 2], [3, 2], [7, 1]].map(([c, d]) => T.edge(5, c, d));
  const l = T.inspect(line, plain(T.answer(line)).concat(loop));
  assert.ok(l.joined && !l.whole && !l.solved);
});

/** Counts answers the slow way: walk every line from A that fits the numbers. */
function countAnswers(p) {
  const n = p.n, left = plain(T.counts(p)), links = plain(T.fixedLinks(p));
  const end = p.path[p.path.length - 1], used = new Set();
  const must = [...Array(n * n).keys()].map((c) => [0, 1, 2, 3].filter((d) => links.includes(T.edge(n, c, d))));
  let found = 0;
  (function walk(c, from) {
    const r = Math.floor(c / n), k = n + c % n;
    if (used.has(c) || !left[r] || !left[k]) return;
    if (must[c].length === 2 && !must[c].includes(from)) return;
    used.add(c); left[r]--; left[k]--;
    const others = must[c].filter((d) => d !== from);
    if (c === end) {
      if (left.every((v) => v === 0) && links.every((e) => e === T.exit(p) || e === T.entry(p) ||
        [...used].some((u) => must[u].some((d) => T.edge(n, u, d) === e)))) found++;
    } else if (others.length < 2) {
      for (const d of others.length ? others : [0, 1, 2, 3]) {
        const to = T.next(n, c, d);
        if (to >= 0 && d !== from) walk(to, (d + 2) % 4);
      }
    }
    used.delete(c); left[r]++; left[k]++;
  })(p.path[0], 3);
  return found;
}

test('trying every line finds exactly one answer to the easy puzzles', () => {
  for (let seed = 1; seed <= 60; seed++) assert.equal(countAnswers(T.generate('easy', seeded(seed))), 1, 'seed ' + seed);
});

for (const [level, lv] of Object.entries(T.LEVELS)) {
  test(`every ${level} puzzle is sound, and hints solve it without a guess`, () => {
    const n = lv.n;
    for (let seed = 1; seed <= (level === 'hard' ? 12 : 40); seed++) {
      const p = T.generate(level, seeded(seed)), right = plain(T.answer(p)), name = `${level}, seed ${seed}`;
      assert.equal(new Set(p.path).size, p.path.length, name);
      assert.equal(p.path[0] % n, 0);
      assert.ok(p.path[p.path.length - 1] >= n * (n - 1));
      p.path.forEach((c, i) => assert.ok(!i || T.toward(n, p.path[i - 1], c) >= 0));
      assert.ok(T.counts(p).every((k) => k > 0));
      assert.ok(p.fixed.length <= n / 2 + 3, name + ' gives too much away');
      assert.ok(T.solvable(p, lv.skill), name);
      if (lv.skill > 1) assert.ok(!T.solvable(p, lv.skill - 1), name + ' is too easy');

      const links = plain(T.fixedLinks(p)), marks = Array(n * n).fill(0);
      let steps = 0;
      while (!T.inspect(p, links).solved) {
        const h = T.hint(p, links, marks);
        assert.ok(h && steps++ < 300, name + ' gets stuck');
        assert.ok(h.cells.length + h.links.length > 0);
        h.cells.forEach((c) => { assert.equal(h.value === T.YES, p.path.includes(c), name); marks[c] = h.value; });
        h.links.forEach((e) => { assert.ok(right.includes(e) && !links.includes(e), name); links.push(e); });
      }
    }
  });
}

test('hints never run out where trouble lies far ahead', () => {
  // On these puzzles a hint once found nothing, part of the way through.
  for (const seed of [40, 55, 62, 67, 76]) {
    const p = T.generate('hard', seeded(seed)), links = plain(T.fixedLinks(p)), marks = Array(81).fill(0);
    for (let steps = 0; !T.inspect(p, links).solved; steps++) {
      const h = T.hint(p, links, marks);
      assert.ok(h && steps < 300, 'seed ' + seed + ' gets stuck');
      h.cells.forEach((c) => { marks[c] = h.value; });
      // The game takes the marks off the squares beside new track.
      h.links.forEach((e) => {
        links.push(e);
        for (let c = 0; c < 81; c++) if ([0, 1, 2, 3].some((d) => T.edge(9, c, d) === e)) marks[c] = 0;
      });
    }
  }
});

test('the puzzles in the browser tests have one answer', () => {
  assert.equal(countAnswers(small), 1);
  assert.equal(countAnswers({ n: 6, path: [6, 7, 1, 2, 3, 9, 15, 14, 20, 26, 27, 28, 34], fixed: [6, 34] }), 1);
});
