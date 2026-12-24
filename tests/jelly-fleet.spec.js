import { test, expect } from '@playwright/test';

const errors = new WeakMap();
test.beforeEach(async ({ page }) => {
  const list = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
});
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });

/** Opens the game; window.sky is then the sky being played, for looking at and arranging. */
async function open(page, storage = {}) {
  await page.addInitScript((storage) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
    }
    document.addEventListener('DOMContentLoaded', () => {
      if (!window.JellyFleet) return; // another page
      const step = window.JellyFleet.step;
      window.JellyFleet.step = (s, ...rest) => { window.sky = s; return step(s, ...rest); };
    });
  }, storage);
  await page.goto('./jelly-fleet.html');
}
const saved = (more) => ({ 'jellyfleet.game': JSON.stringify({ v: 1, level: 'easy', wave: 3, score: 700, lives: 2, ...more }) });
const sky = (page, read) => page.evaluate(read);
async function start(page, level = 'easy') {
  await page.locator(`[data-level="${level}"]`).click();
  await expect.poll(() => sky(page, () => !!window.sky)).toBe(true);
}
/** A finger, sent as the browser would. */
async function finger(page, css, type, fx, fy, id = 5) {
  await page.locator(css).evaluate((el, [type, fx, fy, id]) => {
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', button: type === 'pointermove' ? -1 : 0,
      clientX: r.left + r.width * fx, clientY: r.top + r.height * fy
    }));
  }, [type, fx, fy, id]);
}

test('opens on its own first page, with levels and How to play', async ({ page }) => {
  await open(page);
  await expect(page.locator('#home')).toBeVisible();
  await expect(page.locator('#app')).toBeHidden();
  await expect(page.locator('#dlg-help')).toBeHidden();
  await expect(page.locator('#continue')).toBeHidden();
  await expect(page.locator('#levels b')).toHaveText(['Easy', 'Medium', 'Hard']);
  await page.locator('#all-games').click();
  await expect(page).toHaveTitle('Offline Games');
});

test('the sky, the score and the buttons fit the screen', async ({ page }) => {
  await open(page, saved({ wave: 12, score: 123450, lives: 6 }));
  await page.locator('#continue').click();
  for (const id of ['#field', '#counts', '#pause', '#sound', '#help']) await expect(page.locator(id)).toBeInViewport({ ratio: 1 });
  const over = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]);
  expect(over[0]).toBeLessThanOrEqual(0);
  expect(over[1]).toBeLessThanOrEqual(0);
  const shape = await page.locator('#field').evaluate((c) => [c.clientHeight / c.clientWidth, c.height / c.width]);
  expect(shape[0]).toBeCloseTo(1.25, 1);
  expect(shape[1]).toBeCloseTo(1.25, 1);
});

test('a finger steers and fires, also below the sky, and a second one is ignored', async ({ page }) => {
  await open(page);
  await start(page);
  await finger(page, '#counts', 'pointerdown', 0.5, 0.5);
  await finger(page, '#field', 'pointerdown', 0.9, 0.5, 6);
  await finger(page, '#field', 'pointermove', 0.1, 0.5, 6);
  expect(await sky(page, () => window.sky.ship.x)).toBe(80);
  await finger(page, '#counts', 'pointermove', 0.75, 0.5);
  await expect.poll(() => sky(page, () => window.sky.ship.x)).toBeGreaterThan(100);
  await expect.poll(async () => Number(await page.locator('#score').textContent())).toBeGreaterThan(0);
  await finger(page, '#counts', 'pointerup', 0.75, 0.5);
  await expect.poll(() => sky(page, () => window.sky.shots.length)).toBe(0);
});

test('keys steer, fire and pause', async ({ page, isMobile }) => {
  test.skip(isMobile, 'keyboards');
  await open(page);
  await start(page);
  await page.keyboard.down('ArrowLeft');
  await expect.poll(() => sky(page, () => window.sky.ship.x)).toBeLessThan(40);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.down('Space');
  await expect.poll(() => sky(page, () => window.sky.shots.length)).toBeGreaterThan(0);
  await page.keyboard.up('Space');
  await page.keyboard.press('p');
  await expect(page.locator('#end-title')).toHaveText('Paused');
  await page.keyboard.press('p');
  await expect(page.locator('#end')).toBeHidden();
  // Space must not press a button that was clicked before.
  await page.locator('#sound').click();
  await expect(page.locator('#sound')).toHaveText('Sound: off');
  await page.keyboard.press('Space');
  await expect(page.locator('#sound')).toHaveText('Sound: off');
});

test('leaving the page pauses, and nothing moves until Resume', async ({ page }) => {
  await open(page);
  await start(page);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.locator('#end-title')).toHaveText('Paused');
  const time = await sky(page, () => window.sky.time);
  await page.waitForTimeout(300);
  expect(await sky(page, () => window.sky.time)).toBe(time);
  await page.locator('#end-go').click();
  await expect(page.locator('#end')).toBeHidden();
  await expect.poll(() => sky(page, () => window.sky.time)).toBeGreaterThan(time);
});

test('Back keeps the moment, and a new visit continues from the start of the wave', async ({ page }) => {
  await open(page, saved());
  await expect(page.locator('#continue')).toHaveText('Continue your easy game, wave 3');
  await page.locator('#continue').click();
  await expect(page.locator('#score')).toHaveText('700');
  await expect(page.locator('#lives')).toHaveText('2');
  await expect.poll(() => sky(page, () => !!window.sky)).toBe(true);
  await page.evaluate(() => { window.sky.score = 720; window.sky.mark = true; });
  await page.locator('#go-home').click();
  await page.locator('#continue').click();
  await expect(page.locator('#end')).toBeHidden();
  expect(await sky(page, () => [window.sky.mark, window.sky.score])).toEqual([true, 720]);
  await page.reload();
  await page.locator('#continue').click();
  await expect(page.locator('#score')).toHaveText('700');
});

test('the last life ends the game, keeps the best score and offers another', async ({ page }) => {
  await open(page, saved({ lives: 1 }));
  await page.locator('#continue').click();
  await expect.poll(() => sky(page, () => !!window.sky)).toBe(true);
  await page.evaluate(() => { const s = window.sky; s.intro = 0; s.drops = [{ x: s.ship.x, y: s.ship.y, vx: 0 }]; });
  await expect(page.locator('#end-title')).toHaveText('Game over');
  await expect(page.locator('#end-text')).toHaveText('You scored 700 and reached wave 3. That is your best on Easy.');
  await page.locator('#end-go').click();
  await expect(page.locator('#wave')).toHaveText('1');
  await expect(page.locator('#best')).toHaveText('700');
  await page.locator('#go-home').click();
  await expect(page.locator('[data-level="easy"] small')).toContainText('Best: 700');
});

test('clearing the sky brings the next wave and saves it', async ({ page }) => {
  await open(page);
  await start(page, 'hard');
  await page.evaluate(() => { window.sky.intro = 0; window.sky.fleet = []; });
  await expect(page.locator('#wave')).toHaveText('2');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('jellyfleet.game')))).toMatchObject({ level: 'hard', wave: 2 });
});

test('How to play: every step can be tried, goes back, and leads into a game', async ({ page }) => {
  await open(page);
  await page.locator('#home-help').click();
  const next = page.locator('#help-next'), text = page.locator('#help-text');
  await expect(next).toBeInViewport({ ratio: 1 });
  await finger(page, '#help-field', 'pointerdown', 0.5, 0.8);
  await expect.poll(() => sky(page, () => window.sky.fleet.length)).toBe(2);
  await finger(page, '#help-field', 'pointermove', 0.24, 0.8);
  await expect.poll(() => sky(page, () => window.sky.fleet.length)).toBe(1);
  await finger(page, '#help-field', 'pointermove', 0.74, 0.8);
  await expect(text).toContainText('That is all there is to steering');
  await finger(page, '#help-field', 'pointerup', 0.74, 0.8);
  await next.click();
  await expect(text).toContainText('The reef took it', { timeout: 10000 });
  await page.locator('#help-back').click();
  await expect(page.locator('#help-topic')).toHaveText('Steer and fire');
  await next.click();
  await next.click();
  await expect.poll(() => sky(page, () => window.sky.fleet.length)).toBe(5);
  await page.evaluate(() => { window.sky.shots = window.sky.fleet.map((j) => ({ x: j.x, y: j.y, vx: 0 })); });
  await expect(text).toContainText('Clear the sky');
  await next.click();
  await expect.poll(() => sky(page, () => !!window.sky.snail)).toBe(true);
  await page.evaluate(() => { window.sky.gift = { x: window.sky.ship.x, y: 80, kind: 'triple' }; });
  await expect(text).toContainText('A gift is');
  await expect(next).toHaveText('Play an easy game');
  await next.click();
  await expect(page.locator('#app')).toBeVisible();
  await expect(page.locator('#wave')).toHaveText('1');
});

test('How to play during a game pauses it and returns to it', async ({ page }) => {
  await open(page);
  await start(page);
  await page.evaluate(() => { window.sky.mark = true; });
  await page.locator('#help').click();
  await page.locator('#help-close').click();
  await expect(page.locator('#end-title')).toHaveText('Paused');
  await page.locator('#end-go').click();
  await expect.poll(() => sky(page, () => window.sky.mark)).toBe(true);
});

test('plays on when saves are damaged, storage is blocked or sound is missing', async ({ page }) => {
  await page.addInitScript(() => {
    delete window.AudioContext;
    delete window.webkitAudioContext;
    if (location.hash) Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  await open(page, { 'jellyfleet.game': '{"v":1,"level":"constructor"}', 'jellyfleet.best': '[["x"]]', 'jellyfleet.sound': 'x{' });
  await expect(page.locator('#continue')).toBeHidden();
  await start(page);
  await page.goto('./');
  await page.goto('./jelly-fleet.html#blocked');
  await start(page, 'medium');
  await expect(page.locator('#lives')).toHaveText('3');
});
