// Joins src/ into one page, docs/index.html. Run: npm run build
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

export function build() {
  return src('index.html')
    .replace('/*STYLE*/', () => '\n' + src('style.css'))
    .replace('/*ENGINE*/', () => '\n' + src('engine.js'))
    .replace('/*APP*/', () => '\n' + src('app.js'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL('../docs/index.html', import.meta.url), build());
}
