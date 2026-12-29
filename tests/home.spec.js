import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const genres = JSON.parse(readFileSync(new URL('../src/games.json', import.meta.url), 'utf8'));
const ready = genres.flatMap((g) => g.games).filter((g) => g.ready);

test('lists every genre, and fits the screen', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([...genres.filter((g) => g.games.length), ...genres.filter((g) => !g.games.length)].map((g) => g.genre));
  await expect(page.locator('a.game')).toHaveCount(ready.length);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(over).toBeLessThanOrEqual(0);
});

test('Black Box is under Puzzles, and leads back', async ({ page }) => {
  await page.goto('./');
  await page.locator('section', { hasText: 'Puzzles' }).getByRole('link', { name: 'Black Box' }).click();
  await expect(page).toHaveTitle('Black Box');
  await page.locator('#all-games').click();
  await expect(page).toHaveTitle('Offline Games');
});

test('one visit to the home page makes every game work offline', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'covered by tests/webdriver.mjs');
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  for (const g of ready) {
    await page.goto('./index.html');
    await page.locator(`a[href="${g.id}.html"]`).click();
    await expect(page).toHaveTitle(g.name);
  }
});

test('every game is on the first screen, big enough to tap and with its whole name', async ({ page }) => {
  await page.goto('./');
  // Playwright's phone screens leave out the browser's own bars; sideways, a phone scrolls.
  const { width, height } = page.viewportSize();
  for (const tile of await page.locator('a.game').all()) {
    const b = await tile.boundingBox();
    expect(Math.round(Math.min(b.width, b.height))).toBeGreaterThanOrEqual(44);
    if (height > width || height > 600) expect(b.y + b.height).toBeLessThanOrEqual(height);
    expect(await tile.evaluate((t) => t.scrollWidth <= t.clientWidth && t.scrollHeight <= t.clientHeight)).toBe(true);
  }
});

test('the last game is one tap away', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#last')).toBeHidden();
  await page.locator('a.game', { hasText: 'Tracks' }).click();
  await page.locator('#all-games').click();
  await expect(page.locator('#last-name')).toHaveText('Tracks');
  await page.locator('#last').click();
  await expect(page).toHaveTitle('Tracks');
});

test('Surprise me opens a game, and another one the next time', async ({ page }) => {
  await page.goto('./');
  await page.locator('#roll').click();
  await expect(page).not.toHaveTitle('Offline Games');
  const first = await page.title();
  expect(ready.map((g) => g.name)).toContain(first);
  await page.goBack();
  await expect(page.locator('#last-name')).toHaveText(first);
  await expect(page.locator('.lit')).toHaveCount(0);
  await page.locator('#roll').click();
  await expect(page).not.toHaveTitle('Offline Games');
  expect(await page.title()).not.toBe(first);
});
