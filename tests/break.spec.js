import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const games = JSON.parse(readFileSync(new URL('../src/games.json', import.meta.url), 'utf8')).flatMap((g) => g.games).filter((g) => g.ready);
const MINUTE = 60000;
const errors = new WeakMap();
test.beforeEach(({ page }) => {
  errors.set(page, []);
  page.on('pageerror', (e) => errors.get(page).push(e.message));
});
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });

const tap = async (page, loc) => ((await page.evaluate(() => navigator.maxTouchPoints > 0)) ? loc.tap() : loc.click());
/** A press on the nudge; it ignores those in its first moments. */
const answer = async (page, id) => { await page.waitForTimeout(750); await tap(page, page.locator(id)); };
const time = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('break.time')));

/** Opens a page as if the person had played for so many minutes, a moment ago. */
async function open(page, url, played, settings, more = {}) {
  await page.addInitScript(([played, settings, more]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (played !== null) localStorage.setItem('break.time', JSON.stringify({ played: played * 60000, at: Date.now(), due: 0, ...more }));
    if (settings) localStorage.setItem('break.settings', JSON.stringify(settings));
  }, [played, settings, more]);
  await page.goto(url);
}
const start = (page) => tap(page, page.locator('#levels button').first());

for (const g of games) {
  test(`${g.name}: nudges after 30 minutes, fits, and lets the game go on`, async ({ page }) => {
    await open(page, `./${g.id}.html`, 29.98);
    await start(page);
    const box = page.locator('#break');
    if (await page.locator('#pause').count()) {
      await page.waitForTimeout(3500);
      await expect(box).toBeHidden(); // not in the middle of a wave
      await tap(page, page.locator('#pause'));
    }
    await expect(box).toBeVisible();
    await expect(page.locator('#break-text')).not.toBeEmpty();
    await expect(page.locator('#break-text')).not.toContainText('{');
    const fits = () => box.evaluate((d) => {
      const r = d.getBoundingClientRect();
      return d.scrollWidth <= d.clientWidth && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    });
    expect(await fits()).toBe(true);
    for (const b of await box.locator('button:visible').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await answer(page, '#break-change');
    expect(await fits()).toBe(true);
    await tap(page, page.locator('#break-done'));
    await expect(box).toBeHidden();
    await expect(page.locator('#app')).toBeVisible();
  });
}

test('5 more minutes means five more minutes', async ({ page }) => {
  await open(page, './2048.html', 31);
  await start(page);
  await expect(page.locator('#break')).toBeVisible();
  await answer(page, '#break-later');
  await expect(page.locator('#break')).toBeHidden();
  const t = await time(page);
  expect(t.due - t.played).toBeGreaterThan(4.9 * MINUTE);
  await page.waitForTimeout(2500);
  await expect(page.locator('#break')).toBeHidden();
  await page.evaluate(() => {
    const t = JSON.parse(localStorage.getItem('break.time'));
    localStorage.setItem('break.time', JSON.stringify({ ...t, played: t.due }));
  });
  await expect(page.locator('#break')).toBeVisible();
});

test('a break counts down, and starts the time again', async ({ page }) => {
  await page.clock.install();
  await open(page, './2048.html', 31, { length: 2 });
  await start(page);
  await page.clock.runFor(5000);
  await tap(page, page.locator('#break-go'));
  await expect(page.locator('#break-clock')).toHaveText('2:00');
  expect((await time(page)).played).toBe(0);
  await page.clock.runFor(60000);
  await expect(page.locator('#break-clock')).toHaveText('1:00');
  await page.clock.runFor(61000);
  await expect(page.locator('#break-title')).toHaveText('You did it!');
  await tap(page, page.locator('#break-later'));
  await expect(page.locator('#break')).toBeHidden();
  await page.clock.runFor(10000);
  await expect(page.locator('#break')).toBeHidden();
});

test('only playing counts, and time away is a break', async ({ page }) => {
  await page.clock.install();
  await open(page, './2048.html', 10);
  await page.clock.runFor(30000);
  expect((await time(page)).played).toBe(10 * MINUTE); // the start page
  await start(page);
  await page.clock.runFor(60000);
  const { played } = await time(page);
  expect(played).toBeGreaterThan(10.9 * MINUTE);
  expect(played).toBeLessThan(11.1 * MINUTE);
  await page.clock.runFor(10 * MINUTE); // nobody there
  await page.locator('#board').hover();
  await page.keyboard.press('ArrowLeft');
  await page.clock.runFor(3000);
  expect((await time(page)).played).toBeLessThan(5000);
});

test('settings are kept, shared by all games, and can be tried at once', async ({ page }) => {
  await open(page, './', null);
  await tap(page, page.getByRole('button', { name: 'Break reminders' }));
  await expect(page.locator('#break-own')).toBeHidden();
  await page.locator('#break-every').selectOption('10');
  await page.locator('#break-who').selectOption('own');
  await page.locator('#break-words').fill('Aswd <b>tea</b> & சாப்பிடு');
  await tap(page, page.locator('#break-try'));
  await expect(page.locator('#break-text')).toHaveText('Aswd <b>tea</b> & சாப்பிடு');
  await tap(page, page.locator('#break-later')); // back in the settings
  await tap(page, page.locator('#break-done'));
  await page.evaluate(() => localStorage.setItem('break.time', JSON.stringify({ played: 600000, at: Date.now(), due: 0 })));
  await page.goto('./tracks.html');
  await start(page);
  await expect(page.locator('#break-text')).toHaveText('Aswd <b>tea</b> & சாப்பிடு');
});

test('each character has its own lines', async ({ page }) => {
  await open(page, './', null);
  await tap(page, page.getByRole('button', { name: 'Break reminders' }));
  for (const [who, title] of [['cat', 'The cat says'], ['auntie', 'Auntie says'], ['robot', 'The robot says']]) {
    await page.locator('#break-who').selectOption(who);
    await tap(page, page.locator('#break-try'));
    await expect(page.locator('#break-title')).toHaveText(title);
    await tap(page, page.locator('#break-later'));
  }
});

test('turned off, it stays quiet', async ({ page }) => {
  await open(page, './2048.html', 31);
  await start(page);
  await expect(page.locator('#break')).toBeVisible();
  await answer(page, '#break-change');
  await tap(page, page.locator('#break-on'));
  await expect(page.locator('#break-options')).toBeHidden();
  await tap(page, page.locator('#break-done'));
  await page.evaluate(() => localStorage.setItem('break.time', JSON.stringify({ played: 9e6, at: Date.now(), due: 0 })));
  await page.waitForTimeout(4000);
  await expect(page.locator('#break')).toBeHidden();
});

test('keys and taps meant for the game do nothing to a nudge, nor the other way round', async ({ page }) => {
  await open(page, './2048.html', 31, { who: 'own', words: '' });
  await start(page);
  const tiles = () => page.evaluate(() => JSON.stringify(localStorage));
  await page.evaluate(() => {
    window.early = [];
    new MutationObserver(() => {
      if (!document.getElementById('break').open) return;
      document.getElementById('break-go').click();
      window.early.push(document.getElementById('break-go').hidden);
    }).observe(document.getElementById('break'), { attributes: true, attributeFilter: ['open'] });
  });
  await expect(page.locator('#break')).toBeVisible();
  expect(await page.evaluate(() => window.early)).toEqual([false]);
  await page.waitForTimeout(800);
  const before = await tiles();
  for (const k of [' ', 'Enter', 'ArrowLeft', 'ArrowUp', 'd']) await page.keyboard.press(k);
  await expect(page.locator('#break-go')).toBeVisible();
  await tap(page, page.locator('#break-change'));
  await page.locator('#break-words').pressSequentially('was sad');
  await expect(page.locator('#break-words')).toHaveValue('was sad');
  await tap(page, page.locator('#break-done'));
  const strip = (s) => Object.entries(JSON.parse(s)).filter(([k]) => !k.startsWith('break.'));
  expect(strip(await tiles())).toEqual(strip(before));
});

for (const [id, event] of [['jelly-fleet', 'wave'], ['last-lighthouse', 'night']]) {
  test(`${id}: overdue, it comes at the next ${event}, and pauses the game`, async ({ page }) => {
    await open(page, `./${id}.html`, 31);
    await start(page);
    await page.waitForTimeout(1200);
    await expect(page.locator('#break')).toBeHidden();
    await page.evaluate(() => window.dispatchEvent(new Event('lull')));
    await expect(page.locator('#break')).toBeVisible();
    await answer(page, '#break-later');
    await expect(page.locator('#end-title')).toHaveText('Paused');
    await tap(page, page.locator('#end-go'));
    await expect(page.locator('#pause')).toBeEnabled();
  });
}

test('broken or missing storage does no harm, and nothing shows in a replay', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('break.time', '{"played":"x","at":null}');
    localStorage.setItem('break.settings', '{"every":-3,"who":"constructor","words":7}');
  });
  await page.goto('./2048.html');
  await tap(page, page.getByRole('button', { name: 'Break reminders' }));
  await expect(page.locator('#break-every')).toHaveValue('30');
  await expect(page.locator('#break-who')).toHaveValue('any');
  await tap(page, page.locator('#break-done'));
  await page.evaluate(() => {
    window.REPLAY = true;
    localStorage.setItem('break.time', JSON.stringify({ played: 9e6, at: Date.now(), due: 0 }));
  });
  await start(page);
  await page.waitForTimeout(3500);
  await expect(page.locator('#break')).toBeHidden();
  await page.evaluate(() => { window.REPLAY = false; });
  await expect(page.locator('#break')).toBeVisible();
});
