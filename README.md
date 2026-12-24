# Black Box

Find the hidden balls by firing lasers into the box. One web page, for phones and computers, that works without internet.

The rules follow [Black Box in Simon Tatham's Portable Puzzle Collection](https://www.chiark.greenend.org.uk/~sgtatham/puzzles/doc/blackbox.html). This is a separate implementation.

## Play

- **On a computer:** open `docs/index.html` in a browser.
- **On a phone:** open the game's web address once while online, then add it to the home screen (iPhone: Share, Add to Home Screen; Android: menu, Add to Home screen). Open it once from the new icon while still online. After that it works offline.

## Change it

Edit the files in `src/`, then run `npm run build`, which joins them into `docs/index.html`.

| Path | What it is |
| --- | --- |
| `src/engine.js` | The rules, with no page code |
| `src/app.js`, `src/style.css`, `src/index.html` | The interface |
| `docs/` | The finished game, as served by GitHub Pages |
| `docs/sw.js` | Keeps the game available offline |

## Test

```
npm ci
npm run test:rules                              # the rules
npx playwright install && npm test              # rules and browsers
node tests/webdriver.mjs safari                 # real Safari, on a Mac
```

GitHub runs all of these on every push, on Linux, Windows and macOS, including Safari in the iPhone Simulator.
