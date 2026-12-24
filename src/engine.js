/*
 * Black Box rules. No page code here, so it can be tested on its own.
 *
 * Cells are numbered 0..n*n-1, row by row.
 * Lasers are numbered 0..4n-1: the top edge left to right, the right edge
 * top to bottom, the bottom edge left to right, the left edge top to bottom.
 */
(function (root) {
  'use strict';

  // Directions, clockwise: up, right, down, left.
  var DX = [0, 1, 0, -1];
  var DY = [-1, 0, 1, 0];

  var LEVELS = {
    easy: { name: 'Easy', n: 5, balls: 3 },
    medium: { name: 'Medium', n: 8, balls: 5 },
    hard: { name: 'Hard', n: 10, balls: 8 }
  };

  /** Where a laser sits (just outside the grid) and which way it points. */
  function laserStart(n, laser) {
    var side = Math.floor(laser / n);
    var i = laser % n;
    if (side === 0) return { x: i, y: -1, dir: 2 };
    if (side === 1) return { x: n, y: i, dir: 3 };
    if (side === 2) return { x: i, y: n, dir: 0 };
    return { x: -1, y: i, dir: 1 };
  }

  /** The laser number at an outside position, or -1 if it is inside. */
  function laserAt(n, x, y) {
    if (y < 0) return x;
    if (x >= n) return n + y;
    if (y >= n) return 2 * n + x;
    if (x < 0) return 3 * n + y;
    return -1;
  }

  /**
   * Fire one laser. Returns { type: 'hit' | 'reflect' | 'exit', exit, path }.
   * exit is the laser number where the beam came out (exit type only).
   */
  function fire(n, balls, laser) {
    var isBall = {};
    balls.forEach(function (b) { isBall[b] = true; });

    var at = laserStart(n, laser);
    var x = at.x, y = at.y, dir = at.dir;
    var path = [{ x: x, y: y }];

    // side: 0 straight ahead, -1 ahead and to the left, 1 ahead and to the right.
    function ballAhead(side) {
      var s = (dir + side + 4) % 4;
      var bx = x + DX[dir] + (side ? DX[s] : 0);
      var by = y + DY[dir] + (side ? DY[s] : 0);
      return bx >= 0 && by >= 0 && bx < n && by < n && !!isBall[by * n + bx];
    }
    function step() {
      x += DX[dir];
      y += DY[dir];
      path.push({ x: x, y: y });
    }

    // On the edge, a head-on ball wins over a ball beside the entry point.
    if (ballAhead(0)) {
      step();
      return { type: 'hit', exit: -1, path: path };
    }
    if (ballAhead(-1) || ballAhead(1)) {
      return { type: 'reflect', exit: -1, path: path };
    }
    step();

    for (;;) {
      var out = laserAt(n, x, y);
      if (out >= 0) {
        return out === laser
          ? { type: 'reflect', exit: -1, path: path }
          : { type: 'exit', exit: out, path: path };
      }
      if (ballAhead(0)) {
        step();
        return { type: 'hit', exit: -1, path: path };
      }
      if (ballAhead(-1)) dir = (dir + 1) % 4;
      else if (ballAhead(1)) dir = (dir + 3) % 4;
      else step();
    }
  }

  function sameResult(a, b) {
    return a.type === b.type && a.exit === b.exit;
  }

  /**
   * Compare a guess with the hidden balls by laser results, not positions.
   * Returns { ok: true }, or { ok: false, laser, known } where laser is one
   * that the guess gets wrong; known means the player had already seen it.
   */
  function check(n, balls, guesses, seen, random) {
    var wrong = [];
    for (var l = 0; l < 4 * n; l++) {
      if (!sameResult(fire(n, balls, l), fire(n, guesses, l))) wrong.push(l);
    }
    if (!wrong.length) return { ok: true };
    var known = seen.filter(function (l) { return wrong.indexOf(l) >= 0; });
    if (known.length) return { ok: false, laser: known[0], known: true };
    var pick = Math.floor((random || Math.random)() * wrong.length);
    return { ok: false, laser: wrong[pick], known: false };
  }

  function randomBalls(n, count, random) {
    var rnd = random || Math.random;
    var cells = [];
    for (var i = 0; i < n * n; i++) cells.push(i);
    for (var k = 0; k < count; k++) {
      var j = k + Math.floor(rnd() * (cells.length - k));
      var t = cells[k]; cells[k] = cells[j]; cells[j] = t;
    }
    return cells.slice(0, count).sort(function (a, b) { return a - b; });
  }

  var api = {
    LEVELS: LEVELS, laserStart: laserStart, laserAt: laserAt, fire: fire,
    sameResult: sameResult, check: check, randomBalls: randomBalls
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BlackBox = api;
})(this);
