(function () {
  'use strict';
  var I = window.Inertia;
  var LEVELS = I.LEVELS;
  var SAVE = 'inertia.game';
  var BEST = 'inertia.best';
  var NAMES = ['up', 'up and right', 'right', 'down and right', 'down', 'down and left', 'left', 'up and left'];
  var KEYS = {
    ArrowUp: 0, ArrowRight: 2, ArrowDown: 4, ArrowLeft: 6, PageUp: 1, PageDown: 3, End: 5, Home: 7,
    8: 0, 9: 1, 6: 2, 3: 3, 2: 4, 1: 5, 4: 6, 7: 7, w: 0, e: 1, d: 2, c: 3, x: 4, z: 5, a: 6, q: 7
  };
  var SPEED = 55; // milliseconds for each square of a slide
  var MOUSE = window.matchMedia('(hover: hover)').matches;
  var STILL = window.matchMedia('(prefers-reduced-motion: reduce)');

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
  function isCount(v) { return Number.isInteger(v) && v >= 0; }

  // ---------------------------------------------------------------- Board

  function draw(name, attributes, parent) {
    var el = document.createElementNS('http://www.w3.org/2000/svg', name);
    Object.keys(attributes).forEach(function (k) { el.setAttribute(k, attributes[k]); });
    if (parent) parent.appendChild(el);
    return el;
  }

  /** Draws a grid in el. The ball and gems are then changed with the returned functions. */
  function createBoard(el, n, grid) {
    var svg = draw('svg', { viewBox: '0 0 ' + n + ' ' + n, 'aria-hidden': 'true' });
    var gems = {}, ball = document.createElement('div'), timers = [], settle = null, lines = '';
    for (var i = 1; i < n; i++) lines += 'M' + i + ' 0V' + n + 'M0 ' + i + 'H' + n;
    draw('path', { d: lines, 'class': 'lines' }, svg);
    for (var c = 0; c < n * n; c++) {
      var g = draw('g', { transform: 'translate(' + c % n + ' ' + Math.floor(c / n) + ')' }, svg);
      if (grid[c] === '#') draw('rect', { x: 0.05, y: 0.05, width: 0.9, height: 0.9, rx: 0.12, 'class': 'wall' }, g);
      if (grid[c] === 'o') draw('circle', { cx: 0.5, cy: 0.5, r: 0.38, 'class': 'stop' }, g);
      if (grid[c] === 'x') {
        draw('path', { d: 'M.5 .14V.86M.14 .5H.86M.25 .25L.75 .75M.75 .25L.25 .75M.71 .5A.21 .21 0 1 1 .29 .5A.21 .21 0 0 1 .71 .5', 'class': 'mine' }, g);
      }
      if (grid[c] === '*') {
        gems[c] = draw('g', { 'class': 'gem' }, g);
        draw('path', { d: 'M.32 .24H.68L.86 .46H.14Z', 'class': 'top' }, gems[c]);
        draw('path', { d: 'M.14 .46H.86L.5 .84Z', 'class': 'low' }, gems[c]);
      }
    }
    var aim = draw('g', {}, svg);
    ball.className = 'ball';
    el.style.setProperty('--n', n);
    el.setAttribute('role', 'img');
    el.replaceChildren(svg, ball);

    function place(at) {
      ball.style.transform = 'translate(' + (at % n) * 100 + '%,' + Math.floor(at / n) * 100 + '%)';
    }
    function show(at, left, dead) {
      timers.forEach(clearTimeout);
      timers = [];
      settle = null;
      ball.style.transition = 'none';
      ball.classList.toggle('dead', dead);
      place(at);
      Object.keys(gems).forEach(function (c) { gems[c].classList.toggle('taken', !has(left, Number(c))); });
    }

    return {
      n: n,
      show: show,
      /** Moves the ball along a slide, picking up gems as it passes them. */
      slide: function (from, s, left) {
        if (settle) settle();
        var to = s.path[s.path.length - 1];
        if (STILL.matches) { show(to, left, s.dead); return; }
        ball.getBoundingClientRect(); // so that the slide starts from where the ball is now
        ball.style.transition = 'transform ' + s.path.length * SPEED + 'ms linear';
        place(to);
        s.path.forEach(function (c, i) {
          if (gems[c]) timers.push(setTimeout(function () { gems[c].classList.add('taken'); }, (i + 0.6) * SPEED));
        });
        settle = function () { show(to, left, s.dead); };
        timers.push(setTimeout(settle, s.path.length * SPEED + 20));
      },
      /** Dots along a slide and a ring where it ends; no slide takes them away. */
      aim: function (from, s, kind) {
        aim.replaceChildren();
        aim.setAttribute('class', '');
        if (!s || !s.path.length) return;
        var to = s.path[s.path.length - 1];
        function mid(c) { return [c % n + 0.5, Math.floor(c / n) + 0.5]; }
        aim.setAttribute('class', kind || (s.dead ? 'boom' : ''));
        draw('path', { d: 'M' + mid(from) + 'L' + mid(to), 'class': 'aim' }, aim);
        draw('circle', { cx: mid(to)[0], cy: mid(to)[1], r: 0.42, 'class': 'aim-end' }, aim);
      },
      label: function (text) { el.setAttribute('aria-label', text); }
    };
  }

  /** What each direction does, for people who can't see the board. */
  function describe(n, grid, at, left) {
    return 'Ball in row ' + (Math.floor(at / n) + 1) + ', column ' + (at % n + 1) + '. ' + plural(left.length, 'gem') + ' left. ' +
      NAMES.map(function (name, d) {
        var s = I.slide(n, grid, at, d);
        var gems = s.path.filter(function (c) { return has(left, c); }).length;
        return name + ': ' + (!s.path.length ? 'blocked' : s.dead ? 'mine' : plural(s.path.length, 'square') + (gems ? ', ' + plural(gems, 'gem') : ''));
      }).join('. ');
  }

  // ----------------------------------------------------------------- Game

  // A saved game: the puzzle, and the moves made on it. before holds the
  // moves that Restart threw away, so that Undo can bring them back.
  // booms and hints count for the whole puzzle, whatever is undone. hinted is
  // the slide a hint is showing, or an empty one if it was only words.
  var game = null, now = null, board = null, hinted = null;

  function replay(g, moves) { return I.play(LEVELS[g.level].n, g.grid, g.start, moves); }

  /** A saved game may be damaged or from another version: use it only if sound. */
  function validGame(g) {
    if (!g || g.v !== 1 || !Object.prototype.hasOwnProperty.call(LEVELS, g.level)) return false;
    var lv = LEVELS[g.level];
    return typeof g.grid === 'string' && g.grid.length === lv.n * lv.n && /^[.*xo#]+$/.test(g.grid) &&
      isCount(g.start) && g.grid[g.start] === 'o' && I.gemsOf(g.grid).length === lv.gems &&
      isCount(g.target) && isCount(g.booms) && isCount(g.hints) &&
      Array.isArray(g.moves) && !!replay(g, g.moves) && Array.isArray(g.before) && !!replay(g, g.before) &&
      !!I.solve(lv.n, g.grid, g.start, I.gemsOf(g.grid));
  }

  /** Switches between the start page and the game. */
  function view(name) {
    $('home').hidden = name !== 'home';
    $('app').hidden = name !== 'game';
    window.scrollTo(0, 0);
  }

  function show(message) {
    now = replay(game, game.moves);
    board = createBoard($('board'), LEVELS[game.level].n, game.grid);
    board.show(now.at, now.left, now.dead);
    view('game');
    render(message);
  }

  function newGame(level) {
    var p = I.generate(level, Math.random);
    game = { v: 1, level: level, grid: p.grid, start: p.start, target: p.target, moves: [], before: [], booms: 0, hints: 0 };
    show((MOUSE ? 'Point where to go and click. ' : 'Swipe any way, diagonals too. ') + 'The dotted line shows where the ball will stop.');
  }

  function render(message) {
    var lv = LEVELS[game.level];
    var counts = [['Gems', (lv.gems - now.left.length) + ' of ' + lv.gems], ['Moves', game.moves.length], ['Target', game.target]];
    if (game.booms) counts.push(['Booms', game.booms]);
    if (game.hints) counts.push(['Hints', game.hints]);
    $('counts').replaceChildren.apply($('counts'), counts.map(function (c) {
      var s = document.createElement('span'), b = document.createElement('b');
      b.textContent = c[1];
      s.append(c[0] + ': ', b);
      return s;
    }));
    $('status').textContent = message;
    $('actions').hidden = now.won;
    $('again').hidden = !now.won;
    $('undo').disabled = !game.moves.length && !game.before.length;
    $('undo').classList.toggle('primary', now.dead);
    $('restart').disabled = !game.moves.length;
    $('hint').disabled = now.dead;
    board.label(describe(lv.n, game.grid, now.at, now.left));
    store(SAVE, game);
  }

  function clearHint() {
    hinted = null;
    if (board) board.aim();
  }

  function move(dir) {
    if (now.won) return;
    if (now.dead) { render('The ball is gone. Tap Undo to bring it back.'); return; }
    var from = now.at, had = now.left.length, s = I.slide(LEVELS[game.level].n, game.grid, from, dir);
    clearHint();
    if (!s.path.length) { render('A wall is in the way.'); return; }
    game.moves.push(dir);
    game.before = [];
    now = replay(game, game.moves);
    board.slide(from, s, now.left);
    if (now.dead) {
      game.booms++;
      render('Boom! That was a mine. Tap Undo to go back one move.');
    } else if (now.won) finish();
    else {
      var got = had - now.left.length;
      render((got ? 'You got ' + plural(got, 'gem') + '. ' : '') + now.left.length + ' to go.');
    }
  }

  function finish() {
    var best = records(), b = best[game.level] || { won: 0, target: 0 };
    var onTarget = !game.hints && game.moves.length <= game.target;
    b.won++;
    if (onTarget) b.target++;
    best[game.level] = b;
    store(BEST, best);
    render('Every gem collected in ' + plural(game.moves.length, 'move') + '! ' +
      (game.moves.length < game.target ? 'That beats the target of ' + game.target + '.'
        : game.moves.length === game.target ? 'Right on target.' : 'The target was ' + game.target + '.'));
  }

  function records() {
    var best = load(BEST), out = {};
    Object.keys(LEVELS).forEach(function (k) {
      var b = best && best[k];
      if (b && isCount(b.won) && isCount(b.target)) out[k] = { won: b.won, target: b.target };
    });
    return out;
  }

  function goTo(moves, message) {
    clearHint();
    game.moves = moves;
    now = replay(game, moves);
    board.show(now.at, now.left, now.dead);
    render(message);
  }

  function undo() {
    if (now.won) return;
    if (game.moves.length) goTo(game.moves.slice(0, -1), 'Went back one move.');
    else if (game.before.length) {
      var moves = game.before;
      game.before = [];
      goTo(moves, 'Your moves are back.');
    }
  }

  function restart() {
    if (now.won || !game.moves.length) return;
    game.before = game.moves;
    goTo([], 'Back at the start. Undo brings your moves back.');
  }

  function hint() {
    if (now.won || now.dead || hinted) return;
    var n = LEVELS[game.level].n, route = I.solve(n, game.grid, now.at, now.left), back = 0;
    hinted = { path: [] };
    game.hints++;
    if (route) {
      hinted = I.slide(n, game.grid, now.at, route[0]);
      board.aim(now.at, hinted, 'hint');
      render('Go ' + NAMES[route[0]] + '.');
      return;
    }
    for (var past; !route; route = I.solve(n, game.grid, past.at, past.left)) {
      back++;
      past = replay(game, game.moves.slice(0, -back));
    }
    render('From here you can no longer get every gem. Undo ' + plural(back, 'move') + ' to get back on track.');
  }

  // ---------------------------------------------------------- How to play

  // Each step is a 5 by 5 grid, finished when its gems are collected (or, in
  // the first, after any move).
  var HELP = [
    { title: 'The ball slides', grid: '.....' + '...#.' + 'o....' + '.....' + '..#..', start: 10,
      text: (MOUSE ? 'Point to where the ball should go, and click.' : 'Swipe to move the ball. Keep your finger down to see where it will stop, then let go.') + ' Try any direction.',
      done: 'Once it moves, it only stops at a wall or the edge.' },
    { title: 'Eight directions', grid: '.....' + '...*.' + '..*..' + '#....' + 'o#...', start: 20,
      text: 'The ball also moves diagonally, and slips between two walls that touch at the corner. Collect the two gems.',
      done: 'Gems never stop the ball. It picks them up and slides on. Collect every gem to win.' },
    { title: 'Rings stop the ball', grid: '.#*#.' + '.....' + 'o.o..' + '.....' + '.....', start: 10,
      text: 'The ball always stops on a ring. Use the ring in the middle to turn towards the gem.',
      done: 'Got it! Rings are the places to turn.' },
    { title: 'Mines', grid: '..*..' + '.....' + 'o...x' + '#....' + '.....', start: 10,
      text: 'A mine destroys the ball. When the dotted line turns red, that way leads to a mine. Get the gem another way.',
      done: 'Safe! If you do hit a mine in a game, Undo takes you back, as often as you like.',
      boom: 'Boom! In a game you would tap Undo. Here, just try again.' },
    { title: 'Plan ahead', grid: '*o.xo' + '.#*.x' + '*.#..' + '*.oo#' + '.xo#.', start: 1,
      text: 'Now all together: collect all the gems.',
      done: 'Well done! On bigger boards some places have no way back, so look before you slide. If you are stuck, tap Hint.',
      boom: 'Boom! In a game you would tap Undo. Here, just try again.' }
  ];
  var N = 5, helpAt = 0, helpBoard = null, helpNow = null, helpTimer = 0;

  function showHelp(i) {
    var h = HELP[i];
    helpAt = i;
    helpBoard = createBoard($('help-board'), N, h.grid);
    resetHelp();
    $('help-back').disabled = i === 0;
    $('help-step').textContent = (i + 1) + ' of ' + HELP.length;
    $('help-topic').textContent = h.title;
    $('help-text').textContent = h.text;
    $('help-next').textContent = i < HELP.length - 1 ? 'Next' : $('home').hidden ? 'Back to the game' : inProgress() ? 'Done' : 'Play an easy game';
  }
  function resetHelp() {
    var h = HELP[helpAt];
    clearTimeout(helpTimer);
    helpNow = { at: h.start, left: I.gemsOf(h.grid), dead: false };
    helpBoard.show(helpNow.at, helpNow.left, false);
    helpBoard.label(describe(N, h.grid, helpNow.at, helpNow.left));
  }
  function helpMove(dir) {
    var h = HELP[helpAt], from = helpNow.at, s = I.slide(N, h.grid, from, dir);
    helpBoard.aim();
    if (helpNow.dead || !s.path.length) return;
    helpNow = {
      at: s.path[s.path.length - 1], dead: s.dead,
      left: helpNow.left.filter(function (c) { return !has(s.path, c); })
    };
    helpBoard.slide(from, s, helpNow.left);
    helpBoard.label(describe(N, h.grid, helpNow.at, helpNow.left));
    if (s.dead) {
      $('help-text').textContent = h.boom;
      helpTimer = setTimeout(resetHelp, 1200);
    } else if (!helpNow.left.length) $('help-text').textContent = h.done;
  }

  // -------------------------------------------------------------- Dialogs

  function inProgress() { return !!game && !now.won && (game.moves.length > 0 || game.before.length > 0); }

  function goHome() {
    var best = records(), going = inProgress();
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
      info.textContent = lv.n + ' × ' + lv.n + ', ' + lv.gems + ' gems' +
        (best[k] ? '. Won ' + best[k].won + (best[k].target ? ', ' + best[k].target + ' on target' : '') : '');
      b.append(name, info);
      b.addEventListener('click', function () { newGame(k); });
      return b;
    }));
    view('home');
  }

  function openHelp() {
    var d = $('dlg-help');
    showHelp(0);
    d.showModal();
    // Otherwise the browser outlines the first button, which looks like a hint.
    d.tabIndex = -1;
    d.focus();
  }

  function resume() { show(now.dead ? 'The ball hit a mine. Tap Undo to go back one move.' : 'Your game is where you left it.'); }

  $('go-home').addEventListener('click', goHome);
  $('continue').addEventListener('click', resume);
  $('again').addEventListener('click', function () { newGame(game.level); });
  $('undo').addEventListener('click', undo);
  $('restart').addEventListener('click', restart);
  $('hint').addEventListener('click', hint);
  $('help').addEventListener('click', openHelp);
  $('home-help').addEventListener('click', openHelp);
  $('help-close').addEventListener('click', function () { $('dlg-help').close(); });
  $('dlg-help').addEventListener('close', function () { clearTimeout(helpTimer); });
  $('help-back').addEventListener('click', function () { if (helpAt > 0) showHelp(helpAt - 1); });
  $('help-next').addEventListener('click', function () {
    if (helpAt < HELP.length - 1) { showHelp(helpAt + 1); return; }
    $('dlg-help').close();
    if (!$('home').hidden && !inProgress()) newGame('easy');
  });

  // ---------------------------------------------------------------- Input

  document.addEventListener('keydown', function (e) {
    var helping = $('dlg-help').open;
    if (!helping && $('home').hidden === false) return;
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if (!helping && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
      return;
    }
    if (!helping && e.key === 'Backspace') { e.preventDefault(); undo(); return; }
    var dir = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (dir === undefined) return;
    e.preventDefault(); // arrows would scroll the page
    if (!e.repeat) (helping ? helpMove : move)(dir);
  });

  /** The nearest of the eight directions, or -1 if the distance is too short to tell. */
  function toward(dx, dy, least) {
    if (Math.sqrt(dx * dx + dy * dy) < least) return -1;
    return (Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) + 8) % 8;
  }

  // A swipe can start anywhere in the area and moves the ball the same way. A
  // tap or click on the board moves the ball towards that point. Both show the
  // slide first, and it only happens on letting go.
  var press = null;
  function listen(area, boardEl, state, act) {
    function preview(dir) {
      var s = state();
      if (!s) return;
      if (dir >= 0) s.board.aim(s.at, I.slide(s.board.n, s.grid, s.at, dir));
      else s.board.aim(s.at, s.hinted, 'hint');
    }
    function fromBall(e) {
      var s = state(), r = boardEl.getBoundingClientRect(), u = r.width / (s ? s.board.n : 1);
      if (!s || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return -1;
      return toward(e.clientX - r.left - (s.at % s.board.n + 0.5) * u, e.clientY - r.top - (Math.floor(s.at / s.board.n) + 0.5) * u, u / 2);
    }
    function aimed(e) {
      var dx = e.clientX - press.x, dy = e.clientY - press.y;
      if (toward(dx, dy, 24) >= 0) press.swiped = true;
      return press.swiped ? toward(dx, dy, 24) : fromBall(e);
    }
    area.addEventListener('pointerdown', function (e) {
      if (!e.isPrimary) { if (press) press.preview(-1); press = null; return; } // a second finger: not a move
      if (e.button !== 0 || e.target.closest('button')) return;
      press = { id: e.pointerId, x: e.clientX, y: e.clientY, swiped: false, aimed: aimed, preview: preview, act: act };
    });
    boardEl.addEventListener('pointermove', function (e) { if (!press && e.pointerType === 'mouse') preview(fromBall(e)); });
    boardEl.addEventListener('pointerleave', function (e) { if (!press && e.pointerType === 'mouse') preview(-1); });
  }
  window.addEventListener('pointermove', function (e) {
    if (press && e.pointerId === press.id && (press.swiped || press.aimed(e) >= 0)) press.preview(press.aimed(e));
  });
  window.addEventListener('pointerup', function (e) {
    if (!press || e.pointerId !== press.id) return;
    var p = press, dir = p.aimed(e);
    press = null;
    p.preview(-1);
    if (dir >= 0) p.act(dir);
  });
  window.addEventListener('pointercancel', function () {
    if (press) press.preview(-1);
    press = null;
  });
  listen($('play'), $('board'), function () {
    return now.dead || now.won ? null : { board: board, grid: game.grid, at: now.at, hinted: hinted };
  }, move);
  listen($('help-board'), $('help-board'), function () {
    return helpNow.dead ? null : { board: helpBoard, grid: HELP[helpAt].grid, at: helpNow.at };
  }, helpMove);

  // ---------------------------------------------------------------- Start

  function loadGame() {
    var saved = load(SAVE);
    game = validGame(saved) ? saved : null;
    now = game && replay(game, game.moves);
  }

  // The game open in another tab moved on: show the same one here.
  window.addEventListener('storage', function (e) {
    if (e.key !== SAVE) return;
    loadGame();
    if (game && $('home').hidden) resume(); else goHome();
  });

  loadGame();
  goHome();

  // Offline use needs a web address; a copy opened as a file is offline already.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* plays online only */ });
    });
  }
})();
