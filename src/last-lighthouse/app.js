(function () {
  'use strict';
  var E = window.LastLighthouse;
  var LEVELS = E.LEVELS, W = E.W;
  var SAVE = 'lighthouse.game';
  var BEST = 'lighthouse.best';
  var SOUND = 'lighthouse.sound';
  var TICK = 1 / 120; // seconds of play per step, however often the screen refreshes
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  var mouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  function $(id) { return document.getElementById(id); }

  // Storage can be missing or full (private browsing, strict settings). The
  // game still has to work, it just won't be remembered.
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* not saved */ }
  }

  // ---------------------------------------------------------------- Sound

  var audio = null, soundOn = load(SOUND) !== false;

  /** Browsers only let sound start from a tap or a key, so this is called on those. */
  function wakeSound() {
    if (!soundOn) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state !== 'running') audio.resume().catch(function () { /* silent */ });
    } catch (e) { /* silent */ }
  }
  function note(shape, from, to, length, volume, wait) {
    if (!soundOn || !audio || audio.state !== 'running') return;
    var t = audio.currentTime + (wait || 0), o = audio.createOscillator(), g = audio.createGain();
    o.type = shape;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + length);
  }
  var SOUNDS = {
    home: function () { note('sine', 523, 526, 0.16, 0.13); note('sine', 784, 788, 0.22, 0.13, 0.1); },
    sunk: function () { note('triangle', 300, 90, 0.3, 0.12); note('sine', 660, 670, 0.12, 0.07, 0.2); },
    wreck: function () { note('sawtooth', 190, 45, 0.5, 0.12); },
    raid: function () { [220, 208, 196].forEach(function (f, i) { note('square', f, f * 0.98, 0.14, 0.06, i * 0.13); }); },
    flare: function () { note('sine', 300, 1500, 0.45, 0.1); },
    night: function () { [392, 523, 659, 784].forEach(function (f, i) { note('triangle', f, f * 1.01, 0.18, 0.11, i * 0.11); }); },
    over: function () { [330, 262, 196].forEach(function (f, i) { note('triangle', f, f * 0.98, 0.3, 0.14, 0.4 + i * 0.22); }); }
  };

  // -------------------------------------------------------------- Drawing

  function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }

  function shape(c, points) {
    c.beginPath();
    points.forEach(function (p) { c.lineTo(p[0], p[1]); });
    c.closePath();
    c.fill();
  }

  function drawRock(c, r, time) {
    c.strokeStyle = '#8fc3d655';
    c.lineWidth = 0.9;
    c.beginPath();
    c.arc(r.x, r.y, r.r + 1.6 + Math.sin(time * 1.5 + r.x) * 0.7, 0, 7);
    c.stroke();
    c.fillStyle = '#56616b';
    c.beginPath();
    for (var i = 0; i < 9; i++) {
      var a = i * 0.698, d = r.r * (0.86 + 0.16 * Math.sin(i * 2.7 + r.x));
      c.lineTo(r.x + Math.cos(a) * d, r.y + Math.sin(a) * d);
    }
    c.closePath();
    c.fill();
    c.fillStyle = '#7d8993';
    shape(c, [[r.x - r.r * 0.55, r.y + r.r * 0.1], [r.x - r.r * 0.1, r.y - r.r * 0.65], [r.x + r.r * 0.35, r.y - r.r * 0.05]]);
  }

  /** In the dark a ship is a dim outline with a lantern; pirates carry a red one. */
  function drawShip(c, s, b, time) {
    var bright = Math.max(b.course, b.lit ? 0.6 : 0), pirate = b.kind === 'pirate';
    c.save();
    if (b.course > 0.3) { // a wake shows that it is under way
      var v = Math.hypot(b.vx, b.vy) || 1;
      c.strokeStyle = '#cfeaf5';
      c.globalAlpha = 0.45 * b.course;
      c.lineWidth = 1;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(b.x - b.vx / v * b.r * 1.3, b.y - b.vy / v * b.r * 1.3);
      c.lineTo(b.x - b.vx / v * b.r * 2.6, b.y - b.vy / v * b.r * 2.6);
      c.stroke();
      c.globalAlpha = 1;
    }
    c.translate(b.x, b.y + Math.sin(time * 2 + b.r * 9) * 0.4);
    var k = b.r / 4 * 1.3; // drawn a little larger than it is, to be seen on a phone
    c.scale(b.vx < 0 ? -k : k, k);
    c.globalAlpha = 0.55 + 0.45 * bright;
    c.fillStyle = pirate ? '#8d4a4a' : bright > 0.3 ? '#d9793f' : '#8fa6b5';
    if (b.kind === 'speedboat') {
      shape(c, [[-5, 0], [5.5, -0.6], [3, 2.6], [-4.5, 2.6]]);
      c.fillStyle = '#e8f1f4';
      shape(c, [[-2, 0], [-0.5, -2.4], [2, -0.2]]);
    } else if (b.kind === 'liner') {
      shape(c, [[-5.2, 0.4], [5.2, 0.4], [4, 3], [-4.2, 3]]);
      c.fillStyle = '#e8f1f4';
      c.fillRect(-3.6, -1.4, 6.6, 1.8);
      c.fillStyle = '#d8483e';
      c.fillRect(-2.4, -3.6, 1.3, 2.2);
      c.fillRect(0.4, -3.6, 1.3, 2.2);
    } else {
      shape(c, [[-4.2, 0.8], [4.2, 0.8], [2.8, 3], [-3, 3]]);
      c.fillStyle = pirate ? '#050a10' : '#f4f1e6';
      if (pirate) {
        shape(c, [[-3.4, -4.4], [3.4, -4.4], [2.6, -2.2], [3.4, 0], [-3.4, 0], [-2.6, -2.2]]);
        c.strokeStyle = '#ff8f86';
        c.lineWidth = 0.35;
        c.stroke();
        c.fillStyle = '#fff';
        circle(c, 0, -2.6, 0.95);
        c.fillRect(-0.55, -2, 1.1, 0.9);
      } else {
        shape(c, [[0.4, -4.6], [0.4, 0], [-3.4, 0]]);
        shape(c, [[1, -3.4], [3.4, 0], [1, 0]]);
      }
    }
    c.globalAlpha = 1;
    c.fillStyle = pirate ? '#ff5a4d' : '#ffe08a';
    circle(c, 3.7, -0.6, 0.8);
    c.restore();
    // Close to the rocks and still drifting.
    if (!pirate && b.course < 0.4 && E.nearestRock(s.rocks, b.x, b.y).d < b.r + 14 &&
        (calm.matches || Math.floor(time * 5) % 2)) {
      c.fillStyle = '#ff7a6b';
      c.font = '800 10px system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText('!', b.x, b.y - b.r * 1.3 - 3);
    }
  }

  function drawBeam(c, s) {
    var l = E.lamp(s), far = 260;
    var light = c.createRadialGradient(l.x, l.y - 10, 4, l.x, l.y - 10, s.height * 1.1);
    light.addColorStop(0, '#ffeaa8d0');
    light.addColorStop(0.5, '#ffe08a78');
    light.addColorStop(1, '#ffe08a48');
    c.fillStyle = light;
    c.beginPath();
    c.moveTo(l.x, l.y);
    [-1, 1].forEach(function (side) {
      var a = s.angle + side * s.half;
      c.lineTo(l.x + Math.sin(a) * far, l.y - Math.cos(a) * far);
    });
    c.fill();
  }

  function drawLighthouse(c, s) {
    var l = E.lamp(s);
    c.fillStyle = '#4d6b52';
    c.beginPath();
    c.ellipse(l.x, l.y + 9, 21, 7, 0, 0, 7);
    c.fill();
    c.fillStyle = '#fffdf8';
    shape(c, [[l.x - 3, l.y], [l.x + 3, l.y], [l.x + 4.6, l.y + 10], [l.x - 4.6, l.y + 10]]);
    c.fillStyle = '#d8483e';
    shape(c, [[l.x - 3.5, l.y + 3], [l.x + 3.5, l.y + 3], [l.x + 4, l.y + 6.2], [l.x - 4, l.y + 6.2]]);
    shape(c, [[l.x - 4, l.y - 3.4], [l.x, l.y - 7], [l.x + 4, l.y - 3.4]]);
    c.fillStyle = '#ffd75e';
    c.fillRect(l.x - 2.8, l.y - 3.4, 5.6, 3.6);
  }

  function drawBottle(c, b) {
    c.save();
    c.translate(b.x, b.y);
    c.rotate(0.5);
    c.fillStyle = '#7fe0b0';
    c.fillRect(-2.2, -1.6, 4.4, 6);
    c.fillRect(-0.9, -4.2, 1.8, 3);
    c.fillStyle = '#d8483e';
    c.fillRect(-0.8, -0.4, 1.6, 3.8);
    c.restore();
    c.strokeStyle = '#7fe0b0';
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(b.x, b.y, 7.5, -1.57, -1.57 + 6.283 * Math.min(1, b.held / E.BOTTLE_HOLD));
    c.stroke();
    c.globalAlpha = 0.3;
    c.beginPath();
    c.arc(b.x, b.y, 7.5, 0, 7);
    c.stroke();
    c.globalAlpha = 1;
  }

  /** Mixes two colours, given as [red, green, blue]. */
  function blend(a, b, t) {
    return 'rgb(' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }).join(',') + ')';
  }

  var WAVES = [];
  for (var n = 0; n < 34; n++) WAVES.push([(n * 61.8) % W, (n * 37.3 + (n * n * 7) % 53) % E.H]);

  /**
   * A canvas with a sea on it: draws it, turns the beam and keeps it running.
   * area: the element in which a finger or the mouse turns the beam. onEvent: told what happened.
   */
  function createStage(canvas, area, onEvent) {
    var c = canvas.getContext('2d');
    var stage = { state: null, running: false, keys: {}, finger: null, target: undefined };
    var sparks = [], words = [], last = 0, frame = 0, left = 0;

    function fit() {
      // Twice the pixels is sharp enough, and keeps old phones quick.
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
    }

    function effects(e) {
      var middle = stage.state.height * 0.5;
      if (e.points) words.push({ x: e.x, y: e.y - 8, text: '+' + e.points, life: 0.9 });
      if (e.type === 'flare') words.push({ x: W / 2, y: middle, text: 'Flare! Every ship is lit', life: 1.4, big: true });
      if (e.type === 'raid') words.push({ x: W / 2, y: middle - 12, text: 'Pirates got in!', life: 1.4, big: true });
      if (e.type === 'again') words.push({ x: W / 2, y: middle, text: 'Try once more', life: 1.4, big: true });
      var count = { wreck: 18, sunk: 10, raid: 12, home: 6 }[e.type] || 0;
      if (calm.matches) return;
      for (var i = 0; i < count; i++) {
        var a = Math.random() * 6.3, v = 8 + Math.random() * 24;
        sparks.push({
          x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.45,
          color: e.type === 'home' ? '#ffe08a' : i % 3 ? '#cfeaf5' : '#d9793f'
        });
      }
    }

    function draw() {
      var s = stage.state;
      if (!s) return;
      fit();
      var k = canvas.width / W, time = calm.matches ? 0 : s.time;
      c.setTransform(k, 0, 0, k, 0, 0);
      // The night wears on as its ships are dealt with.
      var dawn = s.total && s.intro <= 0 ? 1 - (s.queue.length + s.ships.length) / s.total : 0;
      var water = c.createLinearGradient(0, 0, 0, s.height);
      water.addColorStop(0, blend([13, 26, 44], [120, 74, 92], dawn * dawn));
      water.addColorStop(1, blend([16, 42, 60], [32, 72, 96], dawn));
      c.fillStyle = water;
      c.fillRect(0, 0, W, s.height);
      if (s.flare) {
        c.fillStyle = '#ffe9b0';
        c.globalAlpha = 0.35 * Math.min(1, s.flare);
        c.fillRect(0, 0, W, s.height);
        c.globalAlpha = 1;
      }
      c.strokeStyle = '#ffffff1c';
      c.lineWidth = 0.7;
      c.beginPath();
      WAVES.forEach(function (p, i) {
        var x = p[0] + Math.sin(time * 0.7 + i) * 2;
        c.moveTo(x, p[1]);
        c.quadraticCurveTo(x + 2.5, p[1] - 1.6, x + 5, p[1]);
      });
      c.stroke();
      drawBeam(c, s);
      s.rocks.forEach(function (r) { drawRock(c, r, time); });
      if (s.bottle) drawBottle(c, s.bottle);
      s.ships.forEach(function (b) { drawShip(c, s, b, time); });
      s.fog.forEach(function (f) {
        var g = c.createRadialGradient(f.x, f.y, f.r * 0.4, f.x, f.y, f.r * 1.15);
        g.addColorStop(0, '#b4c3cdd8');
        g.addColorStop(0.75, '#b4c3cda8');
        g.addColorStop(1, '#b4c3cd00');
        c.fillStyle = g;
        circle(c, f.x, f.y, f.r * 1.15);
      });
      if (!s.lesson && E.isStorm(s.night) && !calm.matches) {
        c.strokeStyle = '#cfe4f02e';
        c.lineWidth = 0.6;
        c.beginPath();
        for (var i = 0; i < 40; i++) {
          var x = (i * 47.3 + time * 18) % (W + 10), y = (i * 71.7 + time * 150) % (s.height + 10);
          c.moveTo(x, y - 8);
          c.lineTo(x - 1.5, y);
        }
        c.stroke();
      }
      drawLighthouse(c, s);
      sparks.forEach(function (p) {
        c.globalAlpha = Math.max(0, p.life / 0.45);
        c.fillStyle = p.color;
        c.fillRect(p.x - 0.8, p.y - 0.8, 1.6, 1.6);
      });
      c.textAlign = 'center';
      words.forEach(function (p) {
        c.globalAlpha = Math.max(0, Math.min(1, p.life * 3));
        c.fillStyle = '#fff';
        c.font = (p.big ? '700 9px' : '600 7px') + ' system-ui, sans-serif';
        c.fillText(p.text, Math.max(12, Math.min(W - 12, p.x)), p.y);
      });
      c.globalAlpha = 1;
      if (s.intro > 0) {
        c.fillStyle = '#fff';
        c.font = '700 14px system-ui, sans-serif';
        c.fillText('Night ' + s.night, W / 2, s.height * 0.3);
        c.font = '600 8px system-ui, sans-serif';
        c.fillText(E.news(s.night), W / 2, s.height * 0.3 + 13, W - 12);
      }
      if (s.flare) { // how long it still burns
        c.fillStyle = '#ffe08a';
        c.fillRect(0, s.height - 1.5, W * s.flare / E.FLARE, 1.5);
      }
    }

    function fade(list, dt) {
      return list.filter(function (p) {
        p.x += (p.vx || 0) * dt;
        p.y += (p.vy === undefined ? -6 : p.vy) * dt;
        p.life -= dt;
        return p.life > 0;
      });
    }

    function loop(now) {
      frame = 0;
      if (!stage.running) return;
      // After a stall, carry on from where it was instead of catching up.
      var dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      left += dt;
      while (left >= TICK && stage.running) {
        left -= TICK;
        E.step(stage.state, input(), TICK, Math.random);
        stage.state.events.forEach(function (e) {
          effects(e);
          if (SOUNDS[e.type]) SOUNDS[e.type]();
          onEvent(e);
        });
      }
      sparks = fade(sparks, dt);
      words = fade(words, dt);
      draw();
      if (stage.running) frame = requestAnimationFrame(loop);
    }

    function input() {
      var k = stage.keys, dir = (k.right ? 1 : 0) - (k.left ? 1 : 0);
      if (k.left || k.right) stage.target = undefined;
      return stage.target === undefined ? { dir: dir } : { target: stage.target };
    }

    /**
     * Points the beam at a place on the screen. Beside or below the lamp only
     * left and right count, so a thumb can turn it from under the sea.
     */
    function aim(e) {
      var r = canvas.getBoundingClientRect(), s = stage.state, l = E.lamp(s);
      var y = (e.clientY - r.top) / r.height * s.height;
      stage.target = E.angleTo(s, (e.clientX - r.left) / r.width * W, Math.min(y, l.y - 26));
    }

    stage.open = function (state) { stage.state = state; stage.target = undefined; sparks = []; words = []; draw(); };
    stage.play = function () {
      if (stage.running) return;
      stage.running = true;
      last = performance.now();
      left = 0;
      if (!frame) frame = requestAnimationFrame(loop);
    };
    stage.stop = function () { stage.running = false; stage.keys = {}; stage.finger = null; stage.target = undefined; };
    stage.draw = draw;

    area.addEventListener('pointerdown', function (e) {
      if (!stage.running || stage.finger !== null || e.button !== 0 || e.target.closest('button')) return;
      stage.finger = e.pointerId;
      aim(e);
    });
    // A mouse turns the beam without a press; a finger has to have started here.
    window.addEventListener('pointermove', function (e) {
      if (!stage.running) return;
      if (e.pointerId === stage.finger || (stage.finger === null && e.pointerType === 'mouse' && area.contains(e.target))) aim(e);
    });
    ['pointerup', 'pointercancel'].forEach(function (type) {
      window.addEventListener(type, function (e) {
        if (e.pointerId === stage.finger) stage.finger = null;
      });
    });
    // Without this, a long touch on an iPhone selects text or brings up the magnifier.
    area.addEventListener('touchstart', function (e) {
      if (stage.running && !e.target.closest('button') && e.cancelable) e.preventDefault();
    }, { passive: false });
    window.addEventListener('resize', draw);
    return stage;
  }

  // ----------------------------------------------------------------- Game

  var saved = null; // where a new visit would continue: the start of the latest night
  var best = {};
  var main = createStage($('field'), $('play'), function (e) {
    var s = main.state;
    if (e.type === 'night') {
      checkpoint();
      say((e.clean ? 'No ship lost, 50 points more. ' : '') + (e.life ? 'One more life. ' : '') + 'Night ' + s.night + '. ' + E.news(s.night));
      window.dispatchEvent(new Event('lull')); // a good moment for a break
    }
    if ((e.type === 'wreck' || e.type === 'raid') && !s.over) {
      say((e.type === 'raid' ? 'Pirates got in. ' : 'A ship was wrecked. ') + s.lives + (s.lives === 1 ? ' life left' : ' lives left'));
    }
    if (e.type === 'over') gameOver();
    showCounts();
  });

  function say(text) { $('status').textContent = text; }
  function showCounts() {
    var s = main.state;
    $('score').textContent = s.score;
    $('night').textContent = s.night;
    $('lives').textContent = s.lives;
    $('best').textContent = Math.max(best[s.level] || 0, s.score);
  }
  function checkpoint() {
    var s = main.state;
    saved = { v: 1, level: s.level, night: s.night, score: s.score, lives: s.lives };
    store(SAVE, saved);
    keepBest();
  }
  /** Keeps the score if it is a record; says whether it is the best so far. */
  function keepBest() {
    var s = main.state;
    if (!s || !s.score) return false;
    if (s.score > (best[s.level] || 0)) {
      best[s.level] = s.score;
      store(BEST, best);
    }
    return s.score === best[s.level];
  }

  function begin(state) {
    main.open(state);
    view('game');
    checkpoint();
    showCounts();
    $('end').hidden = true;
    $('pause').disabled = false;
    main.play();
    main.draw(); // now that it has a size
    say(LEVELS[state.level].name + ' game, night ' + state.night);
  }

  function box(title, text, action) {
    $('end-title').textContent = title;
    $('end-text').textContent = text;
    $('end-go').textContent = action;
    $('end').hidden = false;
    $('pause').disabled = true;
    say(title + '. ' + text);
  }
  function pause() {
    if (!main.running) return;
    main.stop();
    keepBest();
    box('Paused', 'Night ' + main.state.night + ', score ' + main.state.score + '.', 'Resume');
    $('end-go').focus({ preventScroll: true });
  }
  function resume() {
    if (!main.state || main.state.over) return;
    $('end').hidden = true;
    $('pause').disabled = false;
    if (document.activeElement) document.activeElement.blur();
    main.play();
  }
  function gameOver() {
    var s = main.state, record = keepBest();
    main.stop();
    saved = null;
    store(SAVE, null);
    box('Game over', 'You scored ' + s.score + ' and reached night ' + s.night + '.' +
      (record ? ' That is your best on ' + LEVELS[s.level].name + '.' : ''), 'Play again');
  }

  /** Switches between the opening page and the game. */
  function view(name) {
    $('home').hidden = name !== 'home';
    $('app').hidden = name !== 'game';
    window.scrollTo(0, 0);
  }

  function goHome() {
    if (main.running) pause();
    $('continue').hidden = !saved;
    if (saved) $('continue').textContent = 'Continue your ' + LEVELS[saved.level].name.toLowerCase() + ' game, night ' + saved.night;
    $('home-help').classList.toggle('primary', !saved && !Object.keys(best).length);
    $('new-note').textContent = saved ? 'This replaces the game you are playing.' : '';
    $('levels').replaceChildren.apply($('levels'), Object.keys(LEVELS).map(function (k) {
      var b = document.createElement('button'), name = document.createElement('b'), info = document.createElement('small');
      b.type = 'button';
      b.dataset.level = k;
      name.textContent = LEVELS[k].name;
      info.textContent = { easy: 'Wide beam, calm sea, 5 lives', medium: 'More ships, 3 lives', hard: 'Thin beam, fast drift, 3 lives' }[k] +
        (best[k] ? '. Best: ' + best[k] : '');
      b.append(name, info);
      b.addEventListener('click', function () { begin(E.newGame(k)); });
      return b;
    }));
    view('home');
  }

  function showSound() {
    $('sound').textContent = 'Sound: ' + (soundOn ? 'on' : 'off');
    $('sound').setAttribute('aria-pressed', String(soundOn));
  }

  // ---------------------------------------------------------- How to play

  var HELP = [
    { title: 'Guide a ship home', scene: 'guide',
      text: (mouse ? 'Move the mouse over the sea, or use the left and right arrow keys, to turn the beam.' : 'Slide a finger over the sea to turn the beam.') +
        ' Keep the light on the ship until it reaches the lighthouse.',
      done: 'Home! A ship in the light finds its own way round rocks. ' + (mouse ? 'P pauses the game.' : 'You can also slide under the picture, so your hand never hides a ship.') },
    { title: 'Don\'t forget the others', scene: 'two',
      text: 'A ship in the dark drifts to the nearest rock. It holds its course for a moment after the light leaves, so swing between the two and bring both home.',
      done: 'That is the whole trick: a red ! marks the ship that needs you most. Each wreck costs a life.' },
    { title: 'Leave pirates in the dark', scene: 'pirate',
      text: 'The ship with black sails and a red lantern is a pirate. If you light it, it finds your harbour and costs you a life. Let it hit the rocks, and save the other ship.',
      done: 'Pirate gone, for 15 points. A quick sweep across one does no harm; keeping the light on it does.' },
    { title: 'Light the bottle', scene: 'flare',
      text: 'Some nights a green bottle floats by with a flare inside. Hold the light on it until its ring is full.',
      done: 'The flare lights the whole sea for four seconds, pirates too! Later on, look out for fog, which no light gets into, and storms. Now you know everything.' }
  ];
  var helpAt = 0, helpDone = false;
  var practice = createStage($('help-field'), $('help-field'), function (e) {
    var h = HELP[helpAt];
    if (helpDone || e.type !== 'taught') return;
    helpDone = true;
    $('help-text').textContent = h.done;
  });

  function showHelp(i) {
    var h = HELP[i];
    helpAt = i;
    helpDone = false;
    $('help-back').disabled = i === 0;
    $('help-step').textContent = (i + 1) + ' of ' + HELP.length;
    $('help-topic').textContent = h.title;
    $('help-text').textContent = h.text;
    $('help-next').textContent = i < HELP.length - 1 ? 'Next' : !$('app').hidden ? 'Back to the game' : saved ? 'Done' : 'Play an easy game';
    practice.stop();
    practice.open(E.lesson(h.scene));
    practice.play();
    $('dlg-help').focus();
  }
  function openHelp() {
    var d = $('dlg-help');
    if (d.open) return;
    pause();
    d.showModal();
    d.tabIndex = -1;
    showHelp(0);
  }

  // ---------------------------------------------------------------- Input

  var KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var stage = $('dlg-help').open ? practice : main;
    if (stage === main && !$('app').hidden && !e.repeat && (e.code === 'KeyP' || e.code === 'Escape')) {
      if (main.running) pause(); else resume();
      return;
    }
    var key = KEYS[e.code];
    if (!key || !stage.running) return;
    e.preventDefault(); // these could scroll the page
    stage.keys[key] = true;
    wakeSound();
  });
  document.addEventListener('keyup', function (e) {
    var key = KEYS[e.code];
    if (key) main.keys[key] = practice.keys[key] = false;
  });
  // A button that was clicked would otherwise be pressed again by Space.
  document.addEventListener('click', function (e) {
    wakeSound();
    if (e.detail > 0 && main.running && document.activeElement) document.activeElement.blur();
  });

  $('go-home').addEventListener('click', goHome);
  $('end-home').addEventListener('click', goHome);
  $('end-go').addEventListener('click', function () {
    if (main.state.over) begin(E.newGame(main.state.level)); else resume();
  });
  $('continue').addEventListener('click', function () {
    // Still open: go on from the very same moment. Otherwise from the start of the night.
    if (main.state && !main.state.over) { view('game'); resume(); main.draw(); } else begin(E.newGame(saved.level, saved));
  });
  $('pause').addEventListener('click', pause);
  $('sound').addEventListener('click', function () {
    soundOn = !soundOn;
    store(SOUND, soundOn);
    showSound();
  });
  $('help').addEventListener('click', openHelp);
  $('home-help').addEventListener('click', openHelp);
  $('help-close').addEventListener('click', function () { $('dlg-help').close(); });
  $('help-back').addEventListener('click', function () { if (helpAt > 0) showHelp(helpAt - 1); });
  $('help-next').addEventListener('click', function () {
    if (helpAt < HELP.length - 1) { showHelp(helpAt + 1); return; }
    $('dlg-help').close();
    if (!$('app').hidden) resume();
    else if (!saved) begin(E.newGame('easy'));
  });
  $('dlg-help').addEventListener('close', function () { practice.stop(); });

  // A call, another app or another tab: nothing may go on unseen.
  function leave() {
    pause();
    practice.keys = {};
    practice.finger = null;
    practice.target = undefined;
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) leave(); });
  window.addEventListener('blur', leave);
  window.addEventListener('pagehide', leave);
  window.addEventListener('breaktime', leave); // see src/shared/break.js

  // ---------------------------------------------------------------- Start

  var kept = load(SAVE), scores = load(BEST);
  if (E.validSave(kept)) saved = kept;
  Object.keys(LEVELS).forEach(function (k) {
    if (scores && Number.isSafeInteger(scores[k]) && scores[k] > 0) best[k] = scores[k];
  });
  $('hint').textContent = mouse ? 'Move the mouse or press the left and right arrow keys to turn the beam. P pauses.'
    : 'Slide a finger to turn the beam.';
  showSound();
  goHome();

  // Offline use needs a web address; a copy opened as a file is offline already.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* plays online only */ });
    });
  }
})();
