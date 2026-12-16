// Rzutnik: najpierw sieć (zawsze najnowsza wersja), z kopii tylko offline. Zapytania do API Claude omija.
const CACHE = 'rzutnik-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).hostname === 'api.anthropic.com') return;
  e.respondWith(fetch(r).then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); }
    return res;
  }).catch(() => caches.match(r).then(m => m || Promise.reject(new Error('offline')))));
});
