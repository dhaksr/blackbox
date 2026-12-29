(function () {
  'use strict';
  var E = window.JellyFleet;
  var LEVELS = E.LEVELS, W = E.W;
  var SAVE = 'jellyfleet.game';
  var BEST = 'jellyfleet.best';
  var SOUND = 'jellyfleet.sound';
  var TICK = 1 / 120; // seconds of play per step, however often the screen refreshes
  var GIFT_NAMES = { triple: 'Triple shot', slow: 'Slow jellies', bubble: 'Bubble: takes one hit' };
  var COLORS = { 1: '#ff8fb1', 2: '#7fd8e8', 3: '#c3a6ff', 4: '#9be08a', 5: '#ff9d5c', snail: '#ffe08a' };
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
    shoot: function () { note('triangle', 620, 280, 0.08, 0.05); },
    pop: function () { note('sine', 260, 900, 0.1, 0.16); },
    dent: function () { note('square', 180, 140, 0.05, 0.04); },
    blocked: function () { note('triangle', 150, 90, 0.08, 0.1); },
    snail: function () { note('sine', 440, 520, 0.15, 0.07); note('sine', 520, 440, 0.15, 0.07, 0.16); },
    gift: function () { [523, 659, 784].forEach(function (f, i) { note('sine', f, f * 1.01, 0.14, 0.12, i * 0.08); }); },
    burst: function () { note('sine', 700, 200, 0.15, 0.14); },
    hurt: function () { note('sawtooth', 240, 55, 0.45, 0.12); },
    clear: function () { [392, 523, 659, 784].forEach(function (f, i) { note('triangle', f, f * 1.01, 0.16, 0.12, i * 0.1); }); },
    over: function () { [330, 262, 196].forEach(function (f, i) { note('triangle', f, f * 0.98, 0.3, 0.14, 0.4 + i * 0.22); }); }
  };

  // -------------------------------------------------------------- Drawing

  function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }

  function drawJelly(c, j, time) {
    var w = j.w, h = j.h, legs = j.kind === 5 ? 7 : j.kind === 3 ? 3 : 4, i, x;
    var wave = Math.sin(time * 5 + j.x / 9), rim = j.kind === 2 ? 0 : h * 0.08;
    c.save();
    c.translate(j.x, j.y);
    c.strokeStyle = c.fillStyle = COLORS[j.kind];
    c.lineWidth = j.kind === 5 ? 2 : 1.3;
    c.lineCap = 'round';
    c.beginPath();
    for (i = 0; i < legs; i++) {
      x = -w * 0.36 + w * 0.72 * i / (legs - 1);
      c.moveTo(x, rim);
      c.quadraticCurveTo(x + (i % 2 ? 1 : -1) * wave * w * 0.12, h * 0.28, x + (i % 2 ? -1 : 1) * wave * w * 0.06, h * 0.48);
    }
    c.stroke();
    // The hood: round, squarish or pointed, so that kinds differ by more than colour.
    c.beginPath();
    c.moveTo(-w / 2, rim);
    if (j.kind === 2) {
      c.lineTo(-w / 2, -h * 0.25);
      c.quadraticCurveTo(-w / 2, -h / 2, -w * 0.25, -h / 2);
      c.lineTo(w * 0.25, -h / 2);
      c.quadraticCurveTo(w / 2, -h / 2, w / 2, -h * 0.25);
    } else if (j.kind === 3) {
      c.quadraticCurveTo(-w * 0.4, -h * 0.2, 0, -h / 2);
      c.quadraticCurveTo(w * 0.4, -h * 0.2, w / 2, rim);
    } else {
      c.bezierCurveTo(-w / 2, -h * 0.68, w / 2, -h * 0.68, w / 2, rim);
    }
    c.lineTo(w / 2, rim);
    c.closePath();
    c.fill();
    if (j.kind === 4 && j.hp > 1) { // the shell
      c.strokeStyle = '#f4fbe9';
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(-w / 2, -h * 0.1);
      c.bezierCurveTo(-w * 0.45, -h * 0.72, w * 0.45, -h * 0.72, w / 2, -h * 0.1);
      c.stroke();
    }
    c.fillStyle = '#141826';
    var eye = j.kind === 5 ? 1.8 : 0.9;
    circle(c, -w * 0.17, -h * 0.12, eye);
    circle(c, w * 0.17, -h * 0.12, eye);
    if (j.kind === 5) { // crown, and how much she can still take
      c.fillStyle = '#ffe08a';
      c.beginPath();
      [[-7, -9], [-8, -15], [-3.5, -12], [0, -16], [3.5, -12], [8, -15], [7, -9]].forEach(function (p) { c.lineTo(p[0], p[1]); });
      c.fill();
      c.fillStyle = '#ffffff40';
      c.fillRect(-12, 13, 24, 1.6);
      c.fillStyle = '#ffe08a';
      c.fillRect(-12, 13, 24 * j.hp / E.KINDS[5].hp, 1.6);
    }
    c.restore();
  }

  function drawSnail(c, s, time) {
    c.save();
    c.translate(s.x, s.y + Math.sin(time * 4) * 0.6);
    c.scale(s.dir, 1);
    c.fillStyle = '#b8e0c2';
    c.beginPath();
    c.moveTo(-8, 4.5);
    c.quadraticCurveTo(0, 1, 4, 2);
    c.quadraticCurveTo(4, -3, 6.5, -2.5);
    c.quadraticCurveTo(9.5, -1, 7, 4.5);
    c.fill();
    c.strokeStyle = '#b8e0c2';
    c.lineWidth = 0.7;
    c.beginPath();
    c.moveTo(6, -2); c.lineTo(5.6, -5); c.moveTo(7.3, -2); c.lineTo(8.6, -4.8);
    c.stroke();
    c.fillStyle = COLORS.snail;
    circle(c, -1.5, -0.8, 4.4);
    c.strokeStyle = '#a0692a';
    c.beginPath();
    c.arc(-1.5, -0.8, 2.6, 0, 4.6);
    c.arc(-1, -0.6, 1.1, 4.6, 8);
    c.stroke();
    c.restore();
  }

  function drawGift(c, g) {
    c.save();
    c.translate(g.x, g.y);
    c.fillStyle = '#fffdf8';
    c.fillRect(-4.5, -4.5, 9, 9);
    c.fillStyle = c.strokeStyle = '#b3261e';
    c.lineWidth = 1.2;
    c.lineCap = 'round';
    c.beginPath();
    if (g.kind === 'triple') { c.moveTo(0, 2.6); c.lineTo(0, -2.6); c.moveTo(-1.2, 2.6); c.lineTo(-2.8, -1.8); c.moveTo(1.2, 2.6); c.lineTo(2.8, -1.8); }
    else if (g.kind === 'slow') { c.arc(0, 0, 2.8, 0, 7); c.moveTo(0, -1.6); c.lineTo(0, 0); c.lineTo(1.2, 0.6); }
    else { c.arc(0, 0, 2.8, 0, 7); c.moveTo(-1.2, -0.6); c.arc(-0.2, -0.2, 1.1, 3.4, 4.6); }
    c.stroke();
    c.restore();
  }

  function drawShip(c, s) {
    if (s.over) return;
    // Blinks while nothing can hurt it.
    if (s.ship.safe && !calm.matches && Math.floor(s.ship.safe * 8) % 2) return;
    c.save();
    c.translate(s.ship.x, s.ship.y);
    if (s.ship.safe && calm.matches) c.globalAlpha = 0.5;
    c.fillStyle = '#ffb52e';
    c.beginPath();
    [[0, -5.5], [2.4, -1], [6.5, 1], [6.5, 4.5], [-6.5, 4.5], [-6.5, 1], [-2.4, -1]].forEach(function (p) { c.lineTo(p[0], p[1]); });
    c.fill();
    c.fillStyle = '#141826';
    circle(c, 0, 1, 1.5);
    if (s.bubble) {
      c.strokeStyle = '#bfe9ff';
      c.lineWidth = 0.9;
      c.beginPath();
      c.arc(0, 0, 9, 0, 7);
      c.stroke();
    }
    c.restore();
  }

  var STARS = [];
  for (var n = 0; n < 45; n++) STARS.push([(n * 61.8) % W, (n * 37.3 + (n * n * 7) % 53) % E.H, n % 3 ? 0.4 : 0.7]);

  /**
   * A canvas with a sky on it: draws it, steers it and keeps it running.
   * area: the element in which a finger steers. onEvent: told what happened.
   */
  function createStage(canvas, area, onEvent) {
    var c = canvas.getContext('2d');
    var stage = { state: null, running: false, keys: {}, finger: null };
    var sparks = [], words = [], last = 0, frame = 0, left = 0;

    function fit() {
      // Twice the pixels is sharp enough, and keeps old phones quick.
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
    }

    function effects(e) {
      if (e.points) words.push({ x: e.x, y: e.y, text: '+' + e.points, life: 0.7 });
      if (e.type === 'gift') words.push({ x: W / 2, y: stage.state.height * 0.6, text: GIFT_NAMES[e.kind], life: 1.4, big: true });
      if (e.type === 'landed') words.push({ x: W / 2, y: stage.state.height * 0.5, text: 'They got down!', life: 1.4, big: true });
      var count = { pop: 8, hurt: 18, burst: 12, blocked: 4, dent: 3 }[e.type] || 0;
      if (calm.matches) return;
      for (var i = 0; i < count; i++) {
        var a = Math.random() * 6.3, v = 12 + Math.random() * 30;
        sparks.push({
          x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.45,
          color: e.type === 'pop' ? COLORS[e.kind] : e.type === 'blocked' ? '#8fa3c8' : '#ffb52e'
        });
      }
    }

    function draw() {
      var s = stage.state;
      if (!s) return;
      fit();
      var k = canvas.width / W;
      c.setTransform(k, 0, 0, k, 0, 0);
      c.clearRect(0, 0, W, s.height);
      c.fillStyle = '#ffffff55';
      STARS.forEach(function (p) { c.fillRect(p[0], p[1], p[2], p[2]); });
      c.fillStyle = '#8fa3c8';
      s.reefs.forEach(function (b) { c.fillRect(b.x - 2, b.y - 2, 4.05, 4.05); });
      s.fleet.forEach(function (j) { drawJelly(c, j, calm.matches ? 0 : s.time); });
      if (s.snail) drawSnail(c, s.snail, s.time);
      if (s.gift) drawGift(c, s.gift);
      c.fillStyle = '#ffe08a';
      s.shots.forEach(function (b) { c.fillRect(b.x - 0.7, b.y - 2.5, 1.4, 5); });
      c.fillStyle = '#ff7a6b';
      s.drops.forEach(function (d) {
        c.beginPath();
        c.moveTo(d.x, d.y - 3.2);
        c.quadraticCurveTo(d.x + 3, d.y + 2.4, d.x, d.y + 2.4);
        c.quadraticCurveTo(d.x - 3, d.y + 2.4, d.x, d.y - 3.2);
        c.fill();
      });
      drawShip(c, s);
      sparks.forEach(function (p) {
        c.globalAlpha = Math.max(0, p.life / 0.45);
        c.fillStyle = p.color;
        c.fillRect(p.x - 0.8, p.y - 0.8, 1.6, 1.6);
      });
      c.textAlign = 'center';
      words.forEach(function (p) {
        c.globalAlpha = Math.max(0, Math.min(1, p.life * 3));
        c.fillStyle = '#fff';
        c.font = (p.big ? '700 9px' : '600 6px') + ' system-ui, sans-serif';
        c.fillText(p.text, Math.max(10, Math.min(W - 10, p.x)), p.y);
      });
      c.globalAlpha = 1;
      if (s.intro > 0) {
        c.fillStyle = '#fff';
        c.font = '700 14px system-ui, sans-serif';
        c.fillText('Wave ' + s.wave, W / 2, s.height * 0.6);
      }
      // How long a gift still lasts.
      [['triple', E.TRIPLE, '#ffe08a'], ['slow', E.SLOW, '#8cc8f0']].forEach(function (g, i) {
        if (!s[g[0]]) return;
        c.fillStyle = g[2];
        c.fillRect(0, s.height - 1.5 - i * 2, W * s[g[0]] / g[1], 1.5);
      });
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
      var k = stage.keys;
      if (stage.finger) return { fire: true, target: stage.finger.target };
      return { fire: !!k.fire, dir: (k.right ? 1 : 0) - (k.left ? 1 : 0) };
    }

    stage.open = function (state) { stage.state = state; sparks = []; words = []; draw(); };
    stage.play = function () {
      if (stage.running) return;
      stage.running = true;
      last = performance.now();
      left = 0;
      if (!frame) frame = requestAnimationFrame(loop);
    };
    stage.stop = function () { stage.running = false; stage.keys = {}; stage.finger = null; };
    stage.draw = draw;

    // The ship moves as far as the finger does, wherever the finger is, so the
    // thumb needn't cover it.
    area.addEventListener('pointerdown', function (e) {
      if (!stage.running || stage.finger || e.button !== 0 || e.target.closest('button')) return;
      stage.finger = { id: e.pointerId, x: e.clientX, target: stage.state.ship.x };
    });
    window.addEventListener('pointermove', function (e) {
      var f = stage.finger;
      if (!f || e.pointerId !== f.id) return;
      // Slightly more than the finger, to reach both sides without lifting it.
      f.target += (e.clientX - f.x) * W / canvas.clientWidth * 1.15;
      f.target = Math.max(E.SHIP.w / 2, Math.min(W - E.SHIP.w / 2, f.target));
      f.x = e.clientX;
    });
    ['pointerup', 'pointercancel'].forEach(function (type) {
      window.addEventListener(type, function (e) {
        if (stage.finger && e.pointerId === stage.finger.id) stage.finger = null;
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

  var saved = null; // where a new visit would continue: the start of the latest wave
  var best = {};
  var main = createStage($('field'), $('play'), function (e) {
    var s = main.state;
    if (e.type === 'wave') { checkpoint(); say('Wave ' + s.wave); window.dispatchEvent(new Event('lull')); }
    if (e.type === 'hurt' && !s.over) say(s.lives + (s.lives === 1 ? ' life left' : ' lives left'));
    if (e.type === 'over') gameOver();
    if (e.type !== 'shoot') showCounts();
  });

  function say(text) { $('status').textContent = text; }
  function showCounts() {
    var s = main.state;
    $('score').textContent = s.score;
    $('wave').textContent = s.wave;
    $('lives').textContent = s.lives;
    $('best').textContent = Math.max(best[s.level] || 0, s.score);
  }
  function checkpoint() {
    var s = main.state;
    saved = { v: 1, level: s.level, wave: s.wave, score: s.score, lives: s.lives };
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
    say(LEVELS[state.level].name + ' game, wave ' + state.wave);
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
    box('Paused', 'Wave ' + main.state.wave + ', score ' + main.state.score + '.', 'Resume');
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
    box('Game over', 'You scored ' + s.score + ' and reached wave ' + s.wave + '.' +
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
    if (saved) $('continue').textContent = 'Continue your ' + LEVELS[saved.level].name.toLowerCase() + ' game, wave ' + saved.wave;
    $('home-help').classList.toggle('primary', !saved && !Object.keys(best).length);
    $('new-note').textContent = saved ? 'This replaces the game you are playing.' : '';
    $('levels').replaceChildren.apply($('levels'), Object.keys(LEVELS).map(function (k) {
      var b = document.createElement('button'), name = document.createElement('b'), info = document.createElement('small');
      b.type = 'button';
      b.dataset.level = k;
      name.textContent = LEVELS[k].name;
      info.textContent = { easy: 'Slow jellies, 5 lives', medium: 'Quicker, 3 lives', hard: 'Fast, more drops, 3 lives' }[k] +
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
    { title: 'Steer and fire', scene: 'steer',
      text: mouse ? 'Move with the left and right arrow keys and hold Space to fire. Or hold the mouse button down and move. Pop the three jellies.'
        : 'Slide a finger over the sky to steer. Your ship fires for as long as you touch. Pop the three jellies.',
      done: 'That is all there is to steering. ' + (mouse ? 'P pauses the game.' : 'You needn\'t touch the ship itself, so your thumb never hides it.') },
    { title: 'Watch out for drops', scene: 'reef', until: 'blocked',
      text: 'A red drop costs you a life. Hide under the reef and let it take one.',
      done: 'The reef took it, but each drop wears a piece away. Your own shots go straight through the reef.' },
    { title: 'Before they land', scene: 'fleet',
      text: 'The fleet drifts sideways, sinks at each edge, and speeds up as it shrinks. If it reaches you, you lose a life. Pop them all.',
      done: 'Clear the sky to reach the next wave. Jellies in white shells need two hits, and every fifth wave brings a queen.' },
    { title: 'Shoot the snail', scene: 'snail', until: 'gift',
      text: 'Now and then a snail crosses the top with a gift. Hit it, then catch what falls.',
      done: 'A gift is a triple shot, slow jellies or a bubble that takes one hit. Now you know everything!' }
  ];
  var helpAt = 0, helpDone = false;
  var practice = createStage($('help-field'), $('help-field'), function (e) {
    var h = HELP[helpAt];
    if (helpDone || (h.until ? e.type !== h.until : practice.state.fleet.length)) return;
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
    $('dlg-help').focus(); // so that Space fires, and doesn't press Next again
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

  var KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'fire', ArrowUp: 'fire', KeyW: 'fire' };

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var stage = $('dlg-help').open ? practice : main;
    if (stage === main && !$('app').hidden && !e.repeat && (e.code === 'KeyP' || e.code === 'Escape')) {
      if (main.running) pause(); else resume();
      return;
    }
    var key = KEYS[e.code];
    if (!key || !stage.running) return;
    if (e.code === 'Space' && e.target.closest && e.target.closest('button')) return; // presses that button
    e.preventDefault(); // these would scroll the page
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
    // Still open: go on from the very same moment. Otherwise from the start of the wave.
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
  $('hint').textContent = mouse ? 'Arrow keys to steer, Space to fire, P to pause. Or hold the mouse button and move.'
    : 'Slide a finger to steer. Touching fires.';
  showSound();
  goHome();

  // Offline use needs a web address; a copy opened as a file is offline already.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* plays online only */ });
    });
  }
})();
