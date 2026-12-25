(function () {
  'use strict';
  var T = window.TwoAtOnce;
  var LEVELS = T.LEVELS, DIRS = T.DIRS;
  var SAVE = 'twoatonce.game';
  var BEST = 'twoatonce.best';
  var NAMES = ['Sun', 'Moon'];
  var KEYS = {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
    a: 'left', d: 'right', w: 'up', s: 'down'
  };
  var MOUSE = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  function $(id) { return document.getElementById(id); }

  /** How to go in a direction on this device; without one, how to go anywhere. */
  function how(dir) {
    if (!dir) return MOUSE ? 'Press an arrow key' : 'Swipe';
    return MOUSE ? 'Press the ' + dir + ' arrow key' : 'Swipe ' + dir;
  }

  // Storage can be missing or full (private browsing, strict settings). The
  // game still has to work, it just won't be remembered.
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* not saved */ }
  }

  // --------------------------------------------------------------- Boards

  var NS = 'http://www.w3.org/2000/svg';
  function shape(parent, tag, attrs) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    parent.appendChild(e);
    return e;
  }

  var FACE = 'M9.500 11.200v.1M14.500 11.200v.1M9.500 14.200q2.500 2.200 5 0';
  function face(who) {
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    if (who === 0) {
      shape(s, 'path', { class: 'rays', d: 'M12 1.800v3M12 19.200v3M1.800 12h3M19.200 12h3M4.800 4.800l2 2M17.200 17.200l2 2M19.200 4.800l-2 2M6.800 17.200l-2 2' });
      shape(s, 'circle', { class: 'body', cx: 12, cy: 12, r: 6.8 });
      shape(s, 'path', { class: 'smile', d: FACE });
    } else {
      shape(s, 'path', { class: 'body', d: 'M20 17.500A9.800 9.800 0 1 1 14.500 2.500 8.800 8.800 0 0 0 20 17.500Z' });
      shape(s, 'path', { class: 'smile', d: 'M6 11v.1M10 11.600v.1M6.300 14.600q2 2 4.200.6' });
    }
    return s;
  }

  /** The maze itself, which never changes during a puzzle. */
  function drawMaze(n, side) {
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '-0.060 -0.060 ' + (n + 0.12) + ' ' + (n + 0.12));
    s.setAttribute('class', 'maze');
    shape(s, 'rect', { class: 'floor', x: 0, y: 0, width: n, height: n });
    for (var c = 0; c < n * n; c++) {
      if ((c % n + Math.floor(c / n)) % 2) shape(s, 'rect', { class: 'odd', x: c % n, y: Math.floor(c / n), width: 1, height: 1 });
    }
    side.holes.forEach(function (h) {
      var x = h % n + 0.5, y = Math.floor(h / n) + 0.5;
      shape(s, 'circle', { class: 'hole', cx: x, cy: y, r: 0.38 });
      shape(s, 'path', { class: 'rim', d: 'M' + (x - 0.38) + ' ' + y + 'a.38 .38 0 0 1 .76 0' });
    });
    var hx = side.home % n, hy = Math.floor(side.home / n);
    shape(s, 'rect', { class: 'home', x: hx + 0.08, y: hy + 0.08, width: 0.84, height: 0.84, rx: 0.14 });
    shape(s, 'path', { class: 'house', d: 'M' + (hx + 0.2) + ' ' + (hy + 0.5) + 'l.3-.28 .3 .28M' + (hx + 0.29) + ' ' + (hy + 0.45) + 'v.32h.42v-.32' });
    var d = 'M0 0H' + n + 'V' + n + 'H0Z';
    side.right.forEach(function (c) { d += 'M' + (c % n + 1) + ' ' + Math.floor(c / n) + 'v1'; });
    side.down.forEach(function (c) { d += 'M' + (c % n) + ' ' + (Math.floor(c / n) + 1) + 'h1'; });
    shape(s, 'path', { class: 'walls', d: d });
    return s;
  }

  /** Shows a puzzle's two mazes in el, and moves the two about in them. */
  function createPair(el, p) {
    var n = p.n, spots = [];
    var boards = p.sides.map(function (side, who) {
      var b = document.createElement('div'), layer = document.createElement('div'), spot = document.createElement('div');
      b.className = 'board ' + (who ? 'moon' : 'sun');
      b.setAttribute('role', 'img');
      layer.className = 'layer';
      spot.className = 'who';
      spot.appendChild(face(who));
      layer.appendChild(spot);
      b.append(drawMaze(n, side), layer);
      spots.push(spot);
      return b;
    });
    el.style.setProperty('--n', n);
    el.replaceChildren.apply(el, boards);

    function place(who, c) {
      spots[who].style.transform = 'translate(' + (c % n) * 100 + '%,' + Math.floor(c / n) * 100 + '%)';
    }
    function animate(who, name) {
      var s = spots[who];
      s.className = 'who';
      void s.offsetWidth; // lets the same animation start over
      s.className = 'who ' + name;
    }
    function spotName(c) { return 'row ' + (Math.floor(c / n) + 1) + ', column ' + (c % n + 1); }
    function label(at) {
      var around = DIRS.map(function (dir) { return at.indexOf(-1) >= 0 ? null : T.step(p, at, dir); });
      boards.forEach(function (b, who) {
        var side = p.sides[who], says = NAMES[who] + "'s maze, " + n + ' by ' + n + '. ';
        if (at[who] < 0) says += NAMES[who] + ' fell. ';
        else says += NAMES[who] + ' is at ' + spotName(at[who]) + (at[who] === side.home ? ', home' : '') + '. ';
        if (around[0]) {
          says += DIRS.map(function (dir, k) {
            var to = around[k][who];
            return dir + ' ' + (to < 0 ? 'hole' : to === at[who] ? 'wall' : 'free');
          }).join(', ') + '. ';
        }
        b.setAttribute('aria-label', says + 'Home is at ' + spotName(side.home) + '. Holes: ' +
          (side.holes.map(spotName).join('; ') || 'none') + '.');
      });
    }

    return {
      /** Puts both somewhere, without showing a move. */
      put: function (at) {
        at.forEach(function (c, who) { spots[who].className = 'who'; if (c >= 0) place(who, c); });
        label(at);
      },
      /** Shows a move. dir is where the player swiped. */
      move: function (from, to, dir) {
        to.forEach(function (c, who) {
          var k = DIRS.indexOf(dir);
          if (p.mirror && who && k % 2) k = 4 - k;
          var dx = [0, 1, 0, -1][k], dy = [-1, 0, 1, 0][k];
          if (c < 0) {
            place(who, from[who] + dx + dy * n);
            animate(who, 'fallen');
          } else if (c === from[who]) {
            spots[who].style.setProperty('--dx', dx * 14 + '%');
            spots[who].style.setProperty('--dy', dy * 14 + '%');
            animate(who, 'bump');
          } else {
            spots[who].className = 'who';
            place(who, c);
          }
        });
        label(to);
      },
      cheer: function () { animate(0, 'cheer'); animate(1, 'cheer'); }
    };
  }

  // ----------------------------------------------------------------- Game

  // What is saved: the puzzle, the swipes made so far, how many hints were
  // taken, and whether this puzzle is already in the records.
  // trail is every position on the way, worked out again from the swipes.
  var game = null, trail = [], fewest = 0, pair = null;
  var hinted = false; // the hint for this very position is on show

  function now() { return trail[trail.length - 1]; }
  function fallen(at) { return at.indexOf(-1) >= 0; }
  function state() { return fallen(now()) ? 'fell' : T.isHome(game.puzzle, now()) ? 'won' : 'playing'; }
  function starts(p) { return p.sides.map(function (s) { return s.start; }); }
  function isCount(v) { return Number.isSafeInteger(v) && v >= 0; }

  /** The positions along a path, or null if it isn't one a player could have made. */
  function follow(p, path) {
    var list = [starts(p)];
    for (var i = 0; i < path.length; i++) {
      var at = list[i];
      if (fallen(at) || T.isHome(p, at) || DIRS.indexOf(path[i]) < 0) return null;
      list.push(T.step(p, at, path[i]));
    }
    return list;
  }

  /** Takes up a saved game, if it is sound: it may be damaged or from another version. */
  function take(g) {
    game = null;
    if (!g || typeof g !== 'object' || g.v !== 1 || !Object.prototype.hasOwnProperty.call(LEVELS, g.level) ||
      !T.valid(g.puzzle, g.level) || !Array.isArray(g.path) || !isCount(g.hints) ||
      typeof g.counted !== 'boolean' || typeof g.perfect !== 'boolean') return;
    var list = follow(g.puzzle, g.path);
    if (!list) return;
    game = g;
    trail = list;
    fewest = T.solve(g.puzzle, starts(g.puzzle)).length;
  }

  function records() {
    var best = load(BEST), out = {};
    Object.keys(LEVELS).forEach(function (k) {
      var b = best && best[k];
      if (b && isCount(b.won) && isCount(b.perfect)) out[k] = { won: b.won, perfect: b.perfect };
    });
    return out;
  }

  function show(name) {
    $('home').hidden = name !== 'home';
    $('app').hidden = name !== 'game';
    window.scrollTo(0, 0);
  }

  function intro() {
    return how() + ' to move both. ' + (game.puzzle.mirror
      ? 'Moon is mirrored: when Sun goes left, Moon goes right.'
      : 'Get both onto their houses at the same time.');
  }

  function render(say) {
    var s = state(), swipes = game.path.length;
    $('swipes').textContent = swipes;
    $('fewest').textContent = fewest;
    $('status').textContent = say;
    $('playing').hidden = s === 'won';
    $('won').hidden = s !== 'won';
    $('retry').hidden = swipes === fewest;
    $('undo').disabled = $('restart').disabled = !swipes;
    $('undo').classList.toggle('primary', s === 'fell');
    $('hint').disabled = s === 'fell';
    store(SAVE, game);
  }

  function resume(say) {
    show('game');
    pair = createPair($('boards'), game.puzzle);
    pair.put(now());
    hinted = false;
    render(say);
  }

  function newGame(level) {
    take({ v: 1, level: level, puzzle: T.generate(level, Math.random), path: [], hints: 0, counted: false, perfect: false });
    resume(intro());
  }

  function move(dir) {
    if (state() !== 'playing') return;
    var from = now(), to = T.step(game.puzzle, from, dir);
    pair.move(from, to, dir);
    if (to[0] === from[0] && to[1] === from[1]) { render('Walls stop them both. That swipe is not counted.'); return; }
    game.path.push(dir);
    trail.push(to);
    hinted = false;
    if (state() === 'won') { win(); return; }
    render(sayAt(to, from));
  }

  function sayAt(at, from) {
    if (fallen(at)) {
      return (at[0] < 0 && at[1] < 0 ? 'Both fell!' : NAMES[at[0] < 0 ? 0 : 1] + ' fell!') + ' Undo takes the last step back.';
    }
    var home = at.map(function (c, who) { return c === game.puzzle.sides[who].home; });
    var still = at.map(function (c, who) { return c === from[who]; });
    if (home[0] || home[1]) return NAMES[home[0] ? 0 : 1] + ' is home, but both must be home at once.';
    if (still[0] || still[1]) return 'A wall stopped ' + NAMES[still[0] ? 0 : 1] + '.';
    return game.path.length < 3 || game.puzzle.mirror ? intro() : '';
  }

  function win() {
    var swipes = game.path.length, perfect = swipes === fewest && !game.hints;
    var best = records(), b = best[game.level] || { won: 0, perfect: 0 };
    if (!game.counted) { b.won++; game.counted = true; }
    if (perfect && !game.perfect) { b.perfect++; game.perfect = true; }
    best[game.level] = b;
    store(BEST, best);
    pair.cheer();
    render(wonText());
  }

  function wonText() {
    var swipes = game.path.length;
    return 'Both home in ' + swipes + ' swipes! ' + (swipes > fewest ? 'It can be done in ' + fewest + '.'
      : game.hints ? 'That is the fewest possible, with a hint.' : 'Perfect: nobody can do it in fewer.');
  }

  function undo() {
    if (!game.path.length || state() === 'won') return;
    var fell = state() === 'fell';
    game.path.pop();
    trail.pop();
    hinted = false;
    pair.put(now());
    render(fell ? 'Back on solid ground. Try another way.' : 'Step taken back.');
  }

  function restart() {
    game.path = [];
    trail = [starts(game.puzzle)];
    hinted = false;
    pair.put(now());
    render('Same puzzle, from the start.');
  }

  function hint() {
    if (state() !== 'playing') return;
    var way = T.solve(game.puzzle, now());
    if (!hinted) { hinted = true; game.hints++; }
    render(how(way[0]) + '. From here, home is ' + way.length + (way.length === 1 ? ' swipe' : ' swipes') + ' away.');
  }

  function inProgress() { return !!game && game.path.length > 0 && state() !== 'won'; }

  // ---------------------------------------------------------- Start page

  function goHome() {
    var going = inProgress(), best = records();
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
      info.textContent = lv.n + ' × ' + lv.n + (lv.mirror ? ', Moon is mirrored' : '') +
        (best[k] ? '. Won ' + best[k].won + (best[k].perfect ? ', ' + best[k].perfect + ' perfect' : '') : '');
      b.append(name, info);
      b.addEventListener('click', function () { newGame(k); });
      return b;
    }));
    show('home');
  }

  // ---------------------------------------------------------- How to play

  function maze(start, home, more) {
    return { start: start, home: home, holes: more.holes || [], right: more.right || [], down: more.down || [] };
  }
  // Each step is a pair of 3 by 3 mazes. `ends` says what has to happen.
  var HELP = [
    { title: 'One swipe, two moves', ends: 'move', sides: [maze(4, 2, {}), maze(4, 6, {})],
      text: how() + ' in any direction. Sun and Moon both take one step that way, each in their own maze.',
      done: 'Both moved. Each one has a house to get to.' },
    { title: 'Walls split them up', ends: 'bump', sides: [maze(3, 5, { right: [3] }), maze(3, 5, {})],
      text: 'Now there is a wall on the right of Sun. ' + how('right') + '.',
      done: 'The wall stopped Sun, but Moon still moved. Use walls and edges to line the two up.',
      retry: 'Go right when Sun has the wall on its right.' },
    { title: 'Mind the holes', ends: 'fall', sides: [maze(3, 5, {}), maze(3, 5, { holes: [4] })],
      text: 'The black circles are holes. Your swipe may be fine for Sun and still drop Moon. See for yourself: ' + how('right').toLowerCase() + '.',
      done: 'Moon fell. In the game, "Undo" takes the step back, as often as you like.',
      retry: 'Moon is still up. Walk Moon into the black circle to see what happens.' },
    { title: 'Both home at once', ends: 'home', sides: [maze(6, 2, { holes: [4] }), maze(3, 2, { holes: [1] })],
      text: 'You win when both stand on their houses after the same swipe. This one takes four swipes.',
      done: 'Both home! Every puzzle can be solved, and you can never get stuck for good.',
      retry: 'Keep going. Both have to be home at the same time.' },
    { title: 'Hard has a mirror', ends: 'sideways', mirror: true, sides: [maze(4, 3, {}), maze(4, 5, {})],
      text: 'On Hard, Moon swaps left and right. Up and down stay the same. ' + how('left') + '.',
      done: 'Sun went left and Moon went right. If you are ever stuck, "Hint" shows the next swipe.',
      retry: 'Up and down are the same for both. Now go left or right.' }
  ];
  var helpAt = 0, helpPuzzle = null, helpSpot = null, helpDone = false, helpPair = null;

  function helpReset() {
    helpSpot = starts(helpPuzzle);
    helpPair.put(helpSpot);
  }
  function showHelp(i) {
    var h = HELP[i];
    helpAt = i;
    helpDone = false;
    helpPuzzle = { n: 3, mirror: !!h.mirror, sides: h.sides };
    helpPair = createPair($('help-boards'), helpPuzzle);
    helpReset();
    $('help-back').disabled = i === 0;
    $('help-step').textContent = (i + 1) + ' of ' + HELP.length;
    $('help-topic').textContent = h.title;
    $('help-text').textContent = h.text;
    $('help-next').textContent = i < HELP.length - 1 ? 'Next' : $('home').hidden ? 'Back to the game' : inProgress() ? 'Done' : 'Play an easy game';
  }
  function helpMove(dir) {
    var h = HELP[helpAt];
    if (fallen(helpSpot)) helpReset();
    if (helpDone && (h.ends === 'home' || h.ends === 'fall')) return;
    var from = helpSpot, to = T.step(helpPuzzle, from, dir);
    var still = to.map(function (c, who) { return c === from[who]; });
    helpPair.move(from, to, dir);
    helpSpot = to;
    var met = {
      move: !still[0] || !still[1],
      bump: still[0] && !still[1],
      fall: fallen(to),
      home: T.isHome(helpPuzzle, to),
      sideways: dir === 'left' || dir === 'right'
    }[h.ends];
    if (met && h.ends === 'home') helpPair.cheer();
    helpDone = helpDone || met;
    $('help-text').textContent = helpDone ? h.done
      : fallen(to) ? 'Oops, a fall! The next swipe starts this one again. Try another way.' : h.retry || h.text;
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
  $('continue').addEventListener('click', function () { resume('Your game is where you left it.'); });
  $('home-help').addEventListener('click', openHelp);
  $('help').addEventListener('click', openHelp);
  $('help-close').addEventListener('click', function () { $('dlg-help').close(); });
  $('help-back').addEventListener('click', function () { if (helpAt > 0) showHelp(helpAt - 1); });
  $('help-next').addEventListener('click', function () {
    if (helpAt < HELP.length - 1) { showHelp(helpAt + 1); return; }
    $('dlg-help').close();
    if (!$('home').hidden && !inProgress()) newGame('easy');
  });
  $('undo').addEventListener('click', undo);
  $('restart').addEventListener('click', restart);
  $('retry').addEventListener('click', restart);
  $('hint').addEventListener('click', hint);
  $('next').addEventListener('click', function () { newGame(game.level); });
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
  onSwipe($('help-boards'), helpMove);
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
    take(load(SAVE));
    if (game && $('home').hidden) resume(state() === 'won' ? wonText() : 'Your game is where you left it.'); else goHome();
  });

  // ---------------------------------------------------------------- Start

  take(load(SAVE));
  goHome();

  // Offline use needs a web address; a copy opened as a file is offline already.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* plays online only */ });
    });
  }
})();
