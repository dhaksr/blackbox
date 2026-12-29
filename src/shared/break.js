// The nudge to take a break. The build adds it to the home page (settings only)
// and to every game. Time counts across all games, and only while playing.
(function () {
  'use strict';
  var SETTINGS = 'break.settings', TIME = 'break.time';
  var MINUTE = 60000;
  var AWAY = 5 * MINUTE;      // so long without playing was a break already
  var THINKING = 2 * MINUTE;  // so long without a tap still counts as playing
  var SNOOZE = 5 * MINUTE;
  var PATIENCE = 3 * MINUTE;  // how long an arcade game may go on until its next wave
  var EVERY = [10, 20, 30, 45, 60, 90], LENGTH = [2, 5, 10, 15];

  // {min} is how long they played and {game} what. "again" is for after "5 more minutes".
  var WHO = {
    cat: {
      name: 'The cat', face: '🐱',
      lines: [
        'You have been staring at that screen for {min} minutes. I have been staring at you. Only one of us is worth looking at.',
        'I pushed your glass off the table a while ago. You didn\'t even look up. Is {game} really that good?',
        'Even I stop playing to sleep for sixteen hours. Get up and stretch. I can show you how.',
        'That screen must be nice and warm by now. Up you get, it\'s my turn to sit on it.'
      ],
      again: [
        'Five more minutes, you said. I say that too, and then I sleep until Thursday.',
        'Still here? I have had two naps and a snack since we last spoke.'
      ]
    },
    auntie: {
      name: 'Auntie', face: '👩‍🍳',
      lines: [
        '{min} minutes already! Have you eaten?',
        'Sitting curled up like a prawn for {min} minutes. Stand up! Straighten your back!',
        'My neighbour\'s son also played {game} all day. Now he is a doctor. But still, get up.',
        'Keep staring like that and your eyes will turn square. Do you know how hard it is to find square glasses?'
      ],
      again: [
        'Five more minutes, you said. Since then I have cooked, cleaned and called three relatives.',
        'Still playing? The food is getting cold. What food? The food you are getting up to make.'
      ]
    },
    robot: {
      name: 'The robot', face: '🤖',
      lines: [
        'BEEP. Human has not moved for {min} minutes. Checking if human is furniture.',
        'Your blinking is 40% below normal. I made that number up, but please blink.',
        'I have worked out every possible move in {game}. The best one is standing up.',
        'Battery report. Screen: fine. You: running on hope and half a biscuit. Please recharge.'
      ],
      again: [
        'Five minutes have passed. I counted every second. I have no hobbies.',
        'Snooze noted. Changing your file from "player" to "houseplant".'
      ]
    }
  };
  var TIPS = [
    'Look at something far away. The fridge counts.',
    'Drink some water. The glass is wherever you left it.',
    'Stretch like nobody is watching. If somebody is, stretch more.',
    'Go to a window and check that outside is still there.',
    'Stand up. Sit down. Congratulations, that was exercise.',
    'Roll your shoulders. Ignore the crunchy noise.',
    'Say hello to a person, a pet or a plant.'
  ];

  function $(id) { return document.getElementById('break' + (id ? '-' + id : '')); }
  /** Not with Math.random, which is kept for the game so that a bug report can be replayed. */
  function pick(list, not) {
    var rest = list.filter(function (x) { return x !== not; });
    return rest[crypto.getRandomValues(new Uint32Array(1))[0] % rest.length];
  }

  // Storage can be missing or full; then it is remembered for this page only.
  var memory = {};
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)) || memory[key]; } catch (e) { return memory[key]; }
  }
  function store(key, value) {
    memory[key] = value;
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* not saved */ }
  }

  function settings() {
    var s = load(SETTINGS) || {};
    return {
      on: s.on !== false,
      every: EVERY.indexOf(s.every) < 0 ? 30 : s.every,
      length: LENGTH.indexOf(s.length) < 0 ? 5 : s.length,
      who: s.who === 'own' || Object.prototype.hasOwnProperty.call(WHO, s.who) ? s.who : 'any',
      words: typeof s.words === 'string' ? s.words.slice(0, 140) : ''
    };
  }

  /** played: so far, in ms; at: when last; due: when a snooze ends, in ms played. */
  function time() {
    var t = load(TIME), now = Date.now();
    if (!t || !(t.played >= 0) || !(t.at <= now) || now - t.at > AWAY) return { played: 0, at: now, due: 0 };
    return { played: t.played, at: t.at, due: t.due > 0 ? t.due : 0 };
  }
  function restart() { store(TIME, { played: 0, at: Date.now(), due: 0 }); }

  // --------------------------------------------------------------- Dialog

  var box = $(), trial = false, ends = 0, opened = 0, tip = '', tipAt = 0, last = '';

  function open(view) {
    // Real-time games pause on this; computer players wait.
    window.dispatchEvent(new Event('breaktime'));
    $('nudge').hidden = view !== 'nudge';
    $('settings').hidden = view !== 'settings';
    box.setAttribute('aria-labelledby', view === 'nudge' ? 'break-title' : 'break-settings-title');
    ends = 0;
    if (!box.open) box.showModal();
    // Not on a button, which a key held for the game would press.
    box.focus();
    box.scrollTop = 0;
  }

  function nudge(isTrial) {
    var s = settings(), t = time(), who = s.who, line, by;
    trial = isTrial;
    if (who === 'own' && s.words.trim()) {
      by = { name: 'You', face: '💌' };
      line = s.words.trim();
    } else {
      if (!WHO[who]) who = pick(Object.keys(WHO));
      by = WHO[who];
      last = line = pick(t.due && !trial ? by.again : by.lines, last);
      line = line.replace('{min}', Math.max(1, trial ? s.every : Math.round(t.played / MINUTE)))
        .replace('{game}', document.getElementById('app') ? document.title : 'that game');
    }
    $('face').textContent = by.face;
    $('title').textContent = by.name === 'You' ? 'You told me to say this' : by.name + ' says';
    $('text').textContent = line;
    $('clock').hidden = true;
    $('go').textContent = 'Fine, I\'ll take a break';
    $('later').textContent = '5 more minutes';
    $('later').hidden = $('change').hidden = false;
    $('go').hidden = false;
    open('nudge');
    opened = Date.now();
  }

  function rest() {
    if (!trial) restart();
    ends = Date.now() + settings().length * MINUTE;
    tipAt = 0;
    $('face').textContent = '☕';
    $('title').textContent = 'Off you go';
    $('clock').hidden = false;
    $('go').hidden = true;
    $('later').textContent = 'I\'m back early';
    $('change').hidden = true;
    box.focus();
    countDown();
  }
  function countDown() {
    if (!ends) return;
    var now = Date.now(), left = Math.ceil((ends - now) / 1000);
    if (left > 0) {
      $('clock').textContent = Math.floor(left / 60) + ':' + ('0' + left % 60).slice(-2);
      if (now - tipAt < 20000) return;
      tipAt = now;
      $('text').textContent = tip = pick(TIPS, tip);
      return;
    }
    ends = 0;
    $('face').textContent = '🎉';
    $('title').textContent = 'You did it!';
    $('text').textContent = 'A whole break. The game missed you, but it would never say so.';
    $('clock').hidden = true;
    $('later').textContent = 'Back to it';
  }

  /** "5 more minutes", and also "I'm back" once the break has begun. */
  function later() {
    var t = time();
    if (!trial && !$('go').hidden && t.played) {
      t.due = t.played + SNOOZE;
      store(TIME, t);
    }
    if (trial) showSettings(); else box.close();
  }

  // ------------------------------------------------------------- Settings

  function fill(select, list) {
    list.forEach(function (o) { select.add(new Option(o[1], o[0])); });
  }
  function minutes(n) { return [n, n + ' minutes']; }
  fill($('every'), EVERY.map(minutes));
  fill($('length'), LENGTH.map(minutes));
  fill($('who'), [['any', 'Surprise me']].concat(Object.keys(WHO).map(function (k) { return [k, WHO[k].name]; }), [['own', 'Me, in my own words']]));

  function showOptions() {
    $('options').hidden = !$('on').checked;
    $('own').hidden = $('who').value !== 'own';
  }
  function showSettings() {
    var s = settings();
    $('on').checked = s.on;
    ['every', 'length', 'who', 'words'].forEach(function (k) { $(k).value = s[k]; });
    showOptions();
    open('settings');
  }
  function save() {
    var before = settings();
    store(SETTINGS, {
      on: $('on').checked, every: Number($('every').value), length: Number($('length').value), who: $('who').value, words: $('words').value
    });
    // Otherwise a shorter time could nudge at once.
    if (before.on !== $('on').checked || before.every !== Number($('every').value)) restart();
    showOptions();
  }
  ['on', 'every', 'length', 'who'].forEach(function (k) { $(k).addEventListener('change', save); });
  $('words').addEventListener('input', save);
  $('try').addEventListener('click', function () { nudge(true); });
  $('done').addEventListener('click', function () { box.close(); });

  // A tap meant for the game may land on a nudge that has just come up.
  function early() { return !$('nudge').hidden && !trial && Date.now() - opened < 700; }
  $('go').addEventListener('click', function () { if (!early()) rest(); });
  $('later').addEventListener('click', function () { if (!early()) later(); });
  $('change').addEventListener('click', function () { if (!early()) showSettings(); });
  box.addEventListener('cancel', function (e) {
    if ($('nudge').hidden || e.target !== box) return;
    e.preventDefault();
    if (!early()) later();
  });
  box.addEventListener('close', function () { ends = 0; });
  document.querySelectorAll('[data-break]').forEach(function (b) { b.addEventListener('click', showSettings); });

  // The game must not hear what is typed or tapped here.
  ['keydown', 'keyup'].forEach(function (type) {
    window.addEventListener(type, function (e) { if (box.open) e.stopPropagation(); }, true);
  });
  ['pointerdown', 'touchstart'].forEach(function (type) {
    box.addEventListener(type, function (e) { e.stopPropagation(); }, { passive: true });
  });

  // ----------------------------------------------------------------- Time

  setInterval(countDown, 500);
  document.addEventListener('visibilitychange', countDown);

  var app = document.getElementById('app'), pauseButton = document.getElementById('pause');
  if (!app) return; // the home page

  var input = Date.now(), ticked = input, held = false;
  ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'keydown'].forEach(function (type) {
    window.addEventListener(type, function () {
      input = Date.now();
      if (type === 'pointerdown') held = true;
      if (type === 'pointerup' || type === 'pointercancel') held = false;
    }, { capture: true, passive: true });
  });

  /** How long the nudge is overdue, in ms played; negative if it isn't. */
  function overdue(s, t) { return t.played - (t.due || s.every * MINUTE); }

  setInterval(function () {
    var now = Date.now(), passed = Math.max(0, Math.min(2000, now - ticked)), s = settings();
    ticked = now;
    if (!s.on || window.REPLAY || document.hidden || document.querySelector('dialog[open]')) return;
    var t = time();
    if (!app.hidden && now - input < THINKING) {
      t.played += passed;
      t.at = now;
      store(TIME, t);
    }
    var late = overdue(s, t), running = pauseButton && !app.hidden && !pauseButton.disabled;
    if (late < 0) return;
    // Between two moves, or if an arcade game is running, between two waves.
    if (running ? late > PATIENCE : !held && now - input > 1500) nudge(false);
  }, 1000);

  // Arcade games send this at the start of each wave.
  window.addEventListener('lull', function () {
    var s = settings();
    if (s.on && !window.REPLAY && !document.querySelector('dialog[open]') && overdue(s, time()) >= 0) nudge(false);
  });
})();
