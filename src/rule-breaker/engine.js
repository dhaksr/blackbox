/*
 * The secret rules of Rule Breaker, with no page code.
 * A tile is a number from 0 to 8: colour * 3 + shape. A row is a list of tiles.
 */
(function (root) {
  'use strict';
  var COLOURS = ['orange', 'blue', 'white'];
  var SHAPES = ['circle', 'square', 'triangle'];
  var LEVELS = {
    easy: { name: 'Easy', n: 3, start: 1, info: 'Rows of 3, one simple rule' },
    medium: { name: 'Medium', n: 4, start: 1, info: 'Rows of 4, trickier rules' },
    hard: { name: 'Hard', n: 4, start: 2, info: 'Rows of 4, two-part rules' }
  };
  var QUESTIONS = 6;

  // A feature is a colour (0 to 2) or a shape (3 to 5).
  function is(tile, f) { return f < 3 ? Math.floor(tile / 3) === f : tile % 3 === f - 3; }
  function count(row, f) {
    var c = 0;
    for (var i = 0; i < row.length; i++) if (is(row[i], f)) c++;
    return c;
  }
  function word(f) { return f < 3 ? COLOURS[f] : SHAPES[f - 3]; }
  function a(w) { return (/^[aeiou]/.test(w) ? 'an ' : 'a ') + w; }
  function tileIs(f) { return f < 3 ? word(f) : a(word(f)); }        // "is orange", "is a circle"
  function many(f) { return f < 3 ? word(f) + ' tiles' : word(f) + 's'; } // "orange tiles", "circles"
  function one(f) { return a(word(f)) + (f < 3 ? ' tile' : ''); }    // "an orange tile", "a circle"
  function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function tileName(t) { return COLOURS[Math.floor(t / 3)] + ' ' + SHAPES[t % 3]; }

  // What two tiles share: kind 0 is colour, kind 1 is shape.
  function look(tile, kind) { return kind ? tile % 3 : Math.floor(tile / 3); }
  function distinct(row, kind) {
    var seen = {};
    row.forEach(function (t) { seen[look(t, kind)] = 1; });
    return Object.keys(seen).length;
  }
  function neighbours(row, fn) {
    for (var i = 1; i < row.length; i++) if (fn(row[i - 1], row[i])) return true;
    return false;
  }

  var WHERE = 'Look at where the tiles are in the row.';
  var HOW_MANY = 'Count the tiles.';
  var BESIDE = 'Look at tiles that are next to each other.';
  var KIND = ['colour', 'shape'];

  /** kind: 0 about colour, 1 about shape, 2 about both. */
  function law(id, kind, hint, text, test) {
    return { id: id, kind: kind, hint: hint, text: text, test: test };
  }

  function simple(n) {
    var out = [];
    for (var i = 0; i < 6; i++) (function (f) {
      var k = f < 3 ? 0 : 1;
      out.push(
        law('has' + f, k, HOW_MANY, 'At least one tile is ' + tileIs(f), function (r) { return count(r, f) > 0; }),
        law('no' + f, k, HOW_MANY, 'No tile is ' + tileIs(f), function (r) { return count(r, f) === 0; }),
        law('one' + f, k, HOW_MANY, 'Exactly one tile is ' + tileIs(f), function (r) { return count(r, f) === 1; }),
        law('two' + f, k, HOW_MANY, 'At least two tiles are ' + (f < 3 ? word(f) : many(f)), function (r) { return count(r, f) > 1; }),
        law('first' + f, k, WHERE, 'The first tile is ' + tileIs(f), function (r) { return is(r[0], f); }),
        law('last' + f, k, WHERE, 'The last tile is ' + tileIs(f), function (r) { return is(r[n - 1], f); }));
    })(i);
    [0, 1].forEach(function (k) {
      out.push(
        law('ends' + k, k, WHERE, 'The first and last tiles are the same ' + KIND[k], function (r) { return look(r[0], k) === look(r[n - 1], k); }),
        law('odds' + k, k, WHERE, 'The first and last tiles are different ' + KIND[k] + 's', function (r) { return look(r[0], k) !== look(r[n - 1], k); }));
    });
    return out;
  }

  function easy() {
    var out = simple(3);
    for (var i = 0; i < 6; i++) (function (f) {
      out.push(law('mid' + f, f < 3 ? 0 : 1, WHERE, 'The middle tile is ' + tileIs(f), function (r) { return is(r[1], f); }));
    })(i);
    [0, 1].forEach(function (k) {
      out.push(
        law('all' + k, k, HOW_MANY, 'All three tiles are different ' + KIND[k] + 's', function (r) { return distinct(r, k) === 3; }),
        law('pair' + k, k, HOW_MANY, 'At least two tiles are the same ' + KIND[k], function (r) { return distinct(r, k) < 3; }));
    });
    return out;
  }

  function medium() {
    var out = [];
    [0, 1].forEach(function (k) {
      out.push(
        law('apart' + k, k, BESIDE, 'No two tiles next to each other are the same ' + KIND[k], function (r) {
          return !neighbours(r, function (x, y) { return look(x, k) === look(y, k); });
        }),
        law('touch' + k, k, BESIDE, 'Two tiles next to each other are the same ' + KIND[k], function (r) {
          return neighbours(r, function (x, y) { return look(x, k) === look(y, k); });
        }),
        law('every' + k, k, HOW_MANY, 'All three ' + KIND[k] + 's are in the row', function (r) { return distinct(r, k) === 3; }),
        law('ends' + k, k, WHERE, 'The first and last tiles are the same ' + KIND[k], function (r) { return look(r[0], k) === look(r[3], k); }));
    });
    for (var i = 0; i < 6; i++) for (var j = 0; j < 6; j++) (function (f, g) {
      var k = f < 3 ? 0 : 1, same = k === (g < 3 ? 0 : 1);
      if (f === g) {
        out.push(
          law('exact' + f, k, HOW_MANY, 'Exactly two tiles are ' + (f < 3 ? word(f) : many(f)), function (r) { return count(r, f) === 2; }),
          law('even' + f, k, HOW_MANY, 'The number of ' + many(f) + ' is even (none is fine too)', function (r) { return count(r, f) % 2 === 0; }),
          law('odd' + f, k, HOW_MANY, 'The number of ' + many(f) + ' is odd', function (r) { return count(r, f) % 2 === 1; }));
        return;
      }
      if (same) {
        out.push(law('more' + f + g, k, HOW_MANY, 'There are more ' + many(f) + ' than ' + many(g), function (r) { return count(r, f) > count(r, g); }));
        if (f < g) out.push(law('equal' + f + g, k, HOW_MANY, 'There are as many ' + many(f) + ' as ' + many(g) + ' (none of either is fine too)', function (r) { return count(r, f) === count(r, g); }));
      } else {
        out.push(law('only' + f + g, 2, 'One colour and one shape belong together.',
          (f < 3 ? 'Every ' + word(f) + ' tile is ' + a(word(g)) : 'Every ' + word(f) + ' is ' + word(g)) + ' (no ' + many(f) + ' is fine too)',
          function (r) { return r.every(function (t) { return !is(t, f) || is(t, g); }); }));
        if (f < g) out.push(law('tile' + f + g, 2, 'One particular tile matters.', 'At least one tile is ' + a(word(f)) + ' ' + word(g), function (r) {
          return r.indexOf(f * 3 + g - 3) >= 0;
        }));
      }
      if (f < g) out.push(law('next' + f + g, same ? k : 2, BESIDE, capital(one(f)) + ' is next to ' + one(g), function (r) {
        return neighbours(r, function (x, y) { return (is(x, f) && is(y, g)) || (is(x, g) && is(y, f)); });
      }));
    })(i, j);
    return out;
  }

  function lower(s) { return s.charAt(0).toLowerCase() + s.slice(1); }

  /** One part about colour and one about shape, so that both can be found separately. */
  function hard() {
    var parts = simple(4), out = [];
    measure(parts, 4);
    parts.forEach(function (p) {
      parts.forEach(function (q) {
        if (p.kind !== 0 || q.kind !== 1) return;
        var and = p.share * q.share; // colour and shape never affect each other
        out.push(
          law(p.id + '&' + q.id, 2, 'It has a colour part and a shape part. Both must be true.', p.text + ', and ' + lower(q.text), function (r) { return p.test(r) && q.test(r); }),
          law(p.id + '|' + q.id, 2, 'It has a colour part and a shape part. Either one is enough.', p.text + ', or ' + lower(q.text) + ' (or both)', function (r) { return p.test(r) || q.test(r); }));
        out[out.length - 2].share = and;
        out[out.length - 1].share = p.share + q.share - and;
      });
    });
    return out;
  }

  /** Every row of n tiles. */
  function rows(n) {
    var out = [[]];
    for (var i = 0; i < n; i++) {
      out = out.reduce(function (list, r) {
        for (var t = 0; t < 9; t++) list.push(r.concat(t));
        return list;
      }, []);
    }
    return out;
  }

  /** Works out which part of all rows each rule accepts, where it isn't known yet. */
  function measure(list, n) {
    var all = rows(n);
    list.forEach(function (l) {
      if (l.share === undefined) l.share = all.filter(l.test).length / all.length;
    });
    return list;
  }

  var made = {};
  /** The rules of a level, leaving out those that accept nearly everything or nearly nothing. */
  function laws(level) {
    if (!made[level]) {
      made[level] = measure({ easy: easy, medium: medium, hard: hard }[level](), LEVELS[level].n)
        .filter(function (l) { return l.share >= 0.15 && l.share <= 0.8; });
    }
    return made[level];
  }
  function find(level, id) {
    return laws(level).filter(function (l) { return l.id === id; })[0] || null;
  }

  function hintFor(l) {
    if (l.kind === 2) return l.hint;
    return 'Only ' + KIND[l.kind] + ' matters. ' + l.hint;
  }

  function pick(list, rnd) { return list[Math.floor(rnd() * list.length)]; }
  function randomRow(n, rnd) {
    var r = [];
    while (r.length < n) r.push(Math.floor(rnd() * 9));
    return r;
  }
  function key(row) { return row.join(''); }

  /** A new rule, not one of those played recently. */
  function choose(level, recent, rnd) {
    var fresh = laws(level).filter(function (l) { return recent.indexOf(l.id) < 0; });
    return pick(fresh.length ? fresh : laws(level), rnd || Math.random);
  }

  /** Up to `count` different rows that the rule accepts (or rejects), none of them in `skip`. */
  function sample(l, n, accepted, count, skip, rnd) {
    var out = [], used = {};
    skip.forEach(function (r) { used[key(r)] = 1; });
    for (var i = 0; i < 20000 && out.length < count; i++) {
      var r = randomRow(n, rnd);
      if (used[key(r)] || l.test(r) !== accepted) continue;
      used[key(r)] = 1;
      out.push(r);
    }
    return out;
  }

  /** The rows shown at the start: as many accepted as rejected. */
  function starters(level, l, rnd) {
    var lv = LEVELS[level];
    rnd = rnd || Math.random;
    return sample(l, lv.n, true, lv.start, [], rnd).concat(sample(l, lv.n, false, lv.start, [], rnd));
  }

  /**
   * The rows of the final test. Each is picked to tell the secret rule from the
   * other rules that also fit everything seen so far, so that a nearly right
   * idea does not pass by luck.
   */
  function questions(level, l, seen, rnd) {
    rnd = rnd || Math.random;
    var n = LEVELS[level].n;
    var rivals = laws(level).filter(function (o) {
      return o !== l && seen.every(function (r) { return o.test(r) === l.test(r); });
    });
    var yes = 2 + Math.floor(rnd() * 3), out = [];
    var pools = [sample(l, n, false, 120, seen, rnd), sample(l, n, true, 120, seen, rnd)];
    var sides = [];
    for (var i = 0; i < QUESTIONS; i++) sides.splice(Math.floor(rnd() * (i + 1)), 0, i < yes);
    sides.forEach(function (side) {
      var pool = pools[side ? 1 : 0], best = 0, most = -1;
      pool.forEach(function (r, at) {
        var ruled = 0;
        for (var j = 0; j < rivals.length; j++) if (rivals[j].test(r) !== side) ruled++;
        if (ruled > most) { most = ruled; best = at; }
      });
      var row = pool.splice(best, 1)[0];
      rivals = rivals.filter(function (o) { return o.test(row) === side; });
      out.push(row);
    });
    return out;
  }

  var api = {
    LEVELS: LEVELS, QUESTIONS: QUESTIONS, tileName: tileName, laws: laws, find: find, hintFor: hintFor,
    choose: choose, starters: starters, questions: questions, rows: rows
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RuleBreaker = api;
})(this);
