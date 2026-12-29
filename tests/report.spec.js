import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const genres = JSON.parse(readFileSync(new URL('../src/games.json', import.meta.url), 'utf8'));
const games = genres.flatMap((g) => g.games.map((a) => ({ ...a, live: g.genre === 'Arcade' }))).filter((g) => g.ready);
const tap = async (page, loc) => ((await page.evaluate(() => navigator.maxTouchPoints > 0)) ? loc.tap() : loc.click());

/** Presses random buttons and squares, drags and keys, the same way every run. */
async function mess(page, count) {
  let r = 7;
  const rnd = (n) => { r = (r * 1103515245 + 12345) % 2147483648; return Math.floor(r / 65536) % n; };
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  for (let i = 0; i < count; i++) {
    const spots = await page.evaluate(() => {
      const box = document.querySelector('dialog[open]') || document.getElementById('app');
      const skip = '#go-home, #giveup, #help, #new, .links *';
      return [...box.querySelectorAll('button, #board')].filter((b) => !b.disabled && !b.matches(skip)).map((b) => {
        const q = b.getBoundingClientRect();
        return [Math.round(q.left + q.width / 2), Math.round(q.top + q.height / 2), q.width];
      }).filter(([x, y, w]) => w > 8 && x > 0 && y > 0 && x < innerWidth && y < innerHeight && document.elementFromPoint(x, y).closest('button, #board'));
    });
    if (!spots.length) { await page.waitForTimeout(200); continue; }
    const [x, y] = spots[rnd(spots.length)], what = rnd(4);
    if (what === 0 && !touch) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + [70, -70, 0, 0][rnd(4)], y + [0, 0, 70, -70][rnd(4)], { steps: 5 });
      await page.mouse.up();
    } else if (what === 1) await page.keyboard.press(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'][rnd(4)]);
    else if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  }
}

async function pasteAndLoad(page, text) {
  await page.goto('./replay.html');
  await page.locator('#text').fill(text);
  await tap(page, page.locator('#load'));
}

for (const g of games.filter((g) => !g.live)) {
  test(`${g.name}: a report replays to exactly the same game`, async ({ page }) => {
    test.setTimeout(90000);
    await page.goto(`./${g.id}.html`);
    await tap(page, page.locator('#levels button').first());
    await mess(page, 25);
    await page.goto('./report.html?from=' + g.id);
    await expect(page.locator('#replay')).toBeVisible();
    const text = await page.locator('#preview').textContent();
    expect(text).toContain('Last moves');
    await page.goto('./2048.html'); // what the replayer has saved must stay
    const before = await page.evaluate(() => { localStorage.setItem('keep', '1'); return JSON.stringify(localStorage); });
    await pasteAndLoad(page, text.replace(/(.{70})/g, '$1\r\n> '));
    await expect(page.locator('#title')).toHaveText(g.name);
    await tap(page, page.locator('#play'));
    await expect(page.locator('#status')).toContainText('Done', { timeout: 60000 });
    await expect(page.locator('#status')).toHaveText('Done. The game ended exactly as in the report.');
    expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(before);
    await tap(page, page.locator('#end'));
    await expect(page.frameLocator('#stage iframe').locator('#app')).toBeVisible();
  });
}

for (const g of games.filter((g) => g.live)) {
  test(`${g.name}: a report opens the game where it was saved`, async ({ page }) => {
    await page.goto(`./${g.id}.html`);
    await tap(page, page.locator('#levels button').first());
    await page.waitForTimeout(700);
    await tap(page, page.locator('#go-home'));
    await page.goto('./report.html?from=' + g.id);
    await expect(page.locator('#replay')).toBeVisible();
    await tap(page, page.locator('#replay'));
    await expect(page.locator('#title')).toHaveText(g.name);
    await expect(page.locator('#play')).toBeHidden();
    await expect(page.frameLocator('#stage iframe').locator('#app')).toBeVisible();
  });
}

test('a long game keeps its newest part, and still replays', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('./2048.html');
  await tap(page, page.locator('#levels button').first());
  const board = await page.locator('#board').boundingBox();
  const swipe = (i) => page.locator('#board').evaluate((el, [x, y, i]) => {
    const send = (type, dx, dy) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 9, pointerType: 'touch', button: type === 'pointermove' ? -1 : 0, clientX: x + dx, clientY: y + dy }));
    const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, 1]][i % 4];
    send('pointerdown', 0, 0);
    for (let k = 10; k <= 60; k += 10) send('pointermove', dx * k, dy * k);
    send('pointerup', dx * 60, dy * 60);
  }, [board.x + board.width / 2, board.y + board.height / 2, i]);
  for (let i = 0; i < 260; i++) await swipe(i);
  await page.goto('./report.html?from=2048');
  await expect(page.locator('#replay')).toBeVisible();
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('report.2048')));
  expect(kept.parts).toHaveLength(2);
  expect(JSON.stringify(kept.parts).length).toBeLessThan(45000);
  expect((await page.locator('#preview').textContent()).length).toBeLessThan(7000);
  await tap(page, page.locator('#replay'));
  await expect(page.locator('#title')).toHaveText('2048');
  await tap(page, page.locator('#play'));
  await expect(page.locator('#status')).toHaveText('Done. The game ended exactly as in the report.', { timeout: 100000 });
});

test('an error in the game is in the report', async ({ page }) => {
  await page.goto('./2048.html');
  await page.evaluate(() => { setTimeout(() => { throw new Error('tile fell off'); }, 0); });
  await page.waitForTimeout(100);
  await page.goto('./report.html?from=2048');
  await expect(page.locator('#preview')).toContainText('tile fell off');
});

test('a wrong, cut off or changed report is explained', async ({ page }) => {
  await page.goto('./black-box.html');
  await tap(page, page.locator('#levels button').first());
  await page.goto('./report.html?from=black-box');
  await expect(page.locator('#preview')).toContainText('.END]]');
  const text = await page.locator('#preview').textContent();
  const problem = page.locator('#problem');
  await pasteAndLoad(page, 'Hello');
  await expect(problem).toContainText('no game code');
  await pasteAndLoad(page, text.slice(0, -40));
  await expect(problem).toContainText('cut off');
  await pasteAndLoad(page, text.replace(/(\[\[GAME\.\d\.\w+\.)(.)/, (m, a, b) => a + (b === 'A' ? 'B' : 'A')));
  await expect(problem).toContainText('changed on the way');
  await expect(page.locator('#result')).toBeHidden();
});
