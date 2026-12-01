/* Static application shell. Contains no game database or user records. */
const MANIFEST = __BUILD_MANIFEST__;
const SCOPE_PATH = new URL(self.registration.scope).pathname;
const PREFIX = 'mafia-shell-' + SCOPE_PATH + '-';
const CACHE = PREFIX + MANIFEST.buildId;
const META = new URL('./__offline_ready__', self.registration.scope).href;
const assetURL = (relative) => new URL(relative, self.registration.scope).href;
const toHex = (buffer) => [...new Uint8Array(buffer)].map((n) => n.toString(16).padStart(2, '0')).join('');

self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        for (const asset of MANIFEST.assets) {
          const response = await fetch(
            new Request(assetURL(asset.url), { cache: 'reload', credentials: 'same-origin' }),
          );
          if (!response.ok || response.type === 'opaque') throw new Error('Essential asset unavailable');
          const digest = toHex(await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer()));
          if (digest !== asset.sha256) throw new Error('Essential asset integrity mismatch');
          await cache.put(assetURL(asset.url), response);
        }
        await cache.put(
          META,
          new Response(JSON.stringify({ buildId: MANIFEST.buildId, count: MANIFEST.assets.length }), {
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      } catch (error) {
        await caches.delete(CACHE);
        throw error;
      }
      // Never force activation over an existing controller during a game.
    })(),
  ),
);

self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      // Old shells stay available until an explicit safe cleanup, not a mid-game migration.
    })(),
  ),
);

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    !url.pathname.startsWith(SCOPE_PATH)
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (
        event.request.mode === 'navigate' &&
        (url.pathname === SCOPE_PATH ||
          url.pathname === new URL('./index.html', self.registration.scope).pathname)
      ) {
        const shell = await cache.match(assetURL('./index.html'));
        if (shell) return shell;
      }
      // These caches contain only same-origin, digest-verified static build files.
      // A host may emit Vary: Origin; module requests can carry an Origin header
      // absent on the install fetch. The pinned bytes must remain usable offline.
      const hit = await cache.match(event.request, { ignoreVary: true });
      if (hit) return hit;
      // A browser may still request a hashed chunk referenced by an older open
      // document while a prepared shell activates. Keep those immutable assets
      // available from this project's completed caches until a safe cleanup.
      if (url.pathname.startsWith(SCOPE_PATH + 'assets/')) {
        for (const name of await caches.keys()) {
          if (name === CACHE || !name.startsWith(PREFIX)) continue;
          const previous = await caches.open(name);
          if (!(await previous.match(META))) continue;
          const oldAsset = await previous.match(event.request, { ignoreVary: true });
          if (oldAsset) return oldAsset;
        }
      }
      return fetch(event.request);
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'OFFLINE_STATUS') return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const missing = [];
      for (const asset of MANIFEST.assets)
        if (!(await cache.match(assetURL(asset.url)))) missing.push(asset.url);
      const ready = !!(await cache.match(META)) && missing.length === 0;
      event.ports[0]?.postMessage({
        type: 'OFFLINE_STATUS',
        ready,
        buildId: MANIFEST.buildId,
        assets: MANIFEST.assets.length,
        missing: missing.length,
        totalBytes: MANIFEST.totalBytes,
      });
    })(),
  );
});
