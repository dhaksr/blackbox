import { test, expect } from '@playwright/test';

// One fixed easy puzzle, 6 by 6. The railway runs through these squares.
const PATH = [6, 7, 1, 2, 3, 9, 15, 14, 20, 26, 27, 28, 34];
const base = { v: 1, level: 'easy', n: 6, path: PATH, fixed: [6, 34], marks: Array(36).fill(0), moves: 1, hints: 0, state: 'playing' };

const errors = new WeakMap();
test.beforeEach(({ page }) => {
  const list = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
});
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });

const edge = (n, a, b) => (Math.abs(a - b) === 1
  ? Math.floor(a / n) * (n + 1) + Math.max(a, b) % n
  : n * (n + 1) + Math.floor(Math.max(a, b) / n) * n + a % n);
const between = (path) => path.slice(1).map((c, i) => edge(6, path[i], c));
// What is laid from the start: A, B, and the fixed squares' other sides.
const FIXED = [7, 42 + 36 + 4, edge(6, 6, 7), edge(6, 28, 34)];
const laid = (path) => [...new Set([...FIXED, ...between(path)])];

/** Opens the game with chosen storage; the seed is only written once. */
async function open(page, game) {
  await page.addInitScript((g) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (g !== null) localStorage.setItem('tracks.game', typeof g === 'string' ? g : JSON.stringify(g));
  }, game);
  await page.goto('./tracks.html');
}
async function play(page, more = {}) {
  await open(page, { ...base, links: FIXED, ...more });
  await page.locator('#continue').click();
}
const cell = (page, c, board = '#board') => page.locator(`${board} [data-cell="${c}"]`);
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('tracks.game')));
const tap = async (page, loc) => ((await page.evaluate(() => navigator.maxTouchPoints > 0)) ? loc.tap() : loc.click());
async function middle(page, c, board) {
  const b = await cell(page, c, board).boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
}
async function drag(page, squares, board) {
  await page.mouse.move(...await middle(page, squares[0], board));
  await page.mouse.down();
  for (const c of squares.slice(1)) await page.mouse.move(...await middle(page, c, board), { steps: 4 });
  await page.mouse.up();
}
const status = (page) => page.locator('#status');

test('opens on its own start page, and How to play goes forward and back', async ({ page }) => {
  await open(page, null);
  const help = page.locator('#dlg-help'), B = '#help-board', says = page.locator('#help-text');
  await expect(page.locator('#home')).toBeVisible();
  await expect(page.locator('#continue')).toBeHidden();
  await expect(help).toBeHidden();
  await tap(page, page.locator('#home-help'));
  await expect(help).toBeFocused();
  await expect(page.locator('#help-back')).toBeDisabled();
  await drag(page, [5, 1], B);
  await expect(says).toContainText('That is how');
  await tap(page, page.locator('#help-next'));
  await cell(page, 0, B).dispatchEvent('click'); // it pulses, so it never holds still
  await expect(says).toContainText('Marked as empty');
  await tap(page, page.locator('#help-next'));
  await drag(page, [1, 2, 3], B);
  await expect(says).toContainText('turns green');
  await tap(page, page.locator('#help-next'));
  await drag(page, [3, 7, 11, 10], B);
  await expect(says).toContainText('The railway is open');
  await expect(help.locator('.train')).toHaveCount(1);
  await tap(page, page.locator('#help-back'));
  await expect(page.locator('#help-topic')).toHaveText('Look for full rows');
  await tap(page, page.locator('#help-next'));
  await tap(page, page.locator('#help-next'));
  await tap(page, page.locator('#help-next'));
  await expect(help).toBeHidden();
  await expect(page.locator('#board .cell')).toHaveCount(36);
});

test('drag the whole railway and win', async ({ page }) => {
  await play(page);
  await drag(page, PATH);
  await expect(status(page)).toHaveText('Solved without a hint! The railway is open.');
  await expect(page.locator('#board .count.met')).toHaveCount(12);
  await expect(page.locator('#board .train')).toHaveCount(1);
  await tap(page, page.locator('#go-home'));
  await expect(page.locator('#continue')).toBeHidden();
  await expect(page.locator('[data-level="easy"]')).toContainText('Won 1, 1 without hints');
});

test('a finger drags track without scrolling the page', async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'only Chrome lets a test move a real touch');
  await play(page);
  const cdp = await page.context().newCDPSession(page);
  const touch = async (type, c) => {
    const [x, y] = c === undefined ? [] : await middle(page, c);
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: c === undefined ? [] : [{ x, y }] });
  };
  await touch('touchStart', 7);
  for (const c of [1, 2, 3, 9, 15]) await touch('touchMove', c);
  await touch('touchEnd');
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect((await saved(page)).links.sort()).toEqual(laid(PATH.slice(0, 7)).sort());
});

test('a quick drag skips no square, dragging back takes track up, and undo takes a whole drag', async ({ page }) => {
  await play(page);
  await page.mouse.move(...await middle(page, 7));
  await page.mouse.down();
  await page.mouse.move(...await middle(page, 10));
  expect((await saved(page)).links.sort()).toEqual(laid([7, 8, 9, 10]).sort());
  await page.mouse.move(...await middle(page, 8), { steps: 6 });
  await page.mouse.up();
  expect((await saved(page)).links.sort()).toEqual(laid([7, 8]).sort());
  await tap(page, page.locator('#undo'));
  expect((await saved(page)).links.sort()).toEqual([...FIXED].sort());
  await expect(page.locator('#undo')).toBeDisabled();
});

test('track never branches, and fixed pieces stay', async ({ page }) => {
  await play(page, { links: laid([7, 8, 9]) });
  await drag(page, [2, 8]);
  await expect(status(page)).toContainText('can\'t branch');
  await tap(page, cell(page, 6));
  await expect(status(page)).toContainText('stays');
  await tap(page, cell(page, 8));
  await expect(status(page)).toHaveText('Track lifted.');
  await tap(page, cell(page, 7));
  await expect(status(page)).toContainText('fixed piece leads into');
  expect((await saved(page)).links.sort()).toEqual([...FIXED].sort());
});

test('a tap marks no track, then track, then nothing; a number fills its line', async ({ page }) => {
  await play(page);
  await tap(page, cell(page, 0));
  await expect(cell(page, 0).locator('.cross')).toHaveCount(1);
  await tap(page, cell(page, 0));
  await expect(cell(page, 0).locator('.dot')).toHaveCount(1);
  await tap(page, cell(page, 0));
  await expect(cell(page, 0).locator('.dot, .cross')).toHaveCount(0);
  await tap(page, page.locator('[data-line="6"]')); // the first column needs 1 and has it
  await expect(page.locator('#board .cross')).toHaveCount(5);
  await tap(page, page.locator('[data-line="0"]'));
  await expect(status(page)).toHaveText('Row 1 needs 3 pieces of track. It has 0 so far.');
});

test('joining A and B with the wrong numbers does not win', async ({ page }) => {
  await play(page);
  await drag(page, [7, 8, 9, 10, 16, 22, 28]);
  await expect(status(page)).toContainText('not every number is right');
  await expect(page.locator('#hint')).toBeVisible();
});

test('a hint finds a mistake first, and takes it away', async ({ page }) => {
  await play(page, { links: laid([7, 8]) });
  await tap(page, page.locator('#hint'));
  await expect(status(page)).toContainText('is wrong');
  await expect(page.locator('#board .glow')).toHaveCount(2);
  await tap(page, page.locator('#hint'));
  expect((await saved(page)).links.sort()).toEqual([...FIXED].sort());
  await expect(page.locator('#counts')).toContainText('Hints: 1');
});

test('giving up shows the railway', async ({ page }) => {
  await play(page);
  await tap(page, page.locator('#giveup'));
  await tap(page, page.locator('#giveup-yes'));
  await expect(status(page)).toHaveText('Here is the whole railway.');
  await expect(page.locator('#board .count.met')).toHaveCount(12);
  await tap(page, page.locator('#again'));
  await expect(page.locator('#tools')).toBeVisible();
});

for (const level of ['easy', 'medium', 'hard']) {
  test(`hints alone solve a new ${level} game, and it fits the screen`, async ({ page }) => {
    await open(page, null);
    await tap(page, page.locator(`[data-level="${level}"]`));
    const m = await page.evaluate(() => {
      const b = document.getElementById('board').getBoundingClientRect();
      const c = document.querySelector('#board .cell').getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        left: b.left, right: innerWidth - b.right, w: c.width, h: c.height,
        below: document.documentElement.scrollHeight - innerHeight
      };
    });
    expect(m.overflow).toBeLessThanOrEqual(0);
    expect(m.left).toBeGreaterThanOrEqual(0);
    expect(m.right).toBeGreaterThanOrEqual(0);
    expect(Math.abs(m.w - m.h)).toBeLessThan(1);
    expect(m.w).toBeGreaterThanOrEqual(23);
    expect(m.below).toBeLessThanOrEqual(40);
    const said = await page.evaluate(() => {
      for (let i = 0; i < 600 && document.getElementById('hint').offsetParent; i++) document.getElementById('hint').click();
      return document.getElementById('status').textContent;
    });
    expect(said).toBe('Solved! The railway is open.');
  });
}

test('the game is kept after a reload', async ({ page }) => {
  await play(page);
  await drag(page, [7, 1, 2]);
  await tap(page, cell(page, 0));
  await page.reload();
  await tap(page, page.locator('#continue'));
  await expect(cell(page, 1)).toHaveAttribute('aria-label', 'Row 1, column 2, track right and down');
  await expect(cell(page, 0).locator('.cross')).toHaveCount(1);
});

test('keyboard and right-click', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have neither');
  await play(page);
  await cell(page, 7).focus();
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Shift+ArrowRight');
  expect((await saved(page)).links.sort()).toEqual(laid([7, 1, 2]).sort());
  await page.keyboard.press('Shift+ArrowLeft'); // the same way again takes it up
  expect((await saved(page)).links.sort()).toEqual(laid([7, 1]).sort());
  await cell(page, 0).focus();
  await page.keyboard.press('Space');
  await expect(cell(page, 0).locator('.cross')).toHaveCount(1);
  await cell(page, 5).click({ button: 'right' });
  await expect(cell(page, 5).locator('.cross')).toHaveCount(1);
  await cell(page, 5).click({ button: 'right' });
  await expect(cell(page, 5).locator('.cross')).toHaveCount(0);
});

const good = { ...base, links: FIXED };
const DAMAGED = {
  'not JSON': '{oops', 'null': 'null', 'a number': '7', 'an empty object': '{}',
  'unknown level': { ...good, level: 'constructor' }, 'another size': { ...good, n: 7 },
  'a broken path': { ...good, path: [6, 8, 34] }, 'a fixed piece off the path': { ...good, fixed: [6, 34, 0] },
  'fixed track missing': { ...good, links: [7] }, 'track off the grid': { ...good, links: [...FIXED, 0] },
  'track that branches': { ...good, links: laid([7, 8, 9]).concat(edge(6, 2, 8)) }, 'text for a mark': { ...good, marks: ['x'] }
};
for (const [name, value] of Object.entries(DAMAGED)) {
  test(`a damaged saved game starts afresh: ${name}`, async ({ page }) => {
    await open(page, value);
    await expect(page.locator('#continue')).toBeHidden();
    await tap(page, page.locator('[data-level="easy"]'));
    await expect(page.locator('#board .cell')).toHaveCount(36);
  });
}

test('works when the browser blocks storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  await page.goto('./tracks.html');
  await tap(page, page.locator('[data-level="easy"]'));
  await tap(page, page.locator('#hint'));
  await expect(page.locator('#counts')).toContainText('Hints: 1');
});

test('survives 1,500 random taps and drags', async ({ page }) => {
  await play(page);
  const bad = await page.evaluate(() => {
    let s = 7;
    const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n; };
    const send = (el, type, b) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 5, pointerType: 'touch',
      buttons: type === 'pointerup' ? 0 : 1, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 }));
    for (let i = 0; i < 1500; i++) {
      const open = document.querySelector('dialog[open]');
      const all = [...(open || document.body).querySelectorAll('button')].filter((b) => b.offsetParent !== null && !b.disabled);
      if (!all.length) return 'nothing to tap at step ' + i;
      const cells = all.filter((b) => b.dataset.cell);
      if (cells.length && rnd(2)) {
        const a = cells[rnd(cells.length)], b = cells[rnd(cells.length)];
        send(a, 'pointerdown', a.getBoundingClientRect());
        send(a, 'pointermove', b.getBoundingClientRect());
        send(a, 'pointerup', b.getBoundingClientRect());
      } else all[rnd(all.length)].click();
      const g = JSON.parse(localStorage.getItem('tracks.game'));
      const T = window.Tracks;
      if (new Set(g.links).size !== g.links.length) return 'track laid twice at step ' + i;
      if (!T.fixedLinks(g).every((e) => g.links.includes(e))) return 'fixed track lost at step ' + i;
      for (let c = 0; c < g.n * g.n; c++) {
        if ([0, 1, 2, 3].filter((d) => g.links.includes(T.edge(g.n, c, d))).length > 2) return 'track branches at step ' + i;
      }
    }
    return '';
  });
  expect(bad).toBe('');
});
