import { test, expect } from '@playwright/test';

// One fixed easy grid. Mines are *, and the liar of each row is in brackets:
//   1   *   2  [1]  *
//  [3]  3   *   2   1
//   *   3  [3]  2   0
//   1   2   *   1  [1]
//   0   1   1  [2]  0
const MINES = [1, 4, 7, 10, 17];
const LIARS = [3, 5, 12, 19, 23];
const base = {
  v: 1, level: 'easy', mines: MINES, liars: LIARS, lies: [-1, 1, 1, 1, 1],
  open: [0, 2, 9, 14, 20], flags: [], marks: [-1, -1, -1, -1, -1], blown: [], moves: 1, hints: 0, slips: 0, state: 'playing'
};
const SAFE = [...Array(25).keys()].filter((c) => !MINES.includes(c));
const allOpen = { ...base, open: SAFE, flags: MINES };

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
    if (g !== null) localStorage.setItem('liarsgrid.game', typeof g === 'string' ? g : JSON.stringify(g));
  }, game);
  await page.goto('./liars-grid.html');
}
async function play(page, game = base) {
  await open(page, game);
  await page.locator('#continue').click();
}
const cell = (page, c) => page.locator(`#board [data-cell="${c}"]`);
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('liarsgrid.game')));
const tap = async (page, loc) => ((await page.evaluate(() => navigator.maxTouchPoints > 0)) ? loc.tap() : loc.click());

test('opens on its own start page, and How to play goes forward and back', async ({ page }) => {
  await open(page, null);
  const help = page.locator('#dlg-help');
  await expect(page.locator('#home')).toBeVisible();
  await expect(page.locator('#continue')).toBeHidden();
  await expect(help).toBeHidden();
  await tap(page, page.locator('#home-help'));
  await expect(help).toBeFocused();
  await expect(page.locator('#help-back')).toBeDisabled();
  for (const [c, says] of [[4, 'Safe!'], [5, 'Flag mine'], [1, 'Caught!'], [6, 'trust the rest']]) {
    await tap(page, help.locator(`[data-cell="${c}"]`));
    await expect(page.locator('#help-text')).toContainText(says);
    await tap(page, page.locator('#help-next'));
  }
  await tap(page, page.locator('#help-back'));
  await expect(page.locator('#help-topic')).toHaveText('A caught liar helps you');
  await tap(page, page.locator('#help-next'));
  await tap(page, help.locator('[data-cell="4"]'));
  await expect(page.locator('#help-text')).toContainText('only one 0');
  await tap(page, help.locator('[data-cell="6"]'));
  await expect(page.locator('#help-text')).toContainText('That is the trick');
  await tap(page, page.locator('#help-next'));
  await expect(help).toBeHidden();
  await expect(page.locator('#board .cell')).toHaveCount(25);
});

test('open, flag, mark liars, and win perfectly', async ({ page }) => {
  await play(page);
  await tap(page, page.locator('#mode-flag'));
  await tap(page, cell(page, 1));
  await expect(cell(page, 1).locator('.flag')).toBeVisible();
  await tap(page, page.locator('#mode-open'));
  await tap(page, cell(page, 1)); // a flag protects its square
  await expect(page.locator('#status')).toContainText('flagged');
  await tap(page, cell(page, 2));
  await expect(cell(page, 2)).toHaveClass(/liar/);
  for (const c of SAFE.filter((s) => !base.open.includes(s))) await tap(page, cell(page, c));
  await expect(page.locator('#status')).toContainText('4 to go');
  await expect(page.locator('#board .flag')).toHaveCount(5); // the rest must be mines
  await tap(page, cell(page, 3)); // a row has only one liar, so the mark moves
  await expect(cell(page, 2)).not.toHaveClass(/liar/);
  await expect(page.locator('#counts')).toContainText('Liars: 1 of 5');
  for (const c of LIARS.slice(1)) await tap(page, cell(page, c));
  await expect(page.locator('#status')).toContainText('Solved perfectly');
  await expect(page.locator('#board .right .tally, #board .tally.right')).toHaveCount(5);
  await tap(page, page.locator('#go-home'));
  await expect(page.locator('#continue')).toBeHidden();
  await expect(page.locator('[data-level="easy"]')).toContainText('Won 1, 1 perfect');
});

test('a wrong liar at the end is pointed out by row', async ({ page }) => {
  await play(page, allOpen);
  for (const c of [0, 5, 12, 19, 20]) await tap(page, cell(page, c));
  await expect(page.locator('#status')).toContainText('rows 1 and 5');
  await tap(page, cell(page, 3));
  await expect(page.locator('#status')).toContainText('row 5');
  await tap(page, cell(page, 23));
  await expect(page.locator('#status')).toHaveText('Solved! You found every mine and every liar.');
});

test('three mines end the game and show the answer', async ({ page }) => {
  await play(page);
  await tap(page, cell(page, 1));
  await expect(page.locator('#status')).toContainText('two lives left');
  await tap(page, cell(page, 1)); // the same mine cannot cost another life
  await tap(page, cell(page, 4));
  await expect(page.locator('#status')).toContainText('one life left');
  await tap(page, cell(page, 7));
  await expect(page.locator('#status')).toContainText('last life');
  await expect(page.locator('#board .blown')).toHaveCount(3);
  await expect(page.locator('#board .cell.liar')).toHaveCount(5);
  await expect(page.locator('#board .tally.right')).toHaveCount(0);
  await tap(page, page.locator('#again'));
  await expect(page.locator('#counts')).toContainText('Mines: 0 of 5');
  await expect(page.locator('#tools')).toBeVisible();
});

test('giving up shows the answer', async ({ page }) => {
  await play(page);
  await tap(page, page.locator('#giveup'));
  await tap(page, page.locator('#giveup-yes'));
  await expect(page.locator('#board .cell.liar')).toHaveCount(5);
  await expect(page.locator('#board .mine')).toHaveCount(5);
});

for (const level of ['easy', 'medium', 'hard']) {
  test(`hints alone solve a new ${level} game, without losing a life`, async ({ page }) => {
    await open(page, null);
    await tap(page, page.locator(`[data-level="${level}"]`));
    for (let i = 0; i < 90 && await page.locator('#hint').isVisible(); i++) {
      await page.locator('#hint').click();
      const said = await page.locator('#status').textContent();
      const mode = said.includes('must be a mine') || said.includes('flag is wrong') ? '#mode-flag' : '#mode-open';
      await page.locator(mode).click();
      await page.locator('#board .glow').dispatchEvent('click'); // it pulses, so it never holds still
    }
    await expect(page.locator('#status')).toHaveText('Solved! You found every mine and every liar.');
    expect((await saved(page)).blown).toEqual([]);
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
    expect(m.w).toBeGreaterThanOrEqual(30);
    expect(m.below).toBeLessThanOrEqual(40);
  });
}

test('a hint spots a wrong flag', async ({ page }) => {
  await play(page, { ...base, open: SAFE.filter((c) => c !== 24), flags: [...MINES, 24] });
  await tap(page, page.locator('#hint'));
  await expect(page.locator('#status')).toContainText('its flag is wrong');
  await expect(cell(page, 24)).toHaveClass(/glow/);
});

test('the game is kept after a reload', async ({ page }) => {
  await play(page);
  await tap(page, cell(page, 6));
  await tap(page, cell(page, 9));
  await tap(page, cell(page, 1));
  await page.reload();
  await tap(page, page.locator('#continue'));
  await expect(cell(page, 6)).toHaveText('3');
  await expect(cell(page, 9)).toHaveClass(/liar/);
  await expect(cell(page, 1)).toHaveClass(/blown/);
});

test('keyboard and right-click', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have neither');
  await play(page);
  await cell(page, 0).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect(cell(page, 1).locator('.flag')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(cell(page, 6)).toHaveText('3');
  await page.keyboard.press('Space');
  await expect(cell(page, 6)).toHaveClass(/liar/);
  await expect(page.locator('#board .near')).toHaveCount(8);
  await cell(page, 11).hover(); // a mouse left on the board changes nothing
  await cell(page, 0).hover();
  await expect(page.locator('#board .near')).toHaveCount(8);
});

test('every right-click puts a flag on or takes it off', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no right-click');
  await play(page);
  await page.evaluate(() => {
    window.seen = [];
    for (const type of ['mousedown', 'contextmenu', 'mouseup']) {
      document.addEventListener(type, (e) => {
        const c = e.target.closest('[data-cell]');
        window.seen.push(type + ' ' + (c ? c.dataset.cell : e.target.tagName) + ' button ' + e.button);
      }, true);
    }
  });
  for (let i = 1; i <= 10; i++) {
    await page.evaluate(() => { window.seen.length = 0; });
    await cell(page, 7).click({ button: 'right' });
    const flags = await cell(page, 7).locator('.flag').count();
    const seen = await page.evaluate(() => window.seen.join(', '));
    expect(flags, `right-click ${i} gave: ${seen}`).toBe(i % 2);
  }
});

const DAMAGED = {
  'not JSON': '{oops', 'null': 'null', 'a number': '7', 'an empty object': '{}',
  'unknown level': { ...base, level: 'constructor' }, 'mine off the grid': { ...base, mines: [1, 4, 7, 10, 99] },
  'an open mine': { ...base, open: [1] }, 'a liar in the wrong row': { ...base, liars: [5, 3, 12, 19, 23] },
  'text for a mark': { ...base, marks: ['x', -1, -1, -1, -1] }, 'no lives left': { ...base, blown: [1, 4, 7] }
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
  await page.goto('./liars-grid.html');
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
      const g = JSON.parse(localStorage.getItem('liarsgrid.game'));
      if (g.open.some((c) => g.mines.includes(c) || g.flags.includes(c))) return 'bad game at step ' + i;
      if (g.blown.length > 3 || (g.blown.length === 3 && g.state === 'playing')) return 'bad lives at step ' + i;
    }
    return '';
  });
  expect(bad).toBe('');
});
