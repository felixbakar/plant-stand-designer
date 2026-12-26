/**
 * Offline support. Files built by Vite have a hash in their name and never
 * change, so they are served from the cache. The page itself is always fetched
 * first, so that a new version is used as soon as the device is online.
 * Projects live in IndexedDB and are never touched here.
 */
const CACHE = 'plant-stand-designer-v1';
const PAGE = './';
/** The same file is requested in several ways (preload, module, fetch). */
const ANY = { ignoreVary: true };

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(PAGE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('plant-stand-designer-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

async function page(request) {
  const cache = await caches.open(CACHE);
  try {
    // Ask the server even if the browser thinks its copy is still fresh.
    const fresh = await fetch(request.url, { cache: 'no-cache' });
    if (fresh.ok) {
      const old = await cache.match(PAGE, ANY);
      const before = old ? await old.clone().text() : '';
      const now = await fresh.clone().text();
      await cache.put(PAGE, fresh.clone());
      // After an update, drop hashed files that the new page no longer uses.
      if (before && before !== now) await prune(cache, now);
    }
    return fresh;
  } catch (error) {
    const saved = await cache.match(PAGE, ANY);
    if (saved) return saved;
    throw error;
  }
}

async function prune(cache, html) {
  const used = new Set([...html.matchAll(/assets\/[\w.-]+/g)].map((m) => m[0]));
  if (used.size === 0) return;
  for (const request of await cache.keys()) {
    const m = request.url.match(/assets\/[\w.-]+$/);
    if (m && !used.has(m[0])) await cache.delete(request);
  }
}

async function asset(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request, ANY);
  if (saved) return saved;
  const fresh = await fetch(request);
  if (fresh.ok) await cache.put(request, fresh.clone());
  return fresh;
}

/** The page reports what it loaded before the worker took over on the first visit. */
self.addEventListener('message', (event) => {
  const urls = event.data?.cache;
  if (!Array.isArray(urls)) return;
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        urls
          .filter((u) => typeof u === 'string' && u.startsWith(self.registration.scope) && !u.endsWith('/sw.js'))
          .map(async (u) => {
            if (!(await cache.match(u, ANY))) await cache.add(u).catch(() => undefined);
          }),
      ),
    ),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' || request.url === self.registration.scope) event.respondWith(page(request));
  else event.respondWith(asset(request));
});
