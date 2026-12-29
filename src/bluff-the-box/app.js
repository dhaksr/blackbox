(function () {
  'use strict';
  var BB = window.BluffTheBox;
  var LEVELS = BB.LEVELS;
  var SAVE = 'bluffthebox.game';
  var BEST = 'bluffthebox.best';
  var PACE = 1200; // how long a computer player thinks, so that a round can be followed

  var NAMES = ['You', 'Pip', 'Dot', 'Mo'];
  var COLOURS = [null, ['#2f9e8f', '#4cc3b2'], ['#d9604a', '#ff8a70'], ['#7a62c9', '#a08bec']];
  var ONE = ['', 'one', 'two', 'three', 'four', 'five', 'six'];
  var MANY = ['', 'ones', 'twos', 'threes', 'fours', 'fives', 'sixes'];
  var REMARKS = ['', 'Trust me.', 'Obviously.', 'No doubt.', 'Too easy.'];
  var PLACES = ['', 'first', 'second', 'third', 'fourth'];

  var HABITS = {
    honest: { name: 'Honest', is: 'Only names a number they have.', use: 'Count one more of whatever they name.' },
    backwards: { name: 'Backwards', is: 'Never names a number they have.', use: 'Count none of it in their box.' },
    trusting: { name: 'Trusting', is: 'Calls bluff only when a bid can’t be true.', use: 'They let your bluffs pass.' },
    suspicious: { name: 'Suspicious', is: 'Calls bluff very early.', use: 'Give them true bids to call.' },
    copycat: { name: 'Copycat', is: 'Always raises the number just named.', use: 'Their raises tell you nothing.' },
    chatty: { name: 'Chatty', is: 'Adds a remark only when bluffing.', use: 'If they say nothing more, they have it.' },
    showoff: { name: 'Show-off', is: 'Raises by two or more only when bluffing.', use: 'A small raise means they have it.' }
  };

  function $(id) { return document.getElementById(id); }

  // Storage can be missing or full (private browsing, strict settings). The
  // game still has to work, it just won't be remembered.
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* not saved */ }
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
  function dice(n, f) { return n + ' ' + (n === 1 ? ONE[f] : MANY[f]); }
  function thereIs(n, f) { return n ? (n === 1 ? 'There is ' : 'There are ') + dice(n, f) : 'There are no ' + MANY[f]; }

  // ------------------------------------------------------------- Pictures

  var NS = 'http://www.w3.org/2000/svg';
  function draw(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(e);
    return e;
  }

  var PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
  /** One die: a number, 'hidden' in a closed box, or 'lost'. */
  function die(value, hit) {
    var known = typeof value === 'number';
    var svg = draw('svg', { viewBox: '0 0 40 40', 'class': 'die' + (known ? '' : ' ' + value) + (hit ? ' hit' : ''), 'aria-hidden': 'true' });
    draw('rect', { x: 2, y: 2, width: 36, height: 36, rx: 8 }, svg);
    if (value === 'hidden') draw('path', { d: 'M15 16q0-6 5.500-6t5.500 5q0 3.500-6 6.500v3M20 30v.1' }, svg);
    if (known) {
      PIPS[value].forEach(function (i) {
        draw('circle', { cx: 11 + 9 * (i % 3), cy: 11 + 9 * Math.floor(i / 3), r: 3.6 }, svg);
      });
    }
    return svg;
  }

  function face(p) {
    var c = COLOURS[p], svg = draw('svg', { viewBox: '0 0 56 48', 'class': 'face', 'aria-hidden': 'true' });
    draw('rect', { x: 8, y: 17, width: 40, height: 29, rx: 4, fill: c[0] }, svg);
    draw('rect', { x: 4, y: 8, width: 48, height: 10, rx: 3, fill: c[1], 'class': 'lid' }, svg);
    var pupils = draw('g', { 'class': 'pupils' });
    [20, 36].forEach(function (x) {
      draw('circle', { cx: x, cy: 28, r: 5.5, fill: '#fff' }, svg);
      draw('circle', { cx: x, cy: 28, r: 2.5, fill: '#22242a' }, pupils);
    });
    svg.appendChild(pupils);
    draw('path', { d: ['', 'M23 39q5 3 10 0', 'M24 39h8', 'M23 40q5-3 10 0'][p], fill: 'none', stroke: '#22242a', 'stroke-width': 2.5, 'stroke-linecap': 'round' }, svg);
    return svg;
  }

  /**
   * One of the other players.
   * v: { p, dice, lost, bid, called, last, hit, open, turn, loser, out, guess, mark, tag, tagKind }
   */
  function boxView(tag, v) {
    var b = el(tag, 'box' + ['open', 'turn', 'loser', 'out'].map(function (k) { return v[k] ? ' ' + k : ''; }).join(''));
    b.appendChild(face(v.p));
    b.appendChild(el('span', 'name', NAMES[v.p]));
    if (v.guess) b.appendChild(el('span', 'guess' + (v.mark ? ' ' + v.mark : ''), v.guess));
    var says = el('span', 'says' + (v.last ? ' last' : ''));
    if (v.called) says.textContent = 'Bluff!';
    else if (v.bid) says.append(v.bid.n + ' ×', die(v.bid.f));
    b.appendChild(says);
    b.appendChild(el('span', 'remark' + (v.tagKind ? ' ' + v.tagKind : ''), v.tag || (v.bid && !v.called && REMARKS[v.bid.says || 0]) || ''));
    var row = el('span', 'dice');
    v.dice.forEach(function (d) { row.appendChild(die(v.open ? d : 'hidden', v.open && d === v.hit)); });
    for (var i = 0; i < (v.lost || 0); i++) row.appendChild(die('lost'));
    b.appendChild(row);
    var words = [NAMES[v.p]];
    if (v.out && !v.dice.length) words.push('out of the game');
    else words.push(v.open ? 'dice: ' + v.dice.join(', ') : plural(v.dice.length, 'hidden die').replace('dies', 'dice'));
    if (v.called) words.push('called bluff');
    else if (v.bid) words.push('bid ' + dice(v.bid.n, v.bid.f) + (v.bid.says ? ', and said: ' + REMARKS[v.bid.says] : ''));
    if (v.tag) words.push(v.tag);
    if (v.guess) words.push(v.guess);
    b.setAttribute('aria-label', words.join('. '));
    return b;
  }

  function showHand(node, hand, hit, lost) {
    node.replaceChildren.apply(node, hand.map(function (d) { return die(d, d === hit); }));
    for (var i = 0; i < (lost || 0); i++) node.appendChild(die('lost'));
    node.setAttribute('role', 'img');
    node.setAttribute('aria-label', hand.join(', '));
  }

  // ----------------------------------------------------------------- Game

  var game = null;
  var want = { n: 1, f: 1 }; // the bid being put together
  var odds = '';
  var timer = 0;

  function yourTurn() { return !game.called && BB.turn(game) === 0; }
  function isOver() { return game.called && BB.result(game).over; }
  function inProgress() { return !!game && game.moves > 0 && !isOver(); }

  /** Starts your turn with the lowest bid on the number you hold most of. */
  function suggest() {
    var hand = game.hands[0], bid = BB.lastBid(game), best = 0, total = BB.totalDice(game);
    for (var f = 1; f <= 6; f++) {
      if (BB.least(bid, f) <= total && (!best || BB.countOf(hand, f) >= BB.countOf(hand, best))) best = f;
    }
    want = { f: best || 6, n: Math.min(total, BB.least(bid, best || 6)) };
  }

  function newGame(level) {
    game = BB.newGame(level);
    suggest();
    view('game');
    render('You start. Choose a number and how many dice show it, in all the boxes together.');
  }

  /** Switches between the home page and the game. */
  function view(name) {
    clearTimeout(timer);
    odds = '';
    $('home').hidden = name !== 'home';
    $('app').hidden = name !== 'game';
    window.scrollTo(0, 0);
  }

  function prompt() {
    var bid = BB.lastBid(game);
    if (!yourTurn()) return bid ? told(bid) : NAMES[BB.turn(game)] + ' starts this round.';
    if (!bid) return 'You start this round. Make a bid.';
    return told(bid) + (BB.least(bid, 6) > BB.totalDice(game) ? ' It can’t go higher, so call bluff.' : ' Raise it, or call bluff?');
  }
  function told(bid) {
    return bid.p ? NAMES[bid.p] + ' bids ' + dice(bid.n, bid.f) + '.' : 'You bid ' + dice(bid.n, bid.f) + '.';
  }

  function outcome() {
    var r = BB.result(game), b = r.bid;
    var who = r.loser === 0 ? 'You lose' : NAMES[r.loser] + ' loses';
    var text = (r.caller ? NAMES[r.caller] + ' calls bluff on ' : 'You call bluff on ') + (b.p ? NAMES[b.p] + '’s ' : 'your ') +
      dice(b.n, b.f) + '. ' + thereIs(r.count, b.f) + ', so it was ' + (r.wasTrue ? 'true' : 'a bluff') + '. ' +
      who + (r.out ? ' the last die.' : ' a die.');
    if (!r.over) return text;
    var read = habitsRead();
    return text + (r.won ? ' You win!' : ' You finish ' + PLACES[r.place] + '.') +
      ' You spotted ' + (read === 3 ? 'all three habits.' : read + ' of 3 habits.');
  }
  function habitsRead() {
    return game.guesses.filter(function (h, i) { return h === game.habits[i]; }).length;
  }

  function render(message) {
    clearTimeout(timer);
    var lv = LEVELS[game.level], over = isOver(), open = game.called;
    var r = open ? BB.result(game) : null, turn = BB.turn(game), last = BB.lastBid(game);

    // Buttons are replaced below: keep the keyboard on the same player.
    var at = [].indexOf.call($('boxes').children, document.activeElement);
    $('boxes').classList.toggle('tall', lv.dice > 3);
    $('boxes').replaceChildren.apply($('boxes'), [1, 2, 3].map(function (p) {
      var bid = null;
      game.bids.forEach(function (b) { if (b.p === p) bid = b; });
      var guess = game.guesses[p - 1], habit = game.habits[p - 1], had = bid ? BB.countOf(game.hands[p], bid.f) : 0;
      var called = open && r.caller === p;
      var b = boxView('button', {
        p: p, dice: game.hands[p], lost: lv.dice - game.hands[p].length, open: open && game.hands[p].length > 0,
        turn: !open && turn === p, loser: open && r.loser === p, out: !game.hands[p].length,
        bid: bid, called: called, last: bid === last, hit: open ? r.bid.f : 0,
        guess: over ? HABITS[habit].name : guess ? HABITS[guess].name + '?' : 'Habit?',
        mark: over ? (guess === habit ? 'right' : 'wrong') : '',
        tag: open && bid && !called ? 'Had ' + (had || 'none') : '', tagKind: open && bid && !called ? (had ? 'yes' : 'no') : ''
      });
      b.type = 'button';
      b.dataset.box = p;
      b.addEventListener('click', function () { openNotes(p); });
      return b;
    }));
    if (at >= 0) $('boxes').children[at].focus();

    showHand($('hand'), game.hands[0], open ? r.bid.f : 0, lv.dice - game.hands[0].length);
    var counts = [['Dice in play', BB.totalDice(game)]];
    if (lv.watch && game.stats[0].bids) counts.push(['They saw you bluff', (game.stats[0].bids - game.stats[0].held) + ' of ' + game.stats[0].bids]);
    $('counts').replaceChildren.apply($('counts'), counts.map(function (c) {
      var s = el('span');
      s.append(c[0] + ': ', el('b', '', c[1]));
      return s;
    }));

    $('tools').hidden = open;
    $('next').hidden = !open;
    $('next').textContent = over ? 'Play again' : 'Next round';
    renderBid();
    $('status').textContent = message || (open ? outcome() : odds || prompt());
    store(SAVE, game);
    if (!open && turn !== 0) timer = setTimeout(theirTurn, PACE);
  }

  function renderBid() {
    var mine = yourTurn(), bid = BB.lastBid(game), total = BB.totalDice(game);
    $('faces').childNodes.forEach(function (b, i) {
      b.disabled = !mine || BB.least(bid, i + 1) > total;
      b.setAttribute('aria-pressed', String(mine && want.f === i + 1));
    });
    var ok = mine && BB.canBid(game, want.n, want.f);
    $('fewer').disabled = !mine || want.n <= BB.least(bid, want.f);
    $('more').disabled = !mine || want.n >= total;
    $('amount-text').textContent = mine ? 'At least ' + want.n : NAMES[BB.turn(game)] + '…';
    $('bid').disabled = !ok;
    $('bid').textContent = mine ? 'Bid ' + dice(want.n, want.f) : 'Bid';
    $('call').disabled = !mine || !bid;
    $('odds').disabled = !mine;
  }

  function theirTurn() {
    if (!BB.act(game)) return;
    if (yourTurn()) suggest();
    if (game.called) finishRound();
    render();
  }

  function onBid() {
    if (!yourTurn() || !BB.bid(game, want.n, want.f)) return;
    game.moves++;
    odds = '';
    render();
  }

  function onCall() {
    if (!yourTurn() || !BB.call(game)) return;
    game.moves++;
    odds = '';
    finishRound();
    render();
  }

  /** Keeps the record when a bluff call ends the game. */
  function finishRound() {
    var r = BB.result(game);
    if (!r.over) return;
    var best = records(), b = best[game.level] || { played: 0, won: 0, read: 0 };
    b.played++;
    if (r.won) b.won++;
    if (habitsRead() === 3) b.read++;
    best[game.level] = b;
    store(BEST, best);
  }

  function onNext() {
    if (!game.called) return;
    if (isOver()) { newGame(game.level); return; }
    BB.nextRound(game);
    if (yourTurn()) suggest();
    render();
  }

  function choose(f) {
    if (!yourTurn() || BB.least(BB.lastBid(game), f) > BB.totalDice(game)) return;
    want = { f: f, n: BB.least(BB.lastBid(game), f) };
    renderBid();
  }
  function change(by) {
    if (!yourTurn() || !BB.canBid(game, want.n + by, want.f)) return;
    want.n += by;
    renderBid();
  }

  function onOdds() {
    if (!yourTurn()) return;
    var v = BB.viewFor(game, 0), bid = v.bid;
    odds = 'Going by your dice alone, ' + (bid ? dice(bid.n, bid.f) + ' ' + likely(BB.chance(v, bid)) + ', and ' : '') +
      'your ' + dice(want.n, want.f) + ' ' + likely(BB.chance(v, want)) + '.';
    render();
  }
  function likely(p) {
    if (p === 1) return 'is certain';
    if (p === 0) return 'can’t be true';
    var pct = Math.round(p * 100);
    return 'has ' + (pct < 1 ? 'under 1' : pct > 99 ? 'over 99' : pct) + '% odds';
  }

  function records() {
    var best = load(BEST), out = {};
    function isCount(v) { return Number.isInteger(v) && v >= 0; }
    Object.keys(LEVELS).forEach(function (k) {
      var b = best && best[k];
      if (b && isCount(b.played) && isCount(b.won) && isCount(b.read)) out[k] = { played: b.played, won: b.won, read: b.read };
    });
    return out;
  }

  // ---------------------------------------------------------------- Notes

  /** What has been seen of a player, limited to what this level's habits need. */
  function seen(s, habits) {
    function on(h) { return habits.indexOf(h) >= 0; }
    var raises = s.turns - s.calls;
    var rows = [['Named a number they had', s.held, s.bids], ['Called bluff instead of raising', s.calls, s.turns]];
    if (on('copycat')) rows.push(['Raised the number just named', s.same, raises]);
    if (on('chatty')) rows.push(['Added a remark when bluffing', s.talkBluff, s.bids - s.held], ['Added a remark when they had it', s.talkHeld, s.held]);
    if (on('showoff')) rows.push(['Raised by two when bluffing', s.jumpBluff, s.raiseBluff], ['Raised by two when they had it', s.jumpHeld, s.raiseHeld]);
    return rows;
  }

  function openNotes(p) {
    var habits = LEVELS[game.level].habits, over = isOver();
    $('notes-title').textContent = 'Notes on ' + NAMES[p];
    $('notes-seen').replaceChildren.apply($('notes-seen'), seen(game.stats[p], habits).map(function (row) {
      var li = el('li', '', row[0]);
      li.appendChild(el('b', '', row[2] ? row[1] + ' of ' + row[2] : 'Not yet'));
      return li;
    }));
    $('notes-ask').textContent = over ? 'Their habit was ' + HABITS[game.habits[p - 1]].name : 'Which habit do they have?';
    $('notes-habits').replaceChildren.apply($('notes-habits'), habits.map(function (h) {
      var b = el('button');
      b.type = 'button';
      b.dataset.habit = h;
      b.disabled = over && game.habits[p - 1] !== h;
      b.setAttribute('aria-pressed', String((over ? game.habits : game.guesses)[p - 1] === h));
      b.append(el('b', '', HABITS[h].name), el('small', '', HABITS[h].is + ' ' + HABITS[h].use));
      b.addEventListener('click', function () {
        if (!isOver()) {
          var was = game.guesses[p - 1] === h;
          // No two players share a habit, so a guess moves from one to another.
          game.guesses = game.guesses.map(function (g) { return g === h ? null : g; });
          if (!was) game.guesses[p - 1] = h;
          game.moves++;
        }
        $('dlg-notes').close();
        render();
      });
      return b;
    }));
    openDialog($('dlg-notes'));
    $('dlg-notes').scrollTop = 0;
  }

  // -------------------------------------------------------------- Tutorial

  // Each step shows a small table and asks one question. `answer` is the
  // position of the right button; `opens` then opens the boxes on that number.
  var HELP = [
    { title: 'Guess what is in all the boxes', mine: [2, 5, 5], boxes: [[1, 5, 6], [2, 3, 4], [3, 4, 6]], bids: [{ n: 2, f: 5 }],
      text: 'Everyone hides their dice in a box. You see only your own. Pip bids 2 fives, which means “at least 2 fives in all the boxes together”. Look at your own dice. Is Pip right?',
      answers: ['Yes, surely', 'No'], answer: 0, opens: 5,
      done: 'Yes! You hold two fives yourself. A bid counts everyone’s dice, yours included.',
      no: 'Count the fives in your own dice. They count too.' },
    { title: 'Raise the bid', mine: [2, 5, 5], boxes: [[1, 4, 4], [2, 3, 6], [3, 4, 6]], bids: [{ n: 2, f: 4 }],
      text: 'You go round in turn, and each bid must be higher: more dice of any number, or just as many of a higher number. Pip bids 2 fours. Which bid beats it?',
      answers: ['2 threes', '1 six', '2 fives'], answer: 2,
      done: 'Right. 3 of anything would beat it too. The game only lets you make a bid that is high enough.',
      no: 'That one is lower. It must be at least 2 dice, of a number above four.' },
    { title: 'Or call bluff', mine: [1, 2, 3], boxes: [[1, 4, 5], [2, 3, 6], [3, 4, 4]], bids: [{ n: 3, f: 6 }, { n: 5, f: 6 }],
      text: 'If you don’t believe a bid, call bluff, and all the boxes open. Whoever was wrong loses a die. Dot says there are 5 sixes among 12 dice, and you have none. Call it!',
      answers: ['Bluff!'], answer: 0, opens: 6, loser: 2,
      done: 'There is only 1 six, so Dot loses a die. If there had been 5, you would lose one. The last player with dice wins.' },
    { title: 'Every box has a habit', mine: [1, 3, 5], boxes: [[1, 4, 5], [2, 3, 6], [3, 4, 4]], bids: [null, null, { n: 2, f: 5 }],
      text: 'Pip, Dot and Mo each have a secret habit, new in every game. Tap a box for your notes on it. The notes on Mo say: “Named a number they had: 0 of 6”. What is Mo’s habit?',
      answers: ['Honest', 'Backwards'], answer: 1,
      done: 'Yes. A Backwards player never names a number they have. Mark your guess in the notes to remember it.',
      no: 'An Honest player names only numbers they have. Mo never has them.' },
    { title: 'Use the habit', mine: [1, 3, 6], boxes: [[1, 4, 6], [2, 3, 5], [2, 4, 4]], bids: [{ n: 2, f: 6 }, null, { n: 4, f: 6 }], guess: ['Habit?', 'Habit?', 'Backwards?'],
      text: 'Mo, who is Backwards, bids 4 sixes. You have one, and Mo has none at all. So Pip and Dot would need three sixes in their six dice. What do you do?',
      answers: ['Raise', 'Bluff!'], answer: 1, opens: 6, loser: 3,
      done: 'Well read! Only 2 sixes. Find the habits, and you can tell when to trust and when to pounce.',
      no: 'Raising would be a big risk. Mo’s own box has no sixes, so 4 is very unlikely.' }
  ];
  var helpAt = 0;

  function showHelp(i) {
    helpAt = i;
    var h = HELP[i], done = false, tapped = -1;
    $('help-back').disabled = i === 0;
    $('help-step').textContent = (i + 1) + ' of ' + HELP.length;
    $('help-topic').textContent = h.title;
    $('help-text').textContent = h.text;
    $('help-next').textContent = i < HELP.length - 1 ? 'Next' : $('home').hidden ? 'Back to the game' : inProgress() ? 'Done' : 'Play an easy game';
    $('help-answers').replaceChildren.apply($('help-answers'), h.answers.map(function (a, k) {
      var b = el('button', '', a);
      b.type = 'button';
      b.addEventListener('click', function () {
        if (done) return;
        tapped = k;
        done = k === h.answer;
        $('help-text').textContent = done ? h.done : h.no;
        paint();
      });
      return b;
    }));
    function paint() {
      var open = done && !!h.opens;
      $('help-boxes').replaceChildren.apply($('help-boxes'), h.boxes.map(function (d, k) {
        var bid = h.bids[k] || null;
        var b = boxView('div', { p: k + 1, dice: d, bid: bid, last: bid === h.bids[h.bids.length - 1], open: open, hit: h.opens, loser: open && h.loser === k + 1, guess: h.guess && h.guess[k] });
        b.setAttribute('role', 'img');
        return b;
      }));
      showHand($('help-hand'), h.mine, open ? h.opens : 0);
      $('help-answers').childNodes.forEach(function (b, k) {
        b.classList.toggle('picked', k === tapped);
        b.disabled = done && k !== h.answer;
      });
    }
    paint();
  }

  // -------------------------------------------------------------- Dialogs

  function openDialog(d) {
    if (d.open) return;
    clearTimeout(timer); // nobody plays on behind a dialog
    d.showModal();
    // Otherwise the browser outlines the first button, which looks like a hint.
    d.tabIndex = -1;
    d.focus();
  }

  function goHome() {
    var best = records();
    var going = inProgress();
    $('continue').hidden = !going;
    if (going) $('continue').textContent = 'Continue your ' + LEVELS[game.level].name.toLowerCase() + ' game';
    $('home-help').classList.toggle('primary', !going && !Object.keys(best).length);
    $('new-note').textContent = going ? 'This replaces the game you are playing.' : '';
    $('levels').replaceChildren.apply($('levels'), Object.keys(LEVELS).map(function (k) {
      var lv = LEVELS[k], b = el('button');
      b.type = 'button';
      b.dataset.level = k;
      b.append(el('b', '', lv.name), el('small', '', lv.dice + ' dice each, ' + lv.habits.length + ' possible habits' +
        (lv.watch ? '. They learn yours too' : '') + (best[k] ? '. Won ' + best[k].won + ' of ' + best[k].played : '')));
      b.addEventListener('click', function () { newGame(k); });
      return b;
    }));
    view('home');
  }

  function openHelp() { showHelp(0); openDialog($('dlg-help')); }

  for (var f = 1; f <= 6; f++) {
    (function (f) {
      var b = el('button');
      b.type = 'button';
      b.dataset.face = f;
      b.setAttribute('aria-label', MANY[f]);
      b.appendChild(die(f));
      b.addEventListener('click', function () { choose(f); });
      $('faces').appendChild(b);
    })(f);
  }
  $('fewer').addEventListener('click', function () { change(-1); });
  $('more').addEventListener('click', function () { change(1); });
  $('bid').addEventListener('click', onBid);
  $('call').addEventListener('click', onCall);
  $('odds').addEventListener('click', onOdds);
  $('next').addEventListener('click', onNext);
  $('go-home').addEventListener('click', goHome);
  $('continue').addEventListener('click', function () {
    if (yourTurn()) suggest();
    view('game');
    render();
  });
  $('help').addEventListener('click', openHelp);
  $('home-help').addEventListener('click', openHelp);
  $('help-next').addEventListener('click', function () {
    if (helpAt < HELP.length - 1) { showHelp(helpAt + 1); return; }
    $('dlg-help').close();
    if (!$('home').hidden) { if (inProgress()) goHome(); else newGame('easy'); }
  });
  $('help-back').addEventListener('click', function () { if (helpAt > 0) showHelp(helpAt - 1); });
  document.querySelectorAll('[data-close]').forEach(function (b) {
    b.addEventListener('click', function () { b.closest('dialog').close(); });
  });
  document.querySelectorAll('dialog').forEach(function (d) {
    d.addEventListener('close', function () { if (!$('app').hidden) render(); });
  });
  // On a keyboard: 1 to 6 choose the number, up and down how many, B calls bluff.
  // Nor behind a nudge to take a break; closing it goes on (see src/shared/break.js).
  window.addEventListener('breaktime', function () { clearTimeout(timer); });

  document.addEventListener('keydown', function (e) {
    if ($('app').hidden || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[1-6]$/.test(e.key)) choose(Number(e.key));
    else if (e.key === 'ArrowUp') change(1);
    else if (e.key === 'ArrowDown') change(-1);
    else if (e.key.toLowerCase() === 'b' && !e.repeat) onCall();
    else return;
    e.preventDefault();
  });

  // ---------------------------------------------------------------- Start

  var saved = load(SAVE);
  if (BB.valid(saved)) game = saved;
  goHome();

  // Offline use needs a web address; a copy opened as a file is offline already.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* plays online only */ });
    });
  }
})();
