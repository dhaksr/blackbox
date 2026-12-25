import { test, expect } from '@playwright/test';

const none = { bids: 0, held: 0, turns: 0, calls: 0, same: 0, talkBluff: 0, talkHeld: 0, raiseBluff: 0, jumpBluff: 0, raiseHeld: 0, jumpHeld: 0 };
// Easy, your turn: Mo has bid 4 fives, and there are 3.
const base = {
  v: 1, level: 'easy', hands: [[2, 5, 5], [1, 5, 6], [2, 3, 4], [3, 4, 6]], habits: ['honest', 'trusting', 'backwards'],
  guesses: [null, null, null], first: 3, bids: [{ p: 3, n: 4, f: 5, says: 0 }], called: false, stats: [none, none, none, none], moves: 1
};
// One die each for you and Mo, whose bid of 2 fives is wrong.
const lastTwo = { ...base, hands: [[5], [], [], [3]], bids: [{ p: 3, n: 2, f: 5, says: 0 }], guesses: ['honest', 'trusting', 'backwards'] };

const errors = new WeakMap();
test.beforeEach(({ page }) => {
  const list = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
});
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });

/** Opens the game with chosen storage; the seed is only written once. The clock stands still until told. */
async function open(page, game = base) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.addInitScript((g) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (g !== null) localStorage.setItem('bluffthebox.game', typeof g === 'string' ? g : JSON.stringify(g));
  }, game);
  await page.goto('./bluff-the-box.html');
}
async function play(page, game = base) {
  await open(page, game);
  await tap(page, page.locator('#continue'));
}
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('bluffthebox.game')));
const tap = async (page, loc) => ((await page.evaluate(() => navigator.maxTouchPoints > 0)) ? loc.tap() : loc.click());
const box = (page, p) => page.locator(`#boxes [data-box="${p}"]`);
/** Lets the computer players act until it is your turn or the boxes are open. */
async function wait(page) {
  for (let i = 0; i < 12; i++) {
    if (await page.locator('#next').isVisible() || await page.locator('#odds').isEnabled()) return;
    await page.clock.runFor(1300);
  }
  throw new Error('the computer players stopped');
}

test('opens on its own start page, and How to play goes forward and back', async ({ page }) => {
  await open(page, null);
  const help = page.locator('#dlg-help'), answers = page.locator('#help-answers button'), text = page.locator('#help-text');
  await expect(page.locator('#home')).toBeVisible();
  await expect(page.locator('#continue')).toBeHidden();
  await expect(help).toBeHidden();
  await tap(page, page.locator('#home-help'));
  await expect(help).toBeFocused();
  await expect(page.locator('#help-back')).toBeDisabled();
  await tap(page, answers.nth(1));
  await expect(text).toContainText('They count too');
  for (const [i, says] of [[0, 'yours included'], [2, 'Right.'], [0, 'only 1 six'], [1, 'Backwards player never'], [1, 'Well read']]) {
    await tap(page, answers.nth(i));
    await expect(text).toContainText(says);
    if (says !== 'Well read') await tap(page, page.locator('#help-next'));
  }
  await tap(page, page.locator('#help-back'));
  await expect(page.locator('#help-topic')).toHaveText('Every box has a habit');
  await tap(page, page.locator('#help-next'));
  await tap(page, page.locator('#help-next'));
  await expect(help).toBeHidden();
  await expect(page.locator('#app')).toBeVisible();
  await expect(page.locator('#hand .die')).toHaveCount(3);
});

test('calling a bluff opens the boxes, and the loser starts a die short', async ({ page }) => {
  await play(page);
  await expect(page.locator('#status')).toHaveText('Mo bids 4 fives. Raise it, or call bluff?');
  await expect(page.locator('#boxes .hidden')).toHaveCount(9);
  await tap(page, page.locator('#call'));
  await expect(page.locator('#status')).toHaveText('You call bluff on Mo’s 4 fives. There are 3 fives, so it was a bluff. Mo loses a die.');
  await expect(page.locator('#boxes .hidden')).toHaveCount(0);
  await expect(page.locator('#hand .hit, #boxes .dice .hit')).toHaveCount(3);
  await expect(box(page, 3)).toContainText('Had none');
  await tap(page, page.locator('#next'));
  await expect(page.locator('#status')).toHaveText('Mo starts this round.');
  await expect(page.locator('#boxes .hidden')).toHaveCount(8);
  await wait(page);
  await expect(page.locator('#status')).toContainText('Mo bids');
});

test('only a higher bid can be made, and the others answer it', async ({ page }) => {
  await play(page);
  await tap(page, page.locator('[data-face="6"]'));
  await expect(page.locator('#bid')).toHaveText('Bid 4 sixes');
  await expect(page.locator('#fewer')).toBeDisabled();
  await tap(page, page.locator('[data-face="5"]'));
  await expect(page.locator('#bid')).toHaveText('Bid 5 fives');
  await tap(page, page.locator('#odds'));
  await expect(page.locator('#status')).toContainText('4 fives has 46% odds');
  await tap(page, page.locator('#more'));
  await tap(page, page.locator('#fewer'));
  await tap(page, page.locator('#bid'));
  expect((await saved(page)).bids).toHaveLength(2);
  await expect(page.locator('#bid')).toBeDisabled();
  await expect(page.locator('#call')).toBeDisabled();
  await wait(page);
  expect((await saved(page)).called || (await saved(page)).bids.length > 2).toBe(true);
});

test('notes fill in when boxes open, and hold your guess', async ({ page }) => {
  await play(page);
  await tap(page, page.locator('#call'));
  await tap(page, box(page, 3));
  await expect(page.locator('#notes-title')).toHaveText('Notes on Mo');
  await expect(page.locator('#notes-seen li').first()).toHaveText('Named a number they had0 of 1');
  await expect(page.locator('#notes-habits button')).toHaveCount(3);
  await tap(page, page.locator('[data-habit="backwards"]'));
  await expect(box(page, 3)).toContainText('Backwards?');
  await tap(page, box(page, 1));
  await tap(page, page.locator('[data-habit="backwards"]')); // no two share a habit
  await expect(box(page, 1)).toContainText('Backwards?');
  await expect(box(page, 3)).toContainText('Habit?');
});

test('winning shows the habits and is remembered', async ({ page }) => {
  await play(page, lastTwo);
  await tap(page, page.locator('#call'));
  await expect(page.locator('#status')).toContainText('You win! You spotted all three habits.');
  await expect(page.locator('#boxes .guess.right')).toHaveCount(3);
  await tap(page, page.locator('#go-home'));
  await expect(page.locator('#continue')).toBeHidden();
  await expect(page.locator('[data-level="easy"]')).toContainText('Won 1 of 1');
});

test('losing your last die ends the game with your place', async ({ page }) => {
  await play(page, { ...lastTwo, hands: [[5], [5], [], [5]] });
  await tap(page, page.locator('#call'));
  await expect(page.locator('#status')).toContainText('You lose the last die. You finish third.');
  await tap(page, page.locator('#next'));
  await expect(page.locator('#hand .die')).toHaveCount(3);
  await expect(page.locator('#boxes .guess').first()).toHaveText('Habit?');
});

for (const level of ['easy', 'medium', 'hard']) {
  test(`${level} fits the screen, closed and open`, async ({ page }) => {
    await open(page, null);
    await tap(page, page.locator(`[data-level="${level}"]`));
    const fits = async () => {
      const m = await page.evaluate(() => ({
        over: document.documentElement.scrollWidth - innerWidth,
        below: document.documentElement.scrollHeight - innerHeight,
        small: [...document.querySelectorAll('#app button')].filter((b) => b.offsetParent)
          .filter((b) => b.getBoundingClientRect().width < 40 || b.getBoundingClientRect().height < 43).length,
        spill: [...document.querySelectorAll('#boxes .box > *')].filter((e) => e.scrollWidth > e.parentNode.clientWidth).length
      }));
      expect(m.over).toBeLessThanOrEqual(0);
      expect(m.below).toBeLessThanOrEqual(40);
      expect(m.small).toBe(0);
      expect(m.spill).toBe(0);
    };
    await fits();
    await tap(page, page.locator('#bid'));
    await wait(page);
    if (await page.locator('#call').isVisible()) {
      await fits();
      await tap(page, page.locator('#call'));
    }
    await fits();
  });
}

test('the game is kept after a reload, and nobody plays on behind a dialog or the start page', async ({ page }) => {
  await play(page);
  await tap(page, page.locator('#bid'));
  await tap(page, box(page, 2));
  await page.clock.runFor(10000);
  expect((await saved(page)).bids).toHaveLength(2);
  await tap(page, page.locator('#dlg-notes .close'));
  await tap(page, page.locator('#go-home'));
  await page.clock.runFor(10000);
  expect((await saved(page)).bids).toHaveLength(2);
  await page.reload();
  await tap(page, page.locator('#continue'));
  await expect(page.locator('#status')).toContainText('You bid');
  await wait(page);
});

test('keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have none');
  await play(page);
  await page.keyboard.press('6');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#bid')).toHaveText('Bid 5 sixes');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#bid')).toHaveText('Bid 4 sixes');
  await page.keyboard.press('b');
  await expect(page.locator('#next')).toBeVisible();
});

const DAMAGED = {
  'not JSON': '{oops', 'null': 'null', 'a number': '7', 'an empty object': '{}', 'unknown level': { ...base, level: 'constructor' },
  'a die showing 7': { ...base, hands: [[7], [1], [1], [1]] }, 'no dice of your own': { ...base, hands: [[], [1], [1], [1]] },
  'a habit twice': { ...base, habits: ['honest', 'honest', 'trusting'] }, 'a bid out of turn': { ...base, first: 1 },
  'bids going down': { ...base, bids: [{ p: 3, n: 4, f: 5, says: 0 }, { p: 0, n: 1, f: 1, says: 0 }] }, 'no notes': { ...base, stats: [] }
};
for (const [name, value] of Object.entries(DAMAGED)) {
  test(`a damaged saved game starts afresh: ${name}`, async ({ page }) => {
    await open(page, value);
    await expect(page.locator('#continue')).toBeHidden();
    await tap(page, page.locator('[data-level="easy"]'));
    await expect(page.locator('#hand .die')).toHaveCount(3);
  });
}

test('works when the browser blocks storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  await page.goto('./bluff-the-box.html');
  await tap(page, page.locator('[data-level="easy"]'));
  await tap(page, page.locator('#bid'));
  await expect(page.locator('#status')).toContainText('You bid');
});

test('survives 1,500 random taps', async ({ page }) => {
  await open(page, base);
  let opened = 0;
  for (let round = 0; round < 100; round++) {
    const bad = await page.evaluate((seed) => {
      let s = seed * 7919 + 7;
      const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n; };
      for (let i = 0; i < 15; i++) {
        const top = document.querySelector('dialog[open]');
        const all = [...(top || document.body).querySelectorAll('button')].filter((b) => b.offsetParent !== null && !b.disabled);
        if (!all.length) return 'nothing to tap at step ' + i;
        all[rnd(all.length)].click();
        const g = JSON.parse(localStorage.getItem('bluffthebox.game'));
        if (!window.BluffTheBox.valid(g)) return 'bad game at step ' + i;
      }
      return '';
    }, round);
    expect(bad).toBe('');
    await page.clock.runFor(5000);
    opened += (await saved(page)).called ? 1 : 0;
  }
  expect(opened).toBeGreaterThan(0);
});
