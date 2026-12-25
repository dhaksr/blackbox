/*
 * Bluff the Box rules. No page code here, so it can be tested on its own.
 *
 * Four players hide dice in their boxes. A bid of n and f says "all the boxes
 * together hold at least n dice showing f". Each player raises the bid or calls
 * it a bluff; then the boxes open, and whoever was wrong loses a die.
 * Player 0 is the person; 1 to 3 are the computer players, each with a habit.
 */
(function (root) {
  'use strict';

  // Every habit a level lists may turn up, each at most once.
  var LEVELS = {
    easy: { name: 'Easy', dice: 3, habits: ['honest', 'backwards', 'trusting'] },
    medium: { name: 'Medium', dice: 4, habits: ['honest', 'backwards', 'trusting', 'suspicious', 'copycat'] },
    hard: { name: 'Hard', dice: 5, habits: ['honest', 'backwards', 'trusting', 'suspicious', 'copycat', 'chatty', 'showoff'], watch: true }
  };
  var PLAYERS = 4;
  // What is counted about each computer player whenever the boxes open.
  var STATS = ['bids', 'held', 'turns', 'calls', 'same', 'talkBluff', 'talkHeld', 'raiseBluff', 'jumpBluff', 'raiseHeld', 'jumpHeld'];

  function countOf(dice, f) { return dice.filter(function (d) { return d === f; }).length; }
  function pick(list, rnd) { return list[Math.floor(rnd() * list.length)]; }
  function roll(n, rnd) {
    var out = [];
    while (out.length < n) out.push(1 + Math.floor(rnd() * 6));
    return out.sort();
  }

  function totalDice(g) { return g.hands.reduce(function (sum, h) { return sum + h.length; }, 0); }
  function inAll(g, f) { return g.hands.reduce(function (sum, h) { return sum + countOf(h, f); }, 0); }
  function lastBid(g) { return g.bids[g.bids.length - 1] || null; }
  function nextAlive(g, p) {
    do p = (p + 1) % PLAYERS; while (!g.hands[p].length);
    return p;
  }
  /** Whose turn it is or, once a bluff is called, who called it. */
  function turn(g) { return g.bids.length ? nextAlive(g, lastBid(g).p) : g.first; }

  /** The fewest dice that beat a bid when naming f. */
  function least(bid, f) { return !bid ? 1 : f > bid.f ? bid.n : bid.n + 1; }
  function canBid(g, n, f) {
    return !g.called && Number.isInteger(n) && Number.isInteger(f) && f >= 1 && f <= 6 &&
      n >= least(lastBid(g), f) && n <= totalDice(g);
  }

  function newGame(level, rnd) {
    rnd = rnd || Math.random;
    var lv = LEVELS[level], pool = lv.habits.slice(), habits = [], hands = [], stats = [];
    while (habits.length < PLAYERS - 1) habits.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
    for (var p = 0; p < PLAYERS; p++) hands.push(roll(lv.dice, rnd));
    for (p = 0; p < PLAYERS; p++) {
      var s = {};
      STATS.forEach(function (k) { s[k] = 0; });
      stats.push(s);
    }
    return { v: 1, level: level, hands: hands, habits: habits, guesses: [null, null, null], first: 0, bids: [], called: false, stats: stats, moves: 0 };
  }

  function bid(g, n, f, says) {
    if (!canBid(g, n, f)) return false;
    g.bids.push({ p: turn(g), n: n, f: f, says: says || 0 });
    return true;
  }

  function call(g) {
    if (g.called || !g.bids.length) return false;
    g.bids.forEach(function (b, i) {
      var s = g.stats[b.p], prev = g.bids[i - 1], held = countOf(g.hands[b.p], b.f) > 0;
      s.bids++;
      if (held) s.held++;
      if (b.says) s[held ? 'talkHeld' : 'talkBluff']++;
      if (!prev) return;
      s.turns++;
      if (b.f === prev.f) s.same++;
      s[held ? 'raiseHeld' : 'raiseBluff']++;
      if (b.n >= prev.n + 2) s[held ? 'jumpHeld' : 'jumpBluff']++;
    });
    var caller = g.stats[turn(g)];
    caller.turns++;
    caller.calls++;
    g.called = true;
    return true;
  }

  /** What the open boxes show. Only for a game where a bluff has been called. */
  function result(g) {
    var b = lastBid(g), caller = turn(g), count = inAll(g, b.f), wasTrue = count >= b.n;
    var loser = wasTrue ? caller : b.p, out = g.hands[loser].length === 1;
    var others = g.hands.filter(function (h, p) { return p && h.length && !(out && p === loser); }).length;
    var won = !others, over = won || (out && loser === 0);
    return { bid: b, caller: caller, count: count, wasTrue: wasTrue, loser: loser, out: out, over: over, won: won, place: won ? 1 : others + 1 };
  }

  /** Takes the loser's die and rolls again. The loser starts, or the next player if the loser is out. */
  function nextRound(g, rnd) {
    if (!g.called) return false;
    var r = result(g);
    if (r.over) return false;
    g.hands[r.loser].pop();
    g.first = g.hands[r.loser].length ? r.loser : nextAlive(g, r.loser);
    g.hands = g.hands.map(function (h) { return roll(h.length, rnd || Math.random); });
    g.bids = [];
    g.called = false;
    return true;
  }

  // ------------------------------------------------------ Computer players

  /** The chance that at least k of n unseen dice show one given number. */
  function atLeast(k, n) {
    if (k <= 0) return 1;
    var sum = 0, ways = 1;
    for (var i = 0; i <= n; i++) {
      if (i >= k) sum += ways * Math.pow(1 / 6, i) * Math.pow(5 / 6, n - i);
      ways = ways * (n - i) / (i + 1);
    }
    return sum;
  }

  /**
   * All that a player may know: their own dice, how many there are, and what was
   * said. The computer players decide from this alone, so they can't peek.
   */
  function viewFor(g, p) {
    var b = lastBid(g), s = g.stats[0], byYou = b && b.p === 0 && p !== 0 && LEVELS[g.level].watch;
    return {
      dice: g.hands[p].slice(), total: totalDice(g), bid: b && { n: b.n, f: b.f },
      // On hard they remember how often your bids were backed by your own dice.
      you: byYou ? { dice: g.hands[0].length, trust: (s.held + 1) / (s.bids + 2) } : null
    };
  }

  /** The chance that a bid is true, as this player sees it. */
  function chance(view, b) {
    var need = b.n - countOf(view.dice, b.f), unseen = view.total - view.dice.length;
    var you = view.bid && b.f === view.bid.f && view.you;
    if (!you) return atLeast(need, unseen);
    return you.trust * atLeast(need - 1, unseen - 1) + (1 - you.trust) * atLeast(need, unseen - you.dice);
  }

  /** What a computer player does: { call: true } or { n, f, says }. */
  function decide(view, habit, rnd) {
    var b = view.bid, unseen = view.total - view.dice.length;
    if (b) {
      if (b.n - countOf(view.dice, b.f) > unseen) return { call: true };
      if (habit !== 'trusting' && chance(view, b) < (habit === 'suspicious' ? 0.6 : 0.27)) return { call: true };
    }
    var faces = [1, 2, 3, 4, 5, 6].filter(function (f) { return least(b, f) <= view.total; });
    if (!faces.length) return { call: true };
    function isHeld(f) { return countOf(view.dice, f) > 0; }
    var held = faces.filter(isHeld), empty = faces.filter(function (f) { return !isHeld(f); });
    var bluff = habit === 'backwards' || (habit !== 'honest' && rnd() < 0.42);
    var from = bluff ? empty : held;
    if (habit === 'copycat' && b) from = faces.filter(function (f) { return f === b.f; });
    if (!from.length) {
      // These three would rather call than break their habit.
      if (b && (habit === 'honest' || habit === 'backwards' || habit === 'copycat')) return { call: true };
      from = faces;
    }

    var options = from.map(function (f) {
      var n = least(b, f);
      if (!b) n = Math.max(1, countOf(view.dice, f) + Math.round(rnd() * unseen / 6));
      return { n: n, f: f, score: chance(view, { n: n, f: f }) + rnd() * 0.2 };
    }).sort(function (x, y) { return y.score - x.score; });
    var best = options[0], real = isHeld(best.f);
    if (b) {
      var jump = habit === 'showoff' ? !real : rnd() < 0.1;
      if (jump) best.n = Math.min(view.total, b.n + 2);
    }
    var talk = habit === 'chatty' ? !real : rnd() < 0.3;
    return { n: best.n, f: best.f, says: talk ? 1 + Math.floor(rnd() * 4) : 0 };
  }

  /** Plays one computer player's turn. */
  function act(g, rnd) {
    var p = turn(g);
    if (g.called || p === 0) return false;
    var d = decide(viewFor(g, p), g.habits[p - 1], rnd || Math.random);
    return d.call ? call(g) : bid(g, d.n, d.f, d.says);
  }

  // ----------------------------------------------------------- Saved games

  /** A saved game may be damaged or from another version: use it only if sound. */
  function valid(g) {
    function has(list, v) { return list.indexOf(v) >= 0; }
    function listOf(a, n) { return Array.isArray(a) && a.length === n; }
    function isCount(v) { return Number.isInteger(v) && v >= 0; }
    if (!g || typeof g !== 'object' || g.v !== 1) return false;
    var lv = Object.prototype.hasOwnProperty.call(LEVELS, g.level) && LEVELS[g.level];
    if (!lv || !listOf(g.hands, PLAYERS) || !listOf(g.habits, 3) || !listOf(g.guesses, 3) || !listOf(g.stats, PLAYERS)) return false;
    if (!g.hands.every(function (h) {
      return Array.isArray(h) && h.length <= lv.dice && h.every(function (d) { return Number.isInteger(d) && d >= 1 && d <= 6; });
    })) return false;
    if (!g.hands[0].length || !(g.hands[1].length + g.hands[2].length + g.hands[3].length)) return false;
    if (!g.habits.every(function (h, i) { return has(lv.habits, h) && g.habits.indexOf(h) === i; })) return false;
    if (!g.guesses.every(function (h) { return h === null || has(lv.habits, h); })) return false;
    if (!g.stats.every(function (s) { return s && STATS.every(function (k) { return isCount(s[k]); }); })) return false;
    if (!has([0, 1, 2, 3], g.first) || !g.hands[g.first].length || !isCount(g.moves)) return false;
    if (typeof g.called !== 'boolean' || !Array.isArray(g.bids) || (g.called && !g.bids.length)) return false;
    // Say the bids again one by one, to check their order and size.
    var again = { hands: g.hands, first: g.first, bids: [], called: false };
    return g.bids.every(function (b) {
      return b && b.p === turn(again) && has([0, 1, 2, 3, 4], b.says) && bid(again, b.n, b.f, b.says);
    });
  }

  var api = {
    LEVELS: LEVELS, PLAYERS: PLAYERS, countOf: countOf, totalDice: totalDice, inAll: inAll, lastBid: lastBid, turn: turn,
    least: least, canBid: canBid, newGame: newGame, bid: bid, call: call, result: result, nextRound: nextRound,
    atLeast: atLeast, viewFor: viewFor, chance: chance, decide: decide, act: act, valid: valid
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BluffTheBox = api;
})(this);
