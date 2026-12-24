import { test, expect } from '@playwright/test';

// One ball pattern for all tests: 5 by 5 with balls at (1,1), (3,2), (0,4).
const BALLS = [6, 13, 20];
const base = { v: 1, level: 'easy', balls: BALLS, guesses: [], marks: [], fired: [], revealed: 0, mistakes: 0, state: 'playing', flagged: -1 };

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
    if (g !== null) localStorage.setItem('blackbox.game', typeof g === 'string' ? g : JSON.stringify(g));
  }, game);
  await page.goto('./black-box.html');
}
/** Opens the game and goes on with the seeded one, or starts an easy one. */
async function play(page, game = { ...base, marks: [24] }) {
  await open(page, game);
  await page.locator('#continue').click();
}
const laser = (page, l) => page.locator(`#board [data-laser="${l}"]`);
const cell = (page, c) => page.locator(`#board [data-cell="${c}"]`);
const tap = async (page, loc) => ((await page.evaluate(() => navigator.maxTouchPoints > 0)) ? loc.tap() : loc.click());

test('opens on the home page, and the tutorial goes forward and back', async ({ page }) => {
  await open(page, null);
  const help = page.locator('#dlg-help');
  await expect(page.locator('#home')).toBeVisible();
  await expect(page.locator('#continue')).toBeHidden();
  await expect(help).toBeHidden();
  await tap(page, page.locator('#home-help'));
  await expect(help.getByRole('heading', { name: 'How to play' })).toBeVisible();
  await expect(help).toBeFocused(); // no arrow but the glowing one may stand out
  await expect(page.locator('#help-back')).toBeDisabled();
  for (const l of [1, 2, 1, 2]) {
    await help.locator(`[data-laser="${l}"]`).click();
    await expect(help.locator('polyline')).toHaveAttribute('points', /\d/);
    await page.locator('#help-next').click();
  }
  await page.locator('#help-back').click();
  await expect(page.locator('#help-topic')).toHaveText('A bounce');
  await page.locator('#help-next').click();
  await help.locator('[data-cell="3"]').click();
  await expect(page.locator('#help-text')).toContainText('Not there');
  await help.locator('[data-cell="12"]').click();
  await expect(page.locator('#help-text')).toContainText('That is it');
  await page.locator('#help-next').click();
  await expect(help).toBeHidden();
  await expect(page.locator('#board')).toBeVisible();
});

test('home, continue and play again', async ({ page }) => {
  await play(page);
  await tap(page, laser(page, 1));
  await tap(page, page.locator('#go-home'));
  await expect(page.locator('#new-note')).toContainText('replaces');
  await tap(page, page.locator('#continue'));
  await expect(laser(page, 1)).toHaveText('H');
  await tap(page, page.locator('#giveup'));
  await tap(page, page.locator('#giveup-yes'));
  await tap(page, page.locator('#again'));
  await expect(page.locator('#counts')).toContainText('Lasers: 0');
  await tap(page, page.locator('#go-home'));
  await expect(page.locator('#continue')).toBeHidden();
});

test('marks explain themselves on hover, or on a tap', async ({ page, isMobile }) => {
  await play(page, { ...base, fired: [1, 18, 4] });
  const tip = page.locator('#board .tip');
  const point = (l) => (isMobile ? laser(page, l).tap() : laser(page, l).hover());
  await point(1);
  await expect(tip).toHaveText('Hit a ball');
  await point(18);
  await expect(tip).toHaveText('Bounced back');
  await point(4);
  await expect(tip).toHaveText('In one 1, out the other');
  await expect(page.locator('#board .laser.hover')).toHaveCount(2);
  const inside = await tip.evaluate((t) => {
    const a = t.getBoundingClientRect(), b = t.parentElement.getBoundingClientRect();
    return a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top && a.bottom <= b.bottom;
  });
  expect(inside).toBe(true);
  if (!isMobile) await page.mouse.move(0, 0);
  await expect(tip).toBeHidden();
});

test('fire, place, solve and see a path', async ({ page }) => {
  await play(page);
  await tap(page, laser(page, 1));
  await expect(laser(page, 1)).toHaveText('H');
  await tap(page, laser(page, 18));
  await expect(laser(page, 18)).toHaveText('R');
  await tap(page, laser(page, 4));
  await expect(laser(page, 4)).toHaveText('1');
  await expect(page.locator('#board .laser.exit')).toHaveCount(2);
  await expect(page.locator('#counts')).toContainText('Lasers: 3');
  await tap(page, laser(page, 4)); // a second tap must not count again
  await expect(page.locator('#counts')).toContainText('Lasers: 3');
  await expect(page.locator('#check')).toBeDisabled();
  for (const c of BALLS) await tap(page, cell(page, c));
  await tap(page, page.locator('#check'));
  await expect(page.locator('#status')).toContainText('Solved with 3 lasers');
  await expect(page.locator('#board .right')).toHaveCount(3);
  await tap(page, laser(page, 4));
  await expect(page.locator('#board polyline')).toHaveAttribute('points', /\d/);
});

test('wrong answers are explained, then giving up shows the balls', async ({ page }) => {
  await play(page);
  for (const c of [0, 1, 2]) await tap(page, cell(page, c));
  await tap(page, cell(page, 3));
  await expect(page.locator('#status')).toContainText('You have placed all 3 balls');
  await expect(page.locator('#board .cell.ball')).toHaveCount(3);
  await tap(page, page.locator('#check'));
  await expect(page.locator('#status')).toContainText('new laser');
  await expect(page.locator('#board .flagged')).toHaveCount(1);
  await tap(page, page.locator('#check'));
  await expect(page.locator('#status')).toContainText('does not fit');
  await expect(page.locator('#counts')).toContainText('Wrong checks: 2');
  await expect(page.locator('#counts')).toContainText('Lasers: 0');
  await tap(page, page.locator('#giveup'));
  await tap(page, page.locator('#giveup-yes'));
  await expect(page.locator('#board .missed')).toHaveCount(3);
  await expect(page.locator('#board .wrong')).toHaveCount(3);
});

test('marks, and the game is kept after a reload', async ({ page }) => {
  await play(page);
  await tap(page, page.locator('#mode-mark'));
  await tap(page, cell(page, 7));
  await expect(cell(page, 7)).toHaveClass(/mark/);
  await tap(page, page.locator('#mode-ball'));
  await tap(page, cell(page, 6));
  await tap(page, laser(page, 1));
  await page.reload();
  await page.locator('#continue').click();
  await expect(cell(page, 7)).toHaveClass(/mark/);
  await expect(cell(page, 6)).toHaveClass(/ball/);
  await expect(laser(page, 1)).toHaveText('H');
});

test('keyboard and right-click', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have neither');
  await play(page);
  await cell(page, 0).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect(cell(page, 1)).toHaveClass(/mark/);
  await page.keyboard.press('Enter');
  await expect(cell(page, 1)).toHaveClass(/ball/);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(laser(page, 1)).toHaveText('H');
  await cell(page, 9).click({ button: 'right' });
  await expect(cell(page, 9)).toHaveClass(/mark/);
});

for (const level of ['easy', 'medium', 'hard']) {
  test(`${level} fits the screen with squares big enough to tap`, async ({ page }) => {
    await play(page);
    await tap(page, page.locator('#go-home'));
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
    expect(m.w).toBeGreaterThanOrEqual(level === 'hard' ? 21 : 24);
    test.info().annotations.push({ type: 'layout', description: JSON.stringify(m) });
  });
}

const DAMAGED = {
  'not JSON': '{oops', 'null': 'null', 'a number': '7', 'an empty object': '{}',
  'unknown level': { ...base, level: 'constructor' }, 'ball off the board': { ...base, balls: [1, 2, 99] },
  'repeated balls': { ...base, balls: [1, 1, 2] }, 'missing lists': { v: 1, level: 'easy' },
  'text for a laser': { ...base, fired: ['x'] }
};
for (const [name, value] of Object.entries(DAMAGED)) {
  test(`a damaged saved game starts afresh: ${name}`, async ({ page }) => {
    await open(page, value);
    await expect(page.locator('#continue')).toBeHidden();
    await tap(page, page.locator('[data-level="easy"]'));
    await expect(page.locator('#board .laser')).toHaveCount(20);
    await tap(page, laser(page, 2));
    await expect(page.locator('#counts')).toContainText('Lasers: 1');
  });
}

test('works when the browser blocks storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  await page.goto('./black-box.html');
  await tap(page, page.locator('[data-level="easy"]'));
  await tap(page, laser(page, 2));
  await expect(page.locator('#counts')).toContainText('Lasers: 1');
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
      const g = JSON.parse(localStorage.getItem('blackbox.game'));
      const max = { easy: 3, medium: 5, hard: 8 }[g.level];
      if (g.balls.length !== max || g.guesses.length > max) return 'bad game at step ' + i;
      if (g.guesses.some((c) => g.marks.includes(c))) return 'ball and mark together at step ' + i;
    }
    return '';
  });
  expect(bad).toBe('');
});

test('works offline after one visit', async ({ page, context, browserName }) => {
  // Playwright's WebKit cannot load a page from a service worker while its
  // network is off, so tests/webdriver.mjs covers this for Safari.
  test.skip(browserName === 'webkit', 'covered by tests/webdriver.mjs');
  await play(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await tap(page, laser(page, 1));
  await context.setOffline(true);
  await page.reload();
  await page.locator('#continue').click();
  await expect(laser(page, 1)).toHaveText('H');
  await page.goto('./black-box.html?from=home');
  await page.locator('#continue').click();
  await tap(page, laser(page, 18));
  await expect(laser(page, 18)).toHaveText('R');
});
