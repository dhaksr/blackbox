(function () {
  'use strict';
  var RB = window.RuleBreaker;
  var LEVELS = RB.LEVELS;
  var SAVE = 'rulebreaker.game';
  var BEST = 'rulebreaker.best';
  var RECENT = 'rulebreaker.recent';

  function $(id) { return document.getElementById(id); }

  // Storage can be missing or full (private browsing, strict settings). The
  // game still has to work, it just won't be remembered.
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* not saved */ }
  }
  function tries(n) { return n + (n === 1 ? ' try' : ' tries'); }

  // ------------------------------------------------------------- Drawing

  var NS = 'http://www.w3.org/2000/svg';
  var FILL = ['#ff8f2b', '#5aa9f5', '#f4f1ea'];
  var SHAPE = ['M50 22a28 28 0 1 0 .1 0z', 'M25 25h50v50H25z', 'M50 20l32 56H18z'];

  function picture(t) {
    var svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', SHAPE[t % 3]);
    p.setAttribute('fill', FILL[Math.floor(t / 3)]);
    svg.appendChild(p);
    return svg;
  }
  function make(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    if (tag === 'button') e.type = 'button';
    return e;
  }
  function names(row) { return row.map(RB.tileName).join(', '); }
  /** A row of small tiles, as a button or as plain pictures. */
  function rowOf(row, tag) {
    var e = make(tag, 'set');
    if (tag === 'button') e.setAttribute('aria-label', names(row));
    else { e.setAttribute('role', 'img'); e.setAttribute('aria-label', names(row)); }
    row.forEach(function (t) {
      var s = make('span', 'tile');
      s.appendChild(picture(t));
      e.appendChild(s);
    });
    return e;
  }

  /** The two lists, newest row first. items: { row, ok, ring } */
  function drawEvidence(el, items, onPick) {
    el.replaceChildren.apply(el, [true, false].map(function (ok) {
      var side = make('div', 'side ' + (ok ? 'yes' : 'no')), list = make('div', 'list');
      side.append(make('h3', '', ok ? '✓ Accepted' : '✗ Rejected'), list);
      items.forEach(function (it) {
        if (it.ok !== ok) return;
        var r = rowOf(it.row, onPick ? 'button' : 'div');
        if (it.ring) r.classList.add('new');
        if (onPick) r.addEventListener('click', function () { onPick(it.row); });
        list.prepend(r);
      });
      return side;
    }));
  }

  // ---------------------------------------------------------------- Game

  /**
   * seen: the rows whose answer is known, oldest first, each { r, k } where k is
   * 'start' (given), 'try' (tried by the player) or 'test' (a mistake in the final test).
   */
  var game = null;
  var law = null;
  var ring = ''; // the row ringed in the lists

  function key(row) { return row.join(''); }
  function isRow(r, n, low) {
    return Array.isArray(r) && r.length === n && r.every(function (t) { return Number.isInteger(t) && t >= low && t < 9; });
  }
  /** A saved game may be damaged or from another version: use it only if sound. */
  function validGame(g) {
    if (!g || typeof g !== 'object' || g.v !== 1) return false;
    if (!Object.prototype.hasOwnProperty.call(LEVELS, g.level)) return false;
    var n = LEVELS[g.level].n, used = {};
    return !!RB.find(g.level, g.law) &&
      Array.isArray(g.seen) && g.seen.every(function (s) {
        if (!s || !isRow(s.r, n, 0) || ['start', 'try', 'test'].indexOf(s.k) < 0 || used[key(s.r)]) return false;
        return (used[key(s.r)] = true);
      }) &&
      isRow(g.row, n, -1) && Number.isInteger(g.at) && g.at >= 0 && g.at < n &&
      typeof g.hint === 'boolean' && Number.isInteger(g.mistakes) && g.mistakes >= 0 &&
      ['playing', 'testing', 'won', 'lost'].indexOf(g.state) >= 0 &&
      (g.quiz === null ? g.state !== 'testing' : !!g.quiz && Array.isArray(g.quiz.rows) && g.quiz.rows.length === RB.QUESTIONS &&
        g.quiz.rows.every(function (r) { return isRow(r, n, 0); }) &&
        Array.isArray(g.quiz.answers) && g.quiz.answers.length === RB.QUESTIONS &&
        g.quiz.answers.every(function (a) { return a === null || typeof a === 'boolean'; }));
  }

  function count() { return game.seen.filter(function (s) { return s.k === 'try'; }).length; }

  function newGame(level) {
    var recent = load(RECENT);
    if (!Array.isArray(recent)) recent = [];
    law = RB.choose(level, recent);
    store(RECENT, recent.concat(law.id).slice(-20));
    game = {
      v: 1, level: level, law: law.id, row: LEVELS[level].n === 3 ? [-1, -1, -1] : [-1, -1, -1, -1], at: 0,
      seen: RB.starters(level, law).map(function (r) { return { r: r, k: 'start' }; }),
      hint: false, mistakes: 0, state: 'playing', quiz: null
    };
    ring = '';
    view('game');
    render('Tap tiles to fill your row, then tap Try it.');
  }

  /** Switches between the home page and the game. */
  function view(name) {
    $('home').hidden = name !== 'home';
    $('app').hidden = name !== 'game';
    window.scrollTo(0, 0);
  }

  function render(message, tone) {
    var testing = game.state === 'testing', over = game.state === 'won' || game.state === 'lost';
    $('main').classList.toggle('testing', testing);
    $('tools').hidden = testing || over;
    $('quiz').hidden = !testing;
    $('end').hidden = !over;
    drawEvidence($('evidence'), game.seen.map(function (s) {
      return { row: s.r, ok: law.test(s.r), ring: key(s.r) === ring };
    }), game.state === 'playing' ? reuse : null);

    var counts = [['Tries', count()]];
    if (game.mistakes) counts.push(['Failed tests', game.mistakes]);
    if (game.hint) counts.push(['Hint', 'used']);
    $('counts').replaceChildren.apply($('counts'), counts.map(function (c) {
      var s = make('span'), b = make('b', '', String(c[1]));
      s.append(c[0] + ': ', b);
      return s;
    }));
    if (message) {
      $('status').textContent = message;
      $('status').className = tone || '';
    }
    if (testing) renderQuiz();
    else if (over) $('rule-text').textContent = law.text + '.';
    else renderBench();
    store(SAVE, game);
  }

  function renderBench() {
    var slots = $('slots');
    if (slots.children.length !== game.row.length) {
      // Kept between moves, so that the keyboard doesn't lose its place.
      slots.replaceChildren.apply(slots, game.row.map(function (t, i) {
        var b = make('button');
        b.dataset.slot = i;
        b.addEventListener('click', function () {
          game.at = i;
          render('Now tap the tile to put there.');
        });
        return b;
      }));
    }
    game.row.forEach(function (t, i) {
      var b = slots.children[i];
      b.className = (t >= 0 ? 'full' : '') + (i === game.at ? ' at' : '');
      b.replaceChildren.apply(b, t >= 0 ? [picture(t)] : []);
      b.setAttribute('aria-label', 'Place ' + (i + 1) + ', ' + (t >= 0 ? RB.tileName(t) : 'empty'));
      b.setAttribute('aria-pressed', String(i === game.at));
    });
    $('try').disabled = game.row.indexOf(-1) >= 0;
    $('hint').textContent = game.hint ? 'Show hint' : 'Hint';
  }

  function reuse(row) {
    game.row = row.slice();
    game.at = 0;
    render('Copied to your row. Tap a place in it, then a tile, to change one thing.');
  }

  function onPalette(t) {
    game.row[game.at] = t;
    game.at = (game.at + 1) % game.row.length;
    var known = game.seen.some(function (s) { return key(s.r) === key(game.row); });
    render(game.row.indexOf(-1) >= 0 ? 'Fill every place in your row.' :
      known ? 'You already know the answer for this row. Change a tile.' : 'Tap Try it, or change any tile first.');
  }

  function onTry() {
    if (game.state !== 'playing' || game.row.indexOf(-1) >= 0) return;
    var row = game.row.slice(), ok = law.test(row);
    var known = game.seen.some(function (s) { return key(s.r) === key(row); });
    ring = key(row);
    if (!known) {
      game.seen.push({ r: row, k: 'try' });
      game.quiz = null;
    }
    game.at = 0;
    render((ok ? '✓ Accepted.' : '✗ Rejected.') + (known ? ' You had this row already, so it is not counted.' : ''), ok ? 'yes' : 'no');
    document.querySelectorAll('#evidence .list').forEach(function (l) {
      var r = l.querySelector('.new');
      if (r) l.scrollTop = r.offsetTop - l.offsetTop - 4;
    });
  }

  function onHint() {
    game.hint = true;
    render(RB.hintFor(law));
  }

  // ----------------------------------------------------------- Final test

  function onKnow() {
    if (!game.quiz) {
      var rows = RB.questions(game.level, law, game.seen.map(function (s) { return s.r; }));
      game.quiz = { rows: rows, answers: rows.map(function () { return null; }) };
    }
    game.state = 'testing';
    ring = '';
    render('Prove it: would each of these rows be accepted?');
    window.scrollTo(0, 0);
  }

  function renderQuiz() {
    var q = game.quiz, box = $('questions');
    box.replaceChildren.apply(box, q.rows.map(function (row, i) {
      var line = make('div', 'question');
      line.setAttribute('role', 'group');
      line.setAttribute('aria-label', 'Row ' + (i + 1));
      line.appendChild(rowOf(row, 'div'));
      [true, false].forEach(function (say) {
        var b = make('button', say ? 'say-yes' : 'say-no', say ? '✓ Yes' : '✗ No');
        b.setAttribute('aria-pressed', String(q.answers[i] === say));
        b.addEventListener('click', function () {
          q.answers[i] = say;
          line.querySelectorAll('button').forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
          ready();
          store(SAVE, game);
        });
        line.appendChild(b);
      });
      return line;
    }));
    ready();
  }
  function ready() { $('quiz-check').disabled = game.quiz.answers.indexOf(null) >= 0; }

  function onCheck() {
    var q = game.quiz;
    if (game.state !== 'testing' || q.answers.indexOf(null) >= 0) return;
    var wrong = q.rows.filter(function (r, i) { return law.test(r) !== q.answers[i]; });
    if (!wrong.length) { finish('won'); return; }
    var row = wrong[0], ok = law.test(row);
    game.mistakes++;
    game.seen.push({ r: row, k: 'test' });
    game.row = row.slice();
    game.at = 0;
    game.quiz = null;
    game.state = 'playing';
    ring = key(row);
    render('Not yet: ' + (RB.QUESTIONS - wrong.length) + ' of ' + RB.QUESTIONS + ' right. The ringed row is really ' + (ok ? 'accepted.' : 'rejected.'));
  }

  function finish(state) {
    game.state = state;
    game.quiz = null;
    ring = '';
    if (state === 'lost') { render('Now see how it fits the rows you tried.'); return; }
    var n = count(), text = 'You cracked it in ' + tries(n) + '!';
    if (!game.mistakes && !game.hint) {
      var best = bests();
      if (!(best[game.level] <= n)) {
        best[game.level] = n;
        store(BEST, best);
        text += ' That is your best on ' + LEVELS[game.level].name + '.';
      }
    }
    render(text, 'yes');
  }

  function bests() {
    var best = load(BEST);
    return best && typeof best === 'object' && !Array.isArray(best) ? best : {};
  }

  // ------------------------------------------------------------- Tutorial

  // The rule in every step is "at least one tile is orange".
  var A = [0, 4, 5], B = [3, 4, 5];
  var HELP = [
    { title: 'A secret rule', seen: [], row: A, button: 'Try it',
      text: 'Every game has a secret rule. It accepts some rows of tiles and rejects the others. Tap Try it to see what it says about this row.',
      done: 'Accepted! Something about this row follows the rule. Every row you try is kept in one of these two lists.' },
    { title: 'Change one thing', seen: [A], row: A, glow: 0,
      text: 'The best way to learn is to change one thing. Tap the glowing circle to make it blue and try again.',
      done: 'Rejected! Only the colour changed, so the orange must matter.' },
    { title: 'Use what you see', seen: [A, B, [7, 1, 3], [6, 7, 5]], choices: [[8, 8, 1], [6, 3, 7]],
      text: 'Which of the two rows at the bottom will be accepted? Look for what the accepted rows share and the rejected rows lack. Tap it.',
      wrong: 'Not that one. Both accepted rows have an orange tile, and no rejected row has one. Try the other.',
      done: 'Yes! The rule here is: at least one tile is orange.' },
    { title: 'Prove it', seen: [A, B, [7, 1, 3], [6, 7, 5]], row: [2, 6, 0], answer: true,
      text: 'Once you tap "I know the rule", you get six new rows and say if each is accepted. Would this one be?',
      wrong: 'Look again: the rule is "at least one tile is orange", and this row has two.',
      done: 'Right! Get all six right to win. If you slip, you see one mistake and play on. Fewer tries is better.' }
  ];
  var helpAt = 0;

  function showHelp(i) {
    helpAt = i;
    var h = HELP[i], play = $('help-play');
    $('help-back').disabled = i === 0;
    $('help-step').textContent = (i + 1) + ' of ' + HELP.length;
    $('help-topic').textContent = h.title;
    $('help-text').textContent = h.text;
    $('help-next').textContent = i < HELP.length - 1 ? 'Next' : $('home').hidden ? 'Back to the game' : inProgress() ? 'Done' : 'Play an easy game';

    function paint(rows, last) {
      drawEvidence($('help-evidence'), rows.map(function (r) {
        return { row: r, ok: r.some(function (t) { return t < 3; }), ring: r === last };
      }));
    }
    function done(row) {
      $('help-text').textContent = h.done;
      play.replaceChildren();
      paint(h.seen.concat([row]), row);
    }
    function button(text, right, cls) {
      var b = make('button', cls, text);
      b.addEventListener('click', function () { if (right) done(h.row); else $('help-text').textContent = h.wrong; });
      return b;
    }
    paint(h.seen);
    if (h.choices) {
      play.replaceChildren.apply(play, h.choices.map(function (row, at) {
        var b = rowOf(row, 'button');
        b.addEventListener('click', function () {
          if (at === 0) done(row); else $('help-text').textContent = h.wrong;
        });
        return b;
      }));
      return;
    }
    var row = rowOf(h.row, 'div');
    play.replaceChildren(row);
    if (h.button) play.append(button(h.button, true, 'primary glow'));
    if (h.answer) row.classList.add('own');
    if (h.answer) play.append(button('✓ Yes', true), button('✗ No', false));
    if (h.glow !== undefined) {
      var b = make('button', 'tile glow');
      b.setAttribute('aria-label', 'Change the orange circle to blue');
      b.append(picture(h.row[h.glow]));
      b.addEventListener('click', function () { done(B); });
      row.removeAttribute('role');
      row.removeAttribute('aria-label');
      row.replaceChild(b, row.children[h.glow]);
    }
  }

  // ------------------------------------------------------- Home and dialogs

  function openDialog(d) {
    if (d.open) return;
    d.showModal();
    // Otherwise the browser outlines the first button, which looks like a hint.
    d.tabIndex = -1;
    d.focus();
  }

  function inProgress() {
    return !!game && (game.state === 'testing' ||
      (game.state === 'playing' && (count() > 0 || game.mistakes > 0 || game.hint || game.row.some(function (t) { return t >= 0; }))));
  }

  function goHome() {
    var best = bests(), going = inProgress();
    $('continue').hidden = !going;
    if (going) $('continue').textContent = 'Continue your ' + LEVELS[game.level].name.toLowerCase() + ' game';
    $('home-help').classList.toggle('primary', !going && !Object.keys(best).length);
    $('new-note').textContent = going ? 'This replaces the game you are playing.' : '';
    $('levels').replaceChildren.apply($('levels'), Object.keys(LEVELS).map(function (k) {
      var b = make('button');
      b.dataset.level = k;
      b.append(make('b', '', LEVELS[k].name), make('small', '', LEVELS[k].info +
        (Number.isInteger(best[k]) ? '. Best: ' + tries(best[k]) : '')));
      b.addEventListener('click', function () { newGame(k); });
      return b;
    }));
    view('home');
  }

  function openHelp() { showHelp(0); openDialog($('dlg-help')); }

  for (var t = 0; t < 9; t++) (function (t) {
    var b = make('button');
    b.dataset.tile = t;
    b.setAttribute('aria-label', RB.tileName(t));
    b.appendChild(picture(t));
    b.addEventListener('click', function () { onPalette(t); });
    $('palette').appendChild(b);
  })(t);

  $('go-home').addEventListener('click', goHome);
  $('continue').addEventListener('click', function () {
    view('game');
    render(game.state === 'testing' ? 'Would each of these rows be accepted?' : 'Your game is where you left it.');
  });
  $('again').addEventListener('click', function () { newGame(game.level); });
  $('try').addEventListener('click', onTry);
  $('hint').addEventListener('click', onHint);
  $('know').addEventListener('click', onKnow);
  $('quiz-back').addEventListener('click', function () {
    game.state = 'playing';
    render('Try more rows until you are sure.');
  });
  $('quiz-check').addEventListener('click', onCheck);
  $('giveup').addEventListener('click', function () { openDialog($('dlg-giveup')); });
  $('giveup-yes').addEventListener('click', function () { $('dlg-giveup').close(); finish('lost'); });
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

  // ---------------------------------------------------------------- Start

  var saved = load(SAVE);
  if (validGame(saved)) {
    game = saved;
    law = RB.find(game.level, game.law);
  }
  goHome();

  // Offline use needs a web address; a copy opened as a file is offline already.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* plays online only */ });
    });
  }
})();
