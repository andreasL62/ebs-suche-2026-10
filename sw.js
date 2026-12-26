// Offline-Start der App: App-Dateien kommen aus dem Gerätespeicher, Updates werden im Hintergrund geholt.
// PDF und Suchdaten liegen nicht hier, sondern im Dateispeicher der App (siehe store.js).
const CACHE = 'ebs2-v289';
const SHELL = ['./', 'index.html', 'app.js', 'store.js', 'verteil.js', 'opfs-worker.js', 'style.css', 'olreg.js', 'olreg.css', 'qr.js', 'drohne.js', 'modelle3d.js', 'manifest.webmanifest',
  'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'lib/pdf.min.js', 'lib/pdf.worker.min.js'];
// 3D-Seiten (Schaltfläche „3D-Modelle“, je ca. 7 MB) nicht in SHELL: sie kommen beim ersten Öffnen in einen eigenen Speicher und
// bleiben bei App-Updates liegen. 3D-Datei geändert → hier ihre Nummer hochzählen, sonst zeigen die Geräte weiter die alte.
const CACHE3D = 'ebs2-3d';
const D3 = { 'klauen.html': 7, 'flachmast.html': 7, 'parallelfeld.html': 8, 'ueberleitstelle.html': 7, 'streckentrenner.html': 2, 'verbinder.html': 4, 'seile.html': 2, 'fahrdraehte.html': 1 };
const d3Key = f => new URL(`${f}?v=${D3[f]}`, self.registration.scope).href;
const NO_CACHE = ['/doc.pdf', '/ebs-daten.bin', '/info', '/ca.cer'];

self.addEventListener('install', e => {
  // cache: 'reload' = am Browser-Cache vorbei, sonst landen bis zu 10 min alte Dateien im neuen Cache
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('ebs2-') && k !== CACHE && k !== CACHE3D).map(k => caches.delete(k))))
    .then(() => caches.open(CACHE3D)).then(c => c.keys().then(ks => { const gut = Object.keys(D3).map(d3Key); return Promise.all(ks.filter(r => !gut.includes(r.url)).map(r => c.delete(r))); }))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || NO_CACHE.some(p => url.pathname.endsWith(p))) return;
  if (url.pathname.includes('/test/')) return;   // Testversion unter /test/ hat einen eigenen Service Worker
  // 3D-Seiten: vom Gerät, sonst einmal holen und ablegen (erst ablegen, dann antworten, damit nicht zweimal geladen wird)
  const f3 = url.pathname.split('/').pop();
  if (Object.hasOwn(D3, f3)) {
    e.respondWith(caches.open(CACHE3D).then(async c => {
      const hit = await c.match(d3Key(f3)); if (hit) return hit;
      const res = await fetch(f3, { cache: 'no-cache' }).catch(() => null);
      if (!res) return new Response('Offline', { status: 503 });
      if (res.ok && res.type === 'basic') await c.put(d3Key(f3), res.clone()).catch(() => {});
      return res;
    }));
    return;
  }
  // Seitenaufruf → App-Seite
  const key = req.mode === 'navigate' ? 'index.html' : req;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(key, { ignoreSearch: true });
    const net = fetch(req.mode === 'navigate' ? req.url : req, { cache: 'no-cache' }).then(res => {
      if (res.ok && res.type === 'basic') cache.put(key, res.clone());
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response('Offline', { status: 503 });
  }));
});
