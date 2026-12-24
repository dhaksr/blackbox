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

export function serve(port) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost').pathname;
    const name = url === '/blackbox/' ? 'index.html' : url.slice('/blackbox/'.length);
    const file = path.join(ROOT, path.normalize('/' + name));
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
  console.log(`Black Box: http://localhost:${port}/blackbox/`);
}
