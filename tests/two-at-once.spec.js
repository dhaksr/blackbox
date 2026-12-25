import { test, expect } from '@playwright/test';

const errors = new WeakMap();
test.beforeEach(({ page }) => {
  const list = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
});
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });

// Both start in the top left corner. Sun has a wall on its right, and Moon a hole two squares below.
const side = (start, home, more = {}) => ({ start, home, holes: [], right: [], down: [], ...more });
const PUZZLE = { n: 4, mirror: false, sides: [side(0, 6, { right: [0] }), side(0, 7, { holes: [8] })] };
const save = (more = {}) => ({ v: 1, level: 'easy', puzzle: PUZZLE, path: [], hints: 0, counted: false, perfect: false, ...more });

/** Opens the page with a chosen save, written once. */
async function open(page, game) {
  await page.addInitScript((g) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (g) localStorage.setItem('twoatonce.game', typeof g === 'string' ? g : JSON.stringify(g));
  }, game);
  await page.goto('./two-at-once.html');
}
/** Opens the page and goes on with a game that has one swipe made: down, to 4 and 4. */
async function play(page, more) {
  await open(page, save({ path: ['down'], ...more }));
  await tap(page, page.locator('#continue'));
}
const tap = async (page, loc) => ((await page.evaluate(() => navigator.maxTouchPoints > 0)) ? loc.tap() : loc.click());
const keys = async (page, ...list) => { for (const k of list) await page.keyboard.press('Arrow' + k); };

/** The squares the two stand on, as drawn, once they have stopped. */
async function expectAt(page, at, box = '#boards') {
  await expect.poll(() => page.locator(box + ' .board').evaluateAll((boards) => boards.map((b) => {
    const l = b.querySelector('.layer').getBoundingClientRect(), r = b.querySelector('.who').getBoundingClientRect();
    return Math.round((r.top - l.top) / r.height) * Math.round(l.width / r.width) + Math.round((r.left - l.left) / r.width);
  }))).toEqual(at);
}
/** A finger drag, sent as the browser would. */
async function swipe(page, dx, dy, from = '#boards .sun') {
  await page.locator(from).evaluate((el, [dx, dy]) => {
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const target = document.elementFromPoint(x, y);
    const send = (type, k) => target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, isPrimary: true, pointerId: 5, pointerType: 'touch', button: type === 'pointermove' ? -1 : 0,
      clientX: x + dx * k, clientY: y + dy * k
    }));
    send('pointerdown', 0);
    for (let k = 1; k <= 5; k++) send('pointermove', k / 5);
    send('pointerup', 1);
  }, [dx, dy]);
}

test('opens on a start page with three levels', async ({ page }) => {
  await open(page);
  await expect(page.locator('#dlg-help')).toBeHidden();
  await expect(page.locator('#continue')).toBeHidden();
  await expect(page.locator('#all-games')).toHaveAttribute('href', 'index.html');
  for (const [level, n, least, most] of [['easy', 4, 6, 8], ['medium', 5, 11, 14], ['hard', 6, 16, 20]]) {
    await expect(page.locator(`[data-level="${level}"]`)).toContainText(`${n} × ${n}`);
    await tap(page, page.locator(`[data-level="${level}"]`));
    await expect(page.locator('#boards .board')).toHaveCount(2);
    const fewest = Number(await page.locator('#fewest').textContent());
    expect(fewest >= least && fewest <= most).toBe(true);
    await tap(page, page.locator('#go-home'));
  }
});

test('how to play goes forward and back, and is played by hand', async ({ page }) => {
  await open(page);
  await tap(page, page.locator('#home-help'));
  const help = page.locator('#dlg-help'), text = page.locator('#help-text'), next = page.locator('#help-next');
  const cut = () => help.evaluate((d) => d.scrollWidth > d.clientWidth || d.scrollHeight > d.clientHeight);
  await expect(help).toBeFocused();
  await expect(page.locator('#help-back')).toBeDisabled();
  await swipe(page, 60, 0, '#help-boards .moon');
  await expect(text).toContainText('Both moved');
  await expectAt(page, [5, 5], '#help-boards');
  expect(await cut()).toBe(false);
  await tap(page, next);
  await keys(page, 'Right');
  await expect(text).toContainText('stopped Sun');
  await expectAt(page, [3, 4], '#help-boards');
  expect(await cut()).toBe(false);
  await tap(page, page.locator('#help-back'));
  await expect(page.locator('#help-topic')).toHaveText('One swipe, two moves');
  await tap(page, next);
  await tap(page, next);
  expect(await cut()).toBe(false);
  await keys(page, 'Right');
  await expect(text).toContainText('Moon fell');
  await tap(page, next);
  await keys(page, 'Up', 'Right'); // Moon falls on the second
  await expect(text).toContainText('Oops');
  await keys(page, 'Up'); // starts over, and moves
  await expectAt(page, [3, 0], '#help-boards');
  // The rest of the shortest way, worked out by the game's own rules.
  const rest = await page.evaluate(() => window.TwoAtOnce.solve({ n: 3, mirror: false, sides: [
    { start: 6, home: 2, holes: [4], right: [], down: [] }, { start: 3, home: 2, holes: [1], right: [], down: [] }] }, [3, 0]));
  await keys(page, ...rest.map((d) => d[0].toUpperCase() + d.slice(1)));
  await expect(text).toContainText('Both home!');
  await tap(page, next);
  await keys(page, 'Left');
  await expect(text).toContainText('Moon went right');
  await expectAt(page, [3, 5], '#help-boards');
  expect(await cut()).toBe(false);
  await tap(page, next);
  await expect(help).toBeHidden();
  await expect(page.locator('#swipes')).toHaveText('0');
  await expect(page.locator('#boards .board')).toHaveCount(2);
});

test('how to play leaves the game under it alone', async ({ page }) => {
  await play(page);
  await tap(page, page.locator('#help'));
  await keys(page, 'Right');
  await tap(page, page.locator('#help-close'));
  await expectAt(page, [4, 4]);
  await expect(page.locator('#swipes')).toHaveText('1');
});

test('a swipe is one move, its main direction counts, and it may start on the text', async ({ page }) => {
  await play(page);
  await swipe(page, 150, 40);
  await expectAt(page, [5, 5]);
  await swipe(page, -10, -120, '#status');
  await expectAt(page, [1, 1]);
  await swipe(page, 8, 8); // a tap that wobbles
  await expect(page.locator('#swipes')).toHaveText('3');
  await swipe(page, -120, 0); // the wall stops Sun
  await expectAt(page, [1, 0]);
  await expect(page.locator('#status')).toHaveText('A wall stopped Sun.');
});

test('a swipe that moves nobody is not counted', async ({ page }) => {
  await play(page);
  await keys(page, 'Left');
  await expect(page.locator('#status')).toContainText('not counted');
  await expect(page.locator('#swipes')).toHaveText('1');
});

test('a fall stops the game until it is undone', async ({ page }) => {
  await play(page);
  await keys(page, 'Down');
  await expect(page.locator('#status')).toContainText('Moon fell!');
  await expect(page.locator('#hint')).toBeDisabled();
  await expect(page.locator('#boards .moon .who')).toHaveClass(/fallen/);
  await keys(page, 'Right');
  await expect(page.locator('#swipes')).toHaveText('2');
  await page.reload();
  await tap(page, page.locator('#continue'));
  await expect(page.locator('#hint')).toBeDisabled();
  await tap(page, page.locator('#undo'));
  await expectAt(page, [4, 4]);
  await expect(page.locator('#boards .moon .who')).not.toHaveClass(/fallen/);
  await tap(page, page.locator('#restart'));
  await expectAt(page, [0, 0]);
  await expect(page.locator('#undo')).toBeDisabled();
});

test('hints lead home, and the win is recorded once', async ({ page }) => {
  await play(page);
  const status = page.locator('#status');
  for (let i = 0; i < 20 && await page.locator('#won').isHidden(); i++) {
    await tap(page, page.locator('#hint'));
    await expect(status).toHaveText(/(Swipe|Press the) (up|down|left|right)/);
    const dir = (await status.textContent()).match(/up|down|left|right/)[0];
    await keys(page, dir[0].toUpperCase() + dir.slice(1));
  }
  await expect(status).toContainText('Both home in');
  await expectAt(page, [6, 7]);
  await tap(page, page.locator('#go-home'));
  await expect(page.locator('#continue')).toBeHidden();
  await expect(page.locator('[data-level="easy"]')).toHaveText(/Won 1$/);
});

test('solving in the fewest swipes is perfect, also on a second try', async ({ page }) => {
  await open(page, save({ path: ['right'], puzzle: { n: 4, mirror: false, sides: [side(0, 3, { down: [0] }), side(4, 7)] } }));
  await tap(page, page.locator('#continue'));
  await tap(page, page.locator('#restart'));
  await keys(page, 'Right', 'Right', 'Left', 'Right', 'Right');
  await expect(page.locator('#status')).toHaveText('Both home in 5 swipes! It can be done in 3.');
  await keys(page, 'Left'); // over: nothing moves
  await expectAt(page, [3, 7]);
  await tap(page, page.locator('#retry'));
  await keys(page, 'Right', 'Right', 'Right');
  await expect(page.locator('#status')).toContainText('Perfect');
  await expect(page.locator('#retry')).toBeHidden();
  await tap(page, page.locator('#next'));
  await expect(page.locator('#swipes')).toHaveText('0');
  await tap(page, page.locator('#go-home'));
  await expect(page.locator('[data-level="easy"]')).toHaveText(/Won 1, 1 perfect$/);
});

test('swipes faster than the animation end in the right place', async ({ page }) => {
  await play(page);
  await page.evaluate(() => {
    const list = ['ArrowRight', 'ArrowUp', 'ArrowRight', 'ArrowLeft'];
    for (let i = 0; i < 200; i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: list[i % 4], bubbles: true }));
  });
  const at = await page.evaluate(() => {
    const g = JSON.parse(localStorage.getItem('twoatonce.game'));
    return g.path.reduce((a, d) => window.TwoAtOnce.step(g.puzzle, a, d), g.puzzle.sides.map((s) => s.start));
  });
  await expectAt(page, at);
});

for (const [name, bad] of Object.entries({
  'not JSON': '{oops', 'no puzzle': save({ puzzle: null }), 'impossible path': save({ path: ['down', 'down', 'down'] }),
  'unknown swipe': save({ path: ['sideways'] }), 'bad count': save({ hints: -1 })
})) {
  test(`a damaged save is ignored: ${name}`, async ({ page }) => {
    await open(page, bad);
    await expect(page.locator('#continue')).toBeHidden();
    await tap(page, page.locator('[data-level="medium"]'));
    await expect(page.locator('#boards .board')).toHaveCount(2);
  });
}

test('plays without storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  await page.goto('./two-at-once.html');
  await tap(page, page.locator('[data-level="easy"]'));
  await tap(page, page.locator('#hint'));
  await expect(page.locator('#status')).toContainText('away');
});

test('everything fits the screen, and buttons are big enough to tap', async ({ page }) => {
  await open(page);
  await tap(page, page.locator('[data-level="hard"]'));
  const check = () => page.evaluate(() => {
    const out = [], d = document.documentElement;
    if (d.scrollWidth > innerWidth) out.push('wider than the screen');
    if (d.scrollHeight > innerHeight) out.push(`taller than the screen: ${d.scrollHeight} > ${innerHeight}`);
    document.querySelectorAll('header button, #panel .row:not([hidden]) button').forEach((b) => {
      if (b.getBoundingClientRect().height < 44) out.push('small button ' + b.textContent);
      if (b.scrollWidth > b.clientWidth) out.push('cut off: ' + b.textContent);
    });
    return out;
  });
  expect(await check()).toEqual([]);
  await tap(page, page.locator('#hint'));
  expect(await check()).toEqual([]);
});

test('screen readers get both mazes, and buttons in place of swipes', async ({ page }) => {
  await play(page);
  await expect(page.locator('#boards .moon')).toHaveAttribute('aria-label',
    "Moon's maze, 4 by 4. Moon is at row 2, column 1. up free, right free, down hole, left wall. Home is at row 2, column 4. Holes: row 3, column 1.");
  await page.locator('#panel').getByRole('button', { name: 'Right', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expectAt(page, [5, 5]);
});

test('opens offline after one visit, with the game kept', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright cannot switch WebKit service workers offline; tests/webdriver.mjs does this');
  await play(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await keys(page, 'Right');
  await context.setOffline(true);
  await page.goto('./two-at-once.html');
  await tap(page, page.locator('#continue'));
  await expectAt(page, [5, 5]);
});
