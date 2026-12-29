// Joins src/ into finished pages in docs/, one file each. Run: npm run build
//   src/home/     -> docs/index.html and docs/sw.js
//   src/<game>/   -> docs/<game>.html, for each ready game in src/games.json
//   src/replay/   -> docs/replay.html, which plays a bug report back; no page links to it but Report a bug
//   src/report/, src/contact/, src/license/ -> docs/, linked from every page above
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const SHARED = ['manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

const INFO = { report: 'Report a bug', contact: 'Contact us', license: 'License' };

function page(dir, engine) {
  let html = src(dir + '/index.html')
    .replace('/*STYLE*/', () => '\n' + src(dir + '/style.css') + src('shared/links.css'))
    .replace('/*APP*/', () => '\n' + src(dir + '/app.js'));
  if (engine) html = html.replace('/*ENGINE*/', () => '\n' + src(dir + '/engine.js'));
  return html;
}

/** The links to the pages in INFO; they lead back to the game they came from. */
function links(game) {
  const to = Object.entries(INFO).map(([id, name]) => `<a href="${id}.html${game ? '?from=' + game : ''}">${name}</a>`);
  return `  <nav class="links" aria-label="About these games">${to.join('')}</nav>\n`;
}

/** A game gets the links at the end of its start page, below the levels. */
function gamePage(id) {
  const end = '<div id="levels"></div>\n';
  const html = page(id, true);
  if (html.split(end).length !== 2) throw new Error(`src/${id}/index.html needs one ${end.trim()} on a line of its own, for the links below it`);
  const [, prefix] = /var SAVE = '(\w+\.)game'/.exec(html) || [];
  const first = html.indexOf('<script>');
  if (!prefix) throw new Error(`src/${id}/app.js needs a line such as: var SAVE = '${id.replace(/-/g, '')}.game', for the bug report`);
  const recorder = src('shared/recorder.js').replaceAll('/*GAME*/', id).replace('/*PREFIX*/', prefix);
  return (html.slice(0, first) + `<script>\n${recorder}</script>\n` + html.slice(first)).replace(end, () => end + links(id));
}

function infoPage(id, ready, live) {
  const { emailName, emailHost } = JSON.parse(src('site.json'));
  const options = ['Home page', ...ready.map((g) => g.name)].map((name) => `    <option>${name}</option>`);
  const licence = () => src('license/simon-tatham-puzzles.txt').trim().split(/\n\s*\n/)
    .map((p) => `    <p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`).join('\n');
  return src(id + '/index.html')
    .replace('/*STYLE*/', () => '\n' + src('home/style.css') + src('shared/page.css'))
    .replace('/*APP*/', () => '\n' + ({ report: src('shared/code.js'), replay: src('shared/code.js') }[id] || '') + src(id === 'replay' ? 'replay/app.js' : 'shared/page.js'))
    .replace('/*GAMES*/', () => JSON.stringify(Object.fromEntries(ready.map((g) => [g.id, g.name]))))
    .replace('/*LIVE*/', () => JSON.stringify(live))
    .replace('<!--OPTIONS-->', () => options.join('\n'))
    .replace('<!--TATHAM-->', () => ready.filter((g) => g.rules === 'tatham').map((g) => g.name).join(', '))
    .replace('<!--LICENCE-->', licence)
    .replace('/*EMAIL_NAME*/', () => emailName)
    .replace("'/*EMAIL_HOST*/'", () => emailHost.map((part) => `'${part}'`).join(', '))
    .replaceAll('/*EMAIL*/', () => `${emailName} AT ${emailHost.join(' DOT ')}`);
}

function gameCard(g) {
  const icon = src('icons/' + g.id + '.svg').trim();
  const text = `<span><b>${g.name}</b><small>${g.text}${g.ready ? '' : '. Coming soon'}</small></span>`;
  return g.ready
    ? `      <li><a class="game" href="${g.id}.html">${icon}${text}<span class="go" aria-hidden="true">›</span></a></li>`
    : `      <li><div class="game soon">${icon}${text}</div></li>`;
}

function genreSection(g) {
  const body = g.games.length
    ? `    <ul>\n${g.games.map(gameCard).join('\n')}\n    </ul>`
    : '    <p class="empty">Coming soon</p>';
  return `  <section>\n    <h2>${g.genre.replace('&', '&amp;')}</h2>\n${body}\n  </section>`;
}

/** Returns every built file: name in docs/ -> content. */
export function build() {
  const genres = JSON.parse(src('games.json'));
  const ready = genres.flatMap((g) => g.games).filter((g) => g.ready);
  const out = {};
  for (const g of ready) out[g.id + '.html'] = gamePage(g.id);
  out['index.html'] = page('home', false)
    .replace('<!--GAMES-->', () => `  <div id="genres">\n${genres.map(genreSection).join('\n')}\n  </div>`)
    .replace('</main>', () => links() + '</main>');
  // Games in motion go by the clock, so their presses cannot be played back one by one.
  const live = genres.filter((g) => g.genre === 'Arcade').flatMap((g) => g.games.map((a) => a.id));
  const extra = [...Object.keys(INFO), 'replay'];
  for (const id of extra) out[id + '.html'] = infoPage(id, ready, live);

  // A new version name makes phones fetch the whole new set together.
  const version = createHash('sha256').update(JSON.stringify(out)).digest('hex').slice(0, 10);
  for (const id of extra) out[id + '.html'] = out[id + '.html'].replace('/*VERSION*/', () => version);
  const files = ['./', ...ready.map((g) => g.id + '.html'), ...extra.map((id) => id + '.html'), ...SHARED];
  out['sw.js'] = src('home/sw.js')
    .replace('/*VERSION*/', () => version)
    .replace('/*FILES*/', () => files.map((f) => `'${f}'`).join(', '));
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [name, content] of Object.entries(build())) {
    writeFileSync(new URL('../docs/' + name, import.meta.url), content);
  }
}
