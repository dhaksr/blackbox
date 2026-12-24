/*
 * The rules of Jelly Fleet, with no page code. The sky is W wide and H high,
 * y grows downwards, speeds are per second. step() moves everything on by a
 * short time and lists what happened in state.events.
 */
(function (root) {
  'use strict';
  var W = 160, H = 200;
  var SHIP = { w: 13, h: 9 }, MAX_LIVES = 6, SAFE = 2.2, TRIPLE = 9, SLOW = 7;
  var LEVELS = {
    easy: { name: 'Easy', lives: 5, speed: 7, every: 1.7, drops: 2, fall: 42, reefs: 4 },
    medium: { name: 'Medium', lives: 3, speed: 10, every: 1.1, drops: 4, fall: 55, reefs: 4 },
    hard: { name: 'Hard', lives: 3, speed: 14, every: 0.8, drops: 6, fall: 66, reefs: 3 }
  };
  // hp: hits needed. 4 wears a shell, 5 is the queen.
  var KINDS = {
    1: { w: 11, h: 9, hp: 1, points: 10 }, 2: { w: 10, h: 9, hp: 1, points: 20 },
    3: { w: 9, h: 9, hp: 1, points: 30 }, 4: { w: 11, h: 9, hp: 2, points: 50 },
    5: { w: 32, h: 22, hp: 16, points: 500 }
  };
  var STEP_X = 15, STEP_Y = 13, TOP = 24, SINK = 5;
  var FORMATIONS = [
    ['33333333', '22222222', '11111111', '11111111'],
    ['.333333.', '22222222', '22222222', '11....11', '11....11'],
    ['3.3.3.3.', '.3.3.3.3', '2.2.2.2.', '.2.2.2.2', '44444444'],
    ['...33...', '..3333..', '.222222.', '22222222', '44.11.44'],
    ['33....33', '22....22', '11111111', '44444444']
  ];
  var QUEEN_WAVE = 5; // every fifth wave, the queen sits in the gap of the last formation
  var GIFTS = ['triple', 'slow', 'bubble'];

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  /** Whether two boxes, given by their middles and sizes, overlap. */
  function touch(ax, ay, aw, ah, bx, by, bw, bh) {
    return Math.abs(ax - bx) * 2 < aw + bw && Math.abs(ay - by) * 2 < ah + bh;
  }

  function jelly(kind, x, y) {
    var k = KINDS[kind];
    return { kind: kind, x: x, y: y, w: k.w, h: k.h, hp: k.hp };
  }

  function formation(wave) {
    var rows = FORMATIONS[(wave - 1) % FORMATIONS.length], fleet = [];
    var left = (W - 7 * STEP_X) / 2;
    rows.forEach(function (row, r) {
      row.split('').forEach(function (c, i) {
        if (c !== '.') fleet.push(jelly(Number(c), left + i * STEP_X, TOP + r * STEP_Y));
      });
    });
    if (wave % QUEEN_WAVE === 0) fleet.push(jelly(5, W / 2, TOP + STEP_Y / 2));
    return fleet;
  }

  /** Small blocks of 4, each worn away by one hit. */
  function buildReefs(count, height) {
    var out = [];
    for (var n = 0; n < count; n++) {
      var middle = W * (n + 0.5) / count;
      for (var r = 0; r < 3; r++) {
        for (var c = 0; c < 5; c++) {
          if (r === 0 && (c === 0 || c === 4)) continue;
          if (r === 2 && c === 2) continue;
          out.push({ x: middle + (c - 2) * 4, y: height - 36 + r * 4 });
        }
      }
    }
    return out;
  }

  /** Each wave is a little quicker than the last, up to twice the first. */
  function rulesFor(level, wave) {
    var lv = LEVELS[level], more = 1 + Math.min(1, (wave - 1) * 0.07);
    return { speed: lv.speed * more, every: lv.every / more, drops: lv.drops + Math.floor(Math.min(4, (wave - 1) / 3)), fall: lv.fall * (1 + (more - 1) / 3) };
  }

  function blank(height) {
    return {
      height: height, time: 0, fleet: [], total: 0, dir: 1, sink: 0,
      ship: { x: W / 2, y: height - 9, safe: 0 }, shots: [], drops: [], reefs: [],
      snail: null, snailIn: 14, gift: null, triple: 0, slow: 0, bubble: false,
      cool: 0, nextDrop: 1, intro: 0, clear: 0, over: false, practice: false, events: []
    };
  }

  function startWave(s, wave) {
    s.wave = wave;
    s.fleet = formation(wave);
    s.total = s.fleet.length;
    s.rules = rulesFor(s.level, wave);
    s.dir = wave % 2 ? 1 : -1;
    s.sink = 0;
    s.shots = [];
    s.drops = [];
    s.reefs = buildReefs(LEVELS[s.level].reefs, s.height);
    s.nextDrop = 1;
    s.intro = 1.4;
    s.clear = 0;
  }

  /** from: { wave, score, lives } takes up a game at the start of that wave. */
  function newGame(level, from) {
    var s = blank(H);
    s.level = level;
    s.score = from ? from.score : 0;
    s.lives = from ? from.lives : LEVELS[level].lives;
    startWave(s, from ? from.wave : 1);
    return s;
  }

  function validSave(g) {
    return !!g && g.v === 1 && Object.prototype.hasOwnProperty.call(LEVELS, g.level) &&
      Number.isSafeInteger(g.wave) && g.wave >= 1 && Number.isSafeInteger(g.score) && g.score >= 0 &&
      Number.isInteger(g.lives) && g.lives >= 1 && g.lives <= MAX_LIVES;
  }

  /** A small sky for "How to play": no lives, no next wave. */
  function lesson(name) {
    var s = blank(100);
    s.level = 'easy';
    s.wave = 1;
    s.score = 0;
    s.lives = 1;
    s.practice = true;
    s.snailIn = Infinity;
    s.rules = { speed: 0, every: Infinity, drops: 0, fall: 38 };
    s.nextDrop = Infinity;
    if (name === 'steer') s.fleet = [jelly(1, 35, 22), jelly(2, 80, 22), jelly(3, 125, 22)];
    if (name === 'reef') {
      s.fleet = [jelly(1, 80, 16)];
      s.fleet[0].hp = Infinity;
      s.reefs = buildReefs(1, 100);
      s.rules.every = 1.4;
      s.rules.drops = 1;
      s.nextDrop = 0.6;
    }
    if (name === 'fleet') {
      s.fleet = [1, 2, 1, 2, 1].map(function (k, i) { return jelly(k, 50 + i * STEP_X, 14); });
      s.rules.speed = 14;
    }
    if (name === 'snail') s.snailIn = 0.5;
    s.total = s.fleet.length;
    return s;
  }

  function loseLife(s) {
    s.drops = [];
    s.ship.safe = SAFE;
    if (!s.practice) s.lives--;
    s.events.push({ type: 'hurt', x: s.ship.x, y: s.ship.y });
    if (s.lives > 0) return;
    s.over = true;
    s.events.push({ type: 'over' });
  }

  function takeGift(s, kind) {
    if (kind === 'triple') s.triple = TRIPLE;
    if (kind === 'slow') s.slow = SLOW;
    if (kind === 'bubble') s.bubble = true;
    s.events.push({ type: 'gift', kind: kind, x: s.ship.x, y: s.ship.y });
  }

  function moveShip(s, input, dt) {
    var ship = s.ship, half = SHIP.w / 2;
    // A finger is followed almost at once; keys move at a steady speed.
    if (typeof input.target === 'number') ship.x += clamp(input.target - ship.x, -300 * dt, 300 * dt);
    else ship.x += (input.dir || 0) * 105 * dt;
    ship.x = clamp(ship.x, half, W - half);
    ship.safe = Math.max(0, ship.safe - dt);
    s.cool = Math.max(0, s.cool - dt);
    if (!input.fire || s.cool > 0 || s.intro > 0 || s.clear > 0) return;
    s.cool = 0.36;
    (s.triple > 0 ? [-32, 0, 32] : [0]).forEach(function (vx) {
      s.shots.push({ x: ship.x, y: ship.y - 6, vx: vx });
    });
    s.events.push({ type: 'shoot' });
  }

  function moveFleet(s, dt) {
    if (!s.fleet.length) return;
    var left = Infinity, right = -Infinity, low = -Infinity, high = Infinity;
    s.fleet.forEach(function (j) {
      left = Math.min(left, j.x - j.w / 2);
      right = Math.max(right, j.x + j.w / 2);
      low = Math.max(low, j.y + j.h / 2);
      high = Math.min(high, j.y - j.h / 2);
    });
    var gone = 1 - s.fleet.length / s.total;
    var dx = s.rules.speed * (1 + 2.5 * gone * gone) * dt * s.dir, dy = 0;
    if (s.rules.speed && (s.dir > 0 ? right + dx > W - 2 : left + dx < 2)) {
      s.dir = -s.dir;
      s.sink += SINK;
      dx = 0;
    }
    if (s.sink > 0) { dy = Math.min(s.sink, 18 * dt); s.sink -= dy; }
    s.fleet.forEach(function (j) { j.x += dx; j.y += dy; });
    s.reefs = s.reefs.filter(function (b) {
      return !s.fleet.some(function (j) { return touch(b.x, b.y, 4, 4, j.x, j.y, j.w, j.h); });
    });
    if (low + dy < s.ship.y - SHIP.h / 2) return;
    // They made it down: that costs a life, and they float back up.
    var up = high - 17;
    s.fleet.forEach(function (j) { j.y -= up; });
    s.sink = 0;
    s.events.push({ type: 'landed' });
    loseLife(s);
  }

  function letDrop(s, dt, random) {
    s.nextDrop -= dt;
    if (s.nextDrop > 0) return;
    s.nextDrop = s.rules.every * (0.6 + 0.8 * random());
    // Only the lowest of each column, and never from right above the ship.
    var from = s.fleet.filter(function (j) {
      return j.y < s.ship.y - 45 && !s.fleet.some(function (k) { return k.y > j.y && Math.abs(k.x - j.x) < 6; });
    });
    if (!from.length || s.drops.length >= s.rules.drops) return;
    var j = from[Math.floor(random() * from.length)];
    if (random() < 0.35) { // some are aimed
      from.forEach(function (k) { if (Math.abs(k.x - s.ship.x) < Math.abs(j.x - s.ship.x)) j = k; });
    }
    (j.kind === 5 ? [-16, 0, 16] : [0]).forEach(function (vx) {
      s.drops.push({ x: j.x, y: j.y + j.h / 2, vx: vx });
    });
  }

  function moveSnail(s, dt, random) {
    if (!s.snail) {
      s.snailIn -= dt;
      if (s.snailIn > 0) return;
      var dir = random() < 0.5 ? 1 : -1;
      s.snail = { x: dir > 0 ? -8 : W + 8, y: 8, dir: dir };
      s.snailIn = s.practice ? 1 : 15 + 8 * random();
      s.events.push({ type: 'snail' });
      return;
    }
    s.snail.x += s.snail.dir * 24 * dt;
    if (s.snail.x < -9 || s.snail.x > W + 9) s.snail = null;
  }

  function hitSomething(s, shot, random) {
    var i, j;
    if (s.snail && touch(shot.x, shot.y, 1.5, 5, s.snail.x, s.snail.y, 15, 10)) {
      s.score += 100;
      s.events.push({ type: 'pop', kind: 'snail', points: 100, x: s.snail.x, y: s.snail.y });
      if (!s.gift) s.gift = { x: clamp(s.snail.x, 6, W - 6), y: s.snail.y, kind: GIFTS[Math.floor(random() * GIFTS.length)] };
      s.snail = null;
      return true;
    }
    for (i = 0; i < s.fleet.length; i++) {
      j = s.fleet[i];
      if (!touch(shot.x, shot.y, 1.5, 5, j.x, j.y, j.w, j.h)) continue;
      j.hp--;
      if (j.hp > 0) {
        s.events.push({ type: 'dent', x: shot.x, y: shot.y });
      } else {
        s.fleet.splice(i, 1);
        s.score += KINDS[j.kind].points;
        s.events.push({ type: 'pop', kind: j.kind, points: KINDS[j.kind].points, x: j.x, y: j.y });
      }
      return true;
    }
    return false;
  }

  function moveThings(s, dt, random) {
    s.shots = s.shots.filter(function (b) {
      b.x += b.vx * dt;
      b.y -= 165 * dt;
      return b.y > -4 && !hitSomething(s, b, random);
    });
    var hurt = false, ship = s.ship;
    s.drops = s.drops.filter(function (d) {
      d.x += d.vx * dt;
      d.y += s.rules.fall * (s.slow > 0 ? 0.5 : 1) * dt;
      for (var i = 0; i < s.reefs.length; i++) {
        if (!touch(d.x, d.y, 2, 4, s.reefs[i].x, s.reefs[i].y, 4, 4)) continue;
        s.events.push({ type: 'blocked', x: s.reefs[i].x, y: s.reefs[i].y });
        s.reefs.splice(i, 1);
        return false;
      }
      // A little smaller than it looks, so that a near miss is a miss.
      if (!ship.safe && touch(d.x, d.y, 2, 4, ship.x, ship.y, SHIP.w - 3, SHIP.h - 2)) { hurt = true; return false; }
      return d.y < s.height + 4;
    });
    if (hurt && s.bubble) {
      s.bubble = false;
      ship.safe = 1;
      s.events.push({ type: 'burst', x: ship.x, y: ship.y });
    } else if (hurt) loseLife(s);

    if (!s.gift) return;
    s.gift.y += 32 * dt;
    if (touch(s.gift.x, s.gift.y, 9, 9, ship.x, ship.y, SHIP.w + 2, SHIP.h)) {
      takeGift(s, s.gift.kind);
      s.gift = null;
    } else if (s.gift.y > s.height + 6) s.gift = null;
  }

  /**
   * input: { fire, dir } for keys (dir -1, 0 or 1) or { fire, target } for a
   * finger, target being where the ship should go.
   */
  function step(s, input, dt, random) {
    s.events = [];
    if (s.over) return s;
    s.time += dt;
    s.triple = Math.max(0, s.triple - dt);
    s.slow = Math.max(0, s.slow - dt);
    moveShip(s, input, dt);
    if (s.intro > 0) { s.intro = Math.max(0, s.intro - dt); return s; }
    moveFleet(s, dt * (s.slow > 0 ? 0.4 : 1));
    if (s.over) return s;
    if (!s.clear) {
      letDrop(s, dt * (s.slow > 0 ? 0.5 : 1), random);
      moveSnail(s, dt, random);
    }
    moveThings(s, dt, random);
    if (s.over || s.practice || s.fleet.length) return s;

    // The sky is empty: a short breath, in which a falling gift can be caught.
    if (!s.clear) {
      s.clear = 1.2;
      s.drops = [];
      s.snail = null;
      s.events.push({ type: 'clear' });
    }
    s.clear -= dt;
    if (s.clear > 0 || s.gift) { s.clear = Math.max(s.clear, 1e-6); return s; }
    if (s.wave % QUEEN_WAVE === 0 && s.lives < MAX_LIVES) s.lives++;
    startWave(s, s.wave + 1);
    s.events.push({ type: 'wave' });
    return s;
  }

  root.JellyFleet = {
    W: W, H: H, SHIP: SHIP, LEVELS: LEVELS, KINDS: KINDS, TRIPLE: TRIPLE, SLOW: SLOW,
    newGame: newGame, lesson: lesson, step: step, validSave: validSave
  };
})(typeof window === 'undefined' ? globalThis : window);
