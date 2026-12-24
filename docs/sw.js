/* Keeps a copy of the game so that it opens without internet. */
const CACHE = 'blackbox-v1';
const FILES = ['./', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys
      .filter((k) => k.startsWith('blackbox-') && k !== CACHE)
      .map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Answer from the saved copy at once, and refresh it for next time.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  const isPage = e.request.mode === 'navigate';
  const key = isPage ? new URL('./', self.registration.scope).href : url.href;
  const fresh = fetch(isPage ? key : e.request).then(async (res) => {
    // A wifi sign-in page must never replace the game: it arrives redirected.
    if (res.ok && !res.redirected && res.type === 'basic') {
      const cache = await caches.open(CACHE);
      await cache.put(key, res.clone());
    }
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(caches.open(CACHE).then((c) => c.match(key)).then((hit) => hit || fresh));
});
