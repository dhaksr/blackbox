// Joins src/ into finished pages in docs/, one file each. Run: npm run build
//   src/home/     -> docs/index.html and docs/sw.js
//   src/<game>/   -> docs/<game>.html, for each ready game in src/games.json
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const SHARED = ['manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

function page(dir, engine) {
  let html = src(dir + '/index.html')
    .replace('/*STYLE*/', () => '\n' + src(dir + '/style.css'))
    .replace('/*APP*/', () => '\n' + src(dir + '/app.js'));
  if (engine) html = html.replace('/*ENGINE*/', () => '\n' + src(dir + '/engine.js'));
  return html;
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
  for (const g of ready) out[g.id + '.html'] = page(g.id, true);
  out['index.html'] = page('home', false)
    .replace('<!--GAMES-->', () => `  <div id="genres">\n${genres.map(genreSection).join('\n')}\n  </div>`);

  // A new version name makes phones fetch the whole new set together.
  const version = createHash('sha256').update(JSON.stringify(out)).digest('hex').slice(0, 10);
  const files = ['./', ...ready.map((g) => g.id + '.html'), ...SHARED];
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
