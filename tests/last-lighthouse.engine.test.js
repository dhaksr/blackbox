import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/last-lighthouse/engine.js';

const E = globalThis.LastLighthouse;
const TICK = 1 / 120;
/** The same "random" numbers every time. */
function seeded(n) { return () => (n = (n * 16807) % 2147483647) / 2147483647; }
function run(s, seconds, input = {}, random = seeded(1)) {
  const events = [];
  for (let i = 0; i < seconds / TICK; i++) {
    E.step(s, typeof input === 'function' ? input(s) : input, TICK, random);
    events.push(...s.events.map((e) => e.type));
  }
  return events;
}
/** A quiet sea with only these ships, and one far in the future so that the night goes on. */
function sea(ships, night = 1, level = 'medium') {
  const s = E.newGame(level, { night, score: 0, lives: 3 }, seeded(3));
  Object.assign(s, { intro: 0, fog: [], bottleAt: Infinity, ships: ships.map((a) => E.ship(...a)) });
  s.queue = [{ kind: 'boat', at: 1e6, x: 80, y: -7 }];
  return s;
}
const follow = (b) => (s) => ({ target: E.angleTo(s, b.x, b.y) });
const until = (s, input, seconds = 40) => {
  const n = s.ships.length;
  for (let t = 0; t < seconds; t += TICK) {
    E.step(s, typeof input === 'function' ? input(s) : input, TICK, seeded(1));
    if (s.ships.length < n) return s.events.map((e) => e.type);
  }
  return [];
};

test('a ship in the light comes home and scores; in the dark it is wrecked and costs a life', () => {
  let s = sea([['boat', 40, 20]]);
  assert.deepEqual(until(s, follow(s.ships[0])), ['home']);
  assert.deepEqual([s.score, s.lives], [10, 3]);
  s = sea([['boat', 40, 20]]);
  assert.deepEqual(until(s, { target: 1.4 }), ['wreck']);
  assert.deepEqual([s.score, s.lives], [0, 2]);
});

test('pirates are the other way round', () => {
  let s = sea([['pirate', 40, 20]]);
  assert.deepEqual(until(s, follow(s.ships[0])), ['raid']);
  assert.equal(s.lives, 2);
  s = sea([['pirate', 40, 20]]);
  assert.deepEqual(until(s, { target: 1.4 }), ['sunk']);
  assert.deepEqual([s.score, s.lives], [15, 3]);
});

test('from anywhere, with any rocks, a ship that stays lit never hits one', () => {
  for (let night = 1; night <= E.SEAS.length; night++) {
    for (const kind of Object.keys(E.KINDS)) {
      for (let x = -6; x <= E.W + 6; x += 13) {
        for (let y = -7; y <= 150; y += 13) {
          const s = sea([[kind, x, y]], night);
          s.flare = 1e9;
          if (E.nearestRock(s.rocks, x, y).d < E.KINDS[kind].r + 1.5) continue;
          s.ships[0].course = 1;
          assert.deepEqual(until(s, {}, 25), [kind === 'pirate' ? 'raid' : 'home'], `${kind} from ${x}, ${y} on night ${night}`);
        }
      }
    }
  }
});

test('a ship holds its course for a moment after the light leaves', () => {
  const s = sea([['boat', 80, 20]]);
  run(s, 1, { target: 0 });
  assert.equal(s.ships[0].course, 1);
  s.angle = 1.4;
  run(s, 0.5, { target: 1.4 });
  assert.ok(s.ships[0].course > 0.5 && s.ships[0].vy > 5);
  run(s, 2, { target: 1.4 });
  assert.equal(s.ships[0].course, 0);
});

test('light does not get into fog, but a flare does', () => {
  const s = sea([['boat', 80, 40]]);
  s.fog = [{ x: 80, y: 40, r: 17, vx: 0 }];
  run(s, 0.5, { target: 0 });
  assert.equal(s.ships[0].lit, false);
  s.flare = 1;
  run(s, 0.1, { target: 0 });
  assert.equal(s.ships[0].lit, true);
});

test('holding the light on a bottle sets off the flare, a passing sweep does not', () => {
  const s = sea([['boat', 20, 20]]);
  s.bottle = { x: 80, y: 60, vx: 0, held: 0 };
  assert.ok(!run(s, E.BOTTLE_HOLD / 2, { target: 0 }).includes('flare'));
  s.angle = 1.2;
  run(s, 1, { target: 1.2 });
  assert.equal(s.bottle.held, 0);
  assert.ok(run(s, 2, { target: 0 }).includes('flare'));
  assert.ok(s.ships[0].lit);
});

test('the beam stops at both sides, for keys and pointers', () => {
  const s = sea([]);
  run(s, 3, { dir: 1 });
  assert.equal(s.angle, E.REACH);
  run(s, 3, { target: -9 });
  assert.equal(s.angle, -E.REACH);
});

test('a night ends when its ships are gone; a clean one scores more, and a storm gives a life back', () => {
  const s = sea([], 5);
  s.queue = [];
  E.step(s, {}, TICK, seeded(1));
  assert.deepEqual(s.events, [{ type: 'night', clean: true, life: true }]);
  assert.deepEqual([s.night, s.score, s.lives], [6, 50, 4]);
});

test('no ship appears with too little time to reach it', () => {
  for (const level of Object.keys(E.LEVELS)) {
    for (let night = 1; night <= 30; night++) {
      const s = E.newGame(level, { night, score: 0, lives: 3 }, seeded(night * 31));
      for (const q of s.queue) {
        const time = E.nearestRock(s.rocks, q.x, q.y).d / (E.KINDS[q.kind].drift * s.drift);
        assert.ok(time > 2.5, `${q.kind} on ${level}, night ${night}: ${time.toFixed(1)} s`);
      }
    }
  }
});

test('the last life ends the game, and then nothing moves', () => {
  const s = sea([['boat', 40, 20], ['boat', 120, 20]]);
  s.lives = 1;
  assert.deepEqual(until(s, { target: 1.4 }), ['wreck', 'over']);
  const before = JSON.stringify(s.ships);
  run(s, 1);
  assert.equal(JSON.stringify(s.ships), before);
});

test('the practice seas can be done as told, and start again when they go wrong', () => {
  const nearest = (s) => [...s.ships].filter((b) => b.kind !== 'pirate')
    .sort((a, b) => a.course - b.course)[0];
  for (const scene of ['guide', 'two', 'pirate', 'flare']) {
    const s = E.lesson(scene);
    let look = -9, goal = 0;
    const events = run(s, 30, () => {
      if (s.time - look > 0.6) {
        look = s.time;
        const b = s.bottle || nearest(s);
        if (b) goal = E.angleTo(s, b.x, b.y);
      }
      return { target: goal };
    });
    assert.ok(events.includes('taught'), scene);
  }
  const s = E.lesson('guide');
  const events = run(s, 30, { target: -1.4 });
  assert.ok(events.includes('again') && !events.includes('taught') && !events.includes('over'));
});

test('only whole, sensible saves are accepted', () => {
  const good = { v: 1, level: 'easy', night: 3, score: 120, lives: 2 };
  assert.ok(E.validSave(good));
  for (const bad of [null, 'x', {}, { ...good, level: 'constructor' }, { ...good, night: 0 }, { ...good, lives: 99 }, { ...good, score: 1.5 }]) {
    assert.ok(!E.validSave(bad));
  }
});
