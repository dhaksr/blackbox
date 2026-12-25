/*
 * The rules of Last Lighthouse, with no page code. The sea is W wide and H
 * high, y grows downwards, speeds are per second. The beam's angle is 0 straight
 * up and grows to the right. step() moves everything on by a short time and
 * lists what happened in state.events.
 */
(function (root) {
  'use strict';
  var W = 160, H = 200;
  var REACH = 1.45;          // how far the beam turns to each side
  var MAX_LIVES = 6, FLARE = 4, BOTTLE_HOLD = 0.8, HOME = 15, INTRO = 2.2;
  var LEVELS = {
    easy: { name: 'Easy', lives: 5, half: 0.17, drift: 0.8, gap: 6.2, extra: 0 },
    medium: { name: 'Medium', lives: 3, half: 0.15, drift: 1.05, gap: 4.7, extra: 1 },
    hard: { name: 'Hard', lives: 3, half: 0.125, drift: 1.35, gap: 3.6, extra: 2 }
  };
  // guide: speed in the light. drift: speed in the dark. learn and forget:
  // seconds of light to be fully on course, and of dark to be fully lost.
  var KINDS = {
    boat: { r: 4, guide: 21, drift: 6, learn: 0.35, forget: 1.7, points: 10 },
    liner: { r: 6.5, guide: 14, drift: 4.5, learn: 0.5, forget: 2.2, points: 30 },
    speedboat: { r: 3.5, guide: 36, drift: 9, learn: 0.25, forget: 1.1, points: 20 },
    pirate: { r: 5, guide: 15, drift: 9, learn: 1.3, forget: 0.5, points: 15 }
  };
  // Rocks for the nights in turn: x, y, size.
  var SEAS = [
    [[22, 98, 9], [138, 98, 9]],
    [[18, 122, 9], [80, 88, 8], [142, 122, 9]],
    [[38, 76, 8], [122, 108, 9], [16, 142, 8]],
    [[18, 84, 8], [62, 116, 8], [110, 80, 8], [146, 132, 9]],
    [[80, 70, 8], [24, 106, 9], [136, 106, 9]]
  ];
  var STORM = 5; // every fifth night

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function lamp(s) { return { x: W / 2, y: s.height - 12 }; }
  function angleTo(s, x, y) { var l = lamp(s); return Math.atan2(x - l.x, l.y - y); }

  /** The rock with the nearest edge, and how far off that edge is. */
  function nearestRock(rocks, x, y) {
    var best = null;
    rocks.forEach(function (r) {
      var d = Math.hypot(r.x - x, r.y - y) - r.r;
      if (!best || d < best.d) best = { rock: r, d: d };
    });
    return best;
  }
  function toRocks(list) { return list.map(function (r) { return { x: r[0], y: r[1], r: r[2] }; }); }
  function ship(kind, x, y) { return { kind: kind, x: x, y: y, r: KINDS[kind].r, course: 0, lit: false, vx: 0, vy: 0 }; }

  function isStorm(night) { return night % STORM === 0; }
  /** What is new tonight, in a few words. */
  function news(night) {
    if (isStorm(night)) return 'Storm! Ships drift faster';
    return { 1: 'Light the ships home', 2: 'Liners are slow to steer', 3: 'Pirates! Keep them dark',
      4: 'No light gets into fog', 6: 'Speedboats don\'t wait' }[night] || '';
  }

  /** Tonight's ships, each with the moment and the place it appears. */
  function plan(s, random) {
    var n = s.night, L = LEVELS[s.level], count = Math.min(16, 4 + n + L.extra);
    var gap = Math.max(L.gap * 0.55, L.gap * Math.pow(0.95, n - 1)), list = [], at = 0;
    for (var i = 0; i < count; i++) {
      var roll = random(), kind = 'boat';
      if (n >= 3 && (roll < 0.2 || (n === 3 && i === 1))) kind = 'pirate';
      else if (n >= 2 && (roll < 0.38 || (n === 2 && i === 1))) kind = 'liner';
      else if (n >= 6 && (roll < 0.58 || (n === 6 && i === 1))) kind = 'speedboat';
      // Of a few places, the first that leaves time to act; else the best of them.
      var place = null;
      for (var t = 0; t < 12; t++) {
        var side = n >= 4 && random() < 0.3, right = random() < 0.5;
        var p = side ? { x: right ? W + 6 : -6, y: 14 + random() * 30 } : { x: 14 + random() * (W - 28), y: -7 };
        p.time = nearestRock(s.rocks, p.x, p.y).d / (KINDS[kind].drift * s.drift);
        if (!place || p.time > place.time) place = p;
        if (p.time > 9) { place = p; break; }
      }
      list.push({ kind: kind, at: at, x: place.x, y: place.y });
      at += gap * (0.7 + random() * 0.6);
    }
    return list;
  }

  function startNight(s, night, random) {
    var L = LEVELS[s.level], i;
    s.night = night;
    s.rocks = toRocks(SEAS[(night - 1) % SEAS.length]);
    s.drift = L.drift * Math.min(1.6, 1 + 0.04 * (night - 1)) * (isStorm(night) ? 1.25 : 1);
    s.intro = INTRO;
    s.clock = 0;
    s.wrecks = 0;
    s.ships = [];
    s.flare = 0;
    s.bottle = null;
    s.queue = plan(s, random);
    s.total = s.queue.length;
    s.bottleAt = night >= 2 ? s.queue[Math.floor(s.total / 2)].at + 1 : Infinity;
    s.fog = [];
    for (i = 0; i < (night < 4 ? 0 : night < 8 ? 1 : 2); i++) {
      s.fog.push({ x: 30 + random() * 100, y: 46 + i * 46 + random() * 14, r: 17, vx: random() < 0.5 ? 5 : -5 });
    }
  }

  /** from: where to continue, as saved at the start of a night. */
  function newGame(level, from, random) {
    var s = {
      level: level, height: H, half: LEVELS[level].half, angle: 0, time: 0, over: false, events: [],
      score: from ? from.score : 0, lives: from ? from.lives : LEVELS[level].lives
    };
    startNight(s, from ? from.night : 1, random || Math.random);
    return s;
  }

  function validSave(v) {
    function whole(n, lo, hi) { return Number.isSafeInteger(n) && n >= lo && n <= hi; }
    return !!v && v.v === 1 && Object.prototype.hasOwnProperty.call(LEVELS, v.level) &&
      whole(v.night, 1, 9999) && whole(v.score, 0, 1e9) && whole(v.lives, 1, MAX_LIVES);
  }

  // Small seas to practise in. They start again until they have gone well.
  var LESSONS = {
    guide: { rocks: [[134, 42, 8]], ships: [['boat', 60, -5]] },
    two: { rocks: [[14, 62, 8], [146, 62, 8]], ships: [['boat', 34, -5], ['boat', 126, -5]] },
    pirate: { rocks: [[26, 50, 8], [134, 50, 8]], ships: [['pirate', 100, -5], ['boat', 50, -5]] },
    flare: { rocks: [[14, 60, 8], [146, 60, 8]], ships: [['boat', 30, -5], ['boat', 80, -5], ['boat', 130, -5]], bottle: true }
  };
  function lesson(scene) {
    var s = {
      level: 'easy', lesson: scene, height: 100, half: 0.2, angle: 0, time: 0, over: false, events: [],
      score: 0, lives: 1, night: 0, drift: 0.75, intro: 0, clock: 0, queue: [], fog: [], total: 0, bottleAt: Infinity
    };
    resetLesson(s);
    return s;
  }
  function resetLesson(s) {
    var d = LESSONS[s.lesson];
    s.rocks = toRocks(d.rocks);
    s.ships = d.ships.map(function (a) { return ship(a[0], a[1], a[2]); });
    s.bottle = d.bottle ? { x: 80, y: 38, vx: 0, held: 0 } : null;
    s.wrecks = 0;
    s.flare = 0;
  }

  function inBeam(s, x, y, r) {
    var l = lamp(s), d = Math.hypot(x - l.x, y - l.y);
    return Math.abs(angleTo(s, x, y) - s.angle) <= s.half + Math.asin(Math.min(1, r * 0.6 / d));
  }
  function inFog(s, x, y) {
    return s.fog.some(function (f) { return Math.hypot(f.x - x, f.y - y) < f.r; });
  }

  /** The way home from here, bending round any rock that is in the way. */
  function wayHome(s, b) {
    var l = lamp(s), dx = l.x - b.x, dy = l.y - b.y, d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    s.rocks.forEach(function (r) {
      var nx = b.x - r.x, ny = b.y - r.y, away = Math.hypot(nx, ny) || 1, room = away - r.r - b.r - 2;
      nx /= away; ny /= away;
      if (room > 10 || dx * nx + dy * ny > 0) return;
      var turn = dx * -ny + dy * nx < 0 ? -1 : 1, near = clamp(1 - room / 10, 0, 1);
      var out = room < 0 ? 0.6 : 0; // too close: also away from the rock
      dx += (-ny * turn + nx * out - dx) * near;
      dy += (nx * turn + ny * out - dy) * near;
    });
    d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d };
  }

  function loseLife(s) {
    if (s.lesson) return;
    s.lives--;
    if (s.lives <= 0) { s.over = true; s.events.push({ type: 'over' }); }
  }

  /** Moves one ship; false once it has gone home or down. */
  function sail(s, b, dt) {
    var k = KINDS[b.kind], l = lamp(s), pirate = b.kind === 'pirate';
    b.lit = s.flare > 0 || (inBeam(s, b.x, b.y, b.r) && !inFog(s, b.x, b.y));
    b.course = clamp(b.course + (b.lit ? dt / k.learn : -dt / k.forget), 0, 1);
    var way = wayHome(s, b), near = nearestRock(s.rocks, b.x, b.y);
    var rx = near.rock.x - b.x, ry = near.rock.y - b.y, d = Math.hypot(rx, ry) || 1;
    var go = k.guide * b.course, slip = k.drift * s.drift * (1 - b.course);
    b.vx = way.x * go + rx / d * slip;
    b.vy = way.y * go + ry / d * slip;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (Math.hypot(l.x - b.x, l.y - b.y) < HOME) {
      if (pirate) { s.wrecks++; s.events.push({ type: 'raid', x: b.x, y: b.y }); loseLife(s); }
      else { s.score += k.points; s.events.push({ type: 'home', x: b.x, y: b.y, points: k.points }); }
      return false;
    }
    if (nearestRock(s.rocks, b.x, b.y).d < b.r * 0.5) {
      if (pirate) { s.score += k.points; s.events.push({ type: 'sunk', x: b.x, y: b.y, points: k.points }); }
      else { s.wrecks++; s.events.push({ type: 'wreck', x: b.x, y: b.y }); loseLife(s); }
      return false;
    }
    return true;
  }

  function moveBottle(s, dt) {
    var b = s.bottle;
    if (!b) return;
    b.x += b.vx * dt;
    if (inBeam(s, b.x, b.y, 3) && !inFog(s, b.x, b.y)) b.held += dt;
    else b.held = Math.max(0, b.held - dt);
    if (b.held >= BOTTLE_HOLD) {
      s.flare = FLARE;
      s.bottle = null;
      s.events.push({ type: 'flare', x: b.x, y: b.y });
    } else if (b.x < -8 || b.x > W + 8) s.bottle = null;
  }

  /**
   * input: { target: angle } points the beam there, { dir: -1, 0 or 1 } turns it.
   */
  function step(s, input, dt, random) {
    s.events = [];
    if (s.over) return s;
    s.time += dt;
    if (input.target !== undefined) s.angle += clamp(clamp(input.target, -REACH, REACH) - s.angle, -6 * dt, 6 * dt);
    else if (input.dir) s.angle = clamp(s.angle + input.dir * 1.9 * dt, -REACH, REACH);
    if (s.intro > 0) { s.intro -= dt; return s; }
    s.clock += dt;
    // With nothing left at sea, the next ship needn't be waited for.
    if (s.queue.length && !s.ships.length && s.queue[0].at > s.clock + 0.6) s.clock = s.queue[0].at - 0.6;
    while (s.queue.length && s.queue[0].at <= s.clock) {
      var q = s.queue.shift();
      s.ships.push(ship(q.kind, q.x, q.y));
    }
    if (s.clock >= s.bottleAt) {
      var right = random() < 0.5;
      s.bottle = { x: right ? W + 5 : -5, y: 26 + random() * 24, vx: right ? -11 : 11, held: 0 };
      s.bottleAt = Infinity;
    }
    s.fog.forEach(function (f) {
      f.x += f.vx * dt;
      if ((f.x < 16 && f.vx < 0) || (f.x > W - 16 && f.vx > 0)) f.vx = -f.vx;
    });
    s.flare = Math.max(0, s.flare - dt);
    moveBottle(s, dt);
    s.ships = s.ships.filter(function (b) { return s.over || sail(s, b, dt); });
    if (s.over) return s;
    if (s.lesson) {
      if (!s.ships.length) {
        var missed = s.wrecks || (LESSONS[s.lesson].bottle && s.bottle);
        s.events.push({ type: missed ? 'again' : 'taught' });
        resetLesson(s);
      }
    } else if (!s.ships.length && !s.queue.length) {
      var clean = !s.wrecks, life = isStorm(s.night) && s.lives < MAX_LIVES;
      if (clean) s.score += 50;
      if (life) s.lives++;
      startNight(s, s.night + 1, random);
      s.events.push({ type: 'night', clean: clean, life: life });
    }
    return s;
  }

  root.LastLighthouse = {
    W: W, H: H, REACH: REACH, LEVELS: LEVELS, KINDS: KINDS, SEAS: SEAS, FLARE: FLARE, INTRO: INTRO, BOTTLE_HOLD: BOTTLE_HOLD,
    newGame: newGame, validSave: validSave, lesson: lesson, step: step, news: news, isStorm: isStorm,
    lamp: lamp, angleTo: angleTo, nearestRock: nearestRock, inBeam: inBeam, inFog: inFog, ship: ship
  };
})(typeof window === 'undefined' ? globalThis : window);
