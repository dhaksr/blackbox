/*
 * Liar's Grid rules. No page code here, so it can be tested on its own.
 *
 * A square is a mine or a number that counts the mines in the squares around
 * it. In every row exactly one number is a liar: it is one too high or one too
 * low. Squares are numbered 0..n*n-1, row by row.
 */
(function (root) {
  'use strict';

  // reach: how many neighbouring rows of numbers a player may have to combine
  // to find the next safe square.
  var LEVELS = {
    easy: { name: 'Easy', n: 5, mines: 5, reach: 1 },
    medium: { name: 'Medium', n: 6, mines: 8, reach: 2 },
    hard: { name: 'Hard', n: 7, mines: 12, reach: 3 }
  };
  var LIVES = 3;

  function neighbours(n, c) {
    var x = c % n, y = Math.floor(c / n), out = [];
    for (var j = Math.max(0, y - 1); j <= Math.min(n - 1, y + 1); j++) {
      for (var i = Math.max(0, x - 1); i <= Math.min(n - 1, x + 1); i++) {
        if (j * n + i !== c) out.push(j * n + i);
      }
    }
    return out;
  }

  /** How many mines really touch a square. */
  function count(n, mines, c) {
    return neighbours(n, c).filter(function (d) { return mines.indexOf(d) >= 0; }).length;
  }

  var BITS = []; // how many squares are set in a row of up to seven
  for (var m = 0; m < 128; m++) BITS[m] = (m & 1) + (m ? BITS[m >> 1] : 0);

  /** Every way to put mines on the free squares of a row, plus the known ones. */
  function rowMasks(free, known) {
    var out = [], s = free;
    for (;;) {
      out.push(s | known);
      if (!s) return out;
      s = (s - 1) & free;
    }
  }

  /**
   * What the numbers in rows a..b prove about the covered squares.
   *   numbers: square -> number shown, for the open squares
   *   known:   squares already known to be mines
   * Goes through every possible grid row by row. A state is the mines in one
   * row and the row above it, because a number only sees that far.
   * Returns { safe, mines }, or null if the numbers contradict each other.
   */
  function prove(n, numbers, known, a, b) {
    var top = Math.max(0, a - 1), end = Math.min(n - 1, b + 1), size = 1 << n;
    var free = [], spare = [], masks = [], clues = [], r, x, c, i, j, k;
    function seen(c) {
      return neighbours(n, c).some(function (d) {
        return numbers[d] !== undefined && d >= a * n && d < (b + 1) * n;
      });
    }
    for (r = top; r <= end; r++) {
      var f = 0, set = 0, loose = 0;
      clues[r] = [];
      for (x = 0; x < n; x++) {
        c = r * n + x;
        if (numbers[c] !== undefined) {
          clues[r].push({ value: numbers[c], side: ((7 << x) >> 1) & (size - 1), own: ((5 << x) >> 1) & (size - 1) });
        } else if (known.indexOf(c) >= 0) set |= 1 << x;
        else if (seen(c)) f |= 1 << x;
        else loose |= 1 << x;
      }
      // Squares that no number here touches can be anything, so they are left
      // out. A single one still matters: it may have to hold the row's liar.
      spare[r] = BITS[loose] > 1;
      if (!spare[r]) f |= loose;
      free[r] = f;
      masks[r] = rowMasks(f, set);
    }

    // Can row r read like this, with one liar at most, or exactly one once
    // every number in the row is open?
    function fits(r, up, own, down) {
      if (r < a || r > b) return true;
      var lies = 0, list = clues[r];
      for (var i = 0; i < list.length; i++) {
        var q = list[i];
        var d = BITS[up & q.side] + BITS[own & q.own] + BITS[down & q.side] - q.value;
        if (d === 0) continue;
        if (d > 1 || d < -1 || ++lies > 1) return false;
      }
      return lies === 1 || spare[r] || (free[r] & ~own) !== 0;
    }

    // ahead[r][up << n | own] is 1 if rows top..r-1 can be right in that state.
    var ahead = [], up, own, down, above = [0];
    ahead[top] = new Uint8Array(size * size);
    masks[top].forEach(function (m) { ahead[top][m] = 1; });
    for (r = top; r < end; r++) {
      ahead[r + 1] = new Uint8Array(size * size);
      for (i = 0; i < above.length; i++) {
        for (j = 0; j < masks[r].length; j++) {
          up = above[i]; own = masks[r][j];
          if (!ahead[r][up << n | own]) continue;
          for (k = 0; k < masks[r + 1].length; k++) {
            down = masks[r + 1][k];
            if (!ahead[r + 1][own << n | down] && fits(r, up, own, down)) ahead[r + 1][own << n | down] = 1;
          }
        }
      }
      above = masks[r];
    }

    // Back up again, keeping only the states that lead to a complete grid.
    var result = { safe: [], mines: [] }, good = null;
    for (r = end; r >= top; r--) {
      above = r === top ? [0] : masks[r - 1];
      var below = r === end ? [0] : masks[r + 1], keep = new Uint8Array(size * size);
      var some = 0, all = size - 1, any = false;
      for (i = 0; i < above.length; i++) {
        for (j = 0; j < masks[r].length; j++) {
          up = above[i]; own = masks[r][j];
          if (!ahead[r][up << n | own]) continue;
          for (k = 0; k < below.length; k++) {
            if ((good && !good[own << n | below[k]]) || !fits(r, up, own, below[k])) continue;
            keep[up << n | own] = 1;
            any = true; some |= own; all &= own;
            break;
          }
        }
      }
      if (!any) return null;
      for (x = 0; x < n; x++) {
        if (!(free[r] >> x & 1)) continue;
        if (!(some >> x & 1)) result.safe.push(r * n + x);
        if (all >> x & 1) result.mines.push(r * n + x);
      }
      good = keep;
    }
    return result;
  }

  /**
   * The simplest proof that gives something new: one row of numbers first, then
   * two rows together, and so on up to the level's reach.
   * Returns { safe, mines, from, to }, or null when nothing can be proved.
   * memory is an object that may be passed again for the same puzzle, to save
   * working out the same rows twice.
   */
  function deduce(n, reach, numbers, known, memory) {
    for (var span = 1; span <= reach; span++) {
      for (var a = 0; a + span <= n; a++) {
        var b = a + span - 1, key = a + '-' + b + ':';
        for (var c = Math.max(0, a - 1) * n; c < Math.min(n, b + 2) * n; c++) {
          key += numbers[c] !== undefined ? 'o' : known.indexOf(c) >= 0 ? 'm' : '.';
        }
        var p = memory && key in memory ? memory[key] : prove(n, numbers, known, a, b);
        if (memory) memory[key] = p;
        if (p && (p.safe.length || p.mines.length)) return { safe: p.safe, mines: p.mines, from: a, to: b };
      }
    }
    return null;
  }

  /** Opens everything that can be proved, from the given open squares on. */
  function solve(n, reach, shown, open, memory) {
    var numbers = {}, known = [], left = shown.filter(function (v) { return v >= 0; }).length, p;
    function reveal(c) { if (numbers[c] === undefined) { numbers[c] = shown[c]; left--; } }
    open.forEach(reveal);
    var self = {
      open: function (c) { reveal(c); return self.run(); },
      closed: function (c) { return numbers[c] === undefined; },
      /** Goes on until everything is open, or the square `goal` if given. */
      run: function (goal) {
        while (left && !(goal in numbers) && (p = deduce(n, reach, numbers, known, memory))) {
          p.safe.forEach(reveal);
          known = known.concat(p.mines);
        }
        return left === 0 || goal in numbers;
      }
    };
    return self;
  }

  function shuffle(list, rnd) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1)), t = list[i];
      list[i] = list[j]; list[j] = t;
    }
    return list;
  }
  function byNumber(a, b) { return a - b; }

  /**
   * A new puzzle that never needs a guess: { mines, liars, shown, open }.
   * liars has one square for each row. shown has -1 for a mine.
   */
  function generate(level, rnd) {
    rnd = rnd || Math.random;
    var lv = LEVELS[level], n = lv.n, cells = [], mines, i;
    for (i = 0; i < n * n; i++) cells.push(i);
    function roomy() { // at least three numbers in each row, so that a lie can hide
      var per = [];
      mines.forEach(function (c) { var r = Math.floor(c / n); per[r] = (per[r] || 0) + 1; });
      return per.every(function (k) { return k <= n - 3; });
    }
    do { mines = shuffle(cells.slice(), rnd).slice(0, lv.mines).sort(byNumber); } while (!roomy());

    var safe = cells.filter(function (c) { return mines.indexOf(c) < 0; });
    var shown = cells.map(function (c) { return mines.indexOf(c) >= 0 ? -1 : count(n, mines, c); });
    var liars = [];
    for (var r = 0; r < n; r++) {
      var row = shuffle(safe.filter(function (c) { return Math.floor(c / n) === r; }), rnd);
      var c = row[0], options = [shown[c] - 1, shown[c] + 1].filter(function (v) {
        return v >= 0 && v <= neighbours(n, c).length;
      });
      liars.push(c);
      shown[c] = options[Math.floor(rnd() * options.length)];
    }

    // Start with one number open in each row, and add one more each time the
    // proofs run out. Then take away every one that the others prove anyway.
    var open = [], order = shuffle(safe.slice(), rnd), seen = {};
    order.forEach(function (c) {
      var r = Math.floor(c / n);
      if (!seen[r]) { seen[r] = true; open.push(c); }
    });
    var memory = {}, s = solve(n, lv.reach, shown, open, memory);
    var done = s.run();
    for (i = 0; !done; i++) {
      if (!s.closed(order[i])) continue;
      open.push(order[i]);
      done = s.open(order[i]);
    }
    open.slice().forEach(function (c) {
      var fewer = open.filter(function (d) { return d !== c; });
      if (fewer.length && solve(n, lv.reach, shown, fewer, memory).run(c)) open = fewer;
    });
    return { mines: mines, liars: liars, shown: shown, open: open.sort(byNumber) };
  }

  var api = {
    LEVELS: LEVELS, LIVES: LIVES, neighbours: neighbours, count: count,
    prove: prove, deduce: deduce, solve: solve, generate: generate
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LiarsGrid = api;
})(this);
