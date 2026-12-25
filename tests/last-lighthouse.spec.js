import { test, expect } from '@playwright/test';

const errors = new WeakMap();
test.beforeEach(async ({ page }) => {
  const list = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
});
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });

/** Opens the game; window.sea is then the sea being played, for looking at and arranging. */
async function open(page, storage = {}) {
  await page.addInitScript((storage) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
    }
    document.addEventListener('DOMContentLoaded', () => {
      if (!window.LastLighthouse) return; // another page
      const step = window.LastLighthouse.step;
      window.LastLighthouse.step = (s, ...rest) => { window.sea = s; return step(s, ...rest); };
    });
  }, storage);
  await page.goto('./last-lighthouse.html');
}
const saved = (more) => ({ 'lighthouse.game': JSON.stringify({ v: 1, level: 'easy', night: 3, score: 700, lives: 2, ...more }) });
const sea = (page, read) => page.evaluate(read);
async function start(page, level = 'easy') {
  await page.locator(`[data-level="${level}"]`).click();
  await expect.poll(() => sea(page, () => !!window.sea)).toBe(true);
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

test('the sea, the score and the buttons fit the screen', async ({ page }) => {
  await open(page, saved({ night: 12, score: 123450, lives: 6 }));
  await page.locator('#continue').click();
  for (const id of ['#field', '#counts', '#pause', '#sound', '#go-home', '#help']) await expect(page.locator(id)).toBeInViewport({ ratio: 1 });
  const over = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]);
  expect(over[0]).toBeLessThanOrEqual(0);
  expect(over[1]).toBeLessThanOrEqual(0);
  const shape = await page.locator('#field').evaluate((c) => [c.clientHeight / c.clientWidth, c.height / c.width]);
  expect(shape[0]).toBeCloseTo(1.25, 1);
  expect(shape[1]).toBeCloseTo(1.25, 1);
});

test('a finger points the beam, also from under the sea, and a second one is ignored', async ({ page }) => {
  await open(page);
  await start(page);
  await finger(page, '#field', 'pointerdown', 0.9, 0.3);
  // From the lamp at (80, 188) to (144, 60).
  await expect.poll(() => sea(page, () => window.sea.angle)).toBeCloseTo(Math.atan2(64, 128), 1);
  await finger(page, '#field', 'pointerdown', 0.1, 0.3, 6);
  await finger(page, '#field', 'pointermove', 0.1, 0.3, 6);
  await page.waitForTimeout(200);
  expect(await sea(page, () => window.sea.angle)).toBeGreaterThan(0.3);
  await finger(page, '#field', 'pointerup', 0.9, 0.3);
  // Lifting the finger leaves the beam where it is.
  await page.waitForTimeout(100);
  expect(await sea(page, () => window.sea.angle)).toBeGreaterThan(0.3);
  // Under the sea, only left and right count: below the lamp is straight up.
  await finger(page, '#play', 'pointerdown', 0.5, 0.5);
  await finger(page, '#field', 'pointermove', 0.5, 1.1);
  await expect.poll(() => sea(page, () => window.sea.angle)).toBeCloseTo(0, 1);
});

test('the mouse turns the beam without a press', async ({ page, isMobile }) => {
  test.skip(isMobile, 'mice');
  await open(page);
  await start(page);
  const r = await page.locator('#field').boundingBox();
  await page.mouse.move(r.x + r.width * 0.1, r.y + r.height * 0.5);
  await expect.poll(() => sea(page, () => window.sea.angle)).toBeLessThan(-0.5);
  await page.mouse.move(r.x + r.width * 0.9, r.y + r.height * 0.5);
  await expect.poll(() => sea(page, () => window.sea.angle)).toBeGreaterThan(0.5);
});

test('keys turn the beam and pause', async ({ page, isMobile }) => {
  test.skip(isMobile, 'keyboards');
  await open(page);
  await start(page);
  await page.keyboard.down('ArrowLeft');
  await expect.poll(() => sea(page, () => window.sea.angle)).toBeLessThan(-0.5);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.down('d');
  await expect.poll(() => sea(page, () => window.sea.angle)).toBeGreaterThan(0.5);
  await page.keyboard.up('d');
  await page.keyboard.press('p');
  await expect(page.locator('#end-title')).toHaveText('Paused');
  await page.keyboard.press('p');
  await expect(page.locator('#end')).toBeHidden();
  await page.locator('#sound').click();
  await expect(page.locator('#sound')).toHaveText('Sound: off');
});

test('leaving the page pauses, and nothing moves until Resume', async ({ page }) => {
  await open(page);
  await start(page);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.locator('#end-title')).toHaveText('Paused');
  const time = await sea(page, () => window.sea.time);
  await page.waitForTimeout(300);
  expect(await sea(page, () => window.sea.time)).toBe(time);
  await page.locator('#end-go').click();
  await expect(page.locator('#end')).toBeHidden();
  await expect.poll(() => sea(page, () => window.sea.time)).toBeGreaterThan(time);
});

test('Back keeps the moment, and a new visit continues from the start of the night', async ({ page }) => {
  await open(page, saved());
  await expect(page.locator('#continue')).toHaveText('Continue your easy game, night 3');
  await page.locator('#continue').click();
  await expect(page.locator('#score')).toHaveText('700');
  await expect(page.locator('#lives')).toHaveText('2');
  await expect.poll(() => sea(page, () => !!window.sea)).toBe(true);
  await page.evaluate(() => { window.sea.score = 720; window.sea.mark = true; });
  await page.locator('#go-home').click();
  await page.locator('#continue').click();
  await expect(page.locator('#end')).toBeHidden();
  expect(await sea(page, () => [window.sea.mark, window.sea.score])).toEqual([true, 720]);
  await page.reload();
  await page.locator('#continue').click();
  await expect(page.locator('#score')).toHaveText('700');
});

test('the last life ends the game, keeps the best score and offers another', async ({ page }) => {
  await open(page, saved({ lives: 1 }));
  await page.locator('#continue').click();
  await expect.poll(() => sea(page, () => !!window.sea)).toBe(true);
  await page.evaluate(() => {
    const s = window.sea, r = s.rocks[0];
    s.intro = 0;
    s.ships = [window.LastLighthouse.ship('boat', r.x, r.y - r.r)];
  });
  await expect(page.locator('#end-title')).toHaveText('Game over');
  await expect(page.locator('#end-text')).toHaveText('You scored 700 and reached night 3. That is your best on Easy.');
  await page.locator('#end-go').click();
  await expect(page.locator('#night')).toHaveText('1');
  await expect(page.locator('#best')).toHaveText('700');
  await page.locator('#go-home').click();
  await expect(page.locator('[data-level="easy"] small')).toContainText('Best: 700');
});

test('the end of a night brings the next and saves it', async ({ page }) => {
  await open(page);
  await start(page, 'hard');
  await page.evaluate(() => { window.sea.intro = 0; window.sea.queue = []; window.sea.ships = []; });
  await expect(page.locator('#night')).toHaveText('2');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lighthouse.game')))).toMatchObject({ level: 'hard', night: 2, score: 50 });
});

test('How to play: every step can be tried, goes back, and leads into a game', async ({ page }) => {
  test.setTimeout(60000);
  await open(page);
  await page.locator('#home-help').click();
  const next = page.locator('#help-next'), text = page.locator('#help-text');
  await expect(next).toBeInViewport({ ratio: 1 });
  // Follow the ship with a finger until it is home.
  await expect.poll(() => sea(page, () => window.sea && window.sea.lesson)).toBe('guide');
  await finger(page, '#help-field', 'pointerdown', 0.4, 0.3);
  await expect(text).toContainText('Home!', { timeout: 15000 });
  await finger(page, '#help-field', 'pointerup', 0.4, 0.3);
  await next.click();
  await expect(page.locator('#help-topic')).toHaveText('Don\'t forget the others');
  await page.locator('#help-back').click();
  await expect(page.locator('#help-topic')).toHaveText('Guide a ship home');
  for (const [scene, done] of [['two', 'whole trick'], ['pirate', 'Pirate gone'], ['flare', 'lights the whole sea']]) {
    await next.click();
    await expect.poll(() => sea(page, () => window.sea.lesson)).toBe(scene);
    // The practice sea as a good player would leave it.
    await page.evaluate(() => { window.sea.bottle = null; window.sea.ships = []; });
    await expect(text).toContainText(done);
  }
  await expect(next).toHaveText('Play an easy game');
  await next.click();
  await expect(page.locator('#app')).toBeVisible();
  await expect(page.locator('#night')).toHaveText('1');
});

test('How to play during a game pauses it and returns to it', async ({ page }) => {
  await open(page);
  await start(page);
  await page.evaluate(() => { window.sea.mark = true; });
  await page.locator('#help').click();
  await page.locator('#help-close').click();
  await expect(page.locator('#end-title')).toHaveText('Paused');
  await page.locator('#end-go').click();
  await expect.poll(() => sea(page, () => window.sea.mark)).toBe(true);
});

test('plays on when saves are damaged, storage is blocked or sound is missing', async ({ page }) => {
  await page.addInitScript(() => {
    delete window.AudioContext;
    delete window.webkitAudioContext;
    if (location.hash) Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  await open(page, { 'lighthouse.game': '{"v":1,"level":"constructor"}', 'lighthouse.best': '[["x"]]', 'lighthouse.sound': 'x{' });
  await expect(page.locator('#continue')).toBeHidden();
  await start(page);
  await page.goto('./');
  await page.goto('./last-lighthouse.html#blocked');
  await start(page, 'medium');
  await expect(page.locator('#lives')).toHaveText('3');
});
