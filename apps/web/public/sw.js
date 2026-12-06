/*
 * EasyShop AI service worker — deliberately CONSERVATIVE.
 *
 * What it caches:
 *   - same-origin immutable build assets (/_next/static/* — content-hashed
 *     filenames, safe to cache forever)
 *   - same-origin /icons/* (static brand assets, versioned by filename)
 *
 * What it NEVER caches: navigation HTML, /api/*, or anything query-string'd.
 * The marketplace is a live commerce surface — a stale cached page (old
 * prices, broken post-deploy chunk references) is far worse than a cold
 * navigation, so HTML always goes to the network. This worker exists for
 * installability + instant repeat-asset loads, not offline mode.
 */

const VERSION = 'v1';
const CACHE = `easyshop-static-${VERSION}`;
const PRECACHE = [
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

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
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isImmutableStatic = url.pathname.startsWith('/_next/static/');
  const isBrandIcon = url.pathname.startsWith('/icons/');
  if (!isImmutableStatic && !isBrandIcon) return;

  // Cache-first with network fallback + async cache put. Never cache errors.
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => hit);
    })
  );
});
