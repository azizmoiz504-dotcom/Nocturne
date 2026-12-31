/* Al Quoz Stock: works with no internet after the first visit. Network first, cached copy when offline. */
var C = 'aq-stock-v3c';
var FILES = ['./', 'index.html', 'app.css', 'app.js', 'sizes.js', 'xlsx.js', 'lock.js', 'shop.enc.js', 'manifest.json', 'icon-192.png', 'icon-180.png', '../js/data.js', '../js/choices.js'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(C).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (x) { return x !== C; }).map(function (x) { return caches.delete(x); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;   // live sync calls go straight to the shop PC
  e.respondWith(fetch(e.request).then(function (r) {
    if (r && r.ok && new URL(e.request.url).origin === location.origin) { var cp = r.clone(); caches.open(C).then(function (c) { c.put(e.request, cp); }); }
    return r;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
});
