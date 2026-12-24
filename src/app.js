(function () {
  'use strict';
  var BB = window.BlackBox;
  var LEVELS = BB.LEVELS;
  var SAVE = 'blackbox.game';
  var BEST = 'blackbox.best';
  var SIDES = ['top', 'right', 'bottom', 'left'];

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
  function sideOf(n, laser) { return Math.floor(laser / n); }

  // ---------------------------------------------------------------- Board

  /** Builds the buttons once; update() then only changes what they show. */
  function createBoard(el, n, onLaser, onCell) {
    el.textContent = '';
    el.style.setProperty('--n', n);
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', n + ' by ' + n + ' box');
    var lasers = [], cells = [], grid = [];
    var shown = {}, tipFor = -1, touch = false, timer = 0;

    var tip = document.createElement('div');
    tip.className = 'tip';
    tip.hidden = true;
    tip.setAttribute('aria-hidden', 'true'); // the buttons' own labels say the same

    /** Says in words what the mark on a laser means, and lights up both ends. */
    function showTip(l) {
      hideTip();
      tipFor = l;
      drawTip();
    }
    function drawTip() {
      var r = shown[tipFor];
      if (!r) return;
      var b = lasers[tipFor];
      b.classList.add('hover');
      if (r.type === 'exit') lasers[r.other].classList.add('hover');
      tip.textContent = r.type === 'hit' ? 'Hit a ball' : r.type === 'reflect' ? 'Bounced back' :
        'In one ' + r.label + ', out the other';
      tip.hidden = false;
      // Beside the laser, on the inner side, and never past the board's edge.
      var side = sideOf(n, tipFor), gap = 6;
      var x = b.offsetLeft + (b.offsetWidth - tip.offsetWidth) / 2;
      var y = b.offsetTop + (b.offsetHeight - tip.offsetHeight) / 2;
      if (side === 0) y = b.offsetTop + b.offsetHeight + gap;
      if (side === 1) x = b.offsetLeft - tip.offsetWidth - gap;
      if (side === 2) y = b.offsetTop - tip.offsetHeight - gap;
      if (side === 3) x = b.offsetLeft + b.offsetWidth + gap;
      tip.style.left = Math.max(0, Math.min(el.clientWidth - tip.offsetWidth, x)) + 'px';
      tip.style.top = y + 'px';
    }
    function hideTip() {
      clearTimeout(timer);
      tipFor = -1;
      tip.hidden = true;
      lasers.forEach(function (b) { b.classList.remove('hover'); });
    }

    function add(x, y) {
      var b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.style.gridColumn = x + 2;
      b.style.gridRow = y + 2;
      var laser = BB.laserAt(n, x, y);
      if (laser >= 0) {
        b.className = 'laser';
        b.dataset.laser = laser;
        b.dataset.side = sideOf(n, laser);
        lasers[laser] = b;
        b.addEventListener('pointerdown', function (e) { touch = e.pointerType !== 'mouse'; });
        b.addEventListener('click', function () {
          onLaser(laser);
          // Phones have no hover, so a tap shows the label for a moment.
          if (touch) { showTip(laser); timer = setTimeout(hideTip, 2000); }
        });
        b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') showTip(laser); });
        b.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') hideTip(); });
        b.addEventListener('blur', hideTip);
      } else {
        var cell = y * n + x;
        b.className = 'cell';
        b.dataset.cell = cell;
        cells[cell] = b;
        b.addEventListener('click', function () { onCell(cell, false); });
        b.addEventListener('contextmenu', function (e) {
          e.preventDefault();
          onCell(cell, true);
        });
      }
      grid[(y + 1) * (n + 2) + x + 1] = b;
      b.addEventListener('focus', function () {
        grid.forEach(function (g) { g.tabIndex = -1; });
        b.tabIndex = 0;
        if (laser >= 0 && b.matches(':focus-visible')) showTip(laser);
      });
      b.addEventListener('keydown', function (e) {
        var d = { ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0] }[e.key];
        if (d) {
          e.preventDefault();
          var next = grid[(y + 1 + d[1]) * (n + 2) + x + 1 + d[0]];
          if (next && x + d[0] >= -1 && x + d[0] <= n) next.focus();
        } else if (e.key === ' ' && laser < 0) {
          e.preventDefault();
          if (!e.repeat) onCell(cell, true);
        }
      });
      b.addEventListener('keyup', function (e) {
        // Stops Space from also counting as a click.
        if (e.key === ' ' && laser < 0) e.preventDefault();
      });
      el.appendChild(b);
    }
    for (var y = -1; y <= n; y++) {
      for (var x = -1; x <= n; x++) {
        var corner = (x < 0 || x >= n) && (y < 0 || y >= n);
        if (!corner) add(x, y);
      }
    }
    cells[0].tabIndex = 0;

    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + (n + 2) + ' ' + (n + 2));
    svg.setAttribute('aria-hidden', 'true');
    var line = document.createElementNS(NS, 'polyline');
    svg.appendChild(line);
    el.appendChild(svg);
    el.appendChild(tip);

    function fill(b, cls, inner, text) {
      var s = document.createElement('span');
      if (inner) s.className = inner;
      if (text) s.textContent = text;
      b.className = cls;
      b.replaceChildren(s);
    }

    /**
     * view.results: laser -> { type, label }
     * view.cells: cell -> 'ball' | 'mark' | 'right' | 'wrong' | 'missed'
     */
    return function update(view) {
      shown = view.results;
      lasers.forEach(function (b, l) {
        var r = view.results[l];
        var cls = 'laser' + (r ? ' ' + r.type : '');
        if ((view.selected || []).indexOf(l) >= 0) cls += ' selected';
        if (view.flagged === l) cls += ' flagged';
        if (view.glowLaser === l) cls += ' glow';
        fill(b, cls, r ? '' : 'arrow', r ? r.label : '');
        var what = !r ? 'not fired' : r.type === 'hit' ? 'hit a ball' :
          r.type === 'reflect' ? 'bounced back' : 'pair ' + r.label;
        b.setAttribute('aria-label', 'Laser ' + SIDES[sideOf(n, l)] + ' ' + (l % n + 1) + ', ' + what);
      });
      cells.forEach(function (b, c) {
        var s = view.cells[c];
        if (!s) { b.className = 'cell'; b.replaceChildren(); }
        else if (s === 'mark') fill(b, 'cell mark', '', '✕');
        else fill(b, 'cell ' + s, 'ball', s === 'wrong' ? '✕' : '');
        if (view.glowCells) b.classList.add('glow');
        var name = { ball: 'your ball', mark: 'marked empty', right: 'ball, correct', wrong: 'no ball here', missed: 'hidden ball' }[s] || 'unmarked';
        b.setAttribute('aria-label', 'Row ' + (Math.floor(c / n) + 1) + ', column ' + (c % n + 1) + ', ' + name);
      });
      line.setAttribute('points', (view.path || []).map(function (p) {
        return (p.x + 1.5) + ',' + (p.y + 1.5);
      }).join(' '));
      drawTip();
    };
  }

  /** Turns the fired lasers into what each edge square shows. */
  function results(n, balls, fired) {
    var out = {}, pair = 0;
    fired.forEach(function (l) {
      var r = BB.fire(n, balls, l);
      if (r.type === 'exit') {
        pair++;
        out[l] = { type: 'exit', label: String(pair), other: r.exit };
        out[r.exit] = { type: 'exit', label: String(pair), other: l };
      } else {
        out[l] = { type: r.type, label: r.type === 'hit' ? 'H' : 'R' };
      }
    });
    return out;
  }

  /**
   * The path to draw. The ends stop at the border of the box, so that they do
   * not cover the labels. A beam that never enters is drawn as a short stub.
   */
  function drawable(n, laser, r) {
    function clamp(v) { return Math.max(-0.5, Math.min(n - 0.5, v)); }
    var pts = r.path.map(function (p) { return { x: clamp(p.x), y: clamp(p.y) }; });
    if (pts.length === 1) {
      var step = [[0, -1], [1, 0], [0, 1], [-1, 0]][BB.laserStart(n, laser).dir];
      pts.push({ x: pts[0].x + step[0] * 0.3, y: pts[0].y + step[1] * 0.3 });
    }
    return pts;
  }

  // ----------------------------------------------------------------- Game

  var game = null;
  var update = null;
  var mode = 'ball';
  var selected = [];
  var path = null;

  function isIndexList(a, limit) {
    return Array.isArray(a) && a.every(function (v, i) {
      return Number.isInteger(v) && v >= 0 && v < limit && a.indexOf(v) === i;
    });
  }

  /** A saved game may be damaged or from another version: use it only if sound. */
  function validGame(g) {
    if (!g || typeof g !== 'object') return false;
    var lv = Object.prototype.hasOwnProperty.call(LEVELS, g.level) && LEVELS[g.level];
    if (!lv || g.v !== 1) return false;
    var cells = lv.n * lv.n;
    return isIndexList(g.balls, cells) && g.balls.length === lv.balls &&
      isIndexList(g.guesses, cells) && g.guesses.length <= lv.balls &&
      isIndexList(g.marks, cells) && isIndexList(g.fired, 4 * lv.n) &&
      Number.isInteger(g.revealed) && g.revealed >= 0 && g.revealed <= g.fired.length &&
      Number.isInteger(g.mistakes) && g.mistakes >= 0 &&
      ['playing', 'won', 'lost'].indexOf(g.state) >= 0;
  }

  function show(g) {
    game = g;
    selected = [];
    path = null;
    setMode('ball');
    update = createBoard($('board'), LEVELS[g.level].n, onLaser, onCell);
  }

  function newGame(level) {
    var lv = LEVELS[level];
    show({
      v: 1, level: level, balls: BB.randomBalls(lv.n, lv.balls), guesses: [], marks: [],
      fired: [], revealed: 0, mistakes: 0, state: 'playing', flagged: -1
    });
    view('game');
    render('Tap an arrow to fire a laser into the box.');
  }

  /** Switches between the home page and the game. */
  function view(name) {
    $('home').hidden = name !== 'home';
    $('app').hidden = name !== 'game';
    window.scrollTo(0, 0);
  }

  function shots() { return game.fired.length - game.revealed; }

  function render(message) {
    var lv = LEVELS[game.level];
    var over = game.state !== 'playing';
    var cells = {};
    if (over) {
      // A winning layout can differ from the hidden one, and is still right.
      game.guesses.forEach(function (c) {
        cells[c] = game.state === 'won' || game.balls.indexOf(c) >= 0 ? 'right' : 'wrong';
      });
      game.balls.forEach(function (c) { if (!cells[c]) cells[c] = 'missed'; });
    } else {
      game.marks.forEach(function (c) { cells[c] = 'mark'; });
      game.guesses.forEach(function (c) { cells[c] = 'ball'; });
    }
    update({
      results: results(lv.n, game.balls, game.fired), cells: cells,
      selected: selected, flagged: game.flagged, path: path
    });

    var counts = [['Balls', game.guesses.length + ' of ' + lv.balls], ['Lasers', shots()]];
    if (game.mistakes) counts.push(['Wrong checks', game.mistakes]);
    $('counts').replaceChildren.apply($('counts'), counts.map(function (c) {
      var s = document.createElement('span'), b = document.createElement('b');
      b.textContent = c[1];
      s.append(c[0] + ': ', b);
      return s;
    }));
    if (message) $('status').textContent = message;
    $('tools').hidden = over;
    $('again').hidden = !over;
    $('check').disabled = game.guesses.length !== lv.balls;
    store(SAVE, game);
  }

  function describe(r, laser) {
    var n = LEVELS[game.level].n;
    if (r.type === 'hit') return 'H: this laser hit a ball and never came out.';
    if (r.type === 'reflect') return 'R: this laser came back out where it went in.';
    var a = sideOf(n, laser), b = sideOf(n, r.exit);
    if ((a + 2) % 4 === b && laser % n === r.exit % n) return 'This laser came out directly opposite.';
    return 'This laser went in on the ' + SIDES[a] + ' and came out on the ' + SIDES[b] + '.';
  }

  function onLaser(laser) {
    var n = LEVELS[game.level].n;
    var r = BB.fire(n, game.balls, laser);
    var known = results(n, game.balls, game.fired);
    selected = r.type === 'exit' ? [laser, r.exit] : [laser];
    if (game.state === 'playing') {
      if (!known[laser]) game.fired.push(laser);
    } else {
      path = drawable(n, laser, r);
    }
    render(describe(r, laser));
  }

  function toggle(list, value) {
    var i = list.indexOf(value);
    if (i >= 0) list.splice(i, 1); else list.push(value);
    return i < 0;
  }
  function remove(list, value) {
    var i = list.indexOf(value);
    if (i >= 0) list.splice(i, 1);
  }

  function onCell(cell, forceMark) {
    if (game.state !== 'playing') return;
    var max = LEVELS[game.level].balls;
    if (forceMark || mode === 'mark') {
      if (toggle(game.marks, cell)) remove(game.guesses, cell);
    } else {
      if (game.guesses.indexOf(cell) < 0 && game.guesses.length >= max) {
        render('You have placed all ' + max + ' balls. Tap one to remove it first.');
        return;
      }
      if (toggle(game.guesses, cell)) remove(game.marks, cell);
    }
    game.flagged = -1;
    render(game.guesses.length === max
      ? 'All ' + max + ' balls are placed. Check your answer when you are ready.'
      : plural(max - game.guesses.length, 'ball') + ' left to place.');
  }

  function onCheck() {
    var lv = LEVELS[game.level];
    if (game.state !== 'playing' || game.guesses.length !== lv.balls) return;
    var seen = Object.keys(results(lv.n, game.balls, game.fired)).map(Number);
    var c = BB.check(lv.n, game.balls, game.guesses, seen);
    selected = [];
    if (c.ok) {
      finish('won');
      return;
    }
    game.mistakes++;
    game.flagged = c.laser;
    if (!c.known) {
      game.fired.push(c.laser);
      game.revealed++;
    }
    render(c.known
      ? 'Not yet. The laser ringed in red does not fit where your balls are.'
      : 'Not yet. A new laser, ringed in red, was fired for you. Your balls do not explain it.');
  }

  function finish(state) {
    game.state = state;
    game.flagged = -1;
    selected = [];
    var tail = ' Tap any laser to see its path.';
    if (state === 'lost') { render('Here is the answer. Dashed rings are balls you missed.' + tail); return; }
    var text = 'Solved with ' + plural(shots(), 'laser') + '!';
    var exact = game.guesses.every(function (c) { return game.balls.indexOf(c) >= 0; });
    if (!exact) text += ' Your layout differs from the hidden one but gives the same results, so it counts.';
    if (!game.mistakes) {
      var best = load(BEST);
      if (!best || typeof best !== 'object') best = {};
      if (!(best[game.level] <= shots())) {
        best[game.level] = shots();
        store(BEST, best);
        text += ' That is your best on ' + LEVELS[game.level].name + '.';
      }
    }
    render(text + tail);
  }

  function setMode(m) {
    mode = m;
    $('mode-ball').setAttribute('aria-pressed', String(m === 'ball'));
    $('mode-mark').setAttribute('aria-pressed', String(m === 'mark'));
  }

  // -------------------------------------------------------------- Tutorial

  var HELP = [
    { title: 'Find the hidden balls', balls: [9], laser: 1,
      text: 'Balls are hidden in the box. You find them by firing lasers from the edge. Here the ball is shown. Tap the glowing arrow.',
      done: 'Nothing was in the way, so the laser came out opposite. Both ends show the same number.' },
    { title: 'A hit', balls: [12], laser: 2,
      text: 'This laser is aimed straight at a ball. Tap it.',
      done: 'H means hit. The laser struck the ball and never came out.' },
    { title: 'A turn', balls: [12], laser: 1,
      text: 'This laser will pass right beside a ball. Tap it.',
      done: 'A laser turns away just before it passes a ball. The matching numbers show where it went in and came out.' },
    { title: 'A bounce', balls: [11, 13], laser: 2,
      text: 'This laser is aimed between two balls. Tap it.',
      done: 'R means it came back out where it went in. You also get an R when a ball sits on the edge right next to where you fire.' },
    { title: 'Your turn', balls: [12], fired: [1, 2, 17], find: true,
      text: 'One ball is hidden here and three lasers were fired. Tap the square where the ball must be. Clue: one hit came from the top, the other from the left.',
      done: 'That is it! In a real game, place all the balls and then tap "Check answer".' }
  ];
  var helpAt = 0;

  function showHelp(i) {
    helpAt = i;
    var h = HELP[i], N = 5, done = false;
    var fired = h.fired || [];
    $('help-back').disabled = i === 0;
    $('help-step').textContent = (i + 1) + ' of ' + HELP.length;
    $('help-topic').textContent = h.title;
    $('help-text').textContent = h.text;
    $('help-next').textContent = i < HELP.length - 1 ? 'Next' : $('home').hidden ? 'Back to the game' : inProgress() ? 'Done' : 'Play an easy game';
    var draw = createBoard($('help-board'), N, function (l) {
      if (h.find || l !== h.laser || done) return;
      done = true;
      var r = BB.fire(N, h.balls, l);
      paint([l], drawable(N, l, r));
      $('help-text').textContent = h.done;
    }, function (c) {
      if (!h.find || done) return;
      if (c === h.balls[0]) {
        done = true;
        paint(fired, null, 'right');
        $('help-text').textContent = h.done;
      } else {
        $('help-text').textContent = 'Not there. Follow the two H lasers straight into the box: the ball is where they cross.';
      }
    });
    function paint(shown, beam, ballLook) {
      var cells = {};
      if (!h.find || ballLook) h.balls.forEach(function (b) { cells[b] = ballLook || 'ball'; });
      draw({ results: results(N, h.balls, shown), cells: cells, path: beam, glowLaser: done || h.find ? -1 : h.laser });
    }
    paint(fired, null);
  }

  // -------------------------------------------------------------- Dialogs

  function openDialog(d) {
    if (d.open) return;
    d.showModal();
    // Otherwise the browser outlines the first button, which looks like a hint.
    d.tabIndex = -1;
    d.focus();
  }

  function inProgress() {
    return !!game && game.state === 'playing' && (game.fired.length > 0 || game.guesses.length > 0 || game.marks.length > 0);
  }

  function goHome() {
    var best = load(BEST) || {};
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
      info.textContent = lv.n + ' × ' + lv.n + ', ' + lv.balls + ' balls' +
        (Number.isInteger(best[k]) ? '. Best: ' + plural(best[k], 'laser') : '');
      b.append(name, info);
      b.addEventListener('click', function () {
        newGame(k);
      });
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
  $('mode-ball').addEventListener('click', function () { setMode('ball'); });
  $('mode-mark').addEventListener('click', function () { setMode('mark'); });
  $('check').addEventListener('click', onCheck);
  $('giveup').addEventListener('click', function () { openDialog($('dlg-giveup')); });
  $('giveup-yes').addEventListener('click', function () { $('dlg-giveup').close(); finish('lost'); });
  document.querySelectorAll('[data-close]').forEach(function (b) {
    b.addEventListener('click', function () { b.closest('dialog').close(); });
  });

  // ---------------------------------------------------------------- Start

  var saved = load(SAVE);
  if (validGame(saved)) {
    if (!(Number.isInteger(saved.flagged) && saved.flagged < 4 * LEVELS[saved.level].n)) saved.flagged = -1;
    game = saved;
  }
  goHome();

  // Offline use needs a web address; a copy opened as a file is offline already.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* plays online only */ });
    });
  }
})();
