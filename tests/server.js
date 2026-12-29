// Serves docs/ under /blackbox/, the same shape of address as GitHub Pages.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = fileURLToPath(new URL('../docs/', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png',
  '.webmanifest': 'application/manifest+json'
};

// A bare page for tests/webdriver.mjs: one button, and listeners like those of
// src/shared/recorder.js. A tap that fails here fails because of the browser.
const TAP_PAGE = `<!DOCTYPE html><meta name="viewport" content="width=device-width"><title>Tap</title>
<button id="tap" style="margin:60px;padding:30px">Tap</button><script>window.heard = [];
for (const t of ['touchstart', 'touchend', 'touchcancel', 'pointerdown', 'pointerup', 'pointercancel', 'click'])
  addEventListener(t, () => heard.push(t), { capture: true, passive: true });</script>`;

export function serve(port) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost').pathname;
    const name = url === '/blackbox/' ? 'index.html' : url.slice('/blackbox/'.length);
    const file = path.join(ROOT, path.normalize('/' + name));
    if (url === '/blackbox/tap-page') {
      res.writeHead(200, { 'content-type': TYPES['.html'] }).end(TAP_PAGE);
      return;
    }
    try {
      if (!url.startsWith('/blackbox/')) throw new Error('outside');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 4173;
  await serve(port);
  console.log(`Games: http://localhost:${port}/blackbox/`);
}
