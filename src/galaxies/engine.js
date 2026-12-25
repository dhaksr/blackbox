/*
 * Galaxies rules. No page code here, so it can be tested on its own.
 *
 * The grid is divided into galaxies. Each has one dot, is in one piece, and
 * looks the same after half a turn around its dot. Squares are numbered
 * 0..n*n-1, row by row. A dot can be in the middle of a square, on a line or on
 * a corner, so dots are numbered on a grid twice as fine: 0..(2n-1)^2-1, where
 * even columns and rows are the middles of squares.
 *
 * `cells` holds the galaxy of every square, as an index in `dots`, or -1.
 */
(function (root) {
  'use strict';

  // tier: the hardest reasoning a puzzle may need, see solve(); a puzzle of the
  // level must also need it. small: how many one-square galaxies it may have.
  var LEVELS = {
    easy: { name: 'Easy', n: 5, tier: 1, small: 1 },
    medium: { name: 'Medium', n: 7, tier: 2, small: 3 },
    hard: { name: 'Hard', n: 9, tier: 3, small: 4 }
  };

  function dotX(n, d) { return d % (2 * n - 1); }
  function dotY(n, d) { return Math.floor(d / (2 * n - 1)); }

  /** The square half a turn around dot d from square c, or -1 if off the grid. */
  function mirror(n, d, c) {
    var x = dotX(n, d) - c % n, y = dotY(n, d) - Math.floor(c / n);
    return x < 0 || y < 0 || x >= n || y >= n ? -1 : y * n + x;
  }

  /** The one, two or four squares that a dot touches. They are always its own. */
  function core(n, d) {
    var x = dotX(n, d), y = dotY(n, d), out = [];
    for (var j = y >> 1; j <= (y + 1) >> 1; j++) {
      for (var i = x >> 1; i <= (x + 1) >> 1; i++) out.push(j * n + i);
    }
    return out;
  }

  function sides(n, c) {
    var x = c % n, out = [];
    if (c >= n) out.push(c - n);
    if (x < n - 1) out.push(c + 1);
    if (c < n * n - n) out.push(c + n);
    if (x) out.push(c - 1);
    return out;
  }

  /** The grid at the start: only the squares that touch a dot are taken. */
  function start(n, dots) {
    var cells = [];
    for (var c = 0; c < n * n; c++) cells.push(-1);
    dots.forEach(function (d, g) { core(n, d).forEach(function (c) { cells[c] = g; }); });
    return cells;
  }

  /**
   * Why square c cannot join galaxy g now: 'taken', 'edge' or 'dot' (its
   * opposite is off the grid, or taken), 'far' (it does not touch the galaxy),
   * or '' if it can. So a galaxy is always in one piece.
   */
  function blocked(n, dots, cells, g, c) {
    var m = mirror(n, dots[g], c);
    if (cells[c] >= 0) return 'taken';
    if (!sides(n, c).some(function (s) { return cells[s] === g; })) return 'far';
    return m < 0 ? 'edge' : cells[m] >= 0 ? 'dot' : '';
  }

  /** Puts square c, and its opposite, in galaxy g. Changes `cells`. */
  function add(n, dots, cells, g, c) {
    if (blocked(n, dots, cells, g, c)) return false;
    cells[c] = cells[mirror(n, dots[g], c)] = g;
    return true;
  }

  /** Takes out square c, its opposite, and whatever that cuts off from the dot. */
  function remove(n, dots, cells, c) {
    var g = cells[c];
    if (g < 0 || core(n, dots[g]).indexOf(c) >= 0) return false;
    cells[mirror(n, dots[g], c)] = -1;
    cells[c] = -1;
    loose(n, dots, cells).forEach(function (l) { cells[l] = -1; });
    return true;
  }

  /** Whether any galaxy can still grow. */
  function canGrow(n, dots, cells) {
    return dots.some(function (d, g) {
      return cells.some(function (v, c) { return !blocked(n, dots, cells, g, c); });
    });
  }

  /** Squares joined to dot d by squares for which ok(c) is true. */
  function reach(n, d, ok) {
    var todo = core(n, d), seen = [];
    todo.forEach(function (c) { seen[c] = true; });
    while (todo.length) {
      sides(n, todo.pop()).forEach(function (c) {
        if (!seen[c] && ok(c)) { seen[c] = true; todo.push(c); }
      });
    }
    return seen;
  }

  /** Squares in a galaxy but not joined to its dot. */
  function loose(n, dots, cells) {
    var out = [];
    dots.forEach(function (d, g) {
      var seen = reach(n, d, function (c) { return cells[c] === g; });
      cells.forEach(function (o, c) { if (o === g && !seen[c]) out.push(c); });
    });
    return out;
  }

  /** Dots off the grid, or touching the same square, make no sense. */
  function soundDots(n, dots) {
    var used = [];
    return Array.isArray(dots) && dots.length > 0 && dots.length < 31 && dots.every(function (d) {
      if (!Number.isInteger(d) || d < 0 || d >= (2 * n - 1) * (2 * n - 1)) return false;
      return core(n, d).every(function (c) {
        if (used[c]) return false;
        used[c] = true;
        return true;
      });
    });
  }

  /** Whether `cells` could come up in play: dots keep their squares, opposites match, all in one piece. */
  function soundCells(n, dots, cells) {
    if (!Array.isArray(cells) || cells.length !== n * n) return false;
    var fixed = start(n, dots);
    return cells.every(function (g, c) {
      if (g === -1) return fixed[c] < 0;
      if (!Number.isInteger(g) || g < 0 || g >= dots.length || (fixed[c] >= 0 && fixed[c] !== g)) return false;
      var m = mirror(n, dots[g], c);
      return m >= 0 && cells[m] === g;
    }) && !loose(n, dots, cells).length;
  }

  function isSolved(n, dots, cells) {
    return cells.indexOf(-1) < 0 && soundCells(n, dots, cells);
  }

  // --------------------------------------------------------------- Solving

  function single(mask) { return (mask & (mask - 1)) === 0; }
  function indexOfBit(mask) { return 31 - Math.clz32(mask); }

  /**
   * Works out squares by logic alone, never by guessing. may[c] is the set of
   * galaxies (as bits) that square c could still be in. Tiers of reasoning:
   *   1  A galaxy needs both a square and its opposite, and a way to them.
   *   2  A square on the only way to a known part of a galaxy is in it too.
   *   3  Trying a galaxy for a square leads to a contradiction by tiers 1 and 2.
   * Returns { may, tier (the hardest one used), done }, or null for a
   * contradiction. With `stop`, returns as soon as stop(may) is true.
   */
  function solve(n, dots, cells, tier, stop) {
    var all = n * n, may = [], used = 1, c;
    // Looked up very often, so worked out once.
    var next = [], opposite = dots.map(function () { return []; });
    var cores = dots.map(function (d) { return core(n, d); });
    for (c = 0; c < all; c++) {
      next.push(sides(n, c));
      may.push(0);
      for (var g = 0; g < dots.length; g++) {
        opposite[g].push(mirror(n, dots[g], c));
        if (opposite[g][c] >= 0) may[c] |= 1 << g;
      }
    }
    cells.forEach(function (o, i) { if (o >= 0) may[i] = 1 << o; });

    /** Flood from a dot over squares that may be its own, leaving out one. */
    function flood(may, g, without) {
      var seen = new Uint8Array(all), todo = cores[g].slice(), i;
      for (i = 0; i < todo.length; i++) seen[todo[i]] = 1;
      while (todo.length) {
        var list = next[todo.pop()];
        for (i = 0; i < list.length; i++) {
          var s = list[i];
          if (!seen[s] && s !== without && (may[s] >> g) & 1) { seen[s] = 1; todo.push(s); }
        }
      }
      return seen;
    }

    /** One round of tier 1. Returns -1 for a contradiction, else whether it learnt anything. */
    function narrow(may) {
      var learnt = 0;
      for (var g = 0; g < dots.length; g++) {
        var bit = 1 << g, seen = flood(may, g, -1);
        for (var c = 0; c < all; c++) {
          if (!(may[c] & bit)) continue;
          var m = opposite[g][c];
          if (!seen[c] || !(may[m] & bit)) { may[c] &= ~bit; learnt = 1; if (!may[c]) return -1; }
          else if (may[c] === bit && may[m] !== bit) { may[m] = bit; learnt = 1; }
        }
      }
      return learnt;
    }

    /** One finding of tier 2. */
    function bridge(may) {
      for (var g = 0; g < dots.length; g++) {
        var bit = 1 << g, c, own = [];
        for (c = 0; c < all; c++) own.push(may[c] === bit ? bit : 0);
        var near = flood(own, g, -1), far = [];
        for (c = 0; c < all; c++) if (own[c] && !near[c]) far.push(c);
        if (!far.length) continue;
        for (c = 0; c < all; c++) {
          if (own[c] || !(may[c] & bit)) continue;
          var seen = flood(may, g, c);
          if (far.some(function (f) { return !seen[f]; })) { may[c] = bit; return true; }
        }
      }
      return false;
    }

    function settle(may, top, note) {
      for (;;) {
        var r = narrow(may);
        if (r < 0) return false;
        if (note && stop && stop(may)) return true;
        if (r) continue;
        if (top < 2 || !bridge(may)) return true;
        if (note) used = Math.max(used, 2);
      }
    }

    /** One finding of tier 3. */
    function tryOut() {
      for (var c = 0; c < all; c++) {
        if (single(may[c])) continue;
        for (var g = 0; g < dots.length; g++) {
          if (!((may[c] >> g) & 1)) continue;
          var copy = may.slice();
          copy[c] = 1 << g;
          if (!settle(copy, 2, false)) { may[c] &= ~(1 << g); return true; }
        }
      }
      return false;
    }

    for (;;) {
      if (!settle(may, tier, true)) return null;
      var done = may.every(single);
      if (done || (stop && stop(may)) || tier < 3 || !tryOut()) return { may: may, tier: used, done: done };
      used = 3;
    }
  }

  /**
   * The next square to add that can be worked out from correct `cells`, by the easiest
   * reasoning that finds one: { cell, galaxy, tier }, or null.
   */
  function hint(n, dots, cells) {
    var found = -1;
    function stop(may) {
      found = -1;
      // Only a square that touches its galaxy can be added now.
      may.forEach(function (m, c) {
        if (found < 0 && cells[c] < 0 && m && single(m) && !blocked(n, dots, cells, indexOfBit(m), c)) found = c;
      });
      return found >= 0;
    }
    for (var tier = 1; tier <= 3; tier++) {
      var r = solve(n, dots, cells, tier, stop);
      if (r && found >= 0) return { cell: found, galaxy: indexOfBit(r.may[found]), tier: tier };
    }
    return null;
  }

  // -------------------------------------------------------------- Making

  function pick(list, random) { return list[Math.floor(random() * list.length)]; }

  /** Fills the grid with galaxies, whatever they turn out to be. */
  function divide(n, random) {
    var cells = start(n, []), dots = [], free = cells.map(function (v, c) { return c; });

    /** Grows a galaxy of up to `size` squares around d, on squares still free. */
    function grow(d, size) {
      var own = core(n, d);
      if (!own.every(function (c) { return cells[c] < 0; })) return [];
      while (own.length < size) {
        var edge = [];
        own.forEach(function (o) {
          sides(n, o).forEach(function (c) {
            var m = mirror(n, d, c);
            if (cells[c] < 0 && m >= 0 && cells[m] < 0 && own.indexOf(c) < 0) edge.push(c);
          });
        });
        if (!edge.length) break;
        var c = pick(edge, random);
        own.push(c, mirror(n, d, c));
      }
      return own;
    }

    while (free.length) {
      // Several tries around one free square; the largest is kept, so that few
      // galaxies end up with a single square.
      var c = pick(free, random), best = [], at = 0, size = 3 + Math.floor(random() * (n + 2));
      for (var i = 0; i < 8; i++) {
        var x = 2 * (c % n) + Math.floor(random() * 3) - 1, y = 2 * Math.floor(c / n) + Math.floor(random() * 3) - 1;
        if (i === 7) { x = 2 * (c % n); y = 2 * Math.floor(c / n); }
        if (x < 0 || y < 0 || x > 2 * n - 2 || y > 2 * n - 2) continue;
        var d = y * (2 * n - 1) + x, own = grow(d, size);
        if (own.length > best.length) { best = own; at = d; }
      }
      best.forEach(function (o) { cells[o] = dots.length; });
      dots.push(at);
      free = free.filter(function (o) { return cells[o] < 0; });
    }
    return { dots: dots, cells: cells };
  }

  /** A new puzzle with exactly one answer: { dots, answer }. */
  function generate(level, random) {
    var lv = LEVELS[level], n = lv.n, spare = null;
    random = random || Math.random;
    for (var solved = 0; ;) {
      var p = divide(n, random), sizes = p.dots.map(function () { return 0; });
      p.cells.forEach(function (g) { sizes[g]++; });
      if (p.dots.length > 30 || p.dots.length < n - 1 || sizes.filter(function (s) { return s === 1; }).length > lv.small) continue;
      // Squares that touch a dot are given, so many dots leave too little to do.
      if (start(n, p.dots).filter(function (g) { return g < 0; }).length < 2 * n + 2) continue;
      var r = solve(n, p.dots, start(n, p.dots), lv.tier);
      if (!r || !r.done) continue;
      var made = { dots: p.dots, answer: p.cells };
      if (r.tier === lv.tier) return made;
      // Easier than the level is better than a long wait.
      spare = spare || made;
      if (++solved > 300) return spare;
    }
  }

  root.Galaxies = {
    LEVELS: LEVELS, dotX: dotX, dotY: dotY, mirror: mirror, core: core, sides: sides, start: start, blocked: blocked,
    add: add, remove: remove, canGrow: canGrow, loose: loose, soundDots: soundDots, soundCells: soundCells, isSolved: isSolved,
    solve: solve, hint: hint, generate: generate
  };
})(typeof window === 'undefined' ? globalThis : window);
