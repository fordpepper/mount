// Offline-first shell. The app itself only goes online to sync.
const V = 'mount-2.1.0';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'db.js', 'tags.js', 'keyring.js', 'sync.js', 'stats.js', 'uptime.js', 'fonts/bricolage.woff2', 'fonts/atkinson-next.woff2', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.oninstall = e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
self.onactivate = e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
self.onfetch = e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
};
