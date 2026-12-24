import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const sandbox = { module: { exports: {} } };
vm.runInNewContext(readFileSync(new URL('../src/liars-grid/engine.js', import.meta.url), 'utf8'), sandbox);
const LG = sandbox.module.exports;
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

test('neighbours stay on the grid', () => {
  assert.deepEqual(plain(LG.neighbours(4, 0)), [1, 4, 5]);
  assert.deepEqual(plain(LG.neighbours(4, 7)), [2, 3, 6, 10, 11]);
  assert.equal(LG.neighbours(4, 5).length, 8);
  assert.equal(LG.count(4, [1, 4, 15], 0), 2);
});

test('the lessons in How to play hold', () => {
  // Two 0s side by side: only the squares touching both are proved safe.
  assert.deepEqual(plain(LG.prove(4, { 1: 0, 2: 0 }, [], 0, 0)), { safe: [5, 6], mines: [] });
  // One number alone could be the liar, so it proves nothing.
  assert.deepEqual(plain(LG.prove(4, { 1: 0 }, [], 0, 0)), { safe: [], mines: [] });
  // Even a lie is only off by one: a 0 in the corner of a 2 by 2 grid.
  assert.equal(LG.prove(2, { 0: 0, 1: 2 }, [], 0, 0), null);
});

/** The same question answered the slow way: try every grid there is. */
function bruteForce(n, numbers, known, a, b) {
  const covered = [...Array(n * n).keys()].filter((c) => numbers[c] === undefined);
  let mine = 0, safe = 0, any = false;
  for (let bits = 0; bits < 1 << covered.length; bits++) {
    const mines = covered.filter((_, i) => bits >> i & 1);
    if (!known.every((c) => mines.includes(c))) continue;
    let ok = true;
    for (let r = a; r <= b && ok; r++) {
      let lies = 0, allOpen = true;
      for (let c = r * n; c < (r + 1) * n; c++) {
        if (numbers[c] === undefined) { if (!mines.includes(c)) allOpen = false; continue; }
        const d = Math.abs(LG.count(n, mines, c) - numbers[c]);
        if (d > 1) ok = false;
        lies += d;
      }
      if (lies > 1 || (allOpen && lies !== 1)) ok = false;
    }
    if (!ok) continue;
    any = true;
    covered.forEach((c, i) => { if (bits >> i & 1) mine |= 1 << c; else safe |= 1 << c; });
  }
  if (!any) return null;
  const free = covered.filter((c) => !known.includes(c));
  return { safe: free.filter((c) => !(mine >> c & 1)), mines: free.filter((c) => !(safe >> c & 1)) };
}

test('proofs agree with trying every possible grid', () => {
  const rnd = seeded(5);
  const pick = (k) => Math.floor(rnd() * k);
  let useful = 0;
  for (let i = 0; i < 400; i++) {
    const mines = [...Array(16).keys()].filter(() => rnd() < 0.3);
    const numbers = {};
    for (let c = 0; c < 16; c++) {
      if (!mines.includes(c) && rnd() < 0.7) numbers[c] = Math.max(0, LG.count(4, mines, c) + (rnd() < 0.2 ? pick(3) - 1 : 0));
    }
    const known = mines.filter(() => rnd() < 0.2);
    const a = pick(4), b = a + pick(4 - a);
    const sort = (p) => p && { safe: plain(p.safe).sort((x, y) => x - y), mines: plain(p.mines).sort((x, y) => x - y) };
    const want = bruteForce(4, numbers, known, a, b);
    if (want && want.safe.length + want.mines.length) useful++;
    assert.deepEqual(sort(LG.prove(4, numbers, known, a, b)), want, 'case ' + i);
  }
  assert.ok(useful > 50);
});

for (const [level, lv] of Object.entries(LG.LEVELS)) {
  test(`every ${level} puzzle follows the rules and never needs a guess`, () => {
    const n = lv.n;
    for (let seed = 1; seed <= 60; seed++) {
      const p = LG.generate(level, seeded(seed));
      assert.equal(new Set(p.mines).size, lv.mines);
      assert.equal(p.liars.length, n);
      for (let c = 0; c < n * n; c++) {
        const lies = p.liars[Math.floor(c / n)] === c;
        if (p.mines.includes(c)) { assert.equal(p.shown[c], -1); assert.ok(!lies); continue; }
        assert.equal(Math.abs(p.shown[c] - LG.count(n, p.mines, c)), lies ? 1 : 0);
        assert.ok(p.shown[c] >= 0);
      }
      // Play it: open only what is proved, and never meet a mine.
      const numbers = {}, known = [];
      p.open.forEach((c) => { numbers[c] = p.shown[c]; });
      for (let d; (d = LG.deduce(n, lv.reach, numbers, known));) {
        d.safe.forEach((c) => { assert.ok(!p.mines.includes(c)); numbers[c] = p.shown[c]; });
        d.mines.forEach((c) => { assert.ok(p.mines.includes(c)); known.push(c); });
      }
      assert.equal(Object.keys(numbers).length, n * n - lv.mines, `seed ${seed} gets stuck`);
      assert.ok(p.open.length < (n * n - lv.mines) * 0.8, `seed ${seed} gives too much away`);
    }
  });
}
