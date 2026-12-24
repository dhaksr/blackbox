// Plays the games in a real installed browser through its WebDriver, including
// offline: the web server is shut down and the page must still open.
//   node tests/webdriver.mjs safari       real Safari, on a Mac
//   node tests/webdriver.mjs iphone       Safari in the iPhone Simulator, on a Mac
//   node tests/webdriver.mjs webkitgtk    WebKit on Linux (webkit2gtk-driver)
import { spawn } from 'node:child_process';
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
 * Presses a button as soon as it can be pressed. A simulated iPhone may report a
 * tap done that the page never got: then the next try is a touch at that place.
 */
async function click(css) {
  let why = 'disabled', tries = 0;
  await until('press ' + css, async () => {
    if (await js('const e = document.querySelector(arguments[0]); return !!e && !!e.disabled', css)) return false;
    try {
      const el = Object.values(await wd('POST', `/session/${session}/element`, { using: 'css selector', value: css }))[0];
      await js(`window.heard = [];
        if (!window.listening) for (const t of ['touchstart', 'pointerdown', 'click']) {
          window.listening = true;
          addEventListener(t, (e) => window.heard.push(t + ' on ' + (e.target.id || e.target.tagName) + ' at ' + Math.round(e.clientX) + ',' + Math.round(e.clientY)), true);
        }`);
      if (tries++ % 2 === 0) await wd('POST', `/session/${session}/element/${el}/click`, {});
      else await touch(css);
      for (let i = 0; i < 12; i++) {
        // Nothing to ask means that the tap opened another page.
        const heard = await js('return window.heard || ["click"]');
        if (heard.some((h) => h.startsWith('click'))) return true;
        why = 'the page heard ' + (heard.join(', ') || 'nothing');
        await sleep(250);
      }
      console.log(`tap ${tries} on ${css} was lost, ${why}. ` + await js(`const r = document.querySelector(arguments[0]).getBoundingClientRect();
        const v = window.visualViewport, on = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return JSON.stringify({ button: [r.left, r.top, r.width, r.height], page: [innerWidth, innerHeight, scrollY], seen: [v.width, v.height, v.scale, v.offsetTop],
          shown: document.visibilityState, focus: document.hasFocus(), there: on && (on.id || on.tagName) })`, css));
      return false;
    } catch (e) { why = e.message; return false; }
  }).catch((e) => { throw new Error(`${e.message} (${why})`); });
}
async function touch(css) {
  const [x, y] = await js(`const r = document.querySelector(arguments[0]).getBoundingClientRect();
    return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]`, css);
  await wd('POST', `/session/${session}/actions`, { actions: [{
    type: 'pointer', id: 'finger', parameters: { pointerType: which === 'iphone' ? 'touch' : 'mouse' },
    actions: [{ type: 'pointerMove', duration: 0, x, y }, { type: 'pointerDown', button: 0 }, { type: 'pause', duration: 80 }, { type: 'pointerUp', button: 0 }]
  }] });
}
const text = (css) => js('return document.querySelector(arguments[0])?.textContent', css);
async function until(what, fn) {
  for (let i = 0; i < 60; i++) {
    if (await fn()) return;
    await sleep(250);
  }
  throw new Error('Timed out: ' + what);
}
/** Waits until an element's text is, or for a pattern matches, what it should be. */
async function shows(css, want) {
  let got;
  await until(`${css} shows ${want}`, async () => {
    got = await text(css);
    return want instanceof RegExp ? want.test(got) : got === want;
  }).catch((e) => { throw new Error(`${e.message} (${got})`); });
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

  await go(URL_);
  assert.equal(await js('return document.getElementById("home").hidden'), false);
  await click('#home-help');
  await click('#help-board [data-laser="1"]');
  await shows('#help-text', /came out opposite/);
  await click('#help-close');
  step('home page and tutorial respond');

  await js(`localStorage.setItem('blackbox.game', JSON.stringify({ v: 1, level: 'easy', balls: [6, 13, 20],
    guesses: [], marks: [24], fired: [], revealed: 0, mistakes: 0, state: 'playing', flagged: -1 }))`);
  await go(URL_);
  await click('#continue');
  await click('#board [data-laser="1"]');
  await shows('#board [data-laser="1"]', 'H');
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
  await shows('#board [data-laser="1"]', 'H');
  step('opens with the server off, game kept');

  for (const c of [6, 13, 20]) await click(`#board [data-cell="${c}"]`);
  await click('#check');
  await shows('#status', /Solved with 1 laser!/);
  step('solved offline');

  await click('#go-home');
  await click('[data-level="hard"]');
  await until('hard board', async () => await js('return document.querySelectorAll("#board .cell").length') === 100);
  const over = await js('return document.documentElement.scrollWidth - innerWidth');
  assert.ok(over <= 0, 'hard board fits the width');
  step('hard board fits');

  await go(HOME + '2048.html');
  await js(`localStorage.setItem('2048.game', JSON.stringify({ v: 1, board: [2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    score: 0, state: 'playing', kept: false, prev: null }))`);
  await go(HOME + '2048.html');
  const [x, y] = await js(`const r = document.getElementById('board').getBoundingClientRect();
    return [Math.round(r.left + r.width / 4), Math.round(r.top + r.height / 2)]`);
  await wd('POST', `/session/${session}/actions`, { actions: [{
    type: 'pointer', id: 'finger', parameters: { pointerType: which === 'iphone' ? 'touch' : 'mouse' },
    actions: [
      { type: 'pointerMove', duration: 0, x, y }, { type: 'pointerDown', button: 0 },
      { type: 'pointerMove', duration: 200, x: x + 120, y: y + 10 }, { type: 'pointerUp', button: 0 }
    ]
  }] });
  await until('2048 swipe', async () => (await text('#score')) === '4');
  assert.equal(await js('return JSON.parse(localStorage.getItem("2048.game")).board[3]'), 4);
  await go(HOME + '2048.html');
  await shows('#score', '4');
  step('2048 opens, swipes and keeps its game with the server off');

  await go(HOME + 'jelly-fleet.html');
  await click('[data-level="easy"]');
  await until('the sky opens', () => js('return !document.getElementById("app").hidden'));
  const [fx, fy] = await js(`const r = document.getElementById('field').getBoundingClientRect();
    return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height * .8)]`);
  await wd('POST', `/session/${session}/actions`, { actions: [{
    type: 'pointer', id: 'finger', parameters: { pointerType: which === 'iphone' ? 'touch' : 'mouse' },
    actions: [
      { type: 'pointerMove', duration: 0, x: fx, y: fy }, { type: 'pointerDown', button: 0 },
      { type: 'pointerMove', duration: 200, x: fx + 12, y: fy }, { type: 'pause', duration: 5000 }, { type: 'pointerUp', button: 0 }
    ]
  }] });
  await shows('#score', /[1-9]/); // holding the pointer pops jellies
  await click('#pause');
  await shows('#end-title', 'Paused');
  step('Jelly Fleet opens, fires and pauses with the server off');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  if (session) await wd('DELETE', `/session/${session}`).catch(() => {});
  driver.kill();
  server.close();
  setTimeout(() => process.exit(), 500);
}
