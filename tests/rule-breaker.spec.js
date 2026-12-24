import { test, expect } from '@playwright/test';

const errors = new WeakMap();
test.beforeEach(({ page }) => {
  const list = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
});
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });

// The secret rule in most tests: at least one tile is orange (tiles 0, 1 and 2).
const base = {
  v: 1, level: 'easy', law: 'has0', row: [3, -1, -1], at: 0, hint: false, mistakes: 0, state: 'playing', quiz: null,
  seen: [{ r: [0, 4, 5], k: 'start' }, { r: [3, 4, 5], k: 'start' }]
};
/** Opens the game with chosen storage; the seed is only written once. */
async function open(page, game = base) {
  await page.addInitScript((g) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (g !== null) localStorage.setItem('rulebreaker.game', typeof g === 'string' ? g : JSON.stringify(g));
  }, game);
  await page.goto('./rule-breaker.html');
}
async function play(page, game = base) {
  await open(page, game);
  await page.locator('#continue').click();
}
const tap = async (page, loc) => ((await page.evaluate(() => navigator.maxTouchPoints > 0)) ? loc.tap() : loc.click());
async function tryRow(page, row) {
  for (const t of row) await tap(page, page.locator(`#palette [data-tile="${t}"]`));
  await tap(page, page.locator('#try'));
}
/** Answers the final test by the rule, with the first `slips` answers wrong. */
async function answer(page, slips = 0) {
  const lines = await page.locator('.question').all();
  expect(lines).toHaveLength(6);
  for (const [i, q] of lines.entries()) {
    const yes = /orange/.test(await q.locator('.set').getAttribute('aria-label'));
    await tap(page, q.locator(yes === (i >= slips) ? '.say-yes' : '.say-no'));
  }
}
const accepted = (page) => page.locator('#evidence .yes .set');
const rejected = (page) => page.locator('#evidence .no .set');

test('opens on its home page, and How to play goes forward and back', async ({ page }) => {
  await open(page, null);
  const help = page.locator('#dlg-help'), text = page.locator('#help-text'), next = page.locator('#help-next');
  await expect(page.locator('#continue')).toBeHidden();
  await expect(page.locator('#all-games')).toHaveAttribute('href', 'index.html');
  await expect(help).toBeHidden();
  await tap(page, page.locator('#home-help'));
  await expect(help).toBeFocused();
  await expect(page.locator('#help-back')).toBeDisabled();
  await tap(page, help.getByRole('button', { name: 'Try it' }));
  await expect(text).toContainText('Accepted!');
  await tap(page, next);
  await tap(page, help.getByRole('button', { name: 'Change the orange circle to blue' }));
  await expect(text).toContainText('Rejected!');
  await tap(page, next);
  await tap(page, page.locator('#help-play .set').nth(1));
  await expect(text).toContainText('Not that one');
  await tap(page, page.locator('#help-play .set').nth(0));
  await expect(text).toContainText('Yes!');
  await tap(page, next);
  await tap(page, page.locator('#help-back'));
  await expect(page.locator('#help-step')).toHaveText('3 of 4');
  await tap(page, next);
  await tap(page, help.getByRole('button', { name: 'No' }));
  await expect(text).toContainText('Look again');
  await tap(page, help.getByRole('button', { name: 'Yes' }));
  await expect(text).toContainText('Right!');
  await tap(page, next);
  await expect(help).toBeHidden();
  await expect(page.locator('#slots button')).toHaveCount(3);
});

test('trying rows sorts them, and a repeated row is not counted', async ({ page }) => {
  await play(page);
  await expect(page.locator('#try')).toBeDisabled();
  await tryRow(page, [3, 3, 0]);
  await expect(page.locator('#status')).toHaveText('✓ Accepted.');
  await expect(accepted(page).first()).toHaveAttribute('aria-label', 'blue circle, blue circle, orange circle');
  await expect(accepted(page).first()).toHaveClass(/new/);
  await tap(page, page.locator('#slots [data-slot="2"]')); // change one tile
  await tap(page, page.locator('#palette [data-tile="8"]'));
  await tap(page, page.locator('#try'));
  await expect(page.locator('#status')).toHaveText('✗ Rejected.');
  await expect(rejected(page)).toHaveCount(2);
  await expect(page.locator('#counts')).toHaveText('Tries: 2');
  await tap(page, page.locator('#try'));
  await expect(page.locator('#status')).toContainText('not counted');
  await expect(page.locator('#counts')).toHaveText('Tries: 2');
  await tap(page, accepted(page).last()); // an old row can be used again
  await expect(page.locator('#slots [data-slot="0"]')).toHaveAttribute('aria-label', 'Place 1, orange circle');
});

test('the final test: win, best score, and play again', async ({ page }) => {
  await play(page);
  await tryRow(page, [3, 3, 0]);
  await tap(page, page.locator('#know'));
  await expect(page.locator('#quiz-check')).toBeDisabled();
  await answer(page);
  await tap(page, page.locator('#quiz-check'));
  await expect(page.locator('#status')).toHaveText('You cracked it in 1 try! That is your best on Easy.');
  await expect(page.locator('#rule-text')).toHaveText('At least one tile is orange.');
  await tap(page, page.locator('#again'));
  await expect(page.locator('#counts')).toHaveText('Tries: 0');
  await expect(page.locator('#evidence .set')).toHaveCount(2);
  await tap(page, page.locator('#go-home'));
  await expect(page.locator('#continue')).toBeHidden();
  await expect(page.locator('[data-level="easy"]')).toContainText('Best: 1 try');
});

test('a failed test shows one mistake, and the game goes on', async ({ page }) => {
  await play(page);
  await tap(page, page.locator('#know'));
  await answer(page, 2);
  await tap(page, page.locator('#quiz-check'));
  await expect(page.locator('#status')).toContainText('Not yet: 4 of 6 right.');
  await expect(page.locator('#evidence .new')).toHaveCount(1);
  await expect(page.locator('#evidence .set')).toHaveCount(3);
  await expect(page.locator('#counts')).toHaveText('Tries: 0Failed tests: 1');
  await tap(page, page.locator('#know'));
  await answer(page);
  await tap(page, page.locator('#quiz-check'));
  await expect(page.locator('#status')).toHaveText('You cracked it in 0 tries!'); // no best after a failed test
});

test('answers are kept on going back, on reload, and until a new row is tried', async ({ page }) => {
  await play(page);
  await tap(page, page.locator('#know'));
  const first = await page.locator('.question .set').first().getAttribute('aria-label');
  await answer(page);
  await tap(page, page.locator('#quiz-back'));
  await tap(page, page.locator('#know'));
  await expect(page.locator('.question [aria-pressed="true"]')).toHaveCount(6);
  await page.reload();
  await page.locator('#continue').click();
  await expect(page.locator('.question .set').first()).toHaveAttribute('aria-label', first);
  await expect(page.locator('#quiz-check')).toBeEnabled();
  await tap(page, page.locator('#quiz-back'));
  await tryRow(page, [8, 8, 8]);
  await tap(page, page.locator('#know'));
  await expect(page.locator('.question [aria-pressed="true"]')).toHaveCount(0);
});

test('hint, then giving up tells the rule', async ({ page }) => {
  await play(page);
  await tap(page, page.locator('#hint'));
  await expect(page.locator('#status')).toHaveText('Only colour matters. Count the tiles.');
  await expect(page.locator('#counts')).toContainText('Hint: used');
  await tap(page, page.locator('#giveup'));
  await tap(page, page.locator('#giveup-yes'));
  await expect(page.locator('#rule-text')).toHaveText('At least one tile is orange.');
});

test('works with the keyboard alone', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have none');
  await play(page);
  await page.locator('#palette [data-tile="0"]').focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Enter');
  await page.locator('#try').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#status')).toHaveText('✓ Accepted.');
  await expect(page.locator('#try')).toBeFocused();
});

for (const level of ['easy', 'medium', 'hard']) {
  test(`${level} fits the screen with everything big enough to tap`, async ({ page }) => {
    await open(page, null);
    await tap(page, page.locator(`[data-level="${level}"]`));
    const check = () => page.evaluate(() => {
      const out = [], d = document.documentElement;
      if (d.scrollWidth > innerWidth) out.push('wider than the screen');
      if (d.scrollHeight > innerHeight) out.push(`taller than the screen: ${d.scrollHeight} > ${innerHeight}`);
      document.querySelectorAll('#app button').forEach((b) => {
        const r = b.getBoundingClientRect(), list = b.closest('.list');
        if (!r.width) return;
        if (r.width < 44 || r.height < 43.5) out.push(`small: ${b.textContent || b.getAttribute('aria-label')} ${r.width} x ${r.height}`);
        if (!list && (r.bottom > innerHeight || r.right > innerWidth || r.left < 0)) out.push('off screen: ' + b.textContent);
      });
      const l = document.querySelector('.list');
      if (l.clientHeight && l.clientHeight < 90) out.push('list too short: ' + l.clientHeight);
      return out;
    });
    for (let i = 0; i < 12; i++) await tryRow(page, level === 'easy' ? [i % 9, 1, 2 + (i % 2)] : [i % 9, 1, 2, i % 2]);
    expect(await check()).toEqual([]);
    await tap(page, page.locator('#know'));
    expect(await check()).toEqual([]);
    await tap(page, page.locator('#quiz-back'));
    await tap(page, page.locator('#giveup'));
    await tap(page, page.locator('#giveup-yes'));
    expect(await check()).toEqual([]);
  });
}

test('the smallest phone: the game and How to play fit without scrolling', async ({ page, isMobile }) => {
  for (const [width, height] of isMobile ? [[320, 568], [667, 331]] : [[320, 568], [667, 331], [1024, 600]]) {
    await page.setViewportSize({ width, height });
    await page.goto('./rule-breaker.html');
    await tap(page, page.locator('#home-help'));
    for (let i = 0; i < 4; i++) {
      const over = () => page.locator('#dlg-help').evaluate((d) => Math.max(d.scrollHeight - d.clientHeight, d.scrollWidth - d.clientWidth));
      expect(await over(), `${width} x ${height}, step ${i + 1}`).toBeLessThanOrEqual(0);
      await tap(page, page.locator('#help-play button').first());
      expect(await over(), `${width} x ${height}, step ${i + 1} done`).toBeLessThanOrEqual(0);
      if (i < 3) await tap(page, page.locator('#help-next'));
    }
    await tap(page, page.locator('#help-close'));
    await tap(page, page.locator('[data-level="hard"]'));
    await tryRow(page, [0, 1, 2, 3]);
    const over = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]);
    expect(Math.max(...over), `game at ${width} x ${height}`).toBeLessThanOrEqual(0);
  }
});

const DAMAGED = {
  'not JSON': '{oops', 'null': 'null', 'an empty object': '{}', 'unknown level': { ...base, level: 'constructor' },
  'unknown rule': { ...base, law: 'nope' }, 'tile that does not exist': { ...base, row: [0, 9, 1] },
  'a row twice': { ...base, seen: [base.seen[0], base.seen[0]] }, 'test without questions': { ...base, state: 'testing' },
  'broken questions': { ...base, state: 'testing', quiz: { rows: [[1]], answers: [] } }
};
for (const [name, value] of Object.entries(DAMAGED)) {
  test(`a damaged saved game starts afresh: ${name}`, async ({ page }) => {
    await open(page, value);
    await expect(page.locator('#continue')).toBeHidden();
    await tap(page, page.locator('[data-level="easy"]'));
    await expect(page.locator('#evidence .set')).toHaveCount(2);
  });
}

test('works when the browser blocks storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  await page.goto('./rule-breaker.html');
  await tap(page, page.locator('[data-level="hard"]'));
  await tap(page, page.locator('#hint'));
  await expect(page.locator('#status')).toContainText('colour part and a shape part');
});

test('survives 1,500 random taps', async ({ page }) => {
  await play(page);
  const bad = await page.evaluate(() => {
    let s = 7;
    const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n; };
    for (let i = 0; i < 1500; i++) {
      const open = document.querySelector('dialog[open]');
      const all = [...(open || document.body).querySelectorAll('button')].filter((b) => b.offsetParent !== null && !b.disabled);
      if (!all.length) return 'nothing to tap at step ' + i;
      all[rnd(all.length)].click();
      const g = JSON.parse(localStorage.getItem('rulebreaker.game'));
      if (new Set(g.seen.map((x) => String(x.r))).size !== g.seen.length) return 'a row twice at step ' + i;
      if ((g.state === 'testing') !== (document.getElementById('quiz').hidden === false)) return 'wrong screen at step ' + i;
    }
    return '';
  });
  expect(bad).toBe('');
  await page.reload(); // whatever was saved is still a sound game
  await expect(page.locator('#home')).toBeVisible();
});

test('works offline after one visit', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'covered by tests/webdriver.mjs');
  await play(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await tryRow(page, [3, 3, 0]);
  await context.setOffline(true);
  await page.goto('./rule-breaker.html');
  await page.locator('#continue').click();
  await expect(accepted(page)).toHaveCount(2);
});
