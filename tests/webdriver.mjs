// Plays the game in a real installed browser through its WebDriver, including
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
    caps: { browserName: 'safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceType': 'iPhone' }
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
async function click(css) {
  const el = await wd('POST', `/session/${session}/element`, { using: 'css selector', value: css });
  await wd('POST', `/session/${session}/element/${Object.values(el)[0]}/click`, {});
}
const text = (css) => js('return document.querySelector(arguments[0]).textContent', css);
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
  const created = await wd('POST', '/session', { capabilities: { alwaysMatch: drv.caps } }, 280000);
  session = created.sessionId;
  console.log(`${created.capabilities.browserName} ${created.capabilities.browserVersion}`);

  await go(URL_);
  assert.equal(await js('return document.getElementById("home").hidden'), false);
  await click('#home-help');
  await click('#help-board [data-laser="1"]');
  assert.match(await text('#help-text'), /came out opposite/);
  await click('#help-close');
  step('home page and tutorial respond');

  await js(`localStorage.setItem('blackbox.game', JSON.stringify({ v: 1, level: 'easy', balls: [6, 13, 20],
    guesses: [], marks: [24], fired: [], revealed: 0, mistakes: 0, state: 'playing', flagged: -1 }))`);
  await go(URL_);
  await click('#continue');
  await click('#board [data-laser="1"]');
  assert.equal(await text('#board [data-laser="1"]'), 'H');
  step('laser fires');

  await until('service worker', () => js('return !!navigator.serviceWorker.controller'));
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await assert.rejects(fetch(URL_), 'the server must really be off');
  await go(HOME);
  await click('a[href="black-box.html"]');
  await until('Black Box opens', () => js('return !!document.getElementById("continue")'));
  await click('#continue');
  assert.equal(await text('#board [data-laser="1"]'), 'H');
  step('opens with the server off, game kept');

  for (const c of [6, 13, 20]) await click(`#board [data-cell="${c}"]`);
  await click('#check');
  assert.match(await text('#status'), /Solved with 1 laser!/);
  step('solved offline');

  await click('#go-home');
  await click('[data-level="hard"]');
  const over = await js('return document.documentElement.scrollWidth - innerWidth');
  assert.ok(over <= 0, 'hard board fits the width');
  assert.equal(await js('return document.querySelectorAll("#board .cell").length'), 100);
  step('hard board fits');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  if (session) await wd('DELETE', `/session/${session}`).catch(() => {});
  driver.kill();
  server.close();
  setTimeout(() => process.exit(), 500);
}
