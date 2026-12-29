import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const games = JSON.parse(read('games.json')).flatMap((g) => g.games).filter((g) => g.ready);
const { emailName, emailHost } = JSON.parse(read('site.json'));
const email = emailName + '@' + emailHost.join('.'), shown = `${emailName} AT ${emailHost.join(' DOT ')}`;
const tap = async (page, loc) => ((await page.evaluate(() => navigator.maxTouchPoints > 0)) ? loc.tap() : loc.click());

/** Where Open email leads, without leaving for an email app. */
async function mail(page, button = '#send') {
  await page.evaluate(() => document.addEventListener('click', (e) => {
    const link = e.target.closest('a[href^="mailto:"], a[href^="https://mail.google.com"]');
    if (link) { window.mailed = link.href; e.preventDefault(); }
  }));
  await tap(page, page.locator(button));
  await expect(page.locator(button)).toHaveAttribute('href', button);
  const url = new URL(await page.evaluate(() => window.mailed));
  const part = (name) => decodeURIComponent((new RegExp(`[?&]${name}=([^&]*)`).exec(url.search) || [])[1] || '');
  return { to: part('to') || url.pathname, link: url.href, subject: part('subject') || part('su'), body: part('body') };
}

for (const g of [{ name: 'Home page', page: './', back: 'index.html' }, ...games.map((g) => ({ name: g.name, page: `./${g.id}.html`, back: g.id + '.html' }))]) {
  test(`${g.name}: the links work, fit, and lead back`, async ({ page }) => {
    for (const title of ['Report a bug', 'Contact us', 'License']) {
      await page.goto(g.page);
      const link = page.getByRole('link', { name: title });
      expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await tap(page, link);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
      if (title === 'Report a bug') await expect(page.locator('#game')).toHaveValue(g.name);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      await tap(page, page.locator('#back'));
      await expect(page).toHaveURL(new RegExp(g.back.replace('.', '\\.') + '$'));
    }
  });
}

test('a bug report is an email with what the person wrote and what we need', async ({ page }) => {
  await page.goto('./report.html?from=2048');
  await page.locator('#what').fill('Tiles & numbers + 50%?\nசரி 👍');
  const m = await mail(page);
  expect(m.to).toBe(email);
  expect(m.subject).toBe('Bug report: 2048');
  expect(m.body).toContain('What happened:\r\nTiles & numbers + 50%?\r\nசரி 👍\r\n');
  expect(await page.locator('#preview').textContent()).toContain(`To: ${shown}\nSubject: Bug report: 2048\n\nWhat happened:\nTiles & numbers + 50%?`);
  expect(m.body).toMatch(/Where: 2048\r\nVersion: [0-9a-f]{10}\r\nBrowser: Mozilla.*\r\nWindow: \d+ x \d+/);
  await page.locator('#game').selectOption('Home page');
  expect((await mail(page)).subject).toBe('Bug report: Home page');
});

test('Open in Gmail has the same email, and a report too long for a link is copied to paste', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.copied = t; } } });
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Windows NT 10.0)' });
  });
  await page.goto('./2048.html');
  await tap(page, page.locator('[data-level=easy]'));
  await page.goto('./report.html?from=2048');
  await expect(page.locator('#replay')).toBeVisible();
  let m = await mail(page, '#gmail');
  expect(m.to).toBe(email);
  expect(m.subject).toBe('Bug report: 2048');
  expect(m.body).toMatch(/\[\[GAME\..*\.END\]\]/);
  await page.locator('#what').fill('x'.repeat(900) + 'é'.repeat(55));
  m = await mail(page);
  expect(m.link.length).toBeLessThan(2000);
  expect(m.body).toContain('Game code: please paste it here');
  expect(await page.evaluate(() => window.copied)).toMatch(/^\[\[GAME\..*\.END\]\]$/);
  await page.locator('#what').fill('é'.repeat(900));
  m = await mail(page);
  expect(m.link.length).toBeLessThan(2000);
  expect(m.body).toContain('Please paste the report here');
  expect(await page.evaluate(() => window.copied)).toMatch(/^What happened:\né+[^]*\.END\]\]\n$/);
});

test('contact shows the same address', async ({ page }) => {
  await page.goto('./contact.html');
  await expect(page.locator('#address')).toHaveText(shown);
  expect((await mail(page)).to).toBe(email);
});

for (const how of ['clipboard', 'the old way']) {
  test(`the report and the address can be copied: ${how}`, async ({ page }) => {
    await page.addInitScript((how) => {
      window.copied = '';
      Object.defineProperty(navigator, 'clipboard', { value: how === 'clipboard' ? { writeText: async (t) => { window.copied = t; } } : undefined });
      document.execCommand = () => { window.copied = document.activeElement.value; return true; };
    }, how);
    await page.goto('./report.html');
    await page.locator('#what').fill('It froze');
    await tap(page, page.locator('#copy'));
    await expect(page.locator('#status')).toHaveText('Copied.');
    expect(await page.evaluate(() => window.copied)).toMatch(/It froze[^]*Version: /);
    await page.goto('./contact.html');
    await tap(page, page.locator('#copy'));
    await expect(page.locator('#status')).toHaveText('Copied.');
    expect(await page.evaluate(() => window.copied)).toBe(email);
  });
}

test('an unknown page to go back to is ignored', async ({ page }) => {
  for (const from of ['constructor', 'nothing', '//example.com']) {
    await page.goto('./license.html?from=' + from);
    await expect(page.locator('#back')).toHaveAttribute('href', 'index.html');
  }
});

test('the license page has the credits and the whole licence', async ({ page }) => {
  await page.goto('./license.html');
  const main = page.locator('main');
  await expect(page.locator('#copyright')).toHaveText('© 2026 Dhakshina');
  await expect(main).not.toContainText(/Claude|Anthropic/);
  await expect(page.locator('.legal')).toBeHidden();
  await tap(page, page.locator('summary'));
  await expect(page.locator('.legal')).toBeVisible();
  for (const name of ['Simon Tatham', ...games.filter((g) => g.rules === 'tatham').map((g) => g.name)]) await expect(main).toContainText(name);
  await expect(page.locator('.legal')).toHaveText(read('license/simon-tatham-puzzles.txt'));
});

test('the pages open offline after one visit to the home page', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright cannot switch WebKit service workers offline');
  await page.goto('./');
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  for (const id of ['report', 'contact', 'license']) {
    await page.goto(`./${id}.html?from=black-box`);
    await expect(page.locator('#back')).toHaveAttribute('href', 'black-box.html');
  }
});
