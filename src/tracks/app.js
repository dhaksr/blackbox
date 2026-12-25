(function () {
  'use strict';
  var T = window.Tracks;
  var LEVELS = T.LEVELS, YES = T.YES, NO = T.NO;
  var SAVE = 'tracks.game';
  var BEST = 'tracks.best';
  var SIDES = ['up', 'right', 'down', 'left'];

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
  function lineName(n, i) { return i < n ? 'row ' + (i + 1) : 'column ' + (i - n + 1); }
  function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function pieces(k) { return k + (k === 1 ? ' piece' : ' pieces'); }

  // ------------------------------------------------------------- Pictures

  function svg(name, attributes) {
    var el = document.createElementNS('http://www.w3.org/2000/svg', name);
    Object.keys(attributes).forEach(function (k) { el.setAttribute(k, attributes[k]); });
    return el;
  }

  /** The line through a 40 by 40 square, moved sideways by `off`, for two sides of it. */
  function through(a, b, off) {
    if ((a + b) % 2 === 0) {
      var at = 20 + off;
      return a % 2 ? 'M0 ' + at + 'H40' : 'M' + at + ' 0V40';
    }
    // A quarter circle around the corner between the two sides.
    var cx = has([a, b], 1) ? 40 : 0, cy = has([a, b], 2) ? 40 : 0, r = 20 + off;
    var sx = cx ? -1 : 1, sy = cy ? -1 : 1;
    return 'M' + (cx + sx * r) + ' ' + cy + 'A' + r + ' ' + r + ' 0 0 ' + (sx === sy ? 1 : 0) + ' ' + cx + ' ' + (cy + sy * r);
  }

  /** Track that comes in from one side and stops. */
  function stub(d, off) {
    var at = 20 + off, from = d === 1 || d === 2 ? 40 : 0, to = from ? 27 : 13;
    return d % 2 ? 'M' + from + ' ' + at + 'H' + to : 'M' + at + ' ' + from + 'V' + to;
  }

  function picture(sides, mark) {
    var el = svg('svg', { viewBox: '0 0 40 40', 'aria-hidden': 'true' });
    function track(line, dash, shift) {
      el.appendChild(svg('path', { 'class': 'sleepers', d: line(0), 'stroke-dasharray': dash, 'stroke-dashoffset': shift }));
      el.appendChild(svg('path', { 'class': 'rails', d: line(-6.5) + line(6.5) }));
    }
    if (sides.length === 2) {
      var turn = (sides[0] + sides[1]) % 2;
      track(function (off) { return through(sides[0], sides[1], off); }, turn ? '4 6.47' : '4 6', turn ? -3.23 : -3);
    } else if (sides.length) {
      sides.forEach(function (d) { track(function (off) { return stub(d, off); }, '4 6', -3); });
    } else if (mark === NO) {
      el.appendChild(svg('path', { 'class': 'cross', d: 'M14 14L26 26M26 14L14 26' }));
    } else if (mark === YES) {
      el.appendChild(svg('circle', { 'class': 'dot', cx: 20, cy: 20, r: 6 }));
    }
    return el;
  }

  // -------------------------------------------------------------- Editing
  // These work on any { n, path, fixed, links, marks }: a game or a lesson.

  function sidesOf(g, c) {
    return [0, 1, 2, 3].filter(function (d) { return has(g.links, T.edge(g.n, c, d)); });
  }
  function snapshot(g) { return { links: g.links.slice(), marks: g.marks.slice() }; }
  function same(a, b) { return String(a.links) === String(b.links) && String(a.marks) === String(b.marks); }
  function restore(g, s) { g.links = s.links.slice(); g.marks = s.marks.slice(); }

  /** Lays track between two squares side by side. Returns what is in the way, or ''. */
  function lay(g, a, b) {
    var e = T.edge(g.n, a, T.toward(g.n, a, b));
    if (has(g.links, e)) return '';
    if (sidesOf(g, a).length > 1 || sidesOf(g, b).length > 1) {
      return 'Track can\'t branch or cross. To change a square that is full, tap it to lift its track.';
    }
    g.links.push(e);
    g.marks[a] = g.marks[b] = 0;
    return '';
  }

  /** Changes one square: lifts its track, or goes round no mark, no track, track. */
  function tapSquare(g, c) {
    if (has(g.fixed, c)) return 'This piece was laid from the start, so it stays.';
    var fixed = T.fixedLinks(g), sides = sidesOf(g, c);
    if (sides.length) {
      var kept = g.links.filter(function (e) {
        return has(fixed, e) || !sides.some(function (d) { return T.edge(g.n, c, d) === e; });
      });
      if (kept.length === g.links.length) return 'Track from a fixed piece leads into this square. Drag from here to carry it on.';
      g.links = kept;
      return 'Track lifted.';
    }
    g.marks[c] = g.marks[c] === 0 ? NO : g.marks[c] === NO ? YES : 0;
    return g.marks[c] === NO ? 'Marked: no track here. Tap again if there is track but you don\'t know which way it goes.'
      : g.marks[c] === YES ? 'Marked: track goes here somehow. Tap again to clear it.' : 'Mark cleared.';
  }

  function lineState(g, line) {
    var have = 0, blank = [];
    T.lineCells(g.n, line).forEach(function (c) {
      if (sidesOf(g, c).length || g.marks[c] === YES) have++;
      else if (g.marks[c] !== NO) blank.push(c);
    });
    return { need: T.counts(g)[line], have: have, blank: blank };
  }

  /** Marks the rest of a row or column when its number settles it. */
  function fillLine(g, line) {
    var s = lineState(g, line), name = lineName(g.n, line);
    var value = s.have === s.need ? NO : s.have + s.blank.length === s.need ? YES : 0;
    if (value && s.blank.length) {
      s.blank.forEach(function (c) { g.marks[c] = value; });
      return value === NO ? 'The rest of ' + name + ' is marked as empty.' : 'The rest of ' + name + ' must all have track.';
    }
    return capital(name) + ' needs ' + pieces(s.need) + ' of track. It has ' + s.have + ' so far.';
  }

  // ---------------------------------------------------------------- Board

  /**
   * Builds the buttons once; the returned function then only changes them.
   * on.tap(square), on.line(line), on.lay(from, to, toggle) -> whether it could,
   * on.start() and on.back() go around a drag: back undoes its last step.
   */
  function createBoard(el, n, on) {
    el.textContent = '';
    el.style.setProperty('--n', n);
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', n + ' by ' + n + ' grid');
    var cells = [], numbers = [], trail = null, dragged = false, train = 0;

    function put(tag, name, row, column) {
      var b = document.createElement(tag);
      if (tag === 'button') b.type = 'button';
      b.className = name;
      b.style.gridArea = row + ' / ' + column;
      el.appendChild(b);
      return b;
    }

    /** The square at a point. Near a corner it is unsure: the finger may only be cutting across. */
    function squareAt(x, y) {
      var r = cells[0].getBoundingClientRect(), fx = (x - r.left) / r.width, fy = (y - r.top) / r.height;
      var cx = Math.floor(fx), cy = Math.floor(fy);
      if (cx < 0 || cy < 0 || cx >= n || cy >= n) return -1;
      if (Math.abs(fx - cx - .5) > .3 && Math.abs(fy - cy - .5) > .3) return -1;
      return cy * n + cx;
    }

    function moveTo(c) {
      while (trail && c >= 0) {
        var from = trail[trail.length - 1];
        if (from === c) return;
        // A quick finger skips squares, so walk to where it is.
        var dx = c % n - from % n, dy = Math.floor(c / n) - Math.floor(from / n);
        var to = Math.abs(dx) >= Math.abs(dy) ? from + Math.sign(dx) : from + n * Math.sign(dy);
        if (!dragged) { dragged = true; on.start(); }
        if (trail.length > 1 && trail[trail.length - 2] === to) {
          trail.pop();
          on.back();
        } else if (on.lay(from, to, false)) trail.push(to);
        else { stop(); return; }
      }
    }
    var pointer = -1;
    function move(e) {
      if (e.pointerId !== pointer) return;
      if (!el.isConnected || !cells[0].offsetWidth) { stop(); return; }
      // A mouse button let go outside the window is not reported.
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) { stop(); return; }
      moveTo(squareAt(e.clientX, e.clientY));
    }
    function up(e) { if (e.pointerId === pointer) stop(); }
    function stop() {
      trail = null;
      pointer = -1;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
    }

    function addCell(c) {
      var y = Math.floor(c / n), touch = false;
      var b = cells[c] = put('button', 'cell', y + 2, c % n + 2);
      b.tabIndex = c ? -1 : 0;
      b.dataset.cell = c;
      b.addEventListener('pointerdown', function (e) {
        touch = e.pointerType !== 'mouse';
        if (e.button || trail) return;
        dragged = false;
        trail = [c];
        pointer = e.pointerId;
        addEventListener('pointermove', move);
        addEventListener('pointerup', up);
        addEventListener('pointercancel', up);
      });
      b.addEventListener('click', function (e) {
        // A drag that ends where it began also counts as a click. A key press has no detail.
        if (dragged && e.detail) { dragged = false; return; }
        on.tap(c, false);
      });
      b.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        if (!touch) on.tap(c, true);
      });
      b.addEventListener('focus', function () {
        cells.forEach(function (o) { o.tabIndex = -1; });
        b.tabIndex = 0;
      });
      b.addEventListener('keydown', function (e) {
        var d = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].indexOf(e.key);
        if (d < 0) return;
        e.preventDefault();
        var to = T.next(n, c, d);
        if (to < 0) return;
        if (e.shiftKey) { on.start(); on.lay(c, to, true); }
        cells[to].focus();
      });
    }

    function addNumber(i) {
      var b = numbers[i] = i < n ? put('button', 'count', i + 2, n + 2) : put('button', 'count', 1, i - n + 2);
      b.dataset.line = i;
      b.addEventListener('click', function () { on.line(i); });
    }
    for (var i = n; i < 2 * n; i++) addNumber(i);
    for (i = 0; i < n * n; i++) {
      addCell(i);
      if (i % n === n - 1) addNumber(Math.floor(i / n));
    }
    var a = put('div', 'end', 2, 1), z = put('div', 'end', n + 2, 2);
    a.textContent = 'A';
    z.textContent = 'B';

    /** g: what to show. looks: square -> extra class names. */
    function update(g, looks) {
      cancelAnimationFrame(train);
      el.querySelectorAll('.train').forEach(function (t) { t.remove(); });
      a.style.gridRow = Math.floor(g.path[0] / n) + 2;
      z.style.gridColumn = g.path[g.path.length - 1] % n + 2;
      cells.forEach(function (b, c) {
        var sides = sidesOf(g, c), look = (looks && looks[c]) || '', fixed = has(g.fixed, c);
        b.className = 'cell' + (fixed ? ' fixed' : '') + (look ? ' ' + look : '');
        b.replaceChildren(picture(sides, g.marks[c]));
        b.setAttribute('aria-label', 'Row ' + (Math.floor(c / n) + 1) + ', column ' + (c % n + 1) + ', ' +
          (sides.length ? (fixed ? 'fixed track ' : 'track ') + sides.map(function (d) { return SIDES[d]; }).join(' and ')
            : g.marks[c] === NO ? 'marked no track' : g.marks[c] === YES ? 'marked track' : 'blank') +
          (/glow/.test(look) ? ', highlighted' : ''));
      });
      numbers.forEach(function (b, i) {
        var s = lineState(g, i);
        b.className = 'count' + (s.have === s.need ? ' met' : s.have > s.need ? ' over' : '');
        b.textContent = s.need;
        b.title = 'Squares with track in ' + lineName(n, i);
        b.setAttribute('aria-label', capital(lineName(n, i)) + ' needs ' + s.need + ', has ' + s.have);
      });
    }

    /** Runs a train along the finished railway. */
    update.celebrate = function (g) {
      var over = svg('svg', { 'class': 'train', viewBox: '0 0 ' + n * 40 + ' ' + n * 40, 'aria-hidden': 'true' });
      function middle(c, d) {
        return (c % n * 40 + [20, 40, 20, 0][d]) + ' ' + (Math.floor(c / n) * 40 + [0, 20, 40, 20][d]);
      }
      var line = 'M' + middle(g.path[0], 3), from = 3;
      g.path.forEach(function (c, i) {
        var to = i < g.path.length - 1 ? T.toward(n, c, g.path[i + 1]) : 2;
        // Turning right keeps the corner on the right, which is clockwise.
        line += (to + from) % 2 ? 'A20 20 0 0 ' + ((from + 3) % 4 === to ? 1 : 0) + ' ' + middle(c, to) : 'L' + middle(c, to);
        from = (to + 2) % 4;
      });
      var rail = svg('path', { d: line, fill: 'none' }), cars = [0, 1, 2].map(function (i) {
        var car = svg('rect', { 'class': i ? 'car' : 'car engine', x: -12, y: -9, width: 24, height: 18, rx: i ? 3 : 7 });
        over.appendChild(car);
        return car;
      });
      over.appendChild(rail);
      el.appendChild(over);
      var length = rail.getTotalLength(), start = 0;
      function place(at) {
        cars.forEach(function (car, i) {
          var s = at - i * 27, p = rail.getPointAtLength(Math.max(0, s - 1)), q = rail.getPointAtLength(Math.max(1, s + 1));
          car.style.visibility = s < 0 ? 'hidden' : '';
          car.setAttribute('transform', 'translate(' + (p.x + q.x) / 2 + ' ' + (p.y + q.y) / 2 + ') rotate(' +
            Math.atan2(q.y - p.y, q.x - p.x) * 180 / Math.PI + ')');
        });
      }
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { place(length - 14); return; }
      place(0);
      train = requestAnimationFrame(function run(now) {
        start = start || now;
        var at = Math.min(length - 14, (now - start) * .28);
        place(at);
        if (at < length - 14) train = requestAnimationFrame(run);
      });
    };
    return update;
  }

  /** The board's answers to taps and drags, for a game or a lesson. */
  function editor(get, before, after) {
    var steps = [], noted = false;
    return {
      tap: function (c, cross) {
        var g = get();
        if (!g) return;
        var was = snapshot(g), said;
        if (cross && !sidesOf(g, c).length) {
          g.marks[c] = g.marks[c] === NO ? 0 : NO;
          said = g.marks[c] ? 'Marked: no track here.' : 'Mark cleared.';
        } else said = tapSquare(g, c);
        before(was);
        after(said);
      },
      line: function (i) {
        var g = get();
        if (!g) return;
        var was = snapshot(g), said = fillLine(g, i);
        before(was);
        after(said);
      },
      start: function () { steps = []; noted = false; },
      lay: function (a, b, toggle) {
        var g = get();
        if (!g) return false;
        var was = snapshot(g), e = T.edge(g.n, a, T.toward(g.n, a, b)), said = '';
        if (toggle && has(g.links, e) && !has(T.fixedLinks(g), e)) {
          g.links = g.links.filter(function (l) { return l !== e; });
          said = 'Track lifted.';
        } else {
          said = lay(g, a, b);
          if (said) { after(said); return false; }
        }
        // A whole drag is undone at once.
        if (!noted && was.links.length !== g.links.length) { before(was); noted = true; }
        steps.push(was);
        after(said);
        return true;
      },
      back: function () {
        var g = get();
        if (!g) return;
        if (steps.length) restore(g, steps.pop());
        after('');
      }
    };
  }

  // ----------------------------------------------------------------- Game

  // A saved game: path and fixed are the puzzle; links the edges with track,
  // the fixed ones included; marks has 0, YES or NO for each square.
  var game = null;
  var update = null;
  var past = [];
  var clue = null;

  /** A saved game may be damaged or from another version: use it only if sound. */
  function validGame(g) {
    if (!g || typeof g !== 'object') return false;
    var lv = Object.prototype.hasOwnProperty.call(LEVELS, g.level) && LEVELS[g.level];
    if (!lv || g.v !== 1 || g.n !== lv.n) return false;
    var n = g.n;
    function list(a, limit) {
      return Array.isArray(a) && a.every(function (v, i) {
        return Number.isInteger(v) && v >= 0 && v < limit && a.indexOf(v) === i;
      });
    }
    if (!list(g.path, n * n) || g.path.length < 2 || g.path[0] % n || g.path[g.path.length - 1] < n * (n - 1)) return false;
    if (!g.path.every(function (c, i) { return !i || T.toward(n, g.path[i - 1], c) >= 0; })) return false;
    if (!list(g.fixed, n * n) || !g.fixed.every(function (c) { return has(g.path, c); })) return false;
    if (!has(g.fixed, g.path[0]) || !has(g.fixed, g.path[g.path.length - 1])) return false;
    if (!list(g.links, 2 * n * (n + 1)) || !T.fixedLinks(g).every(function (e) { return has(g.links, e); })) return false;
    // Apart from A and B, track must not lead off the grid.
    for (var c = 0; c < n * n; c++) {
      var sides = sidesOf(g, c);
      if (sides.length > 2) return false;
      for (var i = 0; i < sides.length; i++) {
        var e = T.edge(n, c, sides[i]);
        if (T.next(n, c, sides[i]) < 0 && e !== T.entry(g) && e !== T.exit(g)) return false;
      }
    }
    return Array.isArray(g.marks) && g.marks.length === n * n && g.marks.every(function (m) { return has([0, YES, NO], m); }) &&
      isCount(g.moves) && isCount(g.hints) && has(['playing', 'won', 'lost'], g.state);
  }
  function isCount(v) { return Number.isInteger(v) && v >= 0; }

  function show(g) {
    game = g;
    clue = null;
    past = [];
    update = createBoard($('board'), g.n, editor(
      function () { return game.state === 'playing' ? game : null; },
      function (was) {
        clue = null;
        if (same(was, game)) return;
        past.push(was);
        game.moves++;
      },
      changed));
  }

  function newGame(level) {
    var p = T.generate(level), marks = [];
    for (var i = 0; i < p.n * p.n; i++) marks.push(0);
    show({
      v: 1, level: level, n: p.n, path: p.path, fixed: p.fixed, links: T.fixedLinks(p), marks: marks,
      moves: 0, hints: 0, state: 'playing'
    });
    view('game');
    render('Join A to B with one line of track.');
  }

  /** Switches between the home page and the game. */
  function view(name) {
    $('home').hidden = name !== 'home';
    $('app').hidden = name !== 'game';
    window.scrollTo(0, 0);
  }

  function changed(message) {
    clue = null;
    var s = T.inspect(game, game.links);
    if (s.solved) { finish('won'); return; }
    if (s.joined) {
      message = s.match ? 'Every number is right, but some track is not part of the line.'
        : 'A and B are joined, but not every number is right yet.';
    } else if (s.match && !message) message = 'Every number is right, but the track is not one line from A to B yet.';
    render(message || 'Drag on to carry the track further.');
  }

  function render(message) {
    var over = game.state !== 'playing', looks = {};
    function look(c, name) { looks[c] = (looks[c] ? looks[c] + ' ' : '') + name; }
    if (clue && !over) {
      clue.look.forEach(function (c) { look(c, 'look'); });
      if (clue.trouble >= 0) look(clue.trouble, 'trouble');
      clue.at.forEach(function (c) { look(c, 'glow'); });
    }
    update(game, looks);

    var laid = 0;
    for (var c = 0; c < game.n * game.n; c++) if (sidesOf(game, c).length) laid++;
    var facts = [['Track', laid + ' of ' + game.path.length]];
    if (game.hints) facts.push(['Hints', game.hints]);
    $('counts').replaceChildren.apply($('counts'), facts.map(function (f) {
      var s = document.createElement('span'), b = document.createElement('b');
      b.textContent = f[1];
      s.append(f[0] + ': ', b);
      return s;
    }));
    $('status').textContent = message;
    $('undo').disabled = !past.length;
    $('tools').hidden = over;
    $('again').hidden = !over;
    store(SAVE, game);
  }

  function finish(state) {
    game.state = state;
    clue = null;
    past = [];
    if (state === 'lost') {
      game.links = T.answer(game);
      game.marks = game.marks.map(function () { return 0; });
      render('Here is the whole railway.');
      return;
    }
    var best = records(), b = best[game.level] || { won: 0, alone: 0 };
    b.won++;
    if (!game.hints) b.alone++;
    best[game.level] = b;
    store(BEST, best);
    render(game.hints ? 'Solved! The railway is open.' : 'Solved without a hint! The railway is open.');
    update.celebrate(game);
  }

  function records() {
    var best = load(BEST), out = {};
    Object.keys(LEVELS).forEach(function (k) {
      var b = best && best[k];
      if (b && isCount(b.won) && isCount(b.alone)) out[k] = { won: b.won, alone: b.alone };
    });
    return out;
  }

  // ----------------------------------------------------------------- Hint

  /** What goes wrong when something is supposed, in words. */
  function trouble(r) {
    var line = r.line === undefined ? '' : lineName(game.n, r.line);
    return {
      loop: 'the track closes into a loop', early: 'A and B join too early, with squares left over',
      branch: 'the track has to branch', blocked: 'the track runs into an empty square', stuck: 'the track reaches a dead end',
      over: line + ' gets too much track', under: line + ' can\'t get enough track'
    }[r.bad];
  }

  /** Finds a mistake, or else the next thing that can be worked out, and says why. */
  function findHint() {
    var right = T.answer(game), n = game.n, found = { look: [], trouble: -1 };
    var wrong = game.links.filter(function (e) { return !has(right, e); });
    if (wrong.length) {
      for (var c = 0; c < n * n && !found.at; c++) {
        for (var d = 0; d < 4; d++) if (T.edge(n, c, d) === wrong[0]) found.at = [c, T.next(n, c, d)];
      }
      found.text = 'The track between the glowing squares is wrong.';
      found.apply = function () { game.links = game.links.filter(function (e) { return e !== wrong[0]; }); };
      return found;
    }
    for (c = 0; c < n * n; c++) {
      if (game.marks[c] && (game.marks[c] === YES) !== has(game.path, c)) return clearMark(found, c);
    }
    var h = T.hint(game, game.links, game.marks);
    if (!h) return null;
    var line = h.line === undefined ? '' : lineName(n, h.line), many = h.at.length > 1;
    var it = many ? 'the glowing squares' : 'the glowing square', need = h.line === undefined ? 0 : T.counts(game)[h.line];
    found.at = h.at;
    if (line) found.look = T.lineCells(n, h.line);
    if (h.why === 'ways') found.text = 'There is track in the glowing square, and only one way left to lay it. Other ways are blocked, or would close a loop or finish too early.';
    if (h.why === 'dead') found.text = 'Track could not get both in and out of the glowing square, so it is empty.';
    if (h.why === 'full') found.text = capital(line) + ' already has ' + (need === 1 ? 'its 1 piece' : 'all ' + need + ' pieces') + ', so the rest of it is empty.';
    if (h.why === 'all') found.text = capital(line) + ' needs ' + pieces(need) + ', so every square left in it must have track.';
    if (h.why === 'line') {
      found.text = 'Look only at ' + line + '. However you fit in ' + pieces(need) + ', ' + (h.links.length ? 'track always runs the same way at ' + it + '.'
        : it + (h.value === YES ? ' always ' : ' never ') + (many ? 'have' : 'has') + ' track.');
    }
    if (h.why === 'trial') {
      var ends = trouble(h.then);
      if (h.then.line !== undefined) found.look = T.lineCells(n, h.then.line);
      else found.trouble = h.then.cell;
      found.text = h.links.length ? 'Suppose no track ran between the glowing squares. Follow that on and ' + ends + '. So track must run there.'
        : h.value === YES ? 'Suppose the glowing square were empty. Follow that on and ' + ends + '. So it has track.'
          : 'Suppose the glowing square had track. Follow that on and ' + ends + '. So it is empty.';
    }
    found.apply = function () {
      h.cells.forEach(function (c) { game.marks[c] = h.value; });
      h.links.forEach(function (e) {
        game.links.push(e);
        for (var c = 0; c < n * n; c++) if (has([0, 1, 2, 3].map(function (d) { return T.edge(n, c, d); }), e)) game.marks[c] = 0;
      });
    };
    return found;
  }

  function clearMark(found, c) {
    found.at = [c];
    found.text = 'The mark on the glowing square is wrong.';
    found.apply = function () { game.marks[c] = 0; };
    return found;
  }

  function onHint() {
    if (game.state !== 'playing') return;
    if (clue) {
      past.push(snapshot(game));
      game.moves++;
      clue.apply();
      changed('Done. Tap Hint for the next step.');
      return;
    }
    clue = findHint();
    if (!clue) return;
    game.hints++;
    game.moves++;
    render(clue.text + ' Tap Hint again to do it.');
  }

  function onUndo() {
    if (!past.length || game.state !== 'playing') return;
    // A drag that went back to its start changed nothing, so skip it.
    var was = past.pop();
    while (same(was, game) && past.length) was = past.pop();
    restore(game, was);
    clue = null;
    render('Undone.');
  }

  // -------------------------------------------------------------- Tutorial

  // One 4 by 4 railway, a little further along in each lesson. links are pairs
  // of squares to join; done says when the lesson has been learnt.
  var LESSON = { n: 4, path: [4, 5, 1, 2, 3, 7, 11, 10, 14], fixed: [4, 14] };
  function joined(g, pairs) {
    return pairs.every(function (p) { return has(g.links, T.edge(4, p[0], T.toward(4, p[0], p[1]))); });
  }
  var HELP = [
    { title: 'Join A to B', links: [], crosses: [], glow: [5, 1],
      text: 'Lay one railway from A to B. It can turn, but never branch or cross. Shaded pieces are fixed. Drag from one glowing square to the other to lay track.',
      ok: function (g) { return joined(g, [[5, 1]]); },
      done: 'That is how you lay track. Drag through as many squares as you like, and drag back to undo.' },
    { title: 'Numbers count the track', links: [[5, 1]], crosses: [], glow: [0],
      text: 'A number says how many squares in its row or column have track. The first column needs 1 and has it, so the rest is empty. Tap the glowing square to mark it.',
      ok: function (g) { return g.marks[0] === NO; },
      done: 'Marked as empty. Tapping the number itself marks the whole row or column for you.' },
    { title: 'Look for full rows', links: [[5, 1]], crosses: [0, 8, 12], glow: [1, 2, 3],
      text: 'The top row needs 3, and only three squares are left. So they all have track. Drag across all three.',
      ok: function (g) { return joined(g, [[1, 2], [2, 3]]); },
      done: 'Right. A number turns green when it has all its track.' },
    { title: 'Finish the railway', links: [[5, 1], [1, 2], [2, 3]], crosses: [0, 8, 12], glow: [3, 7, 11, 10],
      text: 'The last column needs 3, but the last row has its one piece already. So go down, then turn back to B. Drag through the glowing squares.',
      ok: function (g) { return T.inspect(g, g.links).solved; },
      done: 'The railway is open! There is always one answer, and you never have to guess.' },
    { title: 'Good to know', links: [[5, 1], [1, 2]], crosses: [0, 8, 12], dots: [7], glow: [],
      text: 'Tap a square with track to lift it. Tap a blank square twice for a dot: track goes here, but you don\'t know which way yet. If you are stuck, tap "Hint". On a keyboard, the arrows move, Shift with an arrow lays track, and Space marks.' }
  ];
  var helpAt = 0;

  function showHelp(i) {
    helpAt = i;
    var h = HELP[i], finished = false;
    $('help-back').disabled = i === 0;
    $('help-step').textContent = (i + 1) + ' of ' + HELP.length;
    $('help-topic').textContent = h.title;
    $('help-text').textContent = h.text;
    $('help-next').textContent = i < HELP.length - 1 ? 'Next' : $('home').hidden ? 'Back to the game' : inProgress() ? 'Done' : 'Play an easy game';
    var g = { n: 4, path: LESSON.path, fixed: LESSON.fixed, links: T.fixedLinks(LESSON), marks: [] };
    for (var c = 0; c < 16; c++) g.marks.push(has(h.crosses, c) ? NO : has(h.dots || [], c) ? YES : 0);
    h.links.forEach(function (p) { g.links.push(T.edge(4, p[0], T.toward(4, p[0], p[1]))); });
    function paint() {
      var looks = {};
      if (!finished) h.glow.forEach(function (c) { looks[c] = 'glow'; });
      draw(g, looks);
    }
    var draw = createBoard($('help-board'), 4, editor(
      function () { return finished ? null : g; },
      function () { /* lessons have no undo */ },
      function (said) {
        if (h.ok && h.ok(g)) {
          finished = true;
          $('help-text').textContent = h.done;
        } else if (/branch|fixed|stays/.test(said)) $('help-text').textContent = said;
        else $('help-text').textContent = h.text;
        paint();
        if (finished && T.inspect(g, g.links).solved) draw.celebrate(g);
      }));
    paint();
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
        (best[k] ? '. Won ' + best[k].won + (best[k].alone ? ', ' + best[k].alone + ' without hints' : '') : '');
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
  $('hint').addEventListener('click', onHint);
  $('undo').addEventListener('click', onUndo);
  $('giveup').addEventListener('click', function () { openDialog($('dlg-giveup')); });
  $('giveup-yes').addEventListener('click', function () { $('dlg-giveup').close(); finish('lost'); });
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
