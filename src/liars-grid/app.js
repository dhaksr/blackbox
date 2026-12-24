(function () {
  'use strict';
  var LG = window.LiarsGrid;
  var LEVELS = LG.LEVELS, LIVES = LG.LIVES;
  var SAVE = 'liarsgrid.game';
  var BEST = 'liarsgrid.best';
  var FLAG = 'M7 21V3l12 5-12 5';
  var MINE = 'M12 2v20M2 12h20M5 5l14 14M19 5L5 19M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0';

  function $(id) { return document.getElementById(id); }

  // Storage can be missing or full (private browsing, strict settings). The
  // game still has to work, it just won't be remembered.
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* not saved */ }
  }

  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
  function has(list, v) { return list.indexOf(v) >= 0; }
  function toggle(list, v) {
    var i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1); else list.push(v);
  }
  function rowOf(n, c) { return Math.floor(c / n); }

  // ---------------------------------------------------------------- Board

  /** Builds the buttons once; the returned function then only changes them. */
  function createBoard(el, n, onCell) {
    el.textContent = '';
    el.style.setProperty('--n', n);
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', n + ' by ' + n + ' grid');
    var cells = [], tallies = [], view = null, pointed = -1, focused = -1, timer = 0;

    /**
     * Shows which squares an open number is counting: the one under the mouse
     * or finger, or else the one the keyboard is on. A mouse left lying on a
     * covered square must not hide what the keyboard shows.
     */
    function showNear() {
      function isOpen(c) { return c >= 0 && view.open[c] !== undefined; }
      var c = isOpen(pointed) ? pointed : focused;
      var on = isOpen(c) ? LG.neighbours(n, c) : [];
      cells.forEach(function (b, i) { b.classList.toggle('near', has(on, i)); });
    }

    function point(c) {
      clearTimeout(timer);
      pointed = c;
      showNear();
    }

    function add(c) {
      var b = document.createElement('button'), touch = false;
      b.type = 'button';
      b.tabIndex = c ? -1 : 0;
      b.dataset.cell = c;
      cells[c] = b;
      b.addEventListener('pointerdown', function (e) { touch = e.pointerType !== 'mouse'; });
      b.addEventListener('click', function () {
        onCell(c, false);
        // Phones have no hover, so a tap lights the squares up for a moment.
        if (touch) { point(c); timer = setTimeout(function () { point(-1); }, 2000); }
      });
      b.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        if (!view.open[c]) onCell(c, true);
      });
      b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') point(c); });
      b.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') point(-1); });
      b.addEventListener('blur', function () { focused = -1; showNear(); });
      b.addEventListener('focus', function () {
        cells.forEach(function (o) { o.tabIndex = -1; });
        b.tabIndex = 0;
        if (b.matches(':focus-visible')) { focused = c; showNear(); }
      });
      b.addEventListener('keydown', function (e) {
        var x = c % n, y = rowOf(n, c);
        var d = { ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0] }[e.key];
        if (d) {
          e.preventDefault();
          x += d[0]; y += d[1];
          if (x >= 0 && x < n && y >= 0 && y < n) cells[y * n + x].focus();
        } else if (e.key === ' ') {
          e.preventDefault();
          if (!e.repeat) onCell(c, true);
        }
      });
      b.addEventListener('keyup', function (e) {
        if (e.key === ' ') e.preventDefault(); // stops Space from also counting as a click
      });
      el.appendChild(b);
    }
    for (var c = 0; c < n * n; c++) {
      add(c);
      if (c % n === n - 1) {
        var t = document.createElement('div');
        t.setAttribute('role', 'img');
        tallies.push(t);
        el.appendChild(t);
      }
    }

    function picture(kind) {
      var NS = 'http://www.w3.org/2000/svg';
      var svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('class', kind);
      svg.setAttribute('aria-hidden', 'true');
      p.setAttribute('d', kind === 'flag' ? FLAG : MINE);
      svg.appendChild(p);
      return svg;
    }

    /**
     * next.open: square -> number shown
     * next.looks: square -> extra class names; next.truth: square -> real number
     * next.pictures: square -> 'flag' | 'mine'; next.liars: row -> liar number or null;
     * next.caught, once the game is over: row -> whether the player found it
     */
    return function update(next) {
      view = next;
      cells.forEach(function (b, c) {
        var value = view.open[c], isOpen = value !== undefined;
        var look = (view.looks && view.looks[c]) || '';
        b.className = 'cell ' + (isOpen ? 'open' : 'covered') + (look ? ' ' + look : '');
        b.replaceChildren();
        var says = 'covered';
        if (isOpen) {
          var s = document.createElement('span');
          s.textContent = value;
          b.appendChild(s);
          says = String(value) + (/liar/.test(look) ? ', marked as the liar' : '');
          if (view.truth && view.truth[c] !== undefined) {
            var real = document.createElement('small');
            real.textContent = view.truth[c];
            b.appendChild(real);
            says = value + ', the liar, really ' + view.truth[c];
          }
        } else if (view.pictures[c]) {
          b.appendChild(picture(view.pictures[c]));
          says = view.pictures[c] === 'flag' ? 'flagged' : 'mine';
        }
        if (/wrong/.test(look)) says += ', wrong';
        if (/glow/.test(look)) says += ', highlighted';
        b.setAttribute('aria-label', 'Row ' + (rowOf(n, c) + 1) + ', column ' + (c % n + 1) + ', ' + says);
      });
      tallies.forEach(function (t, r) {
        var v = view.liars ? view.liars[r] : null, found = v !== null && v !== undefined;
        t.className = 'tally' + (found ? view.over && view.caught[r] ? ' right' : ' found' : '');
        t.style.visibility = view.liars ? '' : 'hidden';
        t.textContent = found ? v : '?';
        t.title = found ? 'The liar in this row' : 'One number in this row is a liar';
        t.setAttribute('aria-label', 'Row ' + (r + 1) + (found ? ', liar marked: ' + v : ', liar not found yet'));
      });
      showNear();
    };
  }

  // ----------------------------------------------------------------- Game

  // A saved game: mines and open are squares; liars has the lying square of
  // each row and lies how far off it is; marks has the player's pick for each
  // row, or -1; blown is the mines that were opened by mistake.
  var game = null;
  var shown = [];
  var update = null;
  var mode = 'open';
  var clue = null;

  function numbers(g) {
    var n = LEVELS[g.level].n, out = [];
    for (var c = 0; c < n * n; c++) {
      out.push(has(g.mines, c) ? -1 : LG.count(n, g.mines, c) + (g.liars[rowOf(n, c)] === c ? g.lies[rowOf(n, c)] : 0));
    }
    return out;
  }

  function isIndexList(a, limit) {
    return Array.isArray(a) && a.every(function (v, i) {
      return Number.isInteger(v) && v >= 0 && v < limit && a.indexOf(v) === i;
    });
  }
  function isCount(v) { return Number.isInteger(v) && v >= 0; }

  /** A saved game may be damaged or from another version: use it only if sound. */
  function validGame(g) {
    if (!g || typeof g !== 'object') return false;
    var lv = Object.prototype.hasOwnProperty.call(LEVELS, g.level) && LEVELS[g.level];
    if (!lv || g.v !== 1) return false;
    var n = lv.n, all = n * n;
    return [g.mines, g.liars, g.open, g.flags, g.blown].every(function (a) { return isIndexList(a, all); }) &&
      g.mines.length === lv.mines && g.liars.length === n &&
      g.liars.every(function (c, r) { return rowOf(n, c) === r && !has(g.mines, c); }) &&
      Array.isArray(g.lies) && g.lies.length === n &&
      g.lies.every(function (d, r) { return (d === 1 || d === -1) && LG.count(n, g.mines, g.liars[r]) + d >= 0; }) &&
      g.open.length > 0 && g.open.every(function (c) { return !has(g.mines, c); }) &&
      g.blown.length <= LIVES && g.blown.every(function (c) { return has(g.mines, c); }) &&
      g.flags.every(function (c) { return !has(g.open, c) && !has(g.blown, c); }) &&
      Array.isArray(g.marks) && g.marks.length === n &&
      g.marks.every(function (c, r) { return c === -1 || (has(g.open, c) && rowOf(n, c) === r); }) &&
      isCount(g.moves) && isCount(g.hints) && isCount(g.slips) &&
      has(['playing', 'won', 'lost'], g.state) && (g.state !== 'playing' || g.blown.length < LIVES);
  }

  function show(g) {
    game = g;
    shown = numbers(g);
    clue = null;
    setMode('open');
    update = createBoard($('board'), LEVELS[g.level].n, onCell);
  }

  function newGame(level) {
    var n = LEVELS[level].n, p = LG.generate(level);
    show({
      v: 1, level: level, mines: p.mines, liars: p.liars,
      lies: p.liars.map(function (c) { return p.shown[c] - LG.count(n, p.mines, c); }),
      open: p.open, flags: [], marks: p.liars.map(function () { return -1; }), blown: [],
      moves: 0, hints: 0, slips: 0, state: 'playing'
    });
    view('game');
    render('Open every safe square, and find the one lying number in each row.');
  }

  /** Switches between the home page and the game. */
  function view(name) {
    $('home').hidden = name !== 'home';
    $('app').hidden = name !== 'game';
    window.scrollTo(0, 0);
  }

  function safeLeft() {
    var n = LEVELS[game.level].n;
    return n * n - game.mines.length - game.open.length;
  }
  function marked() { return game.marks.filter(function (c) { return c >= 0; }).length; }

  function render(message) {
    var lv = LEVELS[game.level], n = lv.n;
    var over = game.state !== 'playing';
    var v = { open: {}, looks: {}, pictures: {}, over: over };
    function look(c, name) { v.looks[c] = (v.looks[c] ? v.looks[c] + ' ' : '') + name; }

    game.open.forEach(function (c) { v.open[c] = shown[c]; });
    game.flags.forEach(function (c) { v.pictures[c] = 'flag'; });
    game.blown.forEach(function (c) { v.pictures[c] = 'mine'; look(c, 'blown'); });
    if (over) {
      v.truth = {};
      game.mines.forEach(function (c) { if (!has(game.flags, c)) v.pictures[c] = 'mine'; });
      game.flags.forEach(function (c) { if (!has(game.mines, c)) look(c, 'wrong'); });
      game.liars.forEach(function (c, r) {
        v.open[c] = shown[c];
        v.truth[c] = shown[c] - game.lies[r];
        look(c, game.marks[r] === c ? 'liar right' : 'liar');
        if (game.marks[r] >= 0 && game.marks[r] !== c) look(game.marks[r], 'wrong');
      });
      v.liars = game.liars.map(function (c) { return shown[c]; });
      v.caught = game.liars.map(function (c, r) { return game.marks[r] === c; });
    } else {
      game.marks.forEach(function (c) { if (c >= 0) look(c, 'liar'); });
      v.liars = game.marks.map(function (c) { return c >= 0 ? shown[c] : null; });
      if (clue) {
        clue.look.forEach(function (c) { look(c, 'look'); });
        look(clue.cell, 'glow');
      }
    }
    update(v);

    var lives = LIVES - game.blown.length;
    var counts = [['Lives', '♥'.repeat(lives) + '♡'.repeat(LIVES - lives), lives + ' of ' + LIVES],
      ['Mines', (game.flags.length + game.blown.length) + ' of ' + lv.mines], ['Liars', marked() + ' of ' + n]];
    if (game.hints) counts.push(['Hints', game.hints]);
    $('counts').replaceChildren.apply($('counts'), counts.map(function (c) {
      var s = document.createElement('span'), b = document.createElement('b');
      b.textContent = c[1];
      if (c[2]) { b.setAttribute('role', 'img'); b.setAttribute('aria-label', c[2]); }
      s.append(c[0] + ': ', b);
      return s;
    }));
    if (message) $('status').textContent = message;
    $('tools').hidden = over;
    $('again').hidden = !over;
    store(SAVE, game);
  }

  function onCell(c, asFlag) {
    if (game.state !== 'playing' || has(game.blown, c)) return;
    var isOpen = has(game.open, c);
    if (!isOpen && !asFlag && mode === 'open' && has(game.flags, c)) {
      render('That square is flagged. To take the flag off, choose "Flag mine" and tap it.');
      return;
    }
    game.moves++;
    clue = null;
    if (isOpen) markLiar(c);
    else if (asFlag || mode === 'flag') {
      toggle(game.flags, c);
      render(has(game.flags, c) ? 'Flagged as a mine.' : 'Flag taken off.');
    } else openSquare(c);
  }

  function openSquare(c) {
    if (has(game.mines, c)) {
      game.blown.push(c);
      if (game.blown.length === LIVES) { finish('lost', 'That was your last life. '); return; }
      render('That was a mine. You have ' + (LIVES - game.blown.length === 1 ? 'one life' : 'two lives') + ' left.');
      return;
    }
    game.open.push(c);
    if (safeLeft()) { render('Safe. ' + plural(safeLeft(), 'safe square') + ' to go.'); return; }
    // Whatever is still covered must be a mine.
    game.flags = game.mines.filter(function (m) { return !has(game.blown, m); });
    checkEnd();
  }

  function markLiar(c) {
    var r = rowOf(LEVELS[game.level].n, c), was = game.marks[r];
    game.marks[r] = was === c ? -1 : c;
    if (!safeLeft()) { checkEnd(); return; }
    render(was === c ? 'Mark taken off.' : was >= 0
      ? 'Moved: each row has only one liar.'
      : 'Marked as the liar in row ' + (r + 1) + '. Then every other number in this row is true.');
  }

  /** Once every safe square is open, only the liars are left to name. */
  function checkEnd() {
    var left = game.marks.length - marked();
    if (left) {
      render('Every safe square is open. Now tap the liar in each row: ' + left + ' to go.');
      return;
    }
    var wrong = [];
    game.marks.forEach(function (c, r) { if (c !== game.liars[r]) wrong.push(r + 1); });
    if (!wrong.length) { finish('won', ''); return; }
    game.slips++;
    render('Nearly! The liar is a different number in ' + rowNames(wrong) + '.');
  }

  function rowNames(rows) {
    var last = rows[rows.length - 1];
    return rows.length === 1 ? 'row ' + last : 'rows ' + rows.slice(0, -1).join(', ') + ' and ' + last;
  }

  function finish(state, before) {
    game.state = state;
    clue = null;
    if (state === 'lost') {
      render(before + 'Here are the mines and liars. The small number is what a liar should have said.');
      return;
    }
    var perfect = !game.blown.length && !game.hints && !game.slips;
    var best = records(), b = best[game.level] || { won: 0, perfect: 0 };
    b.won++;
    if (perfect) b.perfect++;
    best[game.level] = b;
    store(BEST, best);
    render(perfect ? 'Solved perfectly: no mines, no hints, every liar caught!' : 'Solved! You found every mine and every liar.');
  }

  function records() {
    var best = load(BEST), out = {};
    Object.keys(LEVELS).forEach(function (k) {
      var b = best && best[k];
      if (b && isCount(b.won) && isCount(b.perfect)) out[k] = { won: b.won, perfect: b.perfect };
    });
    return out;
  }

  // ----------------------------------------------------------------- Hint

  /** Finds the next thing that can be worked out, and says which rows show it. */
  function findHint() {
    var lv = LEVELS[game.level], n = lv.n, open = {}, known = game.blown.slice();
    game.open.forEach(function (c) { open[c] = shown[c]; });
    if (!safeLeft()) {
      for (var r = 0; r < n; r++) {
        if (game.marks[r] !== game.liars[r]) {
          return { cell: game.liars[r], look: LG.neighbours(n, game.liars[r]),
            text: 'Count the mines touching this number. It does not match, so it is the liar in row ' + (r + 1) + '.' };
        }
      }
    }
    for (var p; (p = LG.deduce(n, lv.reach, open, known));) {
      var fresh = p.mines.filter(function (c) { return !has(game.flags, c); });
      if (p.safe.length || fresh.length) {
        var c = p.safe.length ? p.safe[0] : fresh[0], rows = [];
        for (var i = p.from; i <= p.to; i++) rows.push(i + 1);
        return {
          cell: c,
          look: game.open.filter(function (o) { return rowOf(n, o) >= p.from && rowOf(n, o) <= p.to; }),
          text: 'Look only at the numbers in ' + rowNames(rows) + '. Whichever one is lying, the ringed square ' +
            (!p.safe.length ? 'must be a mine.' : has(game.flags, c) ? 'is safe, so its flag is wrong.' : 'is safe.')
        };
      }
      known = known.concat(p.mines);
    }
    return null;
  }

  function onHint() {
    if (game.state !== 'playing') return;
    if (!clue) {
      clue = findHint();
      if (!clue) return;
      game.hints++;
      game.moves++;
    }
    render(clue.text);
  }

  function setMode(m) {
    mode = m;
    $('mode-open').setAttribute('aria-pressed', String(m === 'open'));
    $('mode-flag').setAttribute('aria-pressed', String(m === 'flag'));
  }

  // -------------------------------------------------------------- Tutorial

  // Each step is a 4 by 4 grid. `answer` is the squares that finish the step.
  var HELP = [
    { title: 'Numbers count mines', open: { 0: 1, 1: 1, 2: 1, 3: 0 }, flags: [5], glow: true, answer: [4], reveals: 1,
      text: 'A number says how many mines touch it, corners included. The first 1 already touches the flagged mine, so its other squares are safe. Tap the glowing square to open it.',
      done: 'Safe! It opens and shows a number of its own. Open every safe square to win.' },
    { title: 'Flag the mines', open: { 0: 1, 1: 1, 4: 1 }, flags: [], glow: true, answer: [5], flag: true,
      text: 'The corner 1 touches just one covered square, so that square must be a mine. Tap it to put a flag on it.',
      done: 'In the game, choose "Flag mine" first. If you open a mine you lose one of your three lives.' },
    { title: 'One liar in every row', open: { 0: 1, 1: 2, 2: 1, 3: 0 }, flags: [5], liars: true, answer: [1], mark: true,
      text: 'Now the twist. In every row, exactly one number is a liar. It is one too high or one too low. The only mine near the top row is flagged. Tap the number that does not fit.',
      done: 'Caught! It says 2 but touches only one mine. The box at the end of the row shows the liar you marked.',
      no: 'That one is telling the truth: count the mines touching it. Try another number in the top row.' },
    { title: 'A caught liar helps you', open: { 0: 2, 1: 1, 2: 0, 3: 0 }, flags: [], liars: true, marked: 0, glow: true, answer: [6], reveals: 0,
      text: 'The liar in the top row is marked, so all its other numbers are true. The 0s really mean no mines. Tap the glowing square.',
      done: 'Right. Once you know the liar, you can trust the rest of its row.' },
    { title: 'Two against one', open: { 1: 0, 2: 0 }, flags: [], liars: true, answer: [5, 6], reveals: 1,
      text: 'Your turn. One of these 0s might be lying, but not both. Find a square that touches both of them: a mine there would make two liars. Tap it.',
      done: 'That is the trick! You never need to guess in this game. If you are stuck, tap "Hint".',
      no: 'That square touches only one 0, and that one could be the liar. Look below, where both 0s reach.' }
  ];
  var helpAt = 0;

  function showHelp(i) {
    helpAt = i;
    var h = HELP[i], N = 4, done = false;
    $('help-back').disabled = i === 0;
    $('help-step').textContent = (i + 1) + ' of ' + HELP.length;
    $('help-topic').textContent = h.title;
    $('help-text').textContent = h.text;
    $('help-next').textContent = i < HELP.length - 1 ? 'Next' : $('home').hidden ? 'Back to the game' : inProgress() ? 'Done' : 'Play an easy game';
    var draw = createBoard($('help-board'), N, function (c) {
      if (done) return;
      if (has(h.answer, c)) {
        done = true;
        paint(c);
        $('help-text').textContent = h.done;
      } else if (h.no) $('help-text').textContent = h.no;
    });
    function paint(tapped) {
      var v = { open: Object.assign({}, h.open), looks: {}, pictures: {}, liars: h.liars ? [null, null, null, null] : null };
      var liar = h.mark && done ? tapped : h.marked;
      h.flags.forEach(function (c) { v.pictures[c] = 'flag'; });
      if (done && h.flag) v.pictures[tapped] = 'flag';
      if (done && h.reveals !== undefined) v.open[tapped] = h.reveals;
      if (liar !== undefined) { v.looks[liar] = 'liar'; v.liars[0] = h.open[liar]; }
      if (h.glow && !done) v.looks[h.answer[0]] = 'glow';
      draw(v);
    }
    paint(-1);
  }

  // -------------------------------------------------------------- Dialogs

  function openDialog(d) {
    if (d.open) return;
    d.showModal();
    // Otherwise the browser outlines the first button, which looks like a hint.
    d.tabIndex = -1;
    d.focus();
  }

  function inProgress() { return !!game && game.state === 'playing' && game.moves > 0; }

  function goHome() {
    var best = records();
    var going = inProgress();
    $('continue').hidden = !going;
    if (going) $('continue').textContent = 'Continue your ' + LEVELS[game.level].name.toLowerCase() + ' game';
    $('home-help').classList.toggle('primary', !going && !Object.keys(best).length);
    $('new-note').textContent = going ? 'This replaces the game you are playing.' : '';
    $('levels').replaceChildren.apply($('levels'), Object.keys(LEVELS).map(function (k) {
      var lv = LEVELS[k], b = document.createElement('button');
      var name = document.createElement('b'), info = document.createElement('small');
      b.type = 'button';
      b.dataset.level = k;
      name.textContent = lv.name;
      info.textContent = lv.n + ' × ' + lv.n + ', ' + lv.mines + ' mines' +
        (best[k] ? '. Won ' + best[k].won + (best[k].perfect ? ', ' + best[k].perfect + ' perfect' : '') : '');
      b.append(name, info);
      b.addEventListener('click', function () { newGame(k); });
      return b;
    }));
    view('home');
  }

  function openHelp() { showHelp(0); openDialog($('dlg-help')); }

  $('go-home').addEventListener('click', goHome);
  $('continue').addEventListener('click', function () {
    show(game);
    view('game');
    render('Your game is where you left it.');
  });
  $('again').addEventListener('click', function () { newGame(game.level); });
  $('help').addEventListener('click', openHelp);
  $('home-help').addEventListener('click', openHelp);
  $('help-next').addEventListener('click', function () {
    if (helpAt < HELP.length - 1) { showHelp(helpAt + 1); return; }
    $('dlg-help').close();
    if (!$('home').hidden) { if (inProgress()) goHome(); else newGame('easy'); }
  });
  $('help-back').addEventListener('click', function () { if (helpAt > 0) showHelp(helpAt - 1); });
  $('mode-open').addEventListener('click', function () { setMode('open'); });
  $('mode-flag').addEventListener('click', function () { setMode('flag'); });
  $('hint').addEventListener('click', onHint);
  $('giveup').addEventListener('click', function () { openDialog($('dlg-giveup')); });
  $('giveup-yes').addEventListener('click', function () { $('dlg-giveup').close(); finish('lost', ''); });
  document.querySelectorAll('[data-close]').forEach(function (b) {
    b.addEventListener('click', function () { b.closest('dialog').close(); });
  });

  // ---------------------------------------------------------------- Start

  var saved = load(SAVE);
  if (validGame(saved)) game = saved;
  goHome();

  // Offline use needs a web address; a copy opened as a file is offline already.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* plays online only */ });
    });
  }
})();
