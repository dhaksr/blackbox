// Plays the games in a real installed browser through its WebDriver, including
// offline: the web server is shut down and the page must still open.
//   node tests/webdriver.mjs safari       real Safari, on a Mac
//   node tests/webdriver.mjs iphone       Safari in the iPhone Simulator, on a Mac
//   node tests/webdriver.mjs webkitgtk    WebKit on Linux (webkit2gtk-driver)
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { serve } from './server.js';

const which = process.argv[2] || 'safari';
const DRIVERS = {
  safari: { cmd: 'safaridriver', args: ['-p', '4501'], caps: { browserName: 'safari' } },
  iphone: {
    cmd: 'safaridriver', args: ['-p', '4501'],
    caps: { browserName: 'safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceType': 'iPhone',
      ...(process.env.SIMULATOR && { 'safari:deviceUDID': process.env.SIMULATOR }) }
  },
  webkitgtk: {
    cmd: 'WebKitWebDriver', args: ['--port=4501'],
    caps: { 'webkitgtk:browserOptions': { binary: process.env.MINIBROWSER || '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } }
  }
};
const drv = DRIVERS[which];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const driver = spawn(drv.cmd, drv.args, { stdio: 'inherit' });
const server = await serve(4180);
const HOME = 'http://localhost:4180/blackbox/';
const URL_ = HOME + 'black-box.html';
let session = '';

async function wd(method, path, body, limit = 60000) {
  const res = await fetch(`http://localhost:4501${path}`, {
    method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(limit)
  });
  const { value } = await res.json();
  if (value && value.error) throw new Error(`${path}: ${value.error}: ${value.message}`);
  return value;
}
const js = (script, ...args) => wd('POST', `/session/${session}/execute/sync`, { script, args });
const go = (url) => wd('POST', `/session/${session}/url`, { url });
/**
 * Presses a button as soon as it can be pressed, and checks that the page heard it.
 * On GitHub's Macs, taps that Safari's driver sends to the simulated iPhone can
 * vanish on the way: the page gets no touch at all. The rest is still worth
 * testing there, so after two such taps the script presses the buttons itself,
 * and the result says so. Taps by finger are covered by tests/*.spec.js.
 */
let byScript = !!process.env.BY_SCRIPT;
async function click(css) {
  let why = 'disabled', tries = 0;
  await until('press ' + css, async () => {
    if (await js('const e = document.querySelector(arguments[0]); return !!e && !!e.disabled', css)) return false;
    try {
      const el = Object.values(await wd('POST', `/session/${session}/element`, { using: 'css selector', value: css }))[0];
      if (byScript) {
        await js('document.querySelector(arguments[0]).click()', css);
        return true;
      }
      await js(`window.heard = [];
        if (!window.listening) for (const t of ['touchstart', 'pointerdown', 'click']) {
          window.listening = true;
          addEventListener(t, (e) => window.heard.push(t + ' on ' + (e.target.id || e.target.tagName)), true);
        }`);
      tries++;
      await wd('POST', `/session/${session}/element/${el}/click`, {});
      for (let i = 0; i < 12; i++) {
        // Nothing to ask means that the tap opened another page.
        const heard = await js('return window.heard || ["click"]');
        if (heard.some((h) => h.startsWith('click'))) return true;
        why = 'the page heard ' + (heard.join(', ') || 'nothing');
        await sleep(250);
      }
      console.log(`tap ${tries} on ${css} was lost, ${why}`);
      // A page that got part of a tap is a fault in the page, not a lost tap.
      if (which === 'iphone' && tries === 2 && why.endsWith('nothing')) {
        screenshot();
        byScript = true;
      }
      return false;
    } catch (e) { why = e.message; return false; }
  }).catch((e) => { throw new Error(`${e.message} (${why})`); });
}
/**
 * Whether taps from the driver arrive whole on a page without any of our code.
 * On GitHub's Macs the simulated iPhone can get the start of a tap and no click.
 */
async function tapsArrive() {
  await go(HOME + 'tap-page');
  const el = Object.values(await wd('POST', `/session/${session}/element`, { using: 'css selector', value: '#tap' }))[0];
  for (let i = 1; i <= 3; i++) {
    await wd('POST', `/session/${session}/element/${el}/click`, {});
    await sleep(2000);
    const heard = await js('return heard.splice(0)');
    console.log(`bare page, tap ${i}: ${heard.join(', ') || 'nothing'}`);
    if (heard.includes('click')) return true;
  }
  return false;
}
/** Prints the whole simulated phone, so that a system message covering the page shows. */
function screenshot() {
  spawnSync('xcrun', ['simctl', 'io', process.env.SIMULATOR || 'booted', 'screenshot', '/tmp/phone.png']);
  spawnSync('sips', ['-Z', '700', '-s', 'format', 'jpeg', '-s', 'formatOptions', '50', '/tmp/phone.png', '--out', '/tmp/phone.jpg']);
  try { console.log('phone.jpg ' + readFileSync('/tmp/phone.jpg', 'base64')); } catch (e) { console.log('no picture: ' + e.message); }
}
/** Drags from x, y by dx, dy, then holds for a while. */
async function drag(x, y, dx, dy, hold = 0) {
  if (!byScript) {
    await wd('POST', `/session/${session}/actions`, { actions: [{
      type: 'pointer', id: 'finger', parameters: { pointerType: which === 'iphone' ? 'touch' : 'mouse' },
      actions: [
        { type: 'pointerMove', duration: 0, x, y }, { type: 'pointerDown', button: 0 },
        { type: 'pointerMove', duration: 200, x: x + dx, y: y + dy }, { type: 'pause', duration: hold }, { type: 'pointerUp', button: 0 }
      ]
    }] });
    return;
  }
  const send = (type, px, py) => js(`const [type, x, y] = arguments;
    window.dragged = type === 'pointerdown' ? document.elementFromPoint(x, y) : window.dragged;
    window.dragged.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1,
      pointerType: 'touch', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y }))`, type, px, py);
  await send('pointerdown', x, y);
  await send('pointermove', x + dx, y + dy);
  await sleep(hold);
  await send('pointerup', x + dx, y + dy);
}
const seen = (css, pattern) => until(`${css} shows ${pattern}`, async () => pattern.test(await text(css)));
const text = (css) => js('return document.querySelector(arguments[0])?.textContent ?? ""', css);
async function until(what, fn) {
  for (let i = 0; i < 60; i++) {
    if (await fn()) return;
    await sleep(250);
  }
  throw new Error('Timed out: ' + what);
}
function step(name) { console.log('ok - ' + name); }

try {
  for (let i = 0; ; i++) {
    try { await wd('GET', '/status'); break; } catch (e) { if (i > 90) throw e; await sleep(1000); }
  }
  // On a busy machine Safari in the simulator can miss the driver's one-minute
  // limit for its first start. Nothing has been tested yet, so ask again.
  let created;
  for (let tries = 1; !created; tries++) {
    try {
      created = await wd('POST', '/session', { capabilities: { alwaysMatch: drv.caps } }, 280000);
    } catch (e) {
      if (which !== 'iphone' || tries === 4) throw e;
      console.log(`Safari did not start (${tries}): ${e.message}`);
      await sleep(5000);
    }
  }
  session = created.sessionId;
  console.log(`${created.capabilities.browserName} ${created.capabilities.browserVersion}`);

  if (which === 'iphone' && !byScript && !(await tapsArrive())) byScript = true;

  await go(URL_);
  assert.equal(await js('return document.getElementById("home").hidden'), false);
  await click('#home-help');
  await click('#help-board [data-laser="1"]');
  await seen('#help-text', /came out opposite/);
  await click('#help-close');
  step('home page and tutorial respond');

  await js(`localStorage.setItem('blackbox.game', JSON.stringify({ v: 1, level: 'easy', balls: [6, 13, 20],
    guesses: [], marks: [24], fired: [], revealed: 0, mistakes: 0, state: 'playing', flagged: -1 }))`);
  await go(URL_);
  await click('#continue');
  await click('#board [data-laser="1"]');
  await seen('#board [data-laser="1"]', /^H$/);
  step('laser fires');

  // Installed first, then in charge of the next page that opens. Safari may leave
  // a page that was still loading when the worker started without it.
  let worker = 'not asked';
  await until('service worker installed', async () => {
    worker = await js(`navigator.serviceWorker.getRegistration().then((r) => {
        window.workerState = !r ? 'not registered' : r.active ? r.active.state : r.waiting ? 'waiting' : r.installing ? 'installing' : 'failed';
      }, (e) => { window.workerState = String(e); });
      return window.workerState || 'no answer yet'`);
    return worker === 'activated';
  }).catch((e) => { throw new Error(`${e.message} (${worker})`); });
  await go(URL_);
  await until('service worker in charge', () => js('return !!navigator.serviceWorker.controller'));
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await assert.rejects(fetch(URL_), 'the server must really be off');
  await go(HOME);
  await click('a[href="black-box.html"]');
  await until('Black Box opens', () => js('return !!document.getElementById("continue")'));
  await click('#continue');
  await seen('#board [data-laser="1"]', /^H$/);
  step('opens with the server off, game kept');

  for (const c of [6, 13, 20]) await click(`#board [data-cell="${c}"]`);
  await click('#check');
  await seen('#status', /Solved with 1 laser!/);
  step('solved offline');

  await click('#go-home');
  await click('[data-level="hard"]');
  await until('hard board', () => js('return document.querySelectorAll("#board .cell").length === 100'));
  const over = await js('return document.documentElement.scrollWidth - innerWidth');
  assert.ok(over <= 0, 'hard board fits the width');
  step('hard board fits');

  await go(HOME + '2048.html');
  await js(`localStorage.setItem('2048.game', JSON.stringify({ v: 2, level: 'medium', board: [2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    score: 2, state: 'playing', kept: false, prev: null }))`);
  await go(HOME + '2048.html');
  await click('#home-help');
  await click('#help-close');
  await until('how to play closes', async () => !(await js('return document.getElementById("dlg-help").open')));
  await click('#continue');
  await until('2048 board', () => js('return document.querySelectorAll("#board .tile").length === 2'));
  const [x, y] = await js(`const r = document.getElementById('board').getBoundingClientRect();
    return [Math.round(r.left + r.width / 4), Math.round(r.top + r.height / 2)]`);
  await drag(x, y, 120, 10);
  await until('2048 swipe', async () => (await text('#score')) === '6');
  assert.equal(await js('return JSON.parse(localStorage.getItem("2048.game")).board[3]'), 4);
  await go(HOME + '2048.html');
  await click('#continue');
  await seen('#score', /^6$/);
  step('2048 opens, swipes and keeps its game with the server off');

  await go(HOME + 'rule-breaker.html');
  await js(`localStorage.setItem('rulebreaker.game', JSON.stringify({ v: 1, level: 'easy', law: 'has0', row: [3, 4, -1], at: 2,
    seen: [{ r: [0, 4, 5], k: 'start' }, { r: [3, 4, 5], k: 'start' }], hint: false, mistakes: 0, state: 'playing', quiz: null }))`);
  await go(HOME + 'rule-breaker.html');
  await click('#continue');
  await click('#palette [data-tile="0"]');
  await click('#try');
  await until('the row is accepted', async () => /Accepted/.test(await text('#status')));
  await click('#know');
  for (let i = 1; i <= 6; i++) {
    const orange = await js('return /orange/.test(document.querySelectorAll("#questions .set")[arguments[0]].getAttribute("aria-label"))', i - 1);
    await click(`#questions .question:nth-child(${i}) .say-${orange ? 'yes' : 'no'}`);
  }
  await click('#quiz-check');
  await until('Rule Breaker is won', async () => /cracked it in 1 try!/.test(await text('#status')));
  const fit = await js('return [document.documentElement.scrollWidth - innerWidth, document.querySelectorAll("#evidence .set").length]');
  assert.ok(fit[0] <= 0 && fit[1] === 3, 'Rule Breaker fits the width');
  step('Rule Breaker is solved with the server off');

  await go(HOME + 'jelly-fleet.html');
  await click('[data-level="easy"]');
  const [fx, fy] = await js(`const r = document.getElementById('field').getBoundingClientRect();
    return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height * .8)]`);
  await drag(fx, fy, 12, 0, 5000);
  assert.ok(Number(await text('#score')) > 0, 'holding the pointer pops jellies');
  await click('#pause');
  await seen('#end-title', /^Paused$/);
  step('Jelly Fleet opens, fires and pauses with the server off');

  await go(HOME + 'last-lighthouse.html');
  await click('[data-level="easy"]');
  await until('the first ship is home or lost', async () => {
    const [x, y] = await js(`const r = document.getElementById('field').getBoundingClientRect();
      return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height * .5)]`);
    await drag(x, y, 12, 0, 300);
    return (await text('#score')) !== '0' || (await text('#lives')) !== '5';
  });
  await click('#pause');
  await seen('#end-title', /^Paused$/);
  step('Last Lighthouse opens, plays and pauses with the server off');

  await go(HOME + 'liars-grid.html');
  await click('[data-level="hard"]');
  await click('#hint');
  await seen('#status', /Look only at the numbers in row/);
  await go(HOME + 'liars-grid.html');
  await click('#continue');
  await seen('#counts', /Hints: 1/);
  step("Liar's Grid opens, gives a hint and keeps its game with the server off");
  await go(HOME + 'bluff-the-box.html');
  await js(`localStorage.setItem('bluffthebox.game', JSON.stringify({ v: 1, level: 'easy', hands: [[2, 5, 5], [1, 5, 6], [2, 3, 4], [3, 4, 6]],
    habits: ['honest', 'trusting', 'backwards'], guesses: [null, null, null], first: 3, bids: [{ p: 3, n: 5, f: 5, says: 0 }], called: false,
    stats: [0, 1, 2, 3].map(() => ({ bids: 0, held: 0, turns: 0, calls: 0, same: 0, talkBluff: 0, talkHeld: 0, raiseBluff: 0, jumpBluff: 0, raiseHeld: 0, jumpHeld: 0 })), moves: 1 }))`);
  await go(HOME + 'bluff-the-box.html');
  await click('#continue');
  await click('#call');
  await seen('#status', /There are 3 fives, so it was a bluff. Mo loses a die/);
  await click('#next');
  await until('the other players answer', () => js('return !document.getElementById("next").hidden || !document.getElementById("bid").disabled'));
  step('Bluff the Box opens and plays with the server off');

  await go(HOME + 'two-at-once.html');
  await click('[data-level="hard"]');
  await click('#hint');
  await seen('#status', /home is (1[6-9]|20) swipes away/);
  assert.ok(await js('return document.documentElement.scrollWidth - innerWidth') <= 0, 'Two at Once fits the width');
  await js(`localStorage.setItem('twoatonce.game', JSON.stringify({ v: 1, level: 'easy', path: ['right', 'right'], hints: 0, counted: false, perfect: false,
    puzzle: { n: 4, mirror: false, sides: [0, 4].map((c) => ({ start: c, home: c + 3, holes: [], right: [], down: c ? [] : [0] })) } }))`);
  await go(HOME + 'two-at-once.html');
  await click('#continue');
  const [sx, sy] = await js(`const r = document.querySelector('.board.sun').getBoundingClientRect();
    return [Math.round(r.left + 20), Math.round(r.top + r.height / 2)]`);
  await drag(sx, sy, 80, 5);
  await seen('#status', /Both home in 3 swipes! Perfect/);
  step('Two at Once opens, gives a hint and is won by a swipe with the server off');

  await go(HOME + 'inertia.html');
  await js(`localStorage.setItem('inertia.game', JSON.stringify({ v: 1, level: 'easy', start: 7, target: 6, before: [2], moves: [], booms: 0, hints: 0,
    grid: '.*.....' + 'o.*.o.x' + '.......' + '....*..' + '#.....#' + '.*****.' + '.......' }))`);
  await go(HOME + 'inertia.html');
  await click('#continue');
  const [ix, iy] = await js(`const r = document.getElementById('board').getBoundingClientRect();
    return [Math.round(r.left + r.width / 4), Math.round(r.top + r.height / 2)]`);
  await drag(ix, iy, 100, 8);
  await seen('#status', /You got 1 gem/);
  await click('#hint');
  await seen('#status', /^Go /);
  await go(HOME + 'inertia.html');
  await click('#continue');
  await seen('#counts', /Moves: 1.*Hints: 1/);
  step('Inertia opens, swipes, gives a hint and keeps its game with the server off');

  // An easy puzzle with all but the last three squares of track laid.
  await go(HOME + 'tracks.html');
  await js(`const T = window.Tracks, g = { v: 1, level: 'easy', n: 6, path: [6, 7, 1, 2, 3, 9, 15, 14, 20, 26, 27, 28, 34],
    fixed: [6, 34], marks: Array(36).fill(0), moves: 1, hints: 0, state: 'playing' };
    g.links = T.answer(g).filter((e) => e !== T.edge(6, 26, 1) && e !== T.edge(6, 27, 1));
    localStorage.setItem('tracks.game', JSON.stringify(g))`);
  await go(HOME + 'tracks.html');
  await click('#continue');
  const [tx, ty, wide] = await js(`const r = document.querySelector('#board [data-cell="26"]').getBoundingClientRect();
    return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2), Math.round(r.width * 2)]`);
  await drag(tx, ty, wide, 0);
  await seen('#status', /Solved without a hint!/);
  step('Tracks opens and is solved by a drag with the server off');
  if (byScript) console.log('::warning::Every step passed, but this simulator lost the driver\'s taps, so a script pressed the buttons.');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  if (session) await wd('DELETE', `/session/${session}`).catch(() => {});
  driver.kill();
  server.close();
  setTimeout(() => process.exit(), 500);
}
