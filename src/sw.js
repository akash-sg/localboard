// Cache first, refresh in the background: opens instantly and offline, updates on the next load.
const CACHE = 'localboard-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', 'app.js', 'app.css', 'env.js', 'manifest.webmanifest', 'icon.svg'])));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// Whether the app just fetched differs from the copy the page was given. The page asks once it runs.
let newer = Promise.resolve(false);
self.addEventListener('message', (e) => e.waitUntil(newer.then((changed) => changed && e.source.postMessage('updated'))));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const cached = caches.match(e.request, { ignoreSearch: true });
  const stamp = (r) => r.headers.get('etag') || r.headers.get('last-modified');
  // no-cache: ask the server each time, so a new release is noticed at once.
  let changed = false;
  const fresh = fetch(url, { cache: 'no-cache' }).then(async (res) => {
    if (!res.ok) return res;
    const old = await cached;
    changed = !!old && stamp(old) !== stamp(res);
    await (await caches.open(CACHE)).put(e.request, res.clone());
    return res;
  });
  e.respondWith(cached.then((hit) => hit || fresh.then((res) => res.clone())));
  if (url.pathname.endsWith('/app.js')) newer = fresh.then(() => changed, () => false);
  e.waitUntil(fresh.catch(() => {}));
});
