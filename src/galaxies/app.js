(function () {
  'use strict';
  var GX = window.Galaxies;
  var LEVELS = GX.LEVELS;
  var SAVE = 'galaxies.game';
  var BEST = 'galaxies.best';
  var UNDOS = 100;
  var FILLS = ['#2c6ca3', '#a34a5e', '#3b7f52', '#7d5bb0', '#a0661f', '#22807c', '#96489a', '#66718a'];

  function $(id) { return document.getElementById(id); }

  // Storage can be missing or full (private browsing, strict settings). The
  // game still has to work, it just won't be remembered.
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* not saved */ }
  }
  function has(list, v) { return list.indexOf(v) >= 0; }

  // ---------------------------------------------------------------- Board

  /** A colour for each dot, so that dots near each other differ. */
  function colours(n, dots) {
    var out = [];
    dots.forEach(function (d) {
      var worst = FILLS.map(function () { return 0; });
      out.forEach(function (f, i) {
        var x = GX.dotX(n, d) - GX.dotX(n, dots[i]), y = GX.dotY(n, d) - GX.dotY(n, dots[i]);
        worst[f] += 1 / (x * x + y * y);
      });
      out.push(worst.indexOf(Math.min.apply(null, worst)));
    });
    return out;
  }

  function shape(name, cls, attrs) {
    var e = document.createElementNS('http://www.w3.org/2000/svg', name);
    e.setAttribute('class', cls);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    return e;
  }

  /**
   * A grid that can be played on, in the game and in How to play.
   *   cells: the galaxy of every square, changed in place
   *   on.change(before, told): the player changed something; before is the old
   *     cells, and told is whether on.say has just explained a refused square
   *   on.say(what): what happened, a key of SAYS
   * Returns { draw(extra), pick(galaxy), cells }.
   */
  function createBoard(el, n, dots, cells, on) {
    var fixed = GX.start(n, dots), fills = colours(n, dots);
    var buttons = [], picked = -1, extra = {}, refused = -1, drag = null, handled = false, drawn = null;
    var walls = shape('path', 'walls', {}), ring = shape('circle', 'ring', { r: .27 }), halo = shape('rect', 'halo', { width: .86, height: .86 });
    var svg = shape('svg', 'lines', { viewBox: '0 0 ' + n + ' ' + n, 'aria-hidden': 'true' });

    el.textContent = '';
    el.style.setProperty('--n', n);
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', n + ' by ' + n + ' grid with ' + dots.length + (dots.length === 1 ? ' dot' : ' dots'));
    svg.appendChild(walls);
    dots.forEach(function (d) {
      svg.appendChild(shape('circle', 'dot', { cx: GX.dotX(n, d) / 2 + .5, cy: GX.dotY(n, d) / 2 + .5, r: .17 }));
    });
    svg.appendChild(ring);
    svg.appendChild(halo);

    /** extra: { glow: square, over: no more changes, won } */
    function draw(next) {
      if (next) extra = next;
      var loose = GX.loose(n, dots, cells), path = '';
      buttons.forEach(function (b, c) {
        var g = cells[c], x = c % n, y = Math.floor(c / n), says = 'empty', cls = 'cell';
        if (g >= 0) {
          b.style.setProperty('--fill', FILLS[fills[g]]);
          says = (fixed[c] === g ? 'dot ' : 'galaxy ') + (g + 1);
          if (fixed[c] === g && g === picked) says += ', picked';
          if (has(loose, c)) { cls += ' loose'; says += ', not joined to its dot'; }
          if (drawn && drawn[c] !== g) cls += ' joined';
        } else {
          b.style.removeProperty('--fill');
          var m = picked < 0 || extra.over ? -1 : GX.mirror(n, dots[picked], c);
          if (m >= 0 && cells[m] < 0) cls += ' can';
        }
        if (extra.glow === c) { cls += ' glow'; says += ', highlighted'; }
        if (refused === c) cls += ' no';
        if (b.className !== cls) b.className = cls;
        b.setAttribute('aria-label', 'Row ' + (y + 1) + ', column ' + (x + 1) + ', ' + says);
        if (x < n - 1 && cells[c + 1] !== g) path += 'M' + (x + 1) + ' ' + y + 'v1';
        if (y < n - 1 && cells[c + n] !== g) path += 'M' + x + ' ' + (y + 1) + 'h1';
      });
      walls.setAttribute('d', path + 'M0 0H' + n + 'V' + n + 'H0Z');
      ring.style.display = picked < 0 || extra.over ? 'none' : '';
      if (picked >= 0) {
        ring.setAttribute('cx', GX.dotX(n, dots[picked]) / 2 + .5);
        ring.setAttribute('cy', GX.dotY(n, dots[picked]) / 2 + .5);
      }
      halo.style.display = extra.glow >= 0 ? '' : 'none';
      if (extra.glow >= 0) {
        halo.setAttribute('x', extra.glow % n + .07);
        halo.setAttribute('y', Math.floor(extra.glow / n) + .07);
      }
      el.classList.toggle('won', !!extra.won);
      drawn = cells.slice();
    }

    function join(c) {
      var why = GX.blocked(n, dots, picked, c);
      refused = -1;
      // Passing over another dot is no mistake worth explaining.
      if (why && fixed[c] < 0) { refused = c; on.say(why); }
      if (!why) GX.add(n, dots, cells, picked, c);
      draw();
    }

    function tap(c) {
      if (extra.over) return;
      var before = cells.slice();
      refused = -1;
      if (fixed[c] >= 0) {
        picked = fixed[c];
        draw();
        on.say('picked');
      } else if (cells[c] >= 0) {
        GX.remove(n, dots, cells, c);
        draw();
        on.change(before);
      } else if (picked < 0) on.say('none');
      else {
        join(c);
        if (cells[c] >= 0) on.change(before);
      }
    }

    /** The square at a point, or -1 off the board or near a line, so that slanting drags stay clean. */
    function at(px, py, margin) {
      var r = el.getBoundingClientRect();
      var x = (px - r.left) / r.width * n, y = (py - r.top) / r.height * n;
      if (x < 0 || y < 0 || x >= n || y >= n) return -1;
      if (Math.min(x % 1, y % 1, 1 - x % 1, 1 - y % 1) < margin) return -1;
      return Math.floor(y) * n + Math.floor(x);
    }

    function follow(px, py) {
      // Fast fingers skip squares, so look along the way too.
      var step = el.clientWidth / n / 5;
      var parts = Math.max(1, Math.ceil(Math.hypot(px - drag.x, py - drag.y) / step));
      for (var i = 1; i <= parts; i++) {
        var c = at(drag.x + (px - drag.x) * i / parts, drag.y + (py - drag.y) * i / parts, .12);
        if (c < 0 || c === drag.last) continue;
        if (!drag.moved) {
          drag.moved = true;
          var own = cells[drag.from];
          if (own >= 0) picked = own;
          if (picked < 0) on.say('none'); else if (own < 0) join(drag.from);
        }
        drag.last = c;
        if (picked >= 0) join(c);
      }
      drag.x = px;
      drag.y = py;
    }

    // Set as properties, because How to play uses one element for many boards.
    el.onpointerdown = function (e) {
      handled = false;
      if (drag || extra.over || e.button !== 0) return;
      var c = at(e.clientX, e.clientY, 0);
      if (c < 0) return;
      drag = { id: e.pointerId, from: c, last: c, x: e.clientX, y: e.clientY, moved: false, before: cells.slice() };
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* already let go */ }
    };
    el.onpointermove = function (e) {
      if (drag && e.pointerId === drag.id) follow(e.clientX, e.clientY);
    };
    function end(e, cancelled) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag;
      drag = null;
      handled = true;
      if (!d.moved) { if (!cancelled) tap(d.from); return; }
      if (d.before.some(function (g, c) { return g !== cells[c]; })) on.change(d.before, refused >= 0);
    }
    el.onpointerup = function (e) { end(e, false); };
    el.onpointercancel = function (e) { end(e, true); };
    el.oncontextmenu = function (e) { e.preventDefault(); };

    function add(c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = c ? -1 : 0;
      b.dataset.cell = c;
      b.addEventListener('click', function (e) {
        // Mouse and touch were dealt with above; keyboards and screen readers come here.
        if (handled && e.detail !== 0) { handled = false; return; }
        tap(c);
      });
      b.addEventListener('focus', function () {
        buttons.forEach(function (o) { o.tabIndex = -1; });
        b.tabIndex = 0;
      });
      b.addEventListener('keydown', function (e) {
        var d = { ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0] }[e.key];
        if (!d) return;
        e.preventDefault();
        var x = c % n + d[0], y = Math.floor(c / n) + d[1];
        if (x >= 0 && x < n && y >= 0 && y < n) buttons[y * n + x].focus();
      });
      buttons.push(b);
      el.appendChild(b);
    }
    for (var c = 0; c < n * n; c++) add(c);
    el.appendChild(svg);
    draw({});
    return { draw: draw, cells: cells, pick: function (g) { picked = g; refused = -1; } };
  }

  var SAYS = {
    none: 'Start at a dot: drag from it, or tap it to pick it.',
    picked: 'Picked. Drag from it, or tap the squares it should have.',
    edge: 'That square cannot join. Its opposite, half a turn around the dot, is off the grid.',
    dot: 'That square cannot join. Its opposite, half a turn around the dot, belongs to another dot.'
  };

  // ----------------------------------------------------------------- Game

  // A saved game: dots, answer and cells as in engine.js; past holds earlier
  // cells for Undo.
  var game = null;
  var board = null;
  var clue = null;

  function isCount(v) { return Number.isInteger(v) && v >= 0; }

  /** A saved game may be damaged or from another version: use it only if sound. */
  function validGame(g) {
    if (!g || typeof g !== 'object' || g.v !== 1) return false;
    var lv = Object.prototype.hasOwnProperty.call(LEVELS, g.level) && LEVELS[g.level];
    return !!lv && GX.soundDots(lv.n, g.dots) && Array.isArray(g.answer) && GX.isSolved(lv.n, g.dots, g.answer) &&
      GX.soundCells(lv.n, g.dots, g.cells) && Array.isArray(g.past) && g.past.length <= UNDOS &&
      g.past.every(function (p) { return GX.soundCells(lv.n, g.dots, p); }) &&
      isCount(g.moves) && isCount(g.hints) && has(['playing', 'won', 'shown'], g.state);
  }

  function show(g) {
    game = g;
    clue = null;
    board = createBoard($('board'), LEVELS[g.level].n, g.dots, g.cells, { change: onChange, say: function (what) {
      if (clue) { clue = null; render(); }
      $('status').textContent = SAYS[what];
    } });
  }

  function newGame(level) {
    var p = GX.generate(level);
    show({
      v: 1, level: level, dots: p.dots, answer: p.answer, cells: GX.start(LEVELS[level].n, p.dots), past: [],
      moves: 0, hints: 0, state: 'playing'
    });
    view('game');
    render('Drag from a dot to grow its galaxy. The opposite square joins by itself.');
  }

  /** Switches between the start page and the game. */
  function view(name) {
    $('home').hidden = name !== 'home';
    $('app').hidden = name !== 'game';
    window.scrollTo(0, 0);
  }

  function left() { return game.cells.filter(function (g) { return g < 0; }).length; }

  function render(message) {
    var over = game.state !== 'playing';
    board.draw({ glow: clue ? clue.cell : -1, over: over, won: game.state === 'won' });
    var counts = [['Galaxies', game.dots.length], ['Squares left', left()]];
    if (game.hints) counts.push(['Hints', game.hints]);
    $('counts').replaceChildren.apply($('counts'), counts.map(function (c) {
      var s = document.createElement('span'), b = document.createElement('b');
      b.textContent = c[1];
      s.append(c[0] + ': ', b);
      return s;
    }));
    if (message !== undefined) $('status').textContent = message;
    $('undo').disabled = !game.past.length;
    $('clear').disabled = left() === GX.start(LEVELS[game.level].n, game.dots).filter(function (g) { return g < 0; }).length;
    $('tools').hidden = over;
    $('again').hidden = !over;
    store(SAVE, game);
  }

  function remember(before) {
    game.past.push(before);
    if (game.past.length > UNDOS) game.past.shift();
    game.moves++;
    clue = null;
  }

  function onChange(before, told) {
    remember(before);
    var n = LEVELS[game.level].n;
    if (GX.isSolved(n, game.dots, game.cells)) { win(); return; }
    render(told ? undefined : left() ? '' : 'Every square is taken, but the striped ones are not joined to their dot.');
  }

  function setCells(cells) {
    cells.forEach(function (g, c) { game.cells[c] = g; });
  }

  function win() {
    game.state = 'won';
    game.past = [];
    var best = records(), b = best[game.level] || { won: 0, alone: 0 };
    b.won++;
    if (!game.hints) b.alone++;
    best[game.level] = b;
    store(BEST, best);
    render(game.hints ? 'Solved! Every dot has its galaxy.' : 'Solved without a hint! Every dot has its galaxy.');
  }

  function records() {
    var best = load(BEST), out = {};
    Object.keys(LEVELS).forEach(function (k) {
      var b = best && best[k];
      if (b && isCount(b.won) && isCount(b.alone)) out[k] = { won: b.won, alone: b.alone };
    });
    return out;
  }

  function findHint() {
    var n = LEVELS[game.level].n;
    for (var c = 0; c < n * n; c++) {
      if (game.cells[c] >= 0 && game.cells[c] !== game.answer[c]) {
        return { cell: c, galaxy: -1, text: 'The glowing square is in the wrong galaxy. Tap it to take it out.' };
      }
    }
    var h = GX.hint(n, game.dots, game.cells);
    return h && { cell: h.cell, galaxy: h.galaxy, text: [
      'Only the ringed dot can have the glowing square. No other dot has room for it and its opposite.',
      'The glowing square goes with the ringed dot, or a galaxy could not stay in one piece.',
      'Try any other dot for the glowing square, and soon something no longer fits. So it goes with the ringed dot.'
    ][h.tier - 1] };
  }

  function onHint() {
    if (game.state !== 'playing') return;
    if (!clue) {
      clue = findHint();
      if (!clue) return;
      game.hints++;
      game.moves++;
    }
    board.pick(clue.galaxy);
    render(clue.text);
  }

  function onUndo() {
    if (game.state !== 'playing' || !game.past.length) return;
    setCells(game.past.pop());
    clue = null;
    render('');
  }

  function onClear() {
    if (game.state !== 'playing') return;
    var before = game.cells.slice();
    setCells(GX.start(LEVELS[game.level].n, game.dots));
    remember(before);
    board.pick(-1);
    render('Cleared. Undo brings it back.');
  }

  function giveUp() {
    setCells(game.answer);
    game.state = 'shown';
    game.past = [];
    clue = null;
    render('Here is the answer. Give any galaxy half a turn around its dot and it looks the same.');
  }

  // -------------------------------------------------------------- Tutorial

  // Each step is a 4 by 4 grid. `also` lists squares already taken, as
  // [galaxy, square]; `done` is said once `test` is true of the cells.
  var HELP = [
    { title: 'Grow a galaxy', dots: [16], also: [], glow: 6,
      text: 'Every dot is the middle of a galaxy. Drag from the dot to the glowing square.',
      test: function (g) { return g[6] === 0; },
      done: 'The opposite square joined by itself. That is the rule: a galaxy looks the same when you turn it upside down around its dot.' },
    { title: 'Dots can sit on a line', dots: [17], also: [], glow: 1,
      text: 'This dot is between two squares, so it has both. You can also tap: first the dot, then the glowing square.',
      test: function (g) { return g[1] === 0; },
      done: 'Its opposite joined again, half a turn around the dot. Lighter squares show where the picked dot has room.' },
    { title: 'Take a square back', dots: [16, 41], also: [[0, 6], [0, 1]], glow: 6,
      text: 'Tap a coloured square to take it and its opposite back. Try the glowing one.',
      test: function (g) { return g[6] < 0; },
      done: 'Gone. "Undo" also takes back your last move, whatever it was.' },
    { title: 'Fill the whole grid', dots: [5, 9, 31, 45], also: [], glow: -1,
      text: 'Your turn. Every square belongs to one dot, and every galaxy is in one piece. Stripes mean that a square is not joined to its dot yet.',
      test: function (g) { return GX.isSolved(4, [5, 9, 31, 45], g); },
      done: 'Solved! There is always exactly one answer, and you never need to guess. If you are stuck, tap "Hint".' }
  ];
  var helpAt = 0;

  function showHelp(i) {
    helpAt = i;
    var h = HELP[i], n = 4, done = false, cells = GX.start(n, h.dots);
    h.also.forEach(function (a) { GX.add(n, h.dots, cells, a[0], a[1]); });
    $('help-back').disabled = i === 0;
    $('help-step').textContent = (i + 1) + ' of ' + HELP.length;
    $('help-topic').textContent = h.title;
    $('help-text').textContent = h.text;
    $('help-next').textContent = i < HELP.length - 1 ? 'Next' : $('home').hidden ? 'Back to the game' : inProgress() ? 'Done' : 'Play an easy game';
    var b = createBoard($('help-board'), n, h.dots, cells, {
      change: function () {
        done = done || h.test(cells);
        $('help-text').textContent = done ? h.done : h.text;
        b.draw({ glow: done ? -1 : h.glow, over: done && i === HELP.length - 1, won: done && i === HELP.length - 1 });
      },
      say: function (what) { if (!done) $('help-text').textContent = SAYS[what]; }
    });
    b.draw({ glow: h.glow });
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
      info.textContent = lv.n + ' × ' + lv.n +
        (best[k] ? '. Solved ' + best[k].won + (best[k].alone ? ', ' + best[k].alone + ' without hints' : '') : '');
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
  $('undo').addEventListener('click', onUndo);
  $('hint').addEventListener('click', onHint);
  $('clear').addEventListener('click', onClear);
  $('giveup').addEventListener('click', function () { openDialog($('dlg-giveup')); });
  $('giveup-yes').addEventListener('click', function () { $('dlg-giveup').close(); giveUp(); });
  document.querySelectorAll('[data-close]').forEach(function (b) {
    b.addEventListener('click', function () { b.closest('dialog').close(); });
  });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !$('app').hidden && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      onUndo();
    }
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
