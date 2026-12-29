/* Keeps a copy of every game so that they open without internet. */
const CACHE = 'offline-games-50b34c61d7';
const FILES = ['./', 'black-box.html', 'rule-breaker.html', 'liars-grid.html', 'two-at-once.html', 'inertia.html', 'tracks.html', '2048.html', 'bluff-the-box.html', 'jelly-fleet.html', 'last-lighthouse.html', 'report.html', 'contact.html', 'license.html', 'replay.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys
      .filter((k) => /^(offline-games|blackbox)-/.test(k) && k !== CACHE)
      .map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Every saved file is answered from the saved copy, so that a set of files
// always belongs together. A new version arrives with a new copy of this file.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const home = new URL('./', self.registration.scope).href;
  let key = url.origin + url.pathname;
  if (key === home + 'index.html') key = home;
  if (!FILES.some((f) => new URL(f, home).href === key)) return;
  e.respondWith(caches.open(CACHE)
    .then((c) => c.match(key))
    .then((hit) => hit || fetch(e.request)));
});
