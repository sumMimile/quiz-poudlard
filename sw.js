// Mise en cache pour jouer hors ligne (solo et même écran).
const CACHE = 'hpquiz-v3';
const CORE = ['./', 'index.html', 'questions.json', 'glossary.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'firebase-config.js'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Cache d'abord, mise à jour en arrière-plan : la version suivante est prise au lancement d'après.
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const ok = u.origin === location.origin || /^(fonts\.googleapis\.com|fonts\.gstatic\.com|unpkg\.com)$/.test(u.hostname);
  if (!ok) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(r, {ignoreSearch: true});
    const net = fetch(r).then(res => { if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
