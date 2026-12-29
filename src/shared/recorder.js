// First script of every game page. It keeps what a bug report needs to show the
// same game again: the game as it was saved, where the random numbers stood, and
// every press since. Report a bug reads it, and replay.html plays it back.
// It stays in this browser until the player sends a report.
(function () {
  'use strict';
  var GAME = '/*GAME*/', PREFIX = '/*PREFIX*/', KEY = 'report./*GAME*/';
  var FULL = 12000; // letters; then a new part begins and the oldest is dropped
  var LABELS = 12;

  /** Numbers in 0..1 that can be made to repeat: seed.r is where they stand. */
  var seed = { r: Math.floor(Math.random() * 4294967296) };
  Math.random = function () {
    seed.r = (seed.r + 0x6D2B79F5) >>> 0;
    var t = seed.r;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  var replay = /^#replay=(.*)$/.exec(location.hash);
  if (replay) { window.REPLAY = true; play(JSON.parse(decodeURIComponent(replay[1]))); } else record();

  /** What this game has stored, as text by key. */
  function saves(store) {
    var out = {};
    try {
      for (var i = 0; i < store.length; i++) {
        var k = store.key(i);
        if (k.indexOf(PREFIX) === 0) out[k] = store.getItem(k);
      }
    } catch (e) { /* the browser blocks storage */ }
    return out;
  }

  // An element is named by the nearest id above it, then which child to take.
  function pathOf(el) {
    var steps = [];
    while (el && el.nodeType === 1 && el !== document.body && el !== document.documentElement) {
      if (el.id) return ['#' + el.id].concat(steps).join('/');
      steps.unshift(Array.prototype.indexOf.call(el.parentNode.children, el));
      el = el.parentNode;
    }
    return steps.join('/');
  }
  function anchorOf(path) {
    return path[0] === '#' ? document.getElementById(path.slice(1).split('/')[0]) : document.body;
  }
  /** near: when the exact element is gone, take the closest one above it. */
  function find(path, near) {
    var steps = path.split('/').filter(function (s) { return s && s[0] !== '#'; }), el = anchorOf(path);
    while (el && steps.length) {
      var child = el.children[steps.shift()];
      if (!child && near) return el;
      el = child;
    }
    return el || null;
  }
  function nameOf(el) {
    if (!el || !el.closest) return 'the page';
    var b = el.closest('button, a, [aria-label]') || el;
    var name = b.getAttribute('aria-label') || (b.matches('button, a') ? b.innerText : '') || b.id || 'the page';
    return name.replace(/\s+/g, ' ').trim().slice(0, 40);
  }

  // ------------------------------------------------------------ Recording

  // An entry is [type, tenths of a second since the last one, ...]:
  //   d path x y touch button   a finger or mouse button goes down, x and y
  //                             counted from the corner of the element with the id
  //   v x y x y ...             it moves; all places count from the d before
  //   u x y, q                  it comes up, or the browser takes it over
  //   c path detail, m path     click, right-click or long press
  //   k path key code shift repeat, K path key code    key down and up
  //   x path                    a dialog was closed by the browser (Escape, Back)
  function record() {
    var parts = [begin(false)], labels = [], errors = [], used = false;
    var last = Date.now(), down = null, moves = null, size = 0, timer = 0;

    function begin(going) { return { s: saves(localStorageOrNone()), r: seed.r, going: going, log: [] }; }
    function add(entry) {
      var now = Date.now(), log = parts[parts.length - 1].log;
      entry.splice(1, 0, Math.min(50, Math.round((now - last) / 100)));
      last = now;
      log.push(entry);
      used = true;
      size += JSON.stringify(entry).length;
      if (!timer) timer = setTimeout(keep, 500);
    }
    function label(text) { labels = labels.concat(text).slice(-LABELS); }
    function keep() {
      clearTimeout(timer);
      timer = 0;
      if (!used) return;
      try {
        localStorage.setItem(KEY, JSON.stringify({
          v: 1, game: GAME, parts: parts, end: saves(localStorage), labels: labels, errors: errors,
          w: innerWidth, h: innerHeight
        }));
      } catch (e) { /* not kept */ }
    }
    function hear(type, act) {
      window.addEventListener(type, function (e) {
        // The links and the break reminder are not part of the game.
        if (e.target.closest && e.target.closest('.links, #break')) return;
        try { act(e); } catch (err) { /* never in the way of the game */ }
      }, { capture: true, passive: true });
    }

    hear('pointerdown', function (e) {
      if (!e.isPrimary) return;
      var path = pathOf(e.target), r = anchorOf(path).getBoundingClientRect();
      // Between two gestures nothing is half done, so this is where a part may end.
      if (size > FULL) {
        parts = [parts[parts.length - 1], begin(!document.getElementById('app').hidden)];
        size = 0;
      }
      down = { id: e.pointerId, x: e.clientX, y: e.clientY };
      moves = null;
      add(['d', path, Math.round(e.clientX - r.left), Math.round(e.clientY - r.top), e.pointerType === 'mouse' ? 0 : 1, e.button]);
    });
    hear('pointermove', function (e) {
      if (!down || e.pointerId !== down.id) return;
      var x = Math.round(e.clientX - down.x), y = Math.round(e.clientY - down.y);
      if (!moves) add(moves = ['v']);
      var n = moves.length, px = n > 3 ? moves[n - 2] : 0, py = n > 3 ? moves[n - 1] : 0;
      if (Math.abs(x - px) + Math.abs(y - py) < (n > 200 ? 12 : 2)) return;
      moves.push(x, y);
      size += 8;
    });
    hear('pointerup', function (e) {
      if (!down || e.pointerId !== down.id) return;
      var x = Math.round(e.clientX - down.x), y = Math.round(e.clientY - down.y);
      if (Math.abs(x) + Math.abs(y) > 24) label('Dragged ' + (Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up')));
      add(['u', x, y]);
      down = null;
    });
    hear('pointercancel', function (e) {
      if (!down || e.pointerId !== down.id) return;
      add(['q']);
      down = null;
    });
    hear('click', function (e) {
      if (e.target.closest('a[href]')) return; // leads to another page
      var at = pathOf(e.target);
      // The start page shows only what is saved, so a game can be followed from there.
      if (e.target.closest('#levels button, #continue')) {
        parts = [begin(false)];
        labels = [];
        size = 0;
        last = Date.now();
      }
      label('Pressed ' + nameOf(e.target));
      add(['c', at, e.detail ? 1 : 0]);
    });
    hear('contextmenu', function (e) { label('Right-clicked or held ' + nameOf(e.target)); add(['m', pathOf(e.target)]); });
    hear('cancel', function (e) { if (e.target.tagName === 'DIALOG') add(['x', pathOf(e.target)]); });
    hear('keydown', function (e) {
      if (e.target.closest && e.target.closest('input, textarea, select')) return;
      if (!e.repeat) label('Key ' + e.key);
      add(['k', pathOf(e.target), e.key, e.code, e.shiftKey ? 1 : 0, e.repeat ? 1 : 0]);
    });
    hear('keyup', function (e) {
      if (e.target.closest && e.target.closest('input, textarea, select')) return;
      add(['K', pathOf(e.target), e.key, e.code]);
    });

    function failed(text) {
      errors = errors.concat(String(text).slice(0, 200)).slice(-3);
      used = true;
      keep();
    }
    window.addEventListener('error', function (e) { if (e.message) failed(e.message + ' (line ' + e.lineno + ')'); });
    window.addEventListener('unhandledrejection', function (e) { failed(e.reason); });
    window.addEventListener('pagehide', keep);
    document.addEventListener('visibilitychange', function () { if (document.hidden) keep(); });
  }
  function localStorageOrNone() {
    try { return window.localStorage; } catch (e) { return null; }
  }

  // ------------------------------------------------------------ Playing back

  /** Runs this page on a store of its own, so the player's real games stay as they are. */
  function play(start) {
    var store = {}, at = 0, touch = false, origin = null, target = null, waited = 0;
    Object.keys(start.s).forEach(function (k) { store[k] = String(start.s[k]); });
    seed.r = start.r >>> 0;
    var own = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function (k, v) { store[k] = String(v); },
      removeItem: function (k) { delete store[k]; },
      key: function (i) { return Object.keys(store)[i]; }
    };
    Object.defineProperty(own, 'length', { get: function () { return Object.keys(store).length; } });
    Object.defineProperty(window, 'localStorage', { value: own, configurable: true });

    function tell(what) { parent.postMessage(what, '*'); }
    window.addEventListener('error', function (e) { tell({ replay: 'error', text: e.message + ' (line ' + e.lineno + ')' }); });
    window.addEventListener('load', function () {
      if (start.going) document.getElementById('continue').click();
      tell({ replay: 'ready' });
    });
    window.addEventListener('message', function (e) {
      if (e.source !== parent || !e.data) return;
      if (e.data.replay === 'step') step(e.data.entry);
      if (e.data.replay === 'state') tell({ replay: 'state', saves: saves(own) });
    });

    function pointer(type, on, x, y) {
      var move = type === 'pointermove';
      on.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true, isPrimary: true, pointerId: 1, pointerType: touch ? 'touch' : 'mouse',
        button: move ? -1 : origin.button, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y
      }));
    }
    function step(e) {
      var needs = 'dcmkKx'.indexOf(e[0]) >= 0, el = needs ? find(e[2]) : null;
      // The game may still be busy, such as with another player's turn. A key
      // counts wherever it lands. By the clock: browsers slow timers down at will.
      var busy = needs && (!el || (el.disabled && 'dc'.indexOf(e[0]) >= 0));
      if (!waited) waited = Date.now();
      if (busy && Date.now() - waited < 2000) {
        setTimeout(function () { step(e); }, 50);
        return;
      }
      waited = 0;
      if (needs && !el) el = find(e[2], true);
      if (needs && !el) { tell({ replay: 'done', name: 'nothing found to press', missing: true }); return; }
      var name = needs ? nameOf(el) : '';
      if (e[0] === 'd') {
        var r = anchorOf(e[2]).getBoundingClientRect();
        origin = { x: r.left + e[3], y: r.top + e[4], button: e[6] };
        touch = !!e[5];
        target = el;
        pointer('pointerdown', el, origin.x, origin.y);
      } else if (e[0] === 'v' && origin) {
        for (var i = 2; i + 1 < e.length; i += 2) pointer('pointermove', target.isConnected ? target : document.body, origin.x + e[i], origin.y + e[i + 1]);
      } else if (e[0] === 'u' && origin) {
        pointer('pointerup', target.isConnected ? target : document.body, origin.x + e[2], origin.y + e[3]);
      } else if (e[0] === 'q' && origin) {
        pointer('pointercancel', target.isConnected ? target : document.body, origin.x, origin.y);
      } else if (e[0] === 'c') {
        if (el.focus) el.focus({ preventScroll: true });
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: e[3] }));
      } else if (e[0] === 'm') {
        el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
      } else if (e[0] === 'k' || e[0] === 'K') {
        name = e[3];
        el.dispatchEvent(new KeyboardEvent(e[0] === 'k' ? 'keydown' : 'keyup', {
          bubbles: true, cancelable: true, key: e[3], code: e[4], shiftKey: !!e[5], repeat: !!e[6]
        }));
      } else if (e[0] === 'x' && el.close) el.close();
      tell({ replay: 'done', name: name });
    }
  }
})();
