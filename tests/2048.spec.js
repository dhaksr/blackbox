import { test, expect } from '@playwright/test';

const errors = new WeakMap();
test.beforeEach(({ page }) => {
  const list = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
});
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });

const START = [2, 2, 0, 0, ...Array(12).fill(0)];
const save = (board, more = {}) => ({ v: 2, level: 'medium', board, score: 2, state: 'playing', kept: false, prev: null, ...more });

/** Opens the page with a chosen save, written once; new tiles are always a 2 on the first empty square. */
async function open(page, game = save(START), best = 0) {
  await page.addInitScript(([g, b]) => {
    // Stays 0, also when the recorder brings its own random numbers.
    Object.defineProperty(Math, 'random', { get: () => () => 0, set() {} });
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (g !== null) localStorage.setItem('2048.game', typeof g === 'string' ? g : JSON.stringify(g));
    if (b) localStorage.setItem('2048.best', JSON.stringify(b));
  }, [game, best]);
  await page.goto('./2048.html');
}
/** Opens the page and goes on with the saved game. */
async function play(page, game, best) {
  await open(page, game, best);
  await page.locator('#continue').click();
}
const tap = async (page, loc) => ((await page.evaluate(() => navigator.maxTouchPoints > 0)) ? loc.tap() : loc.click());

/** What the tiles on screen show, once any slide has ended. */
async function expectBoard(page, board) {
  const read = () => page.evaluate((n) => {
    const out = Array(n * n).fill(0), box = document.querySelector('#board .tiles').getBoundingClientRect();
    document.querySelectorAll('#board .tile').forEach((t) => {
      const r = t.getBoundingClientRect();
      const at = Math.round((r.top - box.top) / r.height) * n + Math.round((r.left - box.left) / r.width);
      out[at] = out[at] ? 'two tiles' : Number(t.textContent);
    });
    return out;
  }, Math.sqrt(board.length));
  await expect.poll(read).toEqual(board);
}
/** A finger or pen drag, sent as the browser would. */
async function swipe(page, dx, dy, from = '#board') {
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
const at9 = () => [2, 2, ...Array(7).fill(0)];
const at = (o) => Object.entries(o).reduce((b, [i, v]) => { b[i] = v; return b; }, Array(16).fill(0));

const tiles = (page) => page.locator('#board .tile');

test('opens on a start page with three sizes', async ({ page }) => {
  await open(page, null);
  await expect(page.locator('#dlg-help')).toBeHidden();
  await expect(page.locator('#continue')).toBeHidden();
  await expect(page.locator('#all-games')).toHaveAttribute('href', 'index.html');
  for (const [level, n, goal] of [['easy', 5, 2048], ['medium', 4, 2048], ['hard', 3, 256]]) {
    await expect(page.locator(`[data-level="${level}"]`)).toContainText(`${n} × ${n}, make ${goal}`);
    await tap(page, page.locator(`[data-level="${level}"]`));
    await expectBoard(page, [2, 2, ...Array(n * n - 2).fill(0)]);
    await expect(page.locator('#hint')).toContainText(`Make ${goal}`);
    await expect(page.locator('#undo')).toBeDisabled();
    await expect(page.locator('#end')).toBeHidden();
    await tap(page, page.locator('#go-home'));
  }
});

test('how to play goes forward and back, and is played by hand', async ({ page }) => {
  await open(page, null);
  await tap(page, page.locator('#home-help'));
  const help = page.locator('#dlg-help'), text = page.locator('#help-text');
  await expect(help).toBeFocused();
  await expect(page.locator('#help-back')).toBeDisabled();
  await page.keyboard.press('ArrowRight');
  await expect(text).toContainText('slides together');
  await tap(page, page.locator('#help-next'));
  await swipe(page, 0, 60, '#help-board');
  await expect(text).toContainText('Not joined yet');
  await swipe(page, 60, 0, '#help-board');
  await expect(text).toContainText('2 and 2 made 4');
  await tap(page, page.locator('#help-back'));
  await expect(page.locator('#help-topic')).toHaveText('Slide');
  await tap(page, page.locator('#help-next'));
  await tap(page, page.locator('#help-next'));
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#help-board .tile')).toHaveCount(4);
  await tap(page, page.locator('#help-next'));
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#help-board .v2048')).toBeVisible();
  const cut = await help.evaluate((d) => d.scrollWidth > d.clientWidth || d.scrollHeight > d.clientHeight);
  expect(cut).toBe(false);
  await tap(page, page.locator('#help-next'));
  await expect(help).toBeHidden();
  await expectBoard(page, [2, 2, ...Array(23).fill(0)]);
});

test('how to play leaves the game under it alone', async ({ page }) => {
  await play(page);
  await tap(page, page.locator('#help'));
  await page.keyboard.press('ArrowRight');
  await tap(page, page.locator('#help-close'));
  await expectBoard(page, START);
});

test('a game and best score from the first version are kept', async ({ page }) => {
  const old = { v: 1, board: START, score: 40, state: 'playing', kept: false, prev: { board: at({ 3: 2 }), score: 36, state: 'playing', kept: false } };
  await open(page, old, 900);
  await expect(page.locator('[data-level="medium"]')).toContainText('Best: 900');
  await expect(page.locator('#continue')).toHaveText('Continue your medium game');
  await tap(page, page.locator('#continue'));
  await expectBoard(page, START);
  await tap(page, page.locator('#undo'));
  await expectBoard(page, at({ 3: 2 }));
});

test('hard is won at 256, and each size has its own best', async ({ page }) => {
  await play(page, save([128, 128, 0, 0, 0, 0, 0, 0, 0], { level: 'hard', score: 1000 }), { medium: 5000 });
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#end-title')).toHaveText('You made 256!');
  await expect(page.locator('#best')).toHaveText('1256');
  await tap(page, page.locator('#go-home'));
  await expect(page.locator('[data-level="hard"]')).toContainText('Best: 1256');
  await expect(page.locator('[data-level="medium"]')).toContainText('Best: 5000');
});

test('starting another size by mistake can be undone', async ({ page }) => {
  await play(page);
  await page.keyboard.press('ArrowLeft');
  await tap(page, page.locator('#go-home'));
  await expect(page.locator('#new-note')).toContainText('replaces');
  await tap(page, page.locator('[data-level="hard"]'));
  await expectBoard(page, at9());
  await tap(page, page.locator('#undo'));
  await expectBoard(page, at({ 0: 4, 1: 2 }));
});

test('arrow keys slide, join, score and undo', async ({ page }) => {
  await play(page);
  await page.keyboard.press('ArrowLeft');
  await expectBoard(page, at({ 0: 4, 1: 2 }));
  await expect(page.locator('#score')).toHaveText('6');
  await expect(page.locator('#best')).toHaveText('6');
  await page.keyboard.press('ArrowLeft'); // nothing can slide, so nothing is added
  await expectBoard(page, at({ 0: 4, 1: 2 }));
  await page.keyboard.press('ArrowDown');
  await expectBoard(page, at({ 0: 2, 12: 4, 13: 2 }));
  await tap(page, page.locator('#undo'));
  await expectBoard(page, at({ 0: 4, 1: 2 }));
  await expect(page.locator('#undo')).toBeDisabled();
});

test('a swipe is one move, its main direction counts, and it may start on the text', async ({ page }) => {
  await play(page);
  await swipe(page, 150, 40);
  await expectBoard(page, at({ 0: 2, 3: 4 }));
  await swipe(page, -10, 120, '#hint');
  await expectBoard(page, at({ 0: 2, 12: 2, 15: 4 }));
  await swipe(page, 8, 8); // a tap that wobbles
  await expectBoard(page, at({ 0: 2, 12: 2, 15: 4 }));
  await swipe(page, 0, -120);
  await expectBoard(page, at({ 0: 4, 1: 2, 3: 4 }));
});

test('mouse drags slide too', async ({ page, isMobile }) => {
  test.skip(isMobile, 'no mouse');
  await play(page);
  const b = await page.locator('#board').boundingBox();
  await page.mouse.move(b.x + 100, b.y + 100);
  await page.mouse.down();
  await page.mouse.move(b.x + 220, b.y + 110, { steps: 6 });
  await page.mouse.up();
  await expectBoard(page, at({ 0: 2, 3: 4 }));
});

test('moves faster than the animation leave no stray tiles', async ({ page }) => {
  await play(page);
  await page.evaluate(() => {
    const keys = ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'];
    for (let i = 0; i < 400; i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: keys[(i * 7 + (i >> 2)) % 4], bubbles: true }));
  });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('2048.game')));
  expect(saved.score).toBeGreaterThan(100);
  await expectBoard(page, saved.board);
});

test('reaching 2048 asks once, then goes on', async ({ page }) => {
  await play(page, save(at({ 0: 1024, 1: 1024 }), { score: 9000 }), 20000);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#end-title')).toHaveText('You made 2048!');
  await expect(page.locator('#best')).toHaveText('20000');
  await page.keyboard.press('ArrowRight'); // the board waits for an answer
  await page.reload();
  await tap(page, page.locator('#continue'));
  await expect(page.locator('#end')).toBeVisible();
  await expectBoard(page, at({ 0: 2048, 1: 2 }));
  await tap(page, page.locator('#end-back'));
  await expect(page.locator('#end')).toBeHidden();
  await page.keyboard.press('ArrowRight');
  await expectBoard(page, at({ 0: 2, 2: 2048, 3: 2 }));
  await expect(page.locator('#end')).toBeHidden();
});

test('the end of the game can be undone, or a new one started', async ({ page }) => {
  // Only the top left pair joins, and the 2 that arrives fills the last square.
  await play(page, save([4, 4, 16, 8, 16, 32, 64, 128, 8, 16, 32, 64, 4, 8, 16, 32]));
  await page.keyboard.press('ArrowLeft'); // 8 16 8 2
  await expect(page.locator('#end-title')).toHaveText('No more moves');
  await tap(page, page.locator('#end-back'));
  await expect(page.locator('#end')).toBeHidden();
  await page.keyboard.press('ArrowLeft');
  await tap(page, page.locator('#end-new'));
  await expectBoard(page, at({ 0: 2, 1: 2 }));
  await expect(page.locator('#score')).toHaveText('0');
});

test('a new game started by mistake can be undone', async ({ page }) => {
  await play(page, save(at({ 5: 64, 6: 8 }), { score: 500 }));
  await tap(page, page.locator('#new'));
  await expectBoard(page, at({ 0: 2, 1: 2 }));
  await tap(page, page.locator('#undo'));
  await expectBoard(page, at({ 5: 64, 6: 8 }));
  await expect(page.locator('#score')).toHaveText('500');
});

for (const [name, bad] of Object.entries({
  'not JSON': '{oops', 'wrong shape': '{"board":5}', 'odd number': save([3, ...Array(15).fill(0)]), 'bad score': save(START, { score: 'x' })
})) {
  test(`a damaged save starts a new game: ${name}`, async ({ page }) => {
    await open(page, bad);
    await expect(page.locator('#continue')).toBeHidden();
    await tap(page, page.locator('[data-level="medium"]'));
    await expect(tiles(page)).toHaveCount(2);
    await page.keyboard.press('ArrowDown');
    await expect(tiles(page)).toHaveCount(3);
  });
}

test('plays without storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  await page.goto('./2048.html');
  await tap(page, page.locator('[data-level="medium"]'));
  await expect(tiles(page)).toHaveCount(2);
});

for (const [level, top] of [['easy', 25], ['medium', 17], ['hard', 9]]) test(`${level} fits the screen, and buttons are big enough to tap`, async ({ page }) => {
  const n = { easy: 5, medium: 4, hard: 3 }[level];
  // Each number once, from the largest down, except the last two, which can join.
  const full = Array.from({ length: n * n }, (_, i) => 2 ** Math.max(1, top - i));
  full[n * n - 1] = full[n * n - 2];
  await play(page, save(full, { level, kept: true, score: 3932100 }));
  const bad = await page.evaluate(() => {
    const out = [], d = document.documentElement;
    if (d.scrollWidth > innerWidth) out.push('wider than the screen');
    if (d.scrollHeight > innerHeight) out.push(`taller than the screen: ${d.scrollHeight} > ${innerHeight}`);
    document.querySelectorAll('.tile span').forEach((s) => {
      const r = document.createRange();
      r.selectNodeContents(s);
      if (r.getBoundingClientRect().width > s.clientWidth - 2) out.push('tile too small for ' + s.textContent);
    });
    document.querySelectorAll('header button, #panel .row button').forEach((b) => {
      if (b.getBoundingClientRect().height < 44) out.push('small button ' + b.textContent);
    });
    return out;
  });
  expect(bad).toEqual([]);
});

test('screen readers get the board, and buttons in place of swipes', async ({ page }) => {
  await play(page);
  await expect(page.locator('#board')).toHaveAttribute('aria-label', /^Row 1: 2, 2, empty, empty\. Row 2/);
  await page.getByRole('button', { name: 'Right', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expectBoard(page, at({ 0: 2, 3: 4 }));
  await expect(page.locator('#status')).toHaveText('Score 6');
});

test('opens offline after one visit, with the game kept', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright cannot switch WebKit service workers offline; tests/webdriver.mjs does this');
  await play(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.keyboard.press('ArrowLeft');
  await context.setOffline(true);
  await page.goto('./2048.html');
  await tap(page, page.locator('#continue'));
  await expectBoard(page, at({ 0: 4, 1: 2 }));
  await tap(page, page.locator('#go-home'));
  await tap(page, page.locator('#all-games'));
  await expect(page.locator('a[href="2048.html"]')).toBeVisible();
});
