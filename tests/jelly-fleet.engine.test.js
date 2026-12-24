import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/jelly-fleet/engine.js';

const E = globalThis.JellyFleet;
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
/** Goes for the nearest jelly and steps aside for drops, looking up three times a second. */
function player(s) {
  if (s.look === undefined || s.time - s.look > 0.3) { s.look = s.time; s.go = choose(s); }
  return s.go;
}
function choose(s) {
  const x = s.ship.x;
  const drop = s.drops.find((d) => d.y > s.ship.y - 40 && Math.abs(d.x - x) < 9);
  if (drop) return { fire: true, dir: x < 12 ? 1 : x > E.W - 12 ? -1 : drop.x > x ? -1 : 1 };
  const goal = s.gift || [...s.fleet].sort((a, b) => b.y - a.y || Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  return { fire: true, dir: goal && Math.abs(goal.x - x) > 3 ? Math.sign(goal.x - x) : 0 };
}

test('nothing moves during the "Wave" notice, then the fleet does', () => {
  const s = E.newGame('easy');
  const x = s.fleet[0].x;
  run(s, 1.3, { fire: true });
  assert.equal(s.fleet[0].x, x);
  assert.equal(s.shots.length, 0);
  run(s, 1);
  assert.notEqual(s.fleet[0].x, x);
});

test('keys and fingers both steer, and the ship stays in the sky', () => {
  const s = E.newGame('easy');
  run(s, 3, { dir: 1 });
  assert.equal(s.ship.x, E.W - E.SHIP.w / 2);
  run(s, 1, { target: 40 });
  assert.ok(Math.abs(s.ship.x - 40) < 1e-6);
  run(s, 1, { target: -999 });
  assert.equal(s.ship.x, E.SHIP.w / 2);
});

test('a shot pops one jelly and scores it; a shell takes two', () => {
  const s = E.newGame('easy');
  s.intro = 0;
  s.fleet = [{ kind: 3, x: 80, y: 40, w: 9, h: 9, hp: 1 }, { kind: 4, x: 20, y: 40, w: 11, h: 9, hp: 2 }];
  s.rules.speed = 0;
  s.shots = [{ x: 80, y: 60, vx: 0 }, { x: 20, y: 60, vx: 0 }];
  assert.deepEqual(run(s, 0.3).filter((e) => e !== 'shoot').sort(), ['dent', 'pop']);
  assert.equal(s.score, 30);
  assert.equal(s.fleet.length, 1);
  assert.equal(s.fleet[0].hp, 1);
  assert.equal(s.shots.length, 0);
});

test('a drop costs a life, then nothing hurts for a moment', () => {
  const s = E.newGame('medium');
  s.intro = 0;
  s.reefs = [];
  const drop = () => { s.drops = [{ x: s.ship.x, y: s.ship.y - 10, vx: 0 }]; s.nextDrop = 9; };
  drop();
  run(s, 0.5);
  assert.equal(s.lives, 2);
  drop();
  run(s, 0.5);
  assert.equal(s.lives, 2);
  s.ship.safe = 0;
  s.bubble = true;
  drop();
  run(s, 0.5);
  assert.equal(s.lives, 2, 'the bubble took it');
  assert.equal(s.bubble, false);
});

test('a reef takes a drop and loses one piece; own shots pass', () => {
  const s = E.newGame('easy');
  s.intro = 0;
  const pieces = s.reefs.length, reef = s.reefs[12].x + 4; // the second reef's middle
  s.nextDrop = 9;
  s.drops = [{ x: reef, y: 150, vx: 0 }];
  assert.ok(run(s, 1).includes('blocked'));
  assert.equal(s.reefs.length, pieces - 1);
  s.fleet.forEach((j) => { j.hp = 99; });
  s.nextDrop = 9;
  assert.ok(run(s, 2, { target: reef, fire: true }).includes('dent'));
  assert.equal(s.reefs.length, pieces - 1);
});

test('a fleet that lands costs a life and floats back up', () => {
  const s = E.newGame('medium');
  s.intro = 0;
  s.fleet.forEach((j) => { j.y += 110; });
  s.sink = 10;
  s.ship.safe = 9;
  assert.ok(run(s, 1).includes('landed'));
  assert.equal(s.lives, 2);
  assert.ok(Math.max(...s.fleet.map((j) => j.y)) < 80);
});

test('the snail brings each gift, and each does what it says', () => {
  for (const [r, kind] of [[0, 'triple'], [0.4, 'slow'], [0.9, 'bubble']]) {
    const s = E.lesson('snail');
    s.snail = { x: 80, y: 8, dir: 1 };
    s.shots = [{ x: 80, y: 14, vx: 0 }];
    const events = run(s, 5, { target: 80 }, () => r);
    assert.ok(events.includes('gift'), kind);
    assert.ok(s[kind], kind);
  }
  const s = E.lesson('steer');
  s.triple = 5;
  E.step(s, { fire: true }, TICK, Math.random);
  assert.equal(s.shots.length, 3);
});

test('clearing the sky starts the next wave; the queen gives a life', () => {
  const s = E.newGame('easy', { wave: 5, score: 100, lives: 3 });
  assert.equal(s.fleet.filter((j) => j.kind === 5).length, 1);
  s.intro = 0;
  s.fleet = [];
  const events = run(s, 2);
  assert.deepEqual(events.filter((e) => e === 'clear' || e === 'wave'), ['clear', 'wave']);
  assert.equal(s.wave, 6);
  assert.equal(s.lives, 4);
});

test('losing the last life ends the game, and nothing moves after', () => {
  const s = E.newGame('hard', { wave: 1, score: 0, lives: 1 });
  s.intro = 0;
  s.drops = [{ x: s.ship.x, y: s.ship.y, vx: 0 }];
  assert.deepEqual(run(s, 0.1), ['hurt', 'over']);
  const before = JSON.stringify(s);
  run(s, 1, { fire: true, dir: 1 });
  assert.equal(JSON.stringify(s), before);
});

test('How to play cannot be lost', () => {
  const s = E.lesson('reef');
  assert.ok(run(s, 20, { target: 20 }).length >= 0);
  const f = E.lesson('fleet');
  run(f, 120);
  assert.equal(s.over || f.over, false);
});

test('every level can be played, the harder ones for less long, and nothing ever goes astray', () => {
  const waves = {};
  for (const level of Object.keys(E.LEVELS)) {
    waves[level] = 0;
    for (let game = 1; game <= 12; game++) {
      const s = E.newGame(level), random = seeded(game * 7919);
      while (!s.over && s.time < 600) {
        run(s, 1, player, random);
        for (const o of [...s.fleet, ...s.shots, ...s.drops, s.ship]) assert.ok(Number.isFinite(o.x) && Number.isFinite(o.y));
        for (const j of s.fleet) assert.ok(j.x > 0 && j.x < E.W && j.y < E.H, 'jelly in the sky');
        assert.ok(s.shots.length < 40 && s.drops.length < 20);
      }
      waves[level] += s.wave / 12;
    }
  }
  assert.ok(waves.easy > waves.medium && waves.medium > waves.hard, JSON.stringify(waves));
  assert.ok(waves.easy >= 3, 'easy is easy: ' + waves.easy);
});

test('only a sound save is taken up', () => {
  const good = { v: 1, level: 'easy', wave: 3, score: 700, lives: 2 };
  assert.ok(E.validSave(good));
  for (const bad of [null, 5, 'x', [], {}, { ...good, v: 2 }, { ...good, level: 'toString' }, { ...good, wave: 0 },
    { ...good, score: -1 }, { ...good, score: '7' }, { ...good, lives: 0 }, { ...good, lives: 1e9 }]) assert.ok(!E.validSave(bad));
});
