// Výdělky – service worker: appka funguje i bez signálu.
var CACHE = 'vydelky-v7';
var SOUBORY = ['./', 'index.html', 'app.js?v=7', 'manifest.webmanifest', 'ikona-180.png', 'ikona-192.png', 'ikona-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SOUBORY); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (k) {
    return Promise.all(k.filter(function (n) { return n.indexOf('vydelky-') === 0 && n !== CACHE; }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (new URL(e.request.url).origin !== self.location.origin || e.request.method !== 'GET') return;
  // cache: 'no-cache' = vždy se zeptat serveru, ať se změny projeví hned (ne až po 10 minutách)
  e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(function (r) {
    var kopie = r.clone();
    caches.open(CACHE).then(function (c) { c.put(e.request, kopie); });
    return r;
  }).catch(function () { return caches.match(e.request).then(function (r) { return r || caches.match('index.html'); }); }));
});
