import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const box = {};
vm.runInNewContext(readFileSync(new URL('../src/2048/engine.js', import.meta.url), 'utf8'), box);
const G = box.Game2048;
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
const sum = (b) => b.reduce((a, v) => a + v, 0);
const row = (...r) => [...r, ...Array(12).fill(0)];

test('one row, slid left', () => {
  const cases = [
    [[0, 0, 0, 2], [2, 0, 0, 0], 0],
    [[2, 0, 0, 2], [4, 0, 0, 0], 4],
    [[2, 2, 2, 2], [4, 4, 0, 0], 8],   // a joined tile doesn't join again
    [[2, 2, 2, 0], [4, 2, 0, 0], 4],   // the pair nearest the wall joins
    [[4, 2, 2, 0], [4, 4, 0, 0], 4],
    [[2, 2, 4, 8], [4, 4, 8, 0], 4],
    [[2, 4, 2, 4], [2, 4, 2, 4], 0],
    [[1024, 1024, 0, 0], [2048, 0, 0, 0], 2048]
  ];
  for (const [from, to, gained] of cases) {
    const r = G.move(row(...from), 'left');
    assert.deepEqual(plain(r.board), row(...to), from.join());
    assert.equal(r.gained, gained);
    assert.equal(r.moved, from.join() !== to.join());
  }
});

test('right, up and down pair from their own wall', () => {
  assert.deepEqual(plain(G.move(row(2, 2, 2, 0), 'right').board), row(0, 0, 2, 4));
  const col = [2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0];
  assert.deepEqual(plain(G.move(col, 'up').board), [4, 0, 0, 0, 2, 0, 0, 0, ...Array(8).fill(0)]);
  assert.deepEqual(plain(G.move(col, 'down').board), [...Array(8).fill(0), 2, 0, 0, 0, 4, 0, 0, 0]);
});

test('the end is only when the board is full and nothing joins', () => {
  const stuck = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2];
  assert.equal(G.canMove(stuck), false);
  assert.equal(G.canMove([...stuck.slice(0, 15), 0]), true);
  assert.equal(G.canMove([...stuck.slice(0, 15), 4]), true);
});

test('new tiles land on empty squares, about nine 2s to each 4', () => {
  const random = seeded(7);
  let fours = 0;
  const seen = new Set();
  for (let i = 0; i < 5000; i++) {
    const b = [2, ...Array(15).fill(0)];
    const at = G.addTile(b, random);
    assert.notEqual(at, 0);
    seen.add(at);
    if (b[at] === 4) fours++; else assert.equal(b[at], 2);
  }
  assert.equal(seen.size, 15);
  assert.ok(fours > 400 && fours < 600, `${fours} fours`);
  assert.equal(G.addTile(Array(16).fill(2), random), -1);
});

test('300 random games on each size keep to the rules', () => {
  const dirs = ['left', 'right', 'up', 'down'];
  for (const { n } of Object.values(G.LEVELS)) for (let seed = 1; seed <= 300; seed++) {
    const random = seeded(seed);
    let board = G.start(n, random);
    assert.equal(board.filter(Boolean).length, 2);
    for (;;) {
      const r = G.move(board, dirs[Math.floor(random() * 4)]);
      assert.equal(sum(r.board), sum(board), 'sliding keeps the total');
      assert.equal(r.steps.length, board.filter(Boolean).length, 'every tile is accounted for');
      assert.equal(r.board.filter(Boolean).length, r.steps.length - r.joined.length);
      if (r.moved) {
        board = r.board;
        assert.ok(G.addTile(board, random) >= 0, 'there is always room after a move');
        assert.ok(G.validBoard(plain(board), n));
      } else if (!G.canMove(board)) break;
    }
    assert.ok(board.every(Boolean));
  }
});

test('every goal fits its board, and other sizes slide by their own walls', () => {
  // The largest tile a board of n by n can hold is 2 to the power n * n + 1.
  for (const { n, goal } of Object.values(G.LEVELS)) assert.ok(goal <= 2 ** (n * n + 1) / 2, `${goal} on ${n}`);
  assert.deepEqual(plain(G.move([0, 2, 2, 0, 0, 0, 4, 0, 4], 'right').board), [0, 0, 4, 0, 0, 0, 0, 0, 8]);
  const five = Array(25).fill(0);
  five[3] = five[23] = 2;
  assert.equal(G.move(five, 'down').board[23], 4);
  assert.equal(G.validBoard([2, ...Array(8).fill(0)], 3), true);
  assert.equal(G.validBoard([2048, ...Array(8).fill(0)], 3), false);
  assert.equal(G.validBoard([2, ...Array(15).fill(0)], 5), false);
});

test('damaged saves are refused', () => {
  const ok = [2, ...Array(15).fill(0)];
  assert.equal(G.validBoard(ok, 4), true);
  for (const bad of [null, {}, [], Array(16).fill(0), ok.slice(1), [3, ...ok.slice(1)], [1, ...ok.slice(1)],
    ['2', ...ok.slice(1)], [-2, ...ok.slice(1)], [2.5, ...ok.slice(1)], [262144, ...ok.slice(1)], [null, ...ok.slice(1)]]) {
    assert.equal(G.validBoard(bad, 4), false, JSON.stringify(bad));
  }
});
