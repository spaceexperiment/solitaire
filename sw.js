const CACHE_NAME = 'solitaire-offline-v1';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png',
  './assets/courts/jc.jpg',
  './assets/courts/jd.jpg',
  './assets/courts/jh.jpg',
  './assets/courts/js.jpg',
  './assets/courts/kc.jpg',
  './assets/courts/kd.jpg',
  './assets/courts/kh.jpg',
  './assets/courts/ks.jpg',
  './assets/courts/qc.jpg',
  './assets/courts/qd.jpg',
  './assets/courts/qh.jpg',
  './assets/courts/qs.jpg',
  './assets/manga/back.jpg',
  './assets/manga/face.jpg',
  './assets/manga/table.jpg',
  './assets/manga/courts/j.jpg',
  './assets/manga/courts/q.jpg',
  './assets/manga/courts/k.jpg',
  './assets/monolith/back.jpg',
  './assets/monolith/face.jpg',
  './assets/monolith/table.jpg',
  './assets/monolith/courts/j.jpg',
  './assets/monolith/courts/q.jpg',
  './assets/monolith/courts/k.jpg',
  './assets/scarab/back.jpg',
  './assets/scarab/face.jpg',
  './assets/scarab/table.jpg',
  './assets/scarab/courts/j.jpg',
  './assets/scarab/courts/q.jpg',
  './assets/scarab/courts/k.jpg',
  './assets/wisteria/back.jpg',
  './assets/wisteria/face.jpg',
  './assets/wisteria/table.jpg',
  './assets/wisteria/courts/j.jpg',
  './assets/wisteria/courts/q.jpg',
  './assets/wisteria/courts/k.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';

  if (!isSameOrigin && !isFont) return;

  if (event.request.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((cached) => {
        const networkFetch = fetch(event.request).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return res;
        }).catch(() => cached);
        return cached || networkFetch;
      })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request).then((res) => {
        if (res && (res.ok || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || networkFetch;
    })
  );
});
