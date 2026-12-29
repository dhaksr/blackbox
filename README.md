# Offline Games

Small games in the browser, for phones and computers, that work without internet.

| Genre | Game | Rules |
| --- | --- | --- |
| Puzzles | Black Box | As in [Simon Tatham's Portable Puzzle Collection](https://www.chiark.greenend.org.uk/~sgtatham/puzzles/doc/blackbox.html); a separate implementation |
| Puzzles | Rule Breaker | A secret rule accepts some rows of coloured shapes and rejects others. Try rows, work out the rule, then prove it by sorting six new rows. Easy, medium and hard pick from different sets of rules |
| Puzzles | Liar's Grid | Minesweeper, but exactly one number in every row is one too high or too low. Open every safe square and name every liar. Every grid can be solved without guessing |
| Puzzles | Two at Once | One swipe moves Sun and Moon, each in their own maze. Walls stop one and not the other. Get both home after the same swipe, with neither in a hole. On hard, Moon swaps left and right |
| Puzzles | Inertia | As in [Simon Tatham's Portable Puzzle Collection](https://www.chiark.greenend.org.uk/~sgtatham/puzzles/doc/inertia.html), a game by Ben Olmstead; a separate implementation. The ball slides until something stops it. Collect every gem and avoid the mines. Every puzzle can be solved. Easy has no dead ends, Medium has a few and Hard has more |
| Puzzles | Tracks | As in [Simon Tatham's Portable Puzzle Collection](https://www.chiark.greenend.org.uk/~sgtatham/puzzles/doc/tracks.html); a separate implementation. Lay one railway from A to B; the numbers say how many squares of each row and column have track. Every puzzle has one answer, found without guessing |
| Numbers | 2048 | Slide all the tiles; equal numbers join. New tiles are 2 (nine in ten) or 4. Easy is 5 × 5 and Medium 4 × 4, both to 2048; Hard is 3 × 3, to 256 |
| Cards & dice | Bluff the Box | Liar's dice against three computer players. A bid says how many dice of one number all the boxes hold; raise it or call bluff, and whoever is wrong loses a die. Each player has a secret habit, new every game. Easy has 3 dice each and 3 possible habits, Medium 4 and 5, Hard 5 and 7 |
| Arcade | Jelly Fleet | Steer, fire and pop the fleet before it lands. Three levels, endless waves, a queen every fifth |
| Arcade | Last Lighthouse | Turn one beam. Ships in the light sail home, ships in the dark drift onto the rocks, and pirates must be kept dark. Three levels, endless nights, a storm every fifth |

## Play

- **On a computer:** open `docs/index.html` in a browser. Keep the files in `docs/` together.
- **On a phone:** open the web address once while online, then add it to the home screen (iPhone: Share, Add to Home Screen; Android: menu, Add to Home screen). Open it once from the new icon while still online. After that every game works offline.

## Change or add a game

Edit `src/`, then run `npm run build`, which writes the finished pages to `docs/`.

| Path | What it is |
| --- | --- |
| `src/games.json` | The genres and games on the home page. Each genre is a room in its own colour (`hue`), as wide as its games, so small genres share a row. A game with `"ready": false` shows as coming soon. One with `"rules": "tatham"` is credited to Simon Tatham's collection on the License page |
| `src/home/` | The home page, and `sw.js`, which keeps all the games available offline |
| `src/<game>/` | One game: `engine.js` (rules only), `app.js`, `style.css`, `index.html` |
| `src/report/`, `src/contact/`, `src/license/` | The pages behind the links at the bottom of the home page and every game's start page. The build adds the links, to new games too, below `<div id="levels"></div>` |
| `src/replay/` | `docs/replay.html`: paste a bug report to see the same game again. Only Report a bug links to it |
| `src/shared/recorder.js` | The first script in every game. It keeps the saved game, the last presses and where the random numbers stood, for the bug report. A game page must get all its randomness from `Math.random`, and everything else must stay away from it, or a replay goes another way |
| `src/site.json` | The email address for bug reports and contact, in parts. Never write it out in full, here or in a page: spammers collect addresses |
| `src/shared/` | The style and script of those pages and links |
| `src/shared/break.*` | The nudge to take a break and its settings (Wellness). The build adds it to every page with a game and to the home page. Playing time counts across all games. A game that runs in real time pauses on the window event `breaktime`, and sends `lull` when an interruption does least harm |
| `src/icons/<game>.svg` | Its picture on the home page |
| `docs/` | The finished pages, as served by GitHub Pages |

## Look into a bug report

Open `docs/replay.html`, or [the same page online](https://dhaksr.github.io/blackbox/replay.html), and paste the whole email. **Play** repeats every press since the player opened the game, and says at the end whether it finished exactly as theirs did. **Show how it ended** opens the game as it was when they wrote. Arcade games never stand still, so they only open where they were last saved.

## Test

```
npm ci
npm run test:rules                        # rules and build
npx playwright install && npm test        # and browsers
node tests/webdriver.mjs safari           # real Safari, on a Mac
```

GitHub runs all of these on every push, on Linux, Windows and macOS, including Safari in the iPhone Simulator.

## Credits

© 2026 Dhakshina.

Black Box, Inertia and Tracks follow the rules in [Simon Tatham's Portable Puzzle Collection](https://www.chiark.greenend.org.uk/~sgtatham/puzzles/), whose licence is in [`src/license/simon-tatham-puzzles.txt`](src/license/simon-tatham-puzzles.txt).
