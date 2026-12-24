import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { build } from '../tools/build.js';

const doc = (f) => new URL('../docs/' + f, import.meta.url);

test('docs/ is up to date with src/ (if not, run: npm run build)', () => {
  for (const [name, content] of Object.entries(build())) {
    assert.ok(readFileSync(doc(name), 'utf8') === content, name + ' is out of date');
  }
});

test('every file kept for offline use exists', () => {
  const list = build()['sw.js'].match(/const FILES = \[(.*)\]/)[1];
  const files = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(files.length > 5);
  files.forEach((f) => assert.ok(existsSync(doc(f === './' ? 'index.html' : f)), f));
});
