/*
 * Wandelgang offline service worker (built and minified to dist/sw.js by vite.config.ts, S32).
 * - Navigation requests use network-first with cached app-shell fallback (no network or a server error) so updates arrive
 *   promptly yet start offline.
 * - Hashed assets, icon, manifest, and theme bootstrap use cache-first per build version.
 * - API responses are cached in application storage (apiClient.ts) rather than the worker cache so schema validation runs on reads.
 */
const VERSION = '__WANDELGANG_VERSION__';
const CACHE = `wandelgang-${VERSION}`;
const PRECACHE = __WANDELGANG_PRECACHE__;
const SHELL = '/';
const CACHEABLE = /^\/assets\/|^\/icons\/|^\/(icon\.svg|favicon\.svg|favicon\.ico|apple-touch-icon\.png|manifest\.json|theme-init\.js)$/;
// Case and a closing slash as the server's routes match them (Express routes ignore both), so /Privacy.html is no shell
const LEGAL_PAGES = /^\/(privacy|imprint)\.html\/?$|^\/(amsy\.css|legal\.css|licenses\.txt)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('wandelgang-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function storeIfValid(request, response, expectHtml) {
  if (!response || !response.ok || response.type === 'opaque') return Promise.resolve();
  const isHtml = /text\/html/i.test(response.headers.get('content-type') || '');
  if (Boolean(expectHtml) !== isHtml) return Promise.resolve();
  const clone = response.clone();
  return caches.open(CACHE).then((cache) => cache.put(request, clone));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // The standalone legal pages are not the app shell: caching them under '/' would start the app offline as that page.
  if (LEGAL_PAGES.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // A server error (the proxy's 502 while the container restarts) starts the kept app, as no network does
          if (response.status >= 500) return caches.match(SHELL, { ignoreVary: true }).then((hit) => hit || response);
          storeIfValid(SHELL, response, true);
          return response;
        })
        .catch(() => caches.match(SHELL, { ignoreVary: true }).then((hit) => hit || Response.error()))
    );
    return;
  }

  if (CACHEABLE.test(url.pathname)) {
    event.respondWith(
      caches.match(request, { ignoreVary: true }).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            storeIfValid(request, response, false);
            return response;
          })
      )
    );
  }
});
