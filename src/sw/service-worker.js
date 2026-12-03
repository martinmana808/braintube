/* global clients */
// BrainTube service worker: lets the app open with no connection at all.
//
// - The app shell and every built file are cached at install (the list is
//   injected at build time by scripts/vite-plugin-service-worker.js).
// - Page loads go to the network first, so a new deploy shows up right away,
//   and fall back to the cached shell when offline or after a few seconds.
// - Built files are hashed, so they are served from the cache.
// - Supabase, YouTube and the Netlify Functions are never touched here: data
//   stays offline-first through the app's own local cache and outbox.

const VERSION = 'dev';
const PRECACHE = [];
const CACHE = `braintube-${VERSION}`;
const SHELL = '/index.html';
const NAVIGATION_TIMEOUT_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('braintube-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => clients.claim()),
  );
});

function networkWithTimeout(request) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), NAVIGATION_TIMEOUT_MS);
    fetch(request).then(
      (response) => {
        clearTimeout(timer);
        resolve(response);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/.netlify/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      networkWithTimeout(request).catch(() => caches.match(SHELL, { cacheName: CACHE, ignoreVary: true }).then((hit) => hit || fetch(request))),
    );
    return;
  }

  if (PRECACHE.includes(url.pathname)) {
    // Match on the path and ignore Vary: the page asks for scripts and styles
    // with CORS headers the install step didn't send (Vary: Origin would miss).
    event.respondWith(caches.match(url.pathname, { cacheName: CACHE, ignoreVary: true }).then((hit) => hit || fetch(request)));
  }
});
