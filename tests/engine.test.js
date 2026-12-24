import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { build } from '../tools/build.js';

const sandbox = { module: { exports: {} } };
vm.runInNewContext(readFileSync(new URL('../src/engine.js', import.meta.url), 'utf8'), sandbox);
const BB = sandbox.module.exports;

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
const at = (n, x, y) => y * n + x;
const top = (x) => x, right = (n, y) => n + y, bottom = (n, x) => 2 * n + x, left = (n, y) => 3 * n + y;
function expectFire(n, balls, laser, type, exit = -1) {
  const r = BB.fire(n, balls.map(([x, y]) => at(n, x, y)), laser);
  assert.deepEqual([r.type, r.exit], [type, exit]);
}

test('an empty box lets every laser straight through', () => {
  for (let i = 0; i < 8; i++) {
    expectFire(8, [], top(i), 'exit', bottom(8, i));
    expectFire(8, [], left(8, i), 'exit', right(8, i));
  }
});

test('head-on is a hit, also on the first row', () => {
  expectFire(8, [[3, 5]], top(3), 'hit');
  expectFire(8, [[3, 0]], top(3), 'hit');
});

test('one ball turns the laser away, from each side and direction', () => {
  const b = [[3, 3]];
  expectFire(8, b, top(2), 'exit', left(8, 2));
  expectFire(8, b, top(4), 'exit', right(8, 2));
  expectFire(8, b, bottom(8, 2), 'exit', left(8, 4));
  expectFire(8, b, left(8, 2), 'exit', top(2));
  expectFire(8, b, right(8, 4), 'exit', bottom(8, 4));
});

test('two balls either side send the laser back', () => {
  expectFire(8, [[2, 4], [4, 4]], top(3), 'reflect');
});

test('a ball on the edge beside the entry point reflects', () => {
  expectFire(8, [[3, 0]], top(2), 'reflect');
  expectFire(8, [[3, 0]], top(4), 'reflect');
  expectFire(8, [[0, 7]], left(8, 6), 'reflect');
});

test('a hit wins over an edge reflection', () => {
  expectFire(8, [[2, 0], [3, 0]], top(3), 'hit');
});

test('a ball straight ahead wins over balls beside it', () => {
  expectFire(8, [[2, 4], [3, 4], [4, 4]], top(3), 'hit');
});

test('several turns in one shot', () => {
  // Down column 1, turned right by (0,4), then up by (5,4).
  expectFire(8, [[0, 4], [5, 4]], top(1), 'exit', top(4));
});

test('lasers are reversible, continuous and end, on many random boxes', () => {
  const rnd = seeded(1);
  for (let k = 0; k < 6000; k++) {
    const n = 3 + Math.floor(rnd() * 8);
    const balls = BB.randomBalls(n, Math.floor(rnd() * Math.min(n * n, 14)), rnd);
    for (let l = 0; l < 4 * n; l++) {
      const r = BB.fire(n, balls, l);
      if (r.type === 'exit') {
        assert.notEqual(r.exit, l);
        const back = BB.fire(n, balls, r.exit);
        assert.equal(back.type, 'exit');
        assert.equal(back.exit, l);
      }
      for (let i = 1; i < r.path.length; i++) {
        const p = r.path[i - 1], q = r.path[i];
        assert.equal(Math.abs(p.x - q.x) + Math.abs(p.y - q.y), 1);
      }
      const onBall = r.path.filter((p) => p.x >= 0 && p.y >= 0 && p.x < n && p.y < n && balls.includes(at(n, p.x, p.y)));
      assert.equal(onBall.length, r.type === 'hit' ? 1 : 0);
    }
  }
});

test('random boxes have the right number of different balls, spread everywhere', () => {
  const rnd = seeded(2), used = new Set();
  for (let k = 0; k < 2000; k++) {
    const b = BB.randomBalls(8, 5, rnd);
    assert.equal(new Set(b).size, 5);
    b.forEach((c) => { assert.ok(c >= 0 && c < 64); used.add(c); });
  }
  assert.equal(used.size, 64);
});

test('the answer check goes by laser results, not positions', () => {
  // Find two different layouts that no laser can tell apart.
  const rnd = seeded(3), byResult = new Map();
  let twins = null;
  for (let k = 0; k < 200000 && !twins; k++) {
    const b = BB.randomBalls(5, 5, rnd);
    const key = Array.from({ length: 20 }, (_, l) => { const r = BB.fire(5, b, l); return r.type + r.exit; }).join();
    const other = byResult.get(key);
    if (other && String(other) !== String(b)) twins = [other, b];
    byResult.set(key, b);
  }
  assert.ok(twins, 'found a pair of twins');
  assert.equal(BB.check(5, twins[0], twins[1], []).ok, true);
});

test('a wrong answer always names a laser that proves it', () => {
  const rnd = seeded(4);
  for (let k = 0; k < 5000; k++) {
    const balls = BB.randomBalls(8, 5, rnd), guess = BB.randomBalls(8, 5, rnd);
    const seen = [0, 5, 9, 17, 30];
    const c = BB.check(8, balls, guess, seen, rnd);
    if (c.ok) continue;
    assert.equal(BB.sameResult(BB.fire(8, balls, c.laser), BB.fire(8, guess, c.laser)), false);
    assert.equal(c.known, seen.includes(c.laser));
  }
});

test('docs/index.html is up to date with src/', () => {
  assert.equal(readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8'), build());
});
