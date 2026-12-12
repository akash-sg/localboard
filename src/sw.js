// Cache first, refresh in the background: opens instantly and offline, updates on the next load.
const CACHE = 'localboard-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', 'app.js', 'app.css', 'env.js', 'manifest.webmanifest', 'icon.svg'])));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const cached = caches.match(e.request, { ignoreSearch: true });
  const fresh = fetch(e.request).then(async (res) => {
    if (res.ok) await (await caches.open(CACHE)).put(e.request, res.clone());
    return res;
  });
  e.respondWith(cached.then((hit) => hit || fresh));
  e.waitUntil(fresh.catch(() => {}));
});
