const page = '/farmsim/';
const assets = new Set(shell.files);
const prefix = 'agriquill-field-';
const version = prefix + shell.version;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll([page, ...assets])));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== version) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && [page, page + 'index.html'].includes(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => {
      const saved = await (await caches.open(version)).match(page);
      return saved || Response.error();
    }));
  } else if (assets.has(url.pathname) && !url.search) {
    event.respondWith(caches.open(version).then(async cache => (await cache.match(url.pathname)) || fetch(request)));
  }
});
