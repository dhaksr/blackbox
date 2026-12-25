import { test, expect } from '@playwright/test';

// One fixed easy puzzle. The ball starts at the left of the second row.
//   . * . . . . .
//   o . * . o . x
//   . . . . . . .
//   . . . . * . .
//   # . . . . . #
//   . * * * * * .
//   . . . . . . .
const GRID = '.*.....' + 'o.*.o.x' + '.......' + '....*..' + '#.....#' + '.*****.' + '.......';
const base = { v: 1, level: 'easy', grid: GRID, start: 7, target: 6, moves: [], before: [], booms: 0, hints: 0 };
const [UP, RIGHT, DOWN, DOWN_LEFT, LEFT] = [0, 2, 4, 5, 6];

const errors = new WeakMap();
test.beforeEach(({ page }) => {
  const list = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
});
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });

/** Opens the game with chosen storage; the seed is only written once. */
async function open(page, game = base) {
  await page.addInitScript((g) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (g !== null) localStorage.setItem('inertia.game', typeof g === 'string' ? g : JSON.stringify(g));
  }, game);
  await page.goto('./inertia.html');
}
/** Goes on with a game that has at least one move to undo. */
async function play(page, game = base) {
  await open(page, { ...game, before: game.moves.length ? [] : [RIGHT] });
  await page.locator('#continue').click();
}
const tap = async (page, loc) => ((await page.evaluate(() => navigator.maxTouchPoints > 0)) ? loc.tap() : loc.click());
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('inertia.game')));
const status = (page) => page.locator('#status');

/** Taps the middle of a square. */
async function tapSquare(page, c, board = '#board', n = 7) {
  const box = await page.locator(board).boundingBox(), u = box.width / n;
  const position = { x: (c % n + 0.5) * u, y: (Math.floor(c / n) + 0.5) * u };
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await page.locator(board).tap({ position });
  else await page.locator(board).click({ position });
}
/** A finger drag, sent as the browser would. */
async function swipe(page, dx, dy, { from = '#board', release = true, back = false } = {}) {
  await page.locator(from).evaluate((el, [dx, dy, release, back]) => {
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const target = document.elementFromPoint(x, y);
    const send = (type, k) => target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, isPrimary: true, pointerId: 5, pointerType: 'touch', button: type === 'pointermove' ? -1 : 0,
      clientX: x + dx * k, clientY: y + dy * k
    }));
    send('pointerdown', 0);
    for (let k = 1; k <= 5; k++) send('pointermove', k / 5);
    if (back) send('pointermove', 0);
    if (release) send('pointerup', back ? 0 : 1);
  }, [dx, dy, release, back]);
}
/** The square the ball is drawn on, once it has stopped. */
const ballAt = (page, c, n = 7) => expect.poll(() => page.evaluate((n) => {
  const b = document.querySelector('#board .ball').getBoundingClientRect(), r = document.querySelector('#board').getBoundingClientRect();
  const x = (b.left - r.left) / b.width, y = (b.top - r.top) / b.height;
  return Math.abs(x - Math.round(x)) + Math.abs(y - Math.round(y)) < 0.15 ? Math.round(y) * n + Math.round(x) : 'moving';
}, n)).toBe(c);

test('opens on its own start page, and each size starts a game that fits', async ({ page }) => {
  await open(page, null);
  await expect(page.locator('#home')).toBeVisible();
  await expect(page.locator('#dlg-help')).toBeHidden();
  await expect(page.locator('#continue')).toBeHidden();
  await expect(page.locator('#all-games')).toHaveAttribute('href', 'index.html');
  for (const [level, gems] of [['easy', 8], ['medium', 14], ['hard', 26]]) {
    await tap(page, page.locator(`[data-level="${level}"]`));
    await expect(page.locator('#board .gem')).toHaveCount(gems);
    await expect(page.locator('#undo')).toBeDisabled();
    const over = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]);
    expect(over[0]).toBeLessThanOrEqual(0);
    expect(over[1]).toBeLessThanOrEqual(0);
    await tap(page, page.locator('#go-home'));
  }
});

test('how to play is played by hand, forward and back', async ({ page }) => {
  await open(page, null);
  await tap(page, page.locator('#home-help'));
  const help = page.locator('#dlg-help'), text = page.locator('#help-text'), next = page.locator('#help-next');
  await expect(help).toBeFocused();
  await expect(page.locator('#help-back')).toBeDisabled();
  await swipe(page, 60, 0, { from: '#help-board' });
  await expect(text).toContainText('only stops at a wall');
  await tap(page, next);
  await tapSquare(page, 12, '#help-board', 5);
  await expect(text).toContainText('Gems never stop the ball');
  await tap(page, page.locator('#help-back'));
  await expect(page.locator('#help-topic')).toHaveText('The ball slides');
  await tap(page, next);
  await tap(page, next);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  await expect(text).toContainText('Got it!');
  await tap(page, next);
  await swipe(page, 60, 0, { from: '#help-board' });
  await expect(text).toContainText('Boom!');
  await expect(page.locator('#help-board .dead')).toBeVisible();
  await expect(page.locator('#help-board .dead')).toHaveCount(0); // and it starts again
  await swipe(page, 50, -50, { from: '#help-board' });
  await expect(text).toContainText('Safe!');
  await tap(page, next);
  for (const key of ['c', 'z', 'a', 'w']) await page.keyboard.press(key);
  await expect(text).toContainText('Well done!');
  const cut = await help.evaluate((d) => d.scrollWidth > d.clientWidth || d.scrollHeight > d.clientHeight);
  expect(cut).toBe(false);
  await tap(page, next);
  await expect(help).toBeHidden();
  await expect(page.locator('#board .gem')).toHaveCount(8);
});

test('swipe, tap and keys move the ball, and the game is won', async ({ page }) => {
  await play(page);
  await swipe(page, 60, 8);
  await ballAt(page, 11); // stopped by the ring, past a gem
  await expect(status(page)).toHaveText('You got 1 gem. 7 to go.');
  await expect(page.locator('#board .taken')).toHaveCount(1);
  await tapSquare(page, 32); // straight below the ball
  await ballAt(page, 46);
  await expect(status(page)).toHaveText('You got 2 gems. 5 to go.');
  await page.keyboard.press('ArrowUp');
  await ballAt(page, 11);
  await page.keyboard.press('z');
  await ballAt(page, 35);
  await page.keyboard.press('ArrowRight');
  await ballAt(page, 41);
  await expect(page.locator('#counts')).toContainText('Gems: 7 of 8');
  expect((await saved(page)).moves).toEqual([RIGHT, DOWN, UP, DOWN_LEFT, RIGHT]);
  await page.keyboard.press('q');
  await ballAt(page, 1);
  await expect(status(page)).toHaveText('Every gem collected in 6 moves! Right on target.');
  await tap(page, page.locator('#go-home'));
  await expect(page.locator('#continue')).toBeHidden();
  await expect(page.locator('[data-level="easy"]')).toContainText('Won 1, 1 on target');
});

test('a swipe shows the slide first, and can be taken back', async ({ page }) => {
  await play(page);
  await swipe(page, 60, 0, { release: false });
  await expect(page.locator('#board .aim-end')).toBeVisible();
  await expect(page.locator('#board .boom')).toHaveCount(0);
  expect((await saved(page)).moves).toEqual([]);
  await swipe(page, 60, 0, { back: true });
  await expect(page.locator('#board .aim')).toHaveCount(0);
  expect((await saved(page)).moves).toEqual([]);
  await swipe(page, 60, 0, { from: '#counts' }); // anywhere around the board will do
  await ballAt(page, 11);
  await swipe(page, 60, 0, { release: false });
  await expect(page.locator('#board .boom .aim-end')).toBeVisible();
});

test('a mine ends the slide, and Undo and Restart go back', async ({ page }) => {
  await play(page, { ...base, moves: [RIGHT] });
  await page.keyboard.press('ArrowRight');
  await expect(status(page)).toContainText('Boom!');
  await expect(page.locator('#board .ball')).toHaveClass(/dead/);
  await expect(page.locator('#hint')).toBeDisabled();
  await page.keyboard.press('ArrowLeft');
  await expect(status(page)).toContainText('Tap Undo');
  await page.reload();
  await page.locator('#continue').click();
  await tap(page, page.locator('#undo'));
  await ballAt(page, 11);
  await expect(page.locator('#counts')).toContainText('Booms: 1');
  await tap(page, page.locator('#restart'));
  await ballAt(page, 7);
  await expect(page.locator('#board .taken')).toHaveCount(0);
  await tap(page, page.locator('#undo'));
  await ballAt(page, 11);
  await page.keyboard.press('Control+z');
  await ballAt(page, 7);
  await expect(page.locator('#undo')).toBeDisabled();
});

test('following the hints wins the game', async ({ page }) => {
  await play(page);
  const keys = { 'Go up.': 'w', 'Go up and right.': 'e', 'Go right.': 'd', 'Go down and right.': 'c', 'Go down.': 'x', 'Go down and left.': 'z', 'Go left.': 'a', 'Go up and left.': 'q' };
  for (let i = 0; i < 30 && !(await page.locator('#again').isVisible()); i++) {
    await tap(page, page.locator('#hint'));
    await expect(page.locator('#board .hint .aim-end')).toBeVisible();
    await page.keyboard.press(keys[await status(page).textContent()]);
    await expect(page.locator('#board .hint')).toHaveCount(0);
  }
  await expect(status(page)).toContainText('Every gem collected');
  await tap(page, page.locator('#go-home'));
  await expect(page.locator('#continue')).toBeHidden();
  await expect(page.locator('[data-level="easy"]')).toContainText('Won 1');
  await expect(page.locator('[data-level="easy"]')).not.toContainText('on target');
});

test('a hint says when the gems are out of reach, and how far to go back', async ({ page }) => {
  // After right and then down, the ball can only go up and down between walls.
  const grid = '*#.#...' + '*#.#...' + 'o..#...' + '*#.#...' + '*#.#...' + '*###...' + '***....';
  await play(page, { ...base, grid, start: 14, moves: [RIGHT, DOWN, UP] });
  await ballAt(page, 2);
  await tap(page, page.locator('#hint'));
  await expect(status(page)).toHaveText('From here you can no longer get every gem. Undo 2 moves to get back on track.');
  await tap(page, page.locator('#undo'));
  await tap(page, page.locator('#undo'));
  await tap(page, page.locator('#hint'));
  await expect(status(page)).toHaveText('Go left.');
});

test('damaged saves are ignored', async ({ page }) => {
  for (const bad of ['{', '5', JSON.stringify({ ...base, grid: GRID.replace('o', '<') }), JSON.stringify({ ...base, moves: [RIGHT, 9] }),
    JSON.stringify({ ...base, moves: [LEFT] }), JSON.stringify({ ...base, level: 'toString' })]) {
    await page.goto('./inertia.html');
    await page.evaluate((b) => localStorage.setItem('inertia.game', b), bad);
    await page.reload();
    await expect(page.locator('#continue')).toBeHidden();
    await expect(page.locator('[data-level="easy"]')).toBeVisible();
  }
});

test('the mouse shows where the ball would go', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no mouse');
  await play(page);
  const box = await page.locator('#board').boundingBox(), u = box.width / 7;
  await page.mouse.move(box.x + 3 * u, box.y + 1.5 * u);
  await expect(page.locator('#board .aim-end')).toBeVisible();
  await page.mouse.move(box.x + 0.5 * u, box.y + 1.5 * u); // on the ball itself
  await expect(page.locator('#board .aim')).toHaveCount(0);
  await tap(page, page.locator('#hint'));
  await page.mouse.move(box.x + 3 * u, box.y + 1.5 * u);
  await page.mouse.move(box.x + box.width / 2, box.y - 20);
  await expect(page.locator('#board .hint .aim-end')).toBeVisible(); // the hint comes back
});
