const V = 'exam-app-v2';
const CORE = ['./', 'index.html', 'app.js', 'i18n.js', 'style.css', 'data/evere.json', 'privacy.html', 'manifest.webmanifest', 'icons/icon.svg', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(CORE))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok && (new URL(e.request.url).origin === location.origin || e.request.url.includes('tile.openstreetmap.org'))) { const c = r.clone(); caches.open(V).then(ca => ca.put(e.request, c)); }
    return r;
  })));
});
