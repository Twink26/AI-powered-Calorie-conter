/* GymLog service worker: makes the app open instantly and work offline.
 *
 * - App shell (index.html): served from cache immediately, refreshed in the background
 *   ("stale-while-revalidate"). A sleeping free-tier server can take a minute to wake;
 *   the app must not wait for it.
 * - Built assets (/static/*, hashed names): cache-first, they never change.
 * - /api/* (sync, AI): never cached, always network.
 */
const CACHE = 'gymlog-v1';
const CORE = ['/', '/manifest.json', '/favicon.ico', '/logo192.png', '/logo512.png'];

async function precacheBuild(cache) {
  const res = await fetch('/asset-manifest.json', { cache: 'no-store' });
  if (!res.ok) return;
  const { files } = await res.json();
  const urls = Object.values(files).filter((u) => !u.endsWith('.map') && u !== '/index.html');
  const missing = [];
  for (const u of urls) if (!(await cache.match(u))) missing.push(u);
  await cache.addAll(missing);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(CORE);
      await precacheBuild(cache);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Navigations: cached shell now, fresh copy (and any new build files) for next time.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const cached = await cache.match('/');
        const refresh = (async () => {
          try {
            const res = await fetch('/', { cache: 'no-store' });
            if (res.ok) {
              await cache.put('/', res.clone());
              await precacheBuild(cache);
            }
            return res;
          } catch {
            return null;
          }
        })();
        if (cached) {
          event.waitUntil(refresh);
          return cached;
        }
        return (await refresh) || new Response('Offline and not cached yet. Open GymLog once while online.', { status: 503 });
      })()
    );
    return;
  }

  // Everything else from this site: cache first, then network (and remember it).
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(req);
      if (cached) return cached;
      const res = await fetch(req);
      if (res.ok && (url.pathname.startsWith('/static/') || CORE.includes(url.pathname))) cache.put(req, res.clone());
      return res;
    })()
  );
});
