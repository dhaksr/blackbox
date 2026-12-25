import { test, expect } from '@playwright/test';

// One fixed easy grid:
//   B B B C C
//   B B B C C
//   B B B C C
//   A A D E E
//   A A D E E
const DOTS = [64, 20, 25, 67, 70];
const ANSWER = [1, 1, 1, 2, 2, 1, 1, 1, 2, 2, 1, 1, 1, 2, 2, 0, 0, 3, 4, 4, 0, 0, 3, 4, 4];
const START = [-1, -1, -1, -1, -1, -1, 1, -1, 2, 2, -1, -1, -1, -1, -1, 0, 0, 3, 4, 4, 0, 0, 3, 4, 4];
const base = { v: 1, level: 'easy', dots: DOTS, answer: ANSWER, cells: START, past: [], moves: 1, hints: 0, state: 'playing' };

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
    if (g !== null) localStorage.setItem('galaxies.game', typeof g === 'string' ? g : JSON.stringify(g));
  }, game);
  await page.goto('./galaxies.html');
}
async function play(page, game = base) {
  await open(page, game);
  await page.locator('#continue').click();
}
const cell = (page, c, board = '#board') => page.locator(`${board} [data-cell="${c}"]`);
const cells = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('galaxies.game')).cells);
const tap = async (page, loc) => ((await page.evaluate(() => navigator.maxTouchPoints > 0)) ? loc.tap() : loc.click());
/** Drags over the middles of squares. */
async function drag(page, path, board, steps = 6) {
  for (const [i, c] of path.entries()) {
    const b = await cell(page, c, board).boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: i ? steps : 1 });
    if (!i) await page.mouse.down();
  }
  await page.mouse.up();
}

test('opens on its own start page, and How to play goes forward and back', async ({ page }) => {
  await open(page, null);
  const help = page.locator('#dlg-help'), says = page.locator('#help-text'), next = page.locator('#help-next');
  await expect(page.locator('#home')).toBeVisible();
  await expect(page.locator('#continue')).toBeHidden();
  await expect(help).toBeHidden();
  await tap(page, page.locator('#home-help'));
  await expect(help).toBeFocused();
  await expect(page.locator('#help-back')).toBeDisabled();
  await drag(page, [5, 6], '#help-board');
  await expect(says).toContainText('joined by itself');
  await tap(page, next);
  await tap(page, cell(page, 1, '#help-board'));
  await expect(says).toContainText('Start at a dot');
  await tap(page, cell(page, 5, '#help-board'));
  await tap(page, cell(page, 1, '#help-board'));
  await expect(says).toContainText('opposite joined again');
  await tap(page, next);
  await tap(page, cell(page, 6, '#help-board'));
  await expect(says).toContainText('Gone');
  await tap(page, next);
  await tap(page, page.locator('#help-back'));
  await expect(page.locator('#help-topic')).toHaveText('Take a square back');
  await tap(page, next);
  await drag(page, [1, 0], '#help-board');
  await drag(page, [9, 8, 4], '#help-board');
  await tap(page, cell(page, 12, '#help-board'));
  await expect(says).toContainText('Solved!');
  await tap(page, next);
  await expect(help).toBeHidden();
  await expect(page.locator('#board .cell')).toHaveCount(25);
});

test('drag and tap to a win without hints', async ({ page }) => {
  await play(page);
  await drag(page, [6, 5, 0, 1, 2]);
  expect((await cells(page)).slice(0, 13)).toEqual([1, 1, 1, -1, -1, 1, 1, 1, 2, 2, 1, 1, 1]);
  await expect(page.locator('#counts')).toContainText('Squares left: 4');
  await tap(page, cell(page, 8));
  await tap(page, cell(page, 3));
  await tap(page, cell(page, 4));
  await expect(page.locator('#status')).toContainText('Solved without a hint!');
  await expect(page.locator('#tools')).toBeHidden();
  await tap(page, cell(page, 3)); // a finished game no longer changes
  expect(await cells(page)).toEqual(ANSWER);
  await tap(page, page.locator('#go-home'));
  await expect(page.locator('#continue')).toBeHidden();
  await expect(page.locator('[data-level="easy"]')).toContainText('Solved 1, 1 without hints');
});

test('a very fast drag misses no square', async ({ page }) => {
  await play(page);
  await drag(page, [6, 5, 0, 2], '#board', 1);
  expect((await cells(page)).slice(0, 3)).toEqual([1, 1, 1]);
});

test('a refused square is explained, and a drag is undone in one go', async ({ page }) => {
  await play(page);
  await drag(page, [6, 7, 2]);
  await drag(page, [8, 7]); // its opposite would be off the grid
  await expect(page.locator('#status')).toContainText('off the grid');
  expect((await cells(page))[7]).toBe(1);
  await tap(page, page.locator('#undo'));
  expect(await cells(page)).toEqual(START);
  await expect(page.locator('#undo')).toBeDisabled();
});

test('tapping takes a pair back, and Clear can be undone', async ({ page }) => {
  await play(page);
  await drag(page, [6, 5]);
  await tap(page, cell(page, 7)); // the opposite, which joined by itself
  expect(await cells(page)).toEqual(START);
  await tap(page, page.locator('#undo'));
  expect((await cells(page))[5]).toBe(1);
  await tap(page, page.locator('#clear'));
  expect(await cells(page)).toEqual(START);
  await tap(page, page.locator('#undo'));
  expect((await cells(page))[5]).toBe(1);
});

test('squares not joined to their dot are striped', async ({ page }) => {
  await play(page);
  await tap(page, cell(page, 6));
  await tap(page, cell(page, 0));
  await expect(page.locator('#board .loose')).toHaveCount(2);
  await tap(page, cell(page, 1));
  await expect(page.locator('#board .loose')).toHaveCount(0);
});

test('giving up shows the answer', async ({ page }) => {
  await play(page);
  await tap(page, page.locator('#giveup'));
  await tap(page, page.locator('#giveup-yes'));
  expect(await cells(page)).toEqual(ANSWER);
  await tap(page, page.locator('#again'));
  await expect(page.locator('#tools')).toBeVisible();
});

test('a hint first points out a wrong square', async ({ page }) => {
  await open(page, null);
  await tap(page, page.locator('[data-level="medium"]'));
  const [dot, wrong] = await page.evaluate(() => {
    const G = window.Galaxies, g = JSON.parse(localStorage.getItem('galaxies.game'));
    for (let c = 0; c < 49; c++) {
      for (let i = 0; i < g.dots.length; i++) {
        if (g.cells[c] < 0 && g.answer[c] !== i && !G.blocked(7, g.dots, i, c)) return [G.core(7, g.dots[i])[0], c];
      }
    }
  });
  await tap(page, cell(page, dot));
  await tap(page, cell(page, wrong));
  await tap(page, page.locator('#hint'));
  await expect(page.locator('#status')).toContainText('wrong galaxy');
  await tap(page, page.locator('#hint')); // the same hint is not counted twice
  await expect(page.locator('#counts')).toContainText('Hints: 1');
  await tap(page, page.locator('#board .glow'));
  expect((await cells(page))[wrong]).toBe(-1);
});

for (const level of ['easy', 'medium', 'hard']) {
  test(`hints alone solve a new ${level} game`, async ({ page }) => {
    await open(page, null);
    await tap(page, page.locator(`[data-level="${level}"]`));
    for (let i = 0; i < 81 && await page.locator('#hint').isVisible(); i++) {
      await page.locator('#hint').click();
      await page.locator('#board .glow').click();
    }
    await expect(page.locator('#status')).toHaveText('Solved! Every dot has its galaxy.');
  });

  test(`${level} fits the screen with squares big enough to tap`, async ({ page }) => {
    await open(page, null);
    await tap(page, page.locator(`[data-level="${level}"]`));
    await tap(page, page.locator('#hint'));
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
    expect(m.w).toBeGreaterThanOrEqual(28);
    expect(m.below).toBeLessThanOrEqual(0);
  });
}

test('the game is kept after a reload, Undo included', async ({ page }) => {
  await play(page);
  await drag(page, [6, 5]);
  await page.reload();
  await tap(page, page.locator('#continue'));
  await expect(cell(page, 5)).toHaveAttribute('aria-label', /galaxy 2/);
  await tap(page, page.locator('#undo'));
  await expect(cell(page, 5)).toHaveAttribute('aria-label', /empty/);
});

test('keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have none');
  await play(page);
  await cell(page, 6).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  expect((await cells(page))[11]).toBe(1);
  await page.keyboard.press('Control+z');
  expect(await cells(page)).toEqual(START);
});

const DAMAGED = {
  'not JSON': '{oops', 'null': 'null', 'a number': '7', 'an empty object': '{}',
  'unknown level': { ...base, level: 'constructor' }, 'a dot off the grid': { ...base, dots: [...DOTS.slice(0, 4), 99] },
  'a wrong answer': { ...base, answer: START }, 'a square without its opposite': { ...base, cells: START.map((g, c) => (c ? g : 1)) },
  'text for a square': { ...base, cells: START.map((g, c) => (c ? g : 'x')) }, 'a damaged Undo': { ...base, past: [[1]] }
};
for (const [name, value] of Object.entries(DAMAGED)) {
  test(`a damaged saved game starts afresh: ${name}`, async ({ page }) => {
    await open(page, value);
    await expect(page.locator('#continue')).toBeHidden();
    await tap(page, page.locator('[data-level="easy"]'));
    await expect(page.locator('#board .cell')).toHaveCount(25);
  });
}

test('works when the browser blocks storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  await page.goto('./galaxies.html');
  await tap(page, page.locator('[data-level="easy"]'));
  await tap(page, page.locator('#hint'));
  await expect(page.locator('#counts')).toContainText('Hints: 1');
});

test('survives 1,500 random taps', async ({ page }) => {
  await play(page);
  const bad = await page.evaluate(() => {
    let s = 7;
    const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n; };
    for (let i = 0; i < 1500; i++) {
      const open = document.querySelector('dialog[open]');
      const all = [...(open || document.body).querySelectorAll('button')]
        .filter((b) => b.offsetParent !== null && !b.disabled);
      if (!all.length) return 'nothing to tap at step ' + i;
      all[rnd(all.length)].click();
      const g = JSON.parse(localStorage.getItem('galaxies.game')), n = window.Galaxies.LEVELS[g.level].n;
      if (!window.Galaxies.soundCells(n, g.dots, g.cells)) return 'bad game at step ' + i;
      if ((g.state === 'playing') === window.Galaxies.isSolved(n, g.dots, g.cells)) return 'bad state at step ' + i;
    }
    return '';
  });
  expect(bad).toBe('');
});
