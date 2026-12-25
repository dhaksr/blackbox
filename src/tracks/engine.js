/*
 * Tracks rules. No page code here, so it can be tested on its own.
 *
 * A railway enters an n by n grid at A, on the left edge, and leaves at B, on
 * the bottom edge. It is one line that never crosses itself or branches. The
 * numbers say how many squares of each row and column have track.
 *
 * Squares are numbered 0..n*n-1, row by row. Directions are 0 up, 1 right,
 * 2 down, 3 left. An "edge" is the border between two squares, or between a
 * square and the outside: edge(n, c, d) gives its number.
 *
 * A puzzle is { n, path, fixed }: path is the squares of the answer from A to
 * B, and fixed is the squares that are laid from the start.
 */
(function (root) {
  'use strict';

  // skill 1: count, and follow the track. 2: also fit a whole row or column at
  // once. 3: also suppose something and see it go wrong.
  // length: the part of the grid that the railway covers.
  // spare: fixed pieces beyond those that are needed.
  var LEVELS = {
    easy: { name: 'Easy', n: 6, skill: 1, length: 0.5, spare: 1 },
    medium: { name: 'Medium', n: 8, skill: 2, length: 0.5, spare: 0 },
    hard: { name: 'Hard', n: 9, skill: 3, length: 0.5, spare: 0 }
  };
  var UNKNOWN = 0, YES = 1, NO = 2;
  // How many steps a player may have to think ahead when supposing something.
  var AHEAD = 10;

  // Every way to lay one square: no track, or two of its four sides.
  var SHAPES = [0, 3, 5, 9, 6, 10, 12];

  function edge(n, c, d) {
    var x = c % n, y = (c - x) / n;
    if (d === 3) return y * (n + 1) + x;
    if (d === 1) return y * (n + 1) + x + 1;
    return n * (n + 1) + (d === 0 ? y : y + 1) * n + x;
  }

  /** The square next to c in a direction, or -1 outside the grid. */
  function next(n, c, d) {
    var x = c % n;
    if (d === 0) return c >= n ? c - n : -1;
    if (d === 1) return x < n - 1 ? c + 1 : -1;
    if (d === 2) return c < n * (n - 1) ? c + n : -1;
    return x > 0 ? c - 1 : -1;
  }

  /** The direction from a square to one beside it, or -1. */
  function toward(n, a, b) {
    for (var d = 0; d < 4; d++) if (next(n, a, d) === b) return d;
    return -1;
  }

  function entry(p) { return edge(p.n, p.path[0], 3); }
  function exit(p) { return edge(p.n, p.path[p.path.length - 1], 2); }

  /** The squares of a line: lines 0..n-1 are the rows, n..2n-1 the columns. */
  function lineCells(n, line) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(line < n ? line * n + i : i * n + line - n);
    return out;
  }

  /** The number beside every line. */
  function counts(p) {
    var out = [];
    for (var i = 0; i < 2 * p.n; i++) out.push(0);
    p.path.forEach(function (c) {
      out[Math.floor(c / p.n)]++;
      out[p.n + c % p.n]++;
    });
    return out;
  }

  /** Every edge that the answer runs over, A and B included. */
  function answer(p) {
    var out = [entry(p)];
    for (var i = 1; i < p.path.length; i++) out.push(edge(p.n, p.path[i - 1], toward(p.n, p.path[i - 1], p.path[i])));
    out.push(exit(p));
    return out;
  }

  /** The edges that are laid from the start: A, B, and all of the fixed squares'. */
  function fixedLinks(p) {
    var all = answer(p), out = [all[0], all[all.length - 1]];
    p.path.forEach(function (c, i) {
      if (p.fixed.indexOf(c) < 0) return;
      [all[i], all[i + 1]].forEach(function (e) { if (out.indexOf(e) < 0) out.push(e); });
    });
    return out;
  }

  function degree(n, on, c) {
    var k = 0;
    for (var d = 0; d < 4; d++) if (on[edge(n, c, d)]) k++;
    return k;
  }

  /**
   * Follows the laid track from A. joined: it arrives at B. whole: no other
   * track is lying about. solved: and every number is right.
   */
  function inspect(p, links) {
    var n = p.n, on = {}, need = counts(p), used = 0, c, i;
    links.forEach(function (e) { on[e] = true; });
    var have = need.map(function () { return 0; });
    for (c = 0; c < n * n; c++) {
      if (!degree(n, on, c)) continue;
      used++;
      have[Math.floor(c / n)]++;
      have[n + c % n]++;
    }
    var walk = [], from = 3, end = exit(p), joined = false;
    c = p.path[0];
    while (c >= 0 && walk.length <= n * n) {
      walk.push(c);
      if (degree(n, on, c) !== 2) break;
      for (var d = 0; d < 4 && (d === from || !on[edge(n, c, d)]);) d++;
      if (edge(n, c, d) === end) { joined = true; break; }
      from = (d + 2) % 4;
      c = next(n, c, d);
    }
    var match = true;
    for (i = 0; i < 2 * n; i++) if (have[i] !== need[i]) match = false;
    var whole = joined && walk.length === used;
    return { joined: joined, whole: whole, match: match, solved: whole && match, walk: walk };
  }

  // --------------------------------------------------------------- Solving

  /**
   * What is known: cell and edge hold UNKNOWN, YES or NO.
   * links: laid edges. marks: square -> YES or NO, as marked by the player.
   */
  function begin(p, links, marks) {
    var n = p.n, s = { cell: [], edge: [] }, i;
    for (i = 0; i < n * n; i++) s.cell.push((marks && marks[i]) || UNKNOWN);
    for (i = 0; i < 2 * n * (n + 1); i++) s.edge.push(UNKNOWN);
    for (i = 0; i < n; i++) {
      s.edge[edge(n, i, 0)] = s.edge[edge(n, n * (n - 1) + i, 2)] = NO;
      s.edge[edge(n, i * n, 3)] = s.edge[edge(n, i * n + n - 1, 1)] = NO;
    }
    links.concat([entry(p), exit(p)]).forEach(function (e) { s.edge[e] = YES; });
    return s;
  }
  function copy(s) { return { cell: s.cell.slice(), edge: s.edge.slice() }; }
  function apply(s, step) {
    step.cells.forEach(function (c) { s.cell[c] = step.value; });
    step.links.forEach(function (e) { s.edge[e] = YES; });
  }

  /** Everything about a puzzle that solving asks for again and again. */
  function setup(p) {
    var n = p.n, t = { n: n, need: counts(p), total: p.path.length, lines: [], sides: [], inner: [],
      a: p.path[0], b: p.path[p.path.length - 1] };
    for (var i = 0; i < 2 * n; i++) t.lines.push(lineCells(n, i));
    for (var c = 0; c < n * n; c++) {
      t.sides.push([0, 1, 2, 3].map(function (d) { return edge(n, c, d); }));
      [1, 2].forEach(function (d) { if (next(n, c, d) >= 0) t.inner.push([edge(n, c, d), c, next(n, c, d)]); });
    }
    return t;
  }

  /**
   * Notes the plain consequences that need no marking: a finished or empty
   * square has no other ways out, and track must not meet itself or finish
   * early. Returns { bad } if the track is already impossible, else null.
   */
  function settle(t, s) {
    var group = [], size = [], i, c, d;
    function find(v) { while (group[v] !== v) v = group[v] = group[group[v]]; return v; }
    for (c = 0; c < s.cell.length; c++) { group.push(c); size.push(1); }
    for (i = 0; i < t.inner.length; i++) {
      if (s.edge[t.inner[i][0]] !== YES) continue;
      var u = find(t.inner[i][1]), v = find(t.inner[i][2]);
      if (u === v) return { bad: 'loop', cell: t.inner[i][1] };
      group[u] = v;
      size[v] += size[u];
    }
    var a = find(t.a), b = find(t.b);
    if (a === b && size[a] !== t.total) return { bad: 'early', cell: t.b };
    for (i = 0; i < t.inner.length; i++) {
      if (s.edge[t.inner[i][0]] !== UNKNOWN) continue;
      u = find(t.inner[i][1]);
      v = find(t.inner[i][2]);
      if (u === v || (u === a && v === b || u === b && v === a) && size[u] + size[v] !== t.total) s.edge[t.inner[i][0]] = NO;
    }
    for (c = 0; c < s.cell.length; c++) {
      var e = t.sides[c], yes = 0;
      for (d = 0; d < 4; d++) if (s.edge[e[d]] === YES) yes++;
      if (yes > 2) return { bad: 'branch', cell: c };
      if (yes && s.cell[c] === NO) return { bad: 'blocked', cell: c };
      if (yes) s.cell[c] = YES;
      if (yes === 2 || s.cell[c] === NO) {
        for (d = 0; d < 4; d++) if (s.edge[e[d]] === UNKNOWN) s.edge[e[d]] = NO;
      }
    }
    return null;
  }

  /** The next thing that follows from counting and following the track. */
  function simple(t, s) {
    var bad = settle(t, s), i, c, d;
    if (bad) return bad;
    for (c = 0; c < s.cell.length; c++) {
      if (s.cell[c] === NO) continue;
      var open = [], laid = 0;
      for (d = 0; d < 4; d++) {
        var v = s.edge[t.sides[c][d]];
        if (v === UNKNOWN) open.push(t.sides[c][d]); else if (v === YES) laid++;
      }
      if (s.cell[c] === YES) {
        if (open.length + laid < 2) return { bad: 'stuck', cell: c };
        if (open.length && open.length + laid === 2) return { why: 'ways', cells: [], links: open, value: YES, at: [c] };
      } else if (open.length < 2) return { why: 'dead', cells: [c], links: [], value: NO, at: [c] };
    }
    for (i = 0; i < t.lines.length; i++) {
      var free = [], have = 0;
      for (d = 0; d < t.n; d++) {
        c = t.lines[i][d];
        if (s.cell[c] === YES) have++; else if (s.cell[c] === UNKNOWN) free.push(c);
      }
      if (have > t.need[i]) return { bad: 'over', line: i };
      if (have + free.length < t.need[i]) return { bad: 'under', line: i };
      if (free.length && (have === t.need[i] || have + free.length === t.need[i])) {
        return { why: have === t.need[i] ? 'full' : 'all', cells: free, links: [], value: have === t.need[i] ? NO : YES, at: free, line: i };
      }
    }
    return null;
  }

  /**
   * Tries every way to lay one row or column that agrees with its number and
   * its neighbours along the line, and returns what they all have in common.
   */
  function fit(t, s, line) {
    var n = t.n, cells = t.lines[line], need = t.need[line];
    var into = line < n ? 8 : 1, out = line < n ? 2 : 4; // the sides that join along the line
    var allowed = cells.map(function (c) {
      return SHAPES.filter(function (m) {
        if (m ? s.cell[c] === NO : s.cell[c] === YES) return false;
        for (var d = 0; d < 4; d++) {
          var v = s.edge[t.sides[c][d]];
          if (v !== UNKNOWN && (v === YES) !== !!(m >> d & 1)) return false;
        }
        return true;
      });
    });
    // before[i]: which (squares used so far, joined to the next) can be reached.
    var before = [{}], after = [], i, key;
    var firstSide = s.edge[t.sides[cells[0]][line < n ? 3 : 0]] === YES ? 1 : 0;
    var lastSide = s.edge[t.sides[cells[n - 1]][line < n ? 1 : 2]] === YES ? 1 : 0;
    before[0][firstSide] = true;
    function each(i, fn) {
      for (var k = 0; k <= i; k++) for (var o = 0; o < 2; o++) {
        if (!before[i][k * 2 + o]) continue;
        allowed[i].forEach(function (m) {
          if (!!(m & into) === !!o) fn(k * 2 + o, m, (k + (m ? 1 : 0)) * 2 + (m & out ? 1 : 0));
        });
      }
    }
    function note(key) { return function (from, m, to) { before[key][to] = true; }; }
    for (i = 0; i < n; i++) { before.push({}); each(i, note(i + 1)); }
    after[n] = {};
    key = need * 2 + lastSide;
    if (!before[n][key]) return { bad: 'line', line: line };
    after[n][key] = true;
    var found = { why: 'line', cells: [], links: [], value: YES, at: [], line: line }, empty = [];
    function collect(i, all) {
      return function (from, m, to) {
        if (!after[i + 1][to]) return;
        after[i][from] = true;
        all.every &= m;
        if (m) all.track = true; else all.none = true;
      };
    }
    for (i = n - 1; i >= 0; i--) {
      var all = { every: 15, track: false, none: false }, c = cells[i];
      after[i] = {};
      each(i, collect(i, all));
      if (s.cell[c] === UNKNOWN && !all.track) empty.push(c);
      if (s.cell[c] === UNKNOWN && !all.none) found.cells.push(c);
      for (var d = 0; d < 4; d++) {
        var e = t.sides[c][d];
        if (all.every >> d & 1 && s.edge[e] === UNKNOWN && found.links.indexOf(e) < 0) {
          found.links.push(e);
          if (found.at.indexOf(c) < 0) found.at.push(c);
        }
      }
    }
    if (found.links.length) { found.cells = []; return found; }
    if (found.cells.length) { found.at = found.cells; return found; }
    if (empty.length) { found.cells = found.at = empty; found.value = NO; return found; }
    return null;
  }

  /** Supposes a step and follows it simply. Returns the trouble it leads to, or null. */
  function suppose(t, s, change, limit) {
    var trial = copy(s);
    change(trial);
    for (var i = 0; i <= limit; i++) {
      var r = simple(t, trial);
      if (!r) return null;
      if (r.bad) { r.steps = i; return r; }
      apply(trial, r);
    }
    return null;
  }

  /** The opposite of whatever goes wrong soonest; quick takes the first found. */
  function byTrial(t, s, quick, ahead) {
    var best = null, limit = ahead;
    function attempt(change, step) {
      if (best && (quick || limit < 0)) return;
      var r = suppose(t, s, change, limit);
      if (!r) return;
      step.why = 'trial';
      step.then = r;
      best = step;
      limit = r.steps - 1;
    }
    s.cell.forEach(function (v, c) {
      if (v !== UNKNOWN) return;
      attempt(function (q) { q.cell[c] = NO; }, { cells: [c], links: [], value: YES, at: [c] });
      attempt(function (q) { q.cell[c] = YES; }, { cells: [c], links: [], value: NO, at: [c] });
    });
    t.inner.forEach(function (e) {
      if (s.edge[e[0]] !== UNKNOWN || (s.cell[e[1]] !== YES && s.cell[e[2]] !== YES)) return;
      attempt(function (q) { q.edge[e[0]] = NO; }, { cells: [], links: [e[0]], value: YES, at: [e[1], e[2]] });
    });
    return best;
  }

  function step(t, s, skill, quick) {
    var r = simple(t, s);
    if (r || skill < 2) return r;
    for (var i = 0; i < 2 * t.n; i++) if ((r = fit(t, s, i))) return r;
    return skill < 3 ? null : byTrial(t, s, quick, AHEAD);
  }

  /**
   * The next thing a player can work out, or null.
   * { why, cells, value, links, at, line }: links are edges to lay; cells are
   * squares that have (YES) or do not have (NO) track; at is where to look.
   */
  function hint(p, links, marks) {
    var t = setup(p), s = begin(p, links, marks), r = step(t, s, 3, false);
    // The same trouble can take more steps to reach from another position than
    // it did when the puzzle was made, so look as far ahead as it takes.
    if (!r) r = byTrial(t, s, false, Infinity);
    return r && !r.bad ? r : null;
  }

  /** Whether reasoning of a skill alone completes the railway. That also proves there is only one answer. */
  function solvable(p, skill) {
    var t = setup(p), s = begin(p, fixedLinks(p)), r;
    while ((r = step(t, s, skill, true))) {
      if (r.bad) return false;
      apply(s, r);
    }
    return s.edge.indexOf(UNKNOWN) < 0;
  }

  // ---------------------------------------------------------------- Making

  function pick(rnd, k) { return Math.floor(rnd() * k); }
  function shuffle(rnd, a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = pick(rnd, i + 1), v = a[i];
      a[i] = a[j];
      a[j] = v;
    }
    return a;
  }

  /**
   * A winding path: starts as a plain corner from A to B, then pushes random
   * pieces of it sideways until it is long enough.
   */
  function makePath(n, length, rnd) {
    var row = pick(rnd, n), col = pick(rnd, n), path = [], c, i;
    for (i = 0; i <= col; i++) path.push(row * n + i);
    for (i = row + 1; i < n; i++) path.push(i * n + col);
    var used = {};
    path.forEach(function (v) { used[v] = true; });
    for (var tries = 0; tries < n * n * 40; tries++) {
      i = pick(rnd, path.length - 1);
      c = path[i];
      var d = toward(n, c, path[i + 1]), side = (d + (rnd() < 0.5 ? 1 : 3)) % 4;
      var u = next(n, c, side), v = next(n, path[i + 1], side);
      if (i + 2 < path.length && v === path[i + 2]) {
        // A corner: cut across the other way, which keeps the length.
        if (used[u]) continue;
        delete used[path[i + 1]];
        path[i + 1] = u;
        used[u] = true;
      } else if (path.length < length && u >= 0 && v >= 0 && !used[u] && !used[v]) {
        path.splice(i + 1, 0, u, v);
        used[u] = used[v] = true;
      }
    }
    return path;
  }

  /** No empty lines, and no giveaway pairs of 1s, as in the original game. */
  function goodCounts(p) {
    var n = p.n, k = counts(p);
    if (k[Math.floor(p.path[0] / n)] === 1 || k[n + p.path[p.path.length - 1] % n] === 1) return false;
    return k.every(function (v, i) { return v > 0 && !(v === 1 && i % n && k[i - 1] === 1); });
  }

  function generate(level, random) {
    var lv = LEVELS[level], n = lv.n, rnd = random || Math.random;
    for (;;) {
      var length = Math.round(n * n * lv.length) + pick(rnd, n) - (n >> 1);
      var p = { n: n, path: makePath(n, length, rnd), fixed: [] };
      if (p.path.length < length - 1 || !goodCounts(p)) continue;
      var ends = [p.path[0], p.path[p.path.length - 1]];
      var others = shuffle(rnd, p.path.slice(1, -1)), most = Math.ceil(n / 2) + 1;
      p.fixed = ends.slice();
      while (!solvable(p, lv.skill) && p.fixed.length <= most) p.fixed.push(others.pop());
      if (p.fixed.length > most) continue;
      p.fixed.slice(2).forEach(function (c) {
        var fewer = { n: n, path: p.path, fixed: p.fixed.filter(function (f) { return f !== c; }) };
        if (solvable(fewer, lv.skill)) p = fewer;
      });
      if (lv.skill > 1 && solvable(p, lv.skill - 1)) continue;
      for (var i = 0; i < lv.spare; i++) p.fixed.push(others.pop());
      return p;
    }
  }

  var api = {
    LEVELS: LEVELS, YES: YES, NO: NO, edge: edge, next: next, toward: toward, entry: entry, exit: exit,
    lineCells: lineCells, counts: counts, answer: answer, fixedLinks: fixedLinks, inspect: inspect,
    hint: hint, solvable: solvable, generate: generate
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Tracks = api;
})(typeof window !== 'undefined' ? window : this);
