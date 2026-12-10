const CACHE_NAME = 'xsmn-cache-v14';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg',
  './icons/icon-maskable.svg',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
      await self.clients.claim();
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      clientList.forEach((client) => client.navigate(client.url));
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = request.url;

  // API live: chỉ mạng, không cache (tránh hiện kết quả phiên/ngày cũ)
  if (url.includes('server-live30.minhngoc.com.vn') || url.includes('live.minhngoc.net')) {
    event.respondWith(fetch(request));
    return;
  }

  // getkqxs theo ngày: ưu tiên mạng, fallback cache cùng URL ngày đó
  if (url.includes('minhngoc.com.vn/getkqxs')) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const resClone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, resClone));
          return res;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
});
