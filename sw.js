// Retired. The app moved from / to /app/ and has its own service worker there.
// Browsers that installed the old root worker fetch this file on their next visit:
// it clears the old caches, unregisters itself and reloads open pages, so they
// see the landing page instead of a cached copy of the old app.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => /^mood-tap-v\d+$/.test(k)).map((k) => caches.delete(k)));
    await self.registration.unregister();
    for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
  })());
});
