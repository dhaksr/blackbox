import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const genres = JSON.parse(readFileSync(new URL('../src/games.json', import.meta.url), 'utf8'));
const ready = genres.flatMap((g) => g.games).filter((g) => g.ready);

test('lists every genre, and fits the screen', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(genres.map((g) => g.genre));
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
