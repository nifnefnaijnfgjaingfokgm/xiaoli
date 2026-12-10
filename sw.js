// Offline support: this site's own files are fetched fresh when online and kept for offline use.
// Stroke-order data from jsDelivr is kept once opened (it never changes), so characters you've seen work offline.
const CACHE = 'xiaoli', STROKES = 'xiaoli-strokes';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('hanzi-writer-data')) {
    e.respondWith(caches.open(STROKES).then(async c => (await c.match(req)) || fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; })));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(fetch(req).then(async res => {
    if (res.ok && res.type === 'basic') (await caches.open(CACHE)).put(req, res.clone());
    return res;
  }).catch(async () => (await caches.match(req, { ignoreSearch: true }))
    || (req.mode === 'navigate' && await caches.match(new URL('./', self.registration.scope).href))
    || Response.error()));
});
