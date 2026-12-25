/*
 * Inertia rules. No page code here, so it can be tested on its own.
 *
 * Follows Inertia from Simon Tatham's Portable Puzzle Collection, a game by
 * Ben Olmstead: a ball slides in one of eight directions until a wall blocks
 * it, it reaches a stop, or it hits a mine. Gems are picked up on the way. A
 * diagonal slide passes between two walls that touch at a corner. This is a
 * separate implementation of those rules.
 *
 * A grid is a string of n * n squares, row by row:
 *   . empty   * gem   x mine   o stop   # wall
 * The ball starts on a stop. Directions 0..7 go clockwise from up.
 */
(function (root) {
  'use strict';

  // mines: how many squares in a hundred. traps: how many resting places may,
  // or must, make it impossible to come back for the other gems.
  var LEVELS = {
    easy: { name: 'Easy', n: 7, gems: 8, mines: 9, traps: [0, 0], moves: [6, 14] },
    medium: { name: 'Medium', n: 9, gems: 14, mines: 15, traps: [2, 8], moves: [12, 30] },
    hard: { name: 'Hard', n: 12, gems: 26, mines: 19, traps: [6, 99], moves: [24, 70] }
  };
  var DIRS = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
  var EMPTY = '.', GEM = '*', MINE = 'x', STOP = 'o', WALL = '#';

  function has(list, v) { return list.indexOf(v) >= 0; }

  /** The gems of a grid, as squares. */
  function gemsOf(grid) {
    var out = [];
    for (var c = 0; c < grid.length; c++) if (grid[c] === GEM) out.push(c);
    return out;
  }

  /** Where a slide goes: the squares it crosses in order, and whether it ends on a mine. */
  function slide(n, grid, from, dir) {
    var x = from % n, y = Math.floor(from / n), path = [];
    for (;;) {
      x += DIRS[dir][0];
      y += DIRS[dir][1];
      var c = y * n + x;
      if (x < 0 || y < 0 || x >= n || y >= n || grid[c] === WALL) return { path: path, dead: false };
      path.push(c);
      if (grid[c] === MINE) return { path: path, dead: true };
      if (grid[c] === STOP) return { path: path, dead: false };
    }
  }

  /** Plays moves from the start. Returns null if they are not possible. */
  function play(n, grid, start, moves) {
    var at = start, left = gemsOf(grid), dead = false;
    for (var i = 0; i < moves.length; i++) {
      if (dead || !left.length || !DIRS[moves[i]]) return null;
      var s = slide(n, grid, at, moves[i]);
      if (!s.path.length) return null;
      at = s.path[s.path.length - 1];
      dead = s.dead;
      left = left.filter(function (c) { return !has(s.path, c); });
    }
    return { at: at, left: left, dead: dead, won: !dead && !left.length };
  }

  /**
   * The safe slides between all the resting places that can be reached, with
   * the places divided into groups. Within a group the ball can always get
   * from any place to any other; once it leaves a group it can't come back.
   */
  function survey(n, grid, start) {
    var edges = {}, order = [start], group = {}, low = {}, index = {}, stack = [], count = 0, groups = [];
    edges[start] = null;
    for (var i = 0; i < order.length; i++) {
      var from = order[i];
      edges[from] = [];
      for (var d = 0; d < 8; d++) {
        var s = slide(n, grid, from, d);
        if (s.dead || !s.path.length) continue;
        var to = s.path[s.path.length - 1];
        edges[from].push({ from: from, to: to, dir: d, gems: s.path.filter(function (c) { return grid[c] === GEM; }) });
        if (edges[to] === undefined) { edges[to] = null; order.push(to); }
      }
    }
    // Tarjan's algorithm. A group is finished after every group it leads to.
    function visit(v) {
      index[v] = low[v] = count++;
      stack.push(v);
      edges[v].forEach(function (e) {
        if (index[e.to] === undefined) { visit(e.to); low[v] = Math.min(low[v], low[e.to]); }
        else if (group[e.to] === undefined) low[v] = Math.min(low[v], index[e.to]);
      });
      if (low[v] !== index[v]) return;
      var g = { places: [], inside: {}, ahead: {}, exits: [] }, w;
      do { w = stack.pop(); group[w] = groups.length; g.places.push(w); } while (w !== v);
      g.places.forEach(function (p) {
        edges[p].forEach(function (e) {
          var inner = group[e.to] === groups.length;
          if (!inner) {
            g.exits.push(e);
            Object.keys(groups[group[e.to]].ahead).forEach(function (c) { g.ahead[c] = true; });
          }
          e.gems.forEach(function (c) { g.ahead[c] = true; if (inner) g.inside[c] = true; });
        });
      });
      groups.push(g);
    }
    visit(start);
    return { edges: edges, group: group, groups: groups };
  }

  /** The slides that leave one group for the next so that no gem is missed, or null. */
  function plan(map, at, left) {
    var failed = {};
    function from(id, need) {
      var g = map.groups[id];
      need = need.filter(function (c) { return !g.inside[c]; });
      if (!need.length) return [];
      var key = id + ':' + need.join();
      if (failed[key] || !need.every(function (c) { return g.ahead[c]; })) return null;
      for (var i = 0; i < g.exits.length; i++) {
        var e = g.exits[i];
        var rest = from(map.group[e.to], need.filter(function (c) { return !has(e.gems, c); }));
        if (rest) return [e].concat(rest);
      }
      failed[key] = true;
      return null;
    }
    return from(map.group[at], left);
  }

  /** The shortest slides from a place to one that `wanted` accepts, staying in the group. */
  function nearest(map, at, wanted) {
    var came = {}, queue = [at];
    came[at] = null;
    for (var i = 0; i < queue.length; i++) {
      var list = map.edges[queue[i]];
      for (var j = 0; j < list.length; j++) {
        var e = list[j];
        if (wanted(e)) {
          var out = [e];
          for (var b = came[e.from]; b; b = came[b.from]) out.unshift(b);
          return out;
        }
        if (map.group[e.to] === map.group[at] && came[e.to] === undefined) { came[e.to] = e; queue.push(e.to); }
      }
    }
    return null;
  }

  /**
   * Safe moves that collect every gem in `left`, starting at `at`, or null if
   * there are none. It always goes for the nearest gem, so it is a good route
   * but not always the shortest.
   */
  function solve(n, grid, at, left) {
    var map = survey(n, grid, at), exits = plan(map, at, left), moves = [];
    if (!exits) return null;
    function take(route) {
      route.forEach(function (e) {
        moves.push(e.dir);
        at = e.to;
        left = left.filter(function (c) { return !has(e.gems, c); });
      });
    }
    for (var i = 0; i <= exits.length; i++) {
      var inside = map.groups[map.group[at]].inside, exit = exits[i];
      while (left.some(function (c) { return inside[c]; })) {
        take(nearest(map, at, function (e) {
          return map.group[e.to] === map.group[e.from] && e.gems.some(function (c) { return has(left, c); });
        }));
      }
      if (exit) take(nearest(map, at, function (e) { return e === exit; }));
    }
    return moves;
  }

  function shuffle(list, random) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(random() * (i + 1)), t = list[i];
      list[i] = list[j];
      list[j] = t;
    }
    return list;
  }

  /** Whether every square has a gem square no more than two steps away. */
  function spread(n, gems) {
    for (var c = 0; c < n * n; c++) {
      var near = gems.some(function (g) {
        return Math.max(Math.abs(g % n - c % n), Math.abs(Math.floor(g / n) - Math.floor(c / n))) <= 2;
      });
      if (!near) return false;
    }
    return true;
  }

  /**
   * A new puzzle. Gems go only where the ball can pick them up and still get
   * back to the start, so every puzzle can be solved. target is the length of
   * the computer's own route.
   */
  function generate(level, random) {
    var lv = LEVELS[level], n = lv.n, all = n * n;
    for (;;) {
      var squares = [], i;
      for (i = 0; i < all; i++) {
        squares.push(i < all * 0.2 ? WALL : i < all * 0.38 ? STOP : i < all * (0.38 + lv.mines / 100) ? MINE : EMPTY);
      }
      shuffle(squares, random);
      var start = Math.floor(random() * all);
      squares[start] = STOP;
      // With a gem on every empty square, the map shows which can be collected.
      var full = squares.map(function (s) { return s === EMPTY ? GEM : s; });
      var map = survey(n, full, start), home = map.groups[map.group[start]];
      var traps = Object.keys(map.edges).length - home.places.length;
      if (traps < lv.traps[0] || traps > lv.traps[1]) continue;
      var good = Object.keys(home.inside).map(Number);
      if (good.length < lv.gems || !spread(n, good)) continue;
      shuffle(good, random).slice(0, lv.gems).forEach(function (c) { squares[c] = GEM; });
      var grid = squares.join('');
      var moves = solve(n, grid, start, gemsOf(grid));
      if (moves.length < lv.moves[0] || moves.length > lv.moves[1]) continue;
      return { grid: grid, start: start, target: moves.length };
    }
  }

  var api = { LEVELS: LEVELS, DIRS: DIRS, gemsOf: gemsOf, slide: slide, play: play, survey: survey, solve: solve, generate: generate };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Inertia = api;
})(this);
