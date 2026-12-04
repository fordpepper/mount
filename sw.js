// Offline-first shell. The app itself only goes online to sync.
// Every file the app needs is stored at install (fresh from the server, not the browser's HTTP cache), and anything
// else it loads later is kept too. Any address inside the app (…/mount/, …/mount/?x, …/mount/index.html) opens it offline.
const V = 'mount-2.5.0';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'db.js', 'tags.js', 'keyring.js', 'sync.js', 'stats.js', 'uptime.js', 'fonts/figtree.woff2', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
self.oninstall = e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
self.onactivate = e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
const keep = (req, res) => { if (res.ok && res.type === 'basic') { const c = res.clone(); caches.open(V).then(k => k.put(req, c)); } return res; };
self.onfetch = e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  if (r.mode === 'navigate') return e.respondWith(caches.match('index.html').then(c => c || fetch(r)));
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(c => c || fetch(r).then(res => keep(r, res))));
};
