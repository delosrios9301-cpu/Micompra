const CACHE_NAME = 'mi-compra-shell-v3';
const SHELL_URL = new URL(self.registration.scope);
const APP_SHELL = ['', 'manifest.webmanifest', 'icons/icon.svg'].map(path =>
  new Request(new URL(path, SHELL_URL), { cache: 'reload' })
);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME && key.startsWith('mi-compra-shell-')).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== SHELL_URL.origin) return;

  if (request.mode === 'navigate') {
    // The browser's ordinary HTTP cache can otherwise return an old release even
    // though this worker uses a network-first strategy. Keep offline fallback.
    event.respondWith((async () => {
      let response;
      try { response = await fetch(request, { cache: 'no-store' }); }
      catch (error) {
        const cached = await caches.match(SHELL_URL.href);
        if (cached) return cached;
        throw error;
      }
      if (response.ok && !response.redirected) {
        const cacheable = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(SHELL_URL.href, cacheable)).catch(() => {}));
      }
      return response;
    })());
    return;
  }

  if (url.pathname.startsWith(new URL('assets/', SHELL_URL).pathname)) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => {}));
      }
      return response;
    })));
  }
});
