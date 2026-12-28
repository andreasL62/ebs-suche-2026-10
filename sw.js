// Offline-Start der App: App-Dateien kommen aus dem Gerätespeicher, Updates werden im Hintergrund geholt.
// PDF und Suchdaten liegen nicht hier, sondern im Dateispeicher der App (siehe store.js).
const CACHE = 'ebs2-v306';
const SHELL = ['./', 'index.html', 'app.js', 'store.js', 'verteil.js', 'opfs-worker.js', 'style.css', 'olreg.js', 'olreg.css', 'qr.js', 'scan.js', 'drohne.js', 'modelle3d.js', 'manifest.webmanifest',
  'logo.svg', 'logo-180.png', 'logo-192.png', 'logo-512.png', 'logo-maskable-512.png', 'lib/pdf.min.js', 'lib/pdf.worker.min.js', 'lib/jsqr.min.js'];
// 3D-Seiten (Schaltfläche „3D-Modelle“, je ca. 7 MB) nicht in SHELL: sie kommen beim ersten Öffnen in einen eigenen Speicher und
// bleiben bei App-Updates liegen. 3D-Datei geändert → hier ihre Nummer hochzählen, sonst zeigen die Geräte weiter die alte.
const CACHE3D = 'ebs2-3dx';   // enthält die verschlüsselten Dateien, so wie sie online liegen
const D3 = { 'klauen.html': 8, 'flachmast.html': 7, 'parallelfeld.html': 12, 'ueberleitstelle.html': 14, 'streckentrenner.html': 2, 'verbinder.html': 4, 'seile.html': 2, 'fahrdraehte.html': 1, 'haenger.html': 1 };
const d3Key = f => new URL(`${f}?v=${D3[f]}`, self.registration.scope).href;
/* 3D nur für den Admin (Nutzer 2026-12-28): online liegen die 3D-Seiten nur verschlüsselt (3d/<Name>.bin, erzeugt von verschluesseln-3d.ps1 beim
   Veröffentlichen). Hier werden sie mit dem Schlüssel des Geräts geöffnet; modelle3d.js legt ihn nach der Eingabe in SCHL ab. pruef.html = nur Schlüssel prüfen.
   Antworten: 401 Schlüssel fehlt oder passt nicht, 501 Browser zu alt, 503 kein Netz. Lokal (start.cmd) liegen die Seiten im Klartext, dann ohne Schlüssel. */
const SCHL = 'ebs3d-schluessel';
const text = (s, status) => new Response(s, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
async function oeffnen(name, buf) {
  const b = new Uint8Array(buf), u = s => new TextEncoder().encode(s), sha = s => crypto.subtle.digest('SHA-256', u(s));
  const k = await (await (await caches.open(SCHL)).match('schluessel'))?.text(); if (!k) return text('Schlüssel fehlt', 401);
  if (typeof DecompressionStream === 'undefined') return text('Browser zu alt', 501);
  const mac = await crypto.subtle.importKey('raw', await sha('ebs3d-mac|' + k), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const n = u(name + '|'), ende = b.length - 32, m = new Uint8Array(n.length + ende); m.set(n); m.set(b.subarray(0, ende), n.length);
  if (!await crypto.subtle.verify('HMAC', mac, b.subarray(ende), m)) return text('Schlüssel passt nicht', 401);
  const aes = await crypto.subtle.importKey('raw', await sha('ebs3d-enc|' + k), 'AES-CBC', false, ['decrypt']);
  const zip = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: b.subarray(4, 20) }, aes, b.subarray(20, ende));
  const html = await new Response(new Blob([zip]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
async function seite3d(f) {
  const name = f.slice(0, -5), c = f === 'pruef.html' ? null : await caches.open(CACHE3D);
  let res = await c?.match(d3Key(f));
  if (!res) {
    res = await fetch(`3d/${name}.bin`, { cache: 'no-cache' }).catch(() => null);
    if (res?.status === 404 && c) res = await fetch(f, { cache: 'no-cache' }).catch(() => null);   // lokal: Klartext
    if (!res) return text('Offline', 503);
    if (!res.ok) return text('Nicht da', res.status);
    if (c && res.type === 'basic') await c.put(d3Key(f), res.clone()).catch(() => {});
  }
  const buf = await res.arrayBuffer(), kopf = String.fromCharCode(...new Uint8Array(buf, 0, Math.min(4, buf.byteLength)));
  if (kopf !== 'E3D1') return new Response(buf, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  return oeffnen(name, buf).catch(() => text('Schlüssel passt nicht', 401));
}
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
  if (f3 === 'pruef.html' || Object.hasOwn(D3, f3)) { e.respondWith(seite3d(f3)); return; }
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
