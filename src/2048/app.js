(function () {
  'use strict';
  var G = window.Game2048;
  var LEVELS = G.LEVELS;
  var SAVE = '2048.game';
  var BEST = '2048.best';
  var SLIDE = 100; // milliseconds, the same as .tile in the style
  var KEYS = {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
    a: 'left', d: 'right', w: 'up', s: 'down'
  };
  var HOW = window.matchMedia('(hover: hover) and (pointer: fine)').matches ? 'Press an arrow key' : 'Swipe';

  function $(id) { return document.getElementById(id); }

  // Storage can be missing or full (private browsing, strict settings). The
  // game still has to work, it just won't be remembered.
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* not saved */ }
  }

  // ---------------------------------------------------------------- Board

  /** Shows a board of n by n in el, and slides its tiles. */
  function createBoard(el, n) {
    var squares = document.createElement('div'), box = document.createElement('div');
    var tiles = [], settle = null;
    squares.className = 'squares';
    box.className = 'tiles';
    squares.setAttribute('aria-hidden', 'true');
    box.setAttribute('aria-hidden', 'true'); // the board's own label says the same
    for (var i = 0; i < n * n; i++) squares.append(document.createElement('i'));
    el.style.setProperty('--n', n);
    el.replaceChildren(squares, box);

    function place(tile, at) {
      tile.style.transform = 'translate(' + (at % n) * 100 + '%,' + Math.floor(at / n) * 100 + '%)';
    }
    function add(at, value, how) {
      var tile = document.createElement('div'), face = document.createElement('span');
      tile.className = 'tile v' + value + ' d' + String(value).length + (how ? ' ' + how : '');
      face.textContent = value;
      tile.append(face);
      place(tile, at);
      box.append(tile);
      tiles[at] = tile;
    }
    function label(board) {
      var rows = [];
      for (var r = 0; r < n; r++) {
        rows.push('Row ' + (r + 1) + ': ' + board.slice(r * n, (r + 1) * n)
          .map(function (v) { return v || 'empty'; }).join(', '));
      }
      el.setAttribute('aria-label', rows.join('. '));
    }
    /** Ends a slide that is still running, so a quick next move starts from the right place. */
    function finish() {
      if (!settle) return;
      clearTimeout(settle.timer);
      var done = settle.done;
      settle = null;
      done();
    }

    return {
      n: n,
      draw: function (board, how) {
        finish();
        box.textContent = '';
        tiles = [];
        board.forEach(function (v, at) { if (v) add(at, v, how); });
        label(board);
      },
      /** Shows a move; board is the position after it, with a new tile at added (-1: none). */
      slide: function (result, board, added) {
        finish();
        var old = tiles, gone = [];
        tiles = [];
        result.steps.forEach(function (s) {
          var tile = old[s.from];
          tile.classList.remove('added', 'joined');
          place(tile, s.to);
          if (result.joined.indexOf(s.to) >= 0) gone.push(tile); else tiles[s.to] = tile;
        });
        settle = {
          done: function () {
            gone.forEach(function (tile) { tile.remove(); });
            result.joined.forEach(function (at) { add(at, board[at], 'joined'); });
            if (added >= 0) add(added, board[added], 'added');
          },
          timer: setTimeout(finish, SLIDE)
        };
        label(board);
      }
    };
  }

  // ---------------------------------------------------------------- Game

  // state: 'playing', 'won' (asking whether to go on) or 'over'.
  // kept: went on after reaching the goal, so it isn't announced again.
  // prev: the position before the last move, for Undo.
  var game = null, best = {}, view = null;

  function isScore(n) { return Number.isSafeInteger(n) && n >= 0; }
  function validPosition(p) {
    return !!p && Object.prototype.hasOwnProperty.call(LEVELS, p.level) && G.validBoard(p.board, LEVELS[p.level].n) &&
      isScore(p.score) && typeof p.kept === 'boolean' && ['playing', 'won', 'over'].indexOf(p.state) >= 0;
  }
  function position(g) { return { level: g.level, board: g.board, score: g.score, state: g.state, kept: g.kept }; }

  /** Takes up the saved game and best scores, as far as they make sense. */
  function loadAll() {
    var saved = load(SAVE), scores = load(BEST);
    // The first version had only the 4 by 4 board, and saved no level.
    if (isScore(scores)) scores = { medium: scores };
    best = {};
    Object.keys(LEVELS).forEach(function (k) { if (scores && isScore(scores[k])) best[k] = scores[k]; });
    game = null;
    if (!saved) return;
    [saved, saved.prev].forEach(function (p) { if (p && p.level === undefined) p.level = 'medium'; });
    if (!validPosition(saved)) return;
    game = position(saved);
    game.prev = validPosition(saved.prev) ? position(saved.prev) : null;
    if (game.state !== 'won') game.state = G.canMove(game.board) ? 'playing' : 'over';
  }

  function show(name) {
    $('home').hidden = name !== 'home';
    $('app').hidden = name !== 'game';
    window.scrollTo(0, 0);
  }

  function draw(how) {
    var n = LEVELS[game.level].n;
    if (!view || view.n !== n) view = createBoard($('board'), n);
    view.draw(game.board, how);
  }

  function render(say) {
    var goal = LEVELS[game.level].goal;
    if (game.score > (best[game.level] || 0)) { best[game.level] = game.score; store(BEST, best); }
    var save = position(game);
    save.v = 2;
    save.prev = game.prev;
    store(SAVE, save);
    $('score').textContent = game.score;
    $('best').textContent = best[game.level] || 0;
    $('undo').disabled = !game.prev;
    $('hint').textContent = HOW + ' to slide the tiles. ' + (game.kept ? 'Go for a higher score.' : 'Make ' + goal + ' to win.');

    var won = game.state === 'won';
    $('end').hidden = game.state === 'playing';
    if (game.state !== 'playing') {
      $('end-title').textContent = won ? 'You made ' + goal + '!' : 'No more moves';
      $('end-text').textContent = 'Your score is ' + game.score + '.' + (won ? ' You can go on for a higher one.' : '');
      $('end-back').textContent = won ? 'Keep going' : 'Undo last move';
      $('end-back').hidden = !won && !game.prev;
      $('end-back').classList.toggle('primary', won);
      $('end-new').classList.toggle('primary', !won);
      say = $('end-title').textContent + ' ' + $('end-text').textContent;
    }
    $('status').textContent = say || '';
  }

  function move(dir) {
    if (game.state !== 'playing') return;
    var result = G.move(game.board, dir);
    if (!result.moved) return;
    var goal = LEVELS[game.level].goal;
    var next = result.board.slice();
    var added = G.addTile(next, Math.random);
    var reached = !game.kept && result.joined.some(function (at) { return next[at] >= goal; });
    game = {
      level: game.level, board: next, score: game.score + result.gained, kept: game.kept, prev: position(game),
      state: reached ? 'won' : G.canMove(next) ? 'playing' : 'over'
    };
    view.slide(result, next, added);
    render('Score ' + game.score);
  }

  function inProgress() { return !!game && game.state !== 'over' && (game.score > 0 || !!game.prev); }

  function newGame(level) {
    // Undo also brings back a game that was replaced by mistake.
    var prev = inProgress() ? position(game) : null;
    game = { level: level, board: G.start(LEVELS[level].n, Math.random), score: 0, state: 'playing', kept: false, prev: prev };
    show('game');
    draw('added');
    render('New game');
  }

  function undo() {
    if (!game.prev) return;
    game = game.prev;
    game.prev = null;
    draw();
    render('Undone. Score ' + game.score);
  }

  function keepGoing() {
    game.kept = true;
    game.state = G.canMove(game.board) ? 'playing' : 'over';
    render('Keep going');
  }

  // ---------------------------------------------------------- Start page

  function goHome() {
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
      info.textContent = lv.n + ' × ' + lv.n + ', make ' + lv.goal + (best[k] ? '. Best: ' + best[k] : '');
      b.append(name, info);
      b.addEventListener('click', function () { newGame(k); });
      return b;
    }));
    show('home');
  }

  function resume() {
    show('game');
    draw();
    render('Your game is where you left it.');
  }

  // ---------------------------------------------------------- How to play

  var HELP = [
    { title: 'Slide', board: [0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0],
      text: HOW + ' to slide the tiles. Try any direction.',
      done: 'Every tile slides together, as far as it can go.' },
    { title: 'Join', board: [0, 0, 0, 0, 2, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0], join: true,
      text: 'These two tiles have the same number. Slide left or right to push them together.',
      done: '2 and 2 made 4. The number you make is added to your score.',
      retry: 'Not joined yet. Slide left or right.' },
    { title: 'New tiles', board: [0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, 8, 2, 0, 0], grow: true,
      text: 'After every move, a new 2 or 4 appears on an empty square. Slide a few times to see.',
      done: 'The board fills up as you play. The game ends when it is full and no tiles next to each other match.' },
    { title: 'The goal', board: [0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 1024, 1024, 4, 0], join: true,
      text: 'Keep joining until you make 2048. Slide left or right to join these two.',
      done: 'That wins, and you can keep going. On the 3 × 3 board the goal is 256. Tip: keep your biggest tile in a corner.',
      retry: 'Not joined yet. Slide left or right.' }
  ];
  var helpAt = 0, helpBoard = [], helpDone = false, helpView = createBoard($('help-board'), 4);

  function showHelp(i) {
    helpAt = i;
    helpDone = false;
    helpBoard = HELP[i].board;
    helpView.draw(helpBoard);
    $('help-back').disabled = i === 0;
    $('help-step').textContent = (i + 1) + ' of ' + HELP.length;
    $('help-topic').textContent = HELP[i].title;
    $('help-text').textContent = HELP[i].text;
    $('help-next').textContent = i < HELP.length - 1 ? 'Next' : $('home').hidden ? 'Back to the game' : inProgress() ? 'Done' : 'Play an easy game';
  }
  function helpMove(dir) {
    var h = HELP[helpAt], result = G.move(helpBoard, dir);
    if (!result.moved) return;
    helpBoard = result.board.slice();
    helpView.slide(result, helpBoard, h.grow ? G.addTile(helpBoard, Math.random) : -1);
    helpDone = helpDone || !h.join || result.joined.length > 0;
    $('help-text').textContent = helpDone ? h.done : h.retry;
  }
  function openHelp() {
    var d = $('dlg-help');
    showHelp(0);
    d.showModal();
    // Otherwise the browser outlines the first button, which looks like a hint.
    d.tabIndex = -1;
    d.focus();
  }

  // ---------------------------------------------------------------- Input

  $('go-home').addEventListener('click', goHome);
  $('continue').addEventListener('click', resume);
  $('home-help').addEventListener('click', openHelp);
  $('help').addEventListener('click', openHelp);
  $('help-close').addEventListener('click', function () { $('dlg-help').close(); });
  $('help-back').addEventListener('click', function () { if (helpAt > 0) showHelp(helpAt - 1); });
  $('help-next').addEventListener('click', function () {
    if (helpAt < HELP.length - 1) { showHelp(helpAt + 1); return; }
    $('dlg-help').close();
    if (!$('home').hidden && !inProgress()) newGame('easy');
  });
  $('new').addEventListener('click', function () { newGame(game.level); });
  $('end-new').addEventListener('click', function () { newGame(game.level); });
  $('undo').addEventListener('click', undo);
  $('end-back').addEventListener('click', function () { if (game.state === 'won') keepGoing(); else undo(); });
  document.querySelectorAll('[data-dir]').forEach(function (b) {
    b.addEventListener('click', function () { (b.closest('dialog') ? helpMove : move)(b.dataset.dir); });
  });

  document.addEventListener('keydown', function (e) {
    var act = $('dlg-help').open ? helpMove : $('home').hidden ? move : null;
    if (!act) return;
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if (act === move && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
      return;
    }
    var dir = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!dir) return;
    e.preventDefault(); // arrows would scroll the page
    if (!e.repeat) act(dir);
  });

  // One move per swipe, made as soon as its direction is clear.
  var swipe = null;
  function onSwipe(el, act) {
    el.addEventListener('pointerdown', function (e) {
      if (!e.isPrimary) { swipe = null; return; } // a second finger: not a swipe
      if (e.button !== 0 || e.target.closest('button')) return;
      swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, act: act };
    });
  }
  onSwipe($('play'), move);
  onSwipe($('help-board'), helpMove);
  window.addEventListener('pointermove', function (e) {
    if (!swipe || e.pointerId !== swipe.id) return;
    var dx = e.clientX - swipe.x, dy = e.clientY - swipe.y, act = swipe.act;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    swipe = null;
    act(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  });
  ['pointerup', 'pointercancel'].forEach(function (type) {
    window.addEventListener(type, function () { swipe = null; });
  });

  // The game open in another tab moved on: show the same one here.
  window.addEventListener('storage', function (e) {
    if (e.key !== SAVE) return;
    loadAll();
    if (game && $('home').hidden) resume(); else goHome();
  });

  // ---------------------------------------------------------------- Start

  loadAll();
  goHome();

  // Offline use needs a web address; a copy opened as a file is offline already.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* plays online only */ });
    });
  }
})();
