const V = 'exam-app-v3';
const CORE = ['./', 'index.html', 'app.js', 'i18n.js', 'dom.js', 'contrib.js', 'style.css', 'data/evere.json', 'privacy.html', 'manifest.webmanifest', 'icons/icon.svg', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(CORE))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  const same = url.origin === location.origin;
  // Never cache account, moderation or private-photo traffic; only the public map data is cached (network first).
  if (same && url.pathname.startsWith('/api/') && url.pathname !== '/api/centres/evere') return;
  if (same && url.pathname === '/api/centres/evere') {
    e.respondWith(fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(ca => ca.put(req, c)); } return r; }).catch(() => caches.match(req)));
    return;
  }
  if (same && (url.pathname === '/mod.html' || url.pathname === '/mod.js')) return;
  if (same && url.pathname.startsWith('/photos/')) return; // browser HTTP cache handles public photos
  e.respondWith(fetch(req).then(r => {
    if (r.ok && (same || url.hostname === 'tile.openstreetmap.org')) { const c = r.clone(); caches.open(V).then(ca => ca.put(req, c)); }
    return r;
  }).catch(() => caches.match(req)));
});
