/*
 * The rules of Two at Once, with no page code.
 * A puzzle is { mirror, sides: [sun, moon] }. Each side is a maze of n by n
 * squares, numbered row by row:
 *   start, home  squares
 *   holes        squares that end the walk
 *   right, down  squares with a wall on their right or lower edge
 * Where both are is written [sun square, moon square], or -1 for one that fell.
 */
(function (root) {
  'use strict';
  // moves is the range that the shortest solution has to be in.
  var LEVELS = {
    easy: { name: 'Easy', n: 4, holes: 2, moves: [6, 8], mirror: false },
    medium: { name: 'Medium', n: 5, holes: 3, moves: [11, 14], mirror: false },
    hard: { name: 'Hard', n: 6, holes: 4, moves: [16, 20], mirror: true }
  };
  var WALLS = 0.18; // how many of the inner edges are walls
  var DIRS = ['up', 'right', 'down', 'left'];
  var DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];

  function has(list, v) { return list.indexOf(v) >= 0; }

  /** For every square, where each direction leads: a square, itself if blocked, or -1 for a hole. */
  function exits(n, side) {
    var out = [];
    for (var c = 0; c < n * n; c++) {
      var x = c % n, y = Math.floor(c / n), to = [];
      for (var k = 0; k < 4; k++) {
        var nx = x + DX[k], ny = y + DY[k], o = ny * n + nx;
        var blocked = nx < 0 || ny < 0 || nx >= n || ny >= n ||
          has(k % 2 ? side.right : side.down, k === 1 || k === 2 ? c : o);
        to.push(blocked ? c : has(side.holes, o) ? -1 : o);
      }
      out.push(to);
    }
    return out;
  }

  /** The direction one of the two really goes in: in a mirrored puzzle Moon swaps left and right. */
  function turn(p, who, k) { return p.mirror && who === 1 && k % 2 ? 4 - k : k; }

  /** Moves both one square. */
  function step(p, at, dir) {
    var k = DIRS.indexOf(dir);
    return at.map(function (c, who) { return exits(p.n, p.sides[who])[c][turn(p, who, k)]; });
  }

  function isHome(p, at) { return at[0] === p.sides[0].home && at[1] === p.sides[1].home; }

  /**
   * Walks through every position that can be reached from one, without falling.
   * Returns the shortest way home (null if there is none), and whether home
   * can still be reached from every one of those positions.
   */
  function explore(p, from) {
    var all = p.n * p.n, maps = [exits(p.n, p.sides[0]), exits(p.n, p.sides[1])];
    var first = from[0] * all + from[1], goal = p.sides[0].home * all + p.sides[1].home;
    var how = {}, before = {}, list = [first];
    how[first] = null;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      for (var k = 0; k < 4; k++) {
        var a = maps[0][Math.floor(s / all)][k], b = maps[1][s % all][turn(p, 1, k)];
        if (a < 0 || b < 0) continue;
        var o = a * all + b;
        if (o === s) continue;
        if (how[o] === undefined) { how[o] = { from: s, dir: DIRS[k] }; list.push(o); }
        (before[o] = before[o] || []).push(s);
      }
    }
    if (how[goal] === undefined) return { way: null, safe: false };
    var way = [];
    for (var h = how[goal]; h; h = how[h.from]) way.unshift(h.dir);
    var back = [goal], seen = {};
    seen[goal] = true;
    for (var j = 0; j < back.length; j++) {
      (before[back[j]] || []).forEach(function (q) { if (!seen[q]) { seen[q] = true; back.push(q); } });
    }
    return { way: way, safe: back.length === list.length };
  }

  /** The directions of a shortest way home, or null. */
  function solve(p, from) { return explore(p, from).way; }

  /** Whether every square that isn't a hole can be walked to, so that a maze has no dead rooms. */
  function connected(n, side) {
    var map = exits(n, side), list = [side.start];
    for (var i = 0; i < list.length; i++) {
      map[list[i]].forEach(function (o) { if (o >= 0 && !has(list, o)) list.push(o); });
    }
    return list.length === n * n - side.holes.length;
  }

  function randomSide(lv, random) {
    var n = lv.n, side, picked, c;
    function pick() {
      do { c = Math.floor(random() * n * n); } while (has(picked, c));
      picked.push(c);
      return c;
    }
    do {
      picked = [];
      side = { start: pick(), home: pick(), holes: [], right: [], down: [] };
      while (side.holes.length < lv.holes) side.holes.push(pick());
      for (c = 0; c < n * n; c++) {
        if (c % n < n - 1 && random() < WALLS) side.right.push(c);
        if (c < n * (n - 1) && random() < WALLS) side.down.push(c);
      }
    } while (!connected(n, side));
    return side;
  }

  /**
   * Makes a puzzle whose shortest solution suits the level. Short of falling,
   * nothing the player does can make it impossible.
   */
  function generate(level, random) {
    var lv = LEVELS[level], p, found;
    do {
      p = { n: lv.n, mirror: lv.mirror, sides: [randomSide(lv, random), randomSide(lv, random)] };
      found = explore(p, [p.sides[0].start, p.sides[1].start]);
    } while (!found.safe || found.way.length < lv.moves[0] || found.way.length > lv.moves[1]);
    return p;
  }

  /** Whether something read from storage is a puzzle of this level. */
  function valid(p, level) {
    var lv = LEVELS[level], all = lv.n * lv.n;
    function square(c) { return Number.isInteger(c) && c >= 0 && c < all; }
    function squares(a) { return Array.isArray(a) && a.every(function (c, i) { return square(c) && a.indexOf(c) === i; }); }
    return !!p && p.n === lv.n && p.mirror === lv.mirror && Array.isArray(p.sides) && p.sides.length === 2 &&
      p.sides.every(function (s) {
        return !!s && square(s.start) && square(s.home) && [s.holes, s.right, s.down].every(squares) &&
          !has(s.holes, s.start) && !has(s.holes, s.home);
      }) && explore(p, [p.sides[0].start, p.sides[1].start]).safe;
  }

  root.TwoAtOnce = { LEVELS: LEVELS, DIRS: DIRS, step: step, isHome: isHome, solve: solve, generate: generate, valid: valid };
})(typeof window === 'undefined' ? globalThis : window);
