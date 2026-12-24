(function () {
  'use strict';
  var G = window.Game2048;
  var SAVE = '2048.game';
  var BEST = '2048.best';
  var SLIDE = 100; // milliseconds, the same as .tile in the style
  var KEYS = {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
    a: 'left', d: 'right', w: 'up', s: 'down'
  };

  // state: 'playing', 'won' (asking whether to go on) or 'over'.
  // kept: went on after 2048, so it isn't announced again.
  // prev: the position before the last move, for Undo.
  var game, best, tiles = [], settle = null;

  function $(id) { return document.getElementById(id); }

  // Storage can be missing or full (private browsing, strict settings). The
  // game still has to work, it just won't be remembered.
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* not saved */ }
  }
  function isScore(n) { return Number.isSafeInteger(n) && n >= 0; }
  function validPosition(p) {
    return !!p && G.validBoard(p.board) && isScore(p.score) && typeof p.kept === 'boolean' &&
      ['playing', 'won', 'over'].indexOf(p.state) >= 0;
  }
  function position(g) { return { board: g.board, score: g.score, state: g.state, kept: g.kept }; }

  // ---------------------------------------------------------------- Tiles

  function place(el, at) {
    el.style.transform = 'translate(' + (at % G.N) * 100 + '%,' + Math.floor(at / G.N) * 100 + '%)';
  }
  function addEl(at, value, how) {
    var el = document.createElement('div'), face = document.createElement('span');
    el.className = 'tile v' + value + ' d' + String(value).length + (how ? ' ' + how : '');
    face.textContent = value;
    el.append(face);
    place(el, at);
    $('tiles').append(el);
    tiles[at] = el;
  }
  function drawAll(how) {
    finishSlide();
    $('tiles').textContent = '';
    tiles = [];
    game.board.forEach(function (v, at) { if (v) addEl(at, v, how); });
  }

  /** Ends a slide that is still running, so a quick next move starts from the right place. */
  function finishSlide() {
    if (!settle) return;
    clearTimeout(settle.timer);
    var done = settle.done;
    settle = null;
    done();
  }
  function slide(result, added) {
    var old = tiles, gone = [];
    tiles = [];
    result.steps.forEach(function (s) {
      var el = old[s.from];
      el.classList.remove('added', 'joined');
      place(el, s.to);
      if (result.joined.indexOf(s.to) >= 0) gone.push(el); else tiles[s.to] = el;
    });
    var done = function () {
      gone.forEach(function (el) { el.remove(); });
      result.joined.forEach(function (at) { addEl(at, result.board[at], 'joined'); });
      addEl(added, game.board[added], 'added');
    };
    settle = { done: done, timer: setTimeout(finishSlide, SLIDE) };
  }

  // ---------------------------------------------------------------- Game

  function render(say) {
    if (game.score > best) { best = game.score; store(BEST, best); }
    store(SAVE, { v: 1, board: game.board, score: game.score, state: game.state, kept: game.kept, prev: game.prev });
    $('score').textContent = game.score;
    $('best').textContent = best;
    $('undo').disabled = !game.prev;
    var rows = [];
    for (var r = 0; r < G.N; r++) {
      rows.push('Row ' + (r + 1) + ': ' + game.board.slice(r * G.N, (r + 1) * G.N)
        .map(function (v) { return v || 'empty'; }).join(', '));
    }
    $('board').setAttribute('aria-label', rows.join('. '));

    var won = game.state === 'won';
    $('end').hidden = game.state === 'playing';
    if (game.state !== 'playing') {
      $('end-title').textContent = won ? 'You made 2048!' : 'No more moves';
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
    finishSlide();
    var next = result.board.slice();
    var added = G.addTile(next, Math.random);
    var reached = !game.kept && result.joined.some(function (at) { return next[at] >= G.GOAL; });
    game = {
      board: next, score: game.score + result.gained, kept: game.kept, prev: position(game),
      state: reached ? 'won' : G.canMove(next) ? 'playing' : 'over'
    };
    slide(result, added);
    render('Score ' + game.score);
  }

  function newGame() {
    // Undo also brings back a game that was replaced by mistake.
    var prev = game && game.score > 0 ? position(game) : null;
    game = { board: G.start(Math.random), score: 0, state: 'playing', kept: false, prev: prev };
    drawAll('added');
    render('New game');
  }

  function undo() {
    if (!game.prev) return;
    var p = game.prev;
    game = { board: p.board, score: p.score, state: p.state, kept: p.kept, prev: null };
    drawAll();
    render('Undone. Score ' + game.score);
  }

  function keepGoing() {
    game.kept = true;
    game.state = G.canMove(game.board) ? 'playing' : 'over';
    render('Keep going');
  }

  /** Takes up the saved game; false if there is none that makes sense. */
  function resume() {
    var saved = load(SAVE), savedBest = load(BEST);
    best = isScore(savedBest) ? savedBest : 0;
    if (!validPosition(saved)) return false;
    game = position(saved);
    game.prev = validPosition(saved.prev) ? position(saved.prev) : null;
    if (game.state !== 'won') game.state = G.canMove(game.board) ? 'playing' : 'over';
    drawAll();
    render();
    return true;
  }

  // ---------------------------------------------------------------- Input

  $('new').addEventListener('click', newGame);
  $('end-new').addEventListener('click', newGame);
  $('undo').addEventListener('click', undo);
  $('end-back').addEventListener('click', function () { if (game.state === 'won') keepGoing(); else undo(); });
  document.querySelectorAll('[data-dir]').forEach(function (b) {
    b.addEventListener('click', function () { move(b.dataset.dir); });
  });

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if (!e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
      return;
    }
    var dir = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!dir) return;
    e.preventDefault(); // arrows would scroll the page
    if (!e.repeat) move(dir);
  });

  // One move per swipe, made as soon as its direction is clear.
  var swipe = null;
  $('play').addEventListener('pointerdown', function (e) {
    if (!e.isPrimary) { swipe = null; return; } // a second finger: not a swipe
    if (e.button !== 0 || e.target.closest('button')) return;
    swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  window.addEventListener('pointermove', function (e) {
    if (!swipe || e.pointerId !== swipe.id) return;
    var dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    swipe = null;
    move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  });
  ['pointerup', 'pointercancel'].forEach(function (type) {
    window.addEventListener(type, function () { swipe = null; });
  });

  // The game open in another tab moved on: show the same one here.
  window.addEventListener('storage', function (e) { if (e.key === SAVE) resume(); });

  // ---------------------------------------------------------------- Start

  for (var i = 0; i < G.N * G.N; i++) $('squares').append(document.createElement('i'));
  if (!resume()) newGame();

  // Offline use needs a web address; a copy opened as a file is offline already.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* plays online only */ });
    });
  }
})();
