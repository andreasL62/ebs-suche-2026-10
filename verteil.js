'use strict';
/* Verteilung von Baustellen-Dateien (*.olreg) und Suchdaten (ebs-daten.bin) über die Firebase Realtime Database
   des Online-Abgleichs. Zugang (Adresse + Team-Code) NUR auf dem Gerät (localStorage 'ebs2.sync').
   Ablage (vom PC mit regulierung\verteilen.py hochgeladen):
     /t/<Code>/_f/idx/<Schlüssel> = { typ: 'olreg'|'bin', name, id, v: Stand, size, cs: Stückgröße, n: Stücke, h: [sha256-Anfang je Stück], s: Ablage }
     /t/<Code>/_f/c/<s>/<i>      = Stück i als Base64-Text */
window.EBS_DIST = (() => {
  const cfg = () => { try { const c = JSON.parse(localStorage.getItem('ebs2.sync') || 'null'); return c?.url && c?.code ? c : null; } catch { return null; } };
  const base = () => { const c = cfg(); return c ? `${c.url.replace(/\/+$/, '')}/t/${encodeURIComponent(c.code)}/_f` : null; };
  async function get(path) {
    const r = await fetch(`${base()}/${path}.json`, { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'kein Zugriff (Team-Code prüfen)' : 'HTTP ' + r.status);
    return r.json();
  }
  let last = null, lastT = 0;
  /* Verzeichnis der verteilten Dateien (höchstens alle 2 min neu abfragen, außer force) */
  async function index(force) {
    if (!base() || !navigator.onLine) return null;
    if (!force && last && Date.now() - lastT < 120000) return last;
    last = (await get('idx')) || {}; lastT = Date.now(); return last;
  }
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  function unb64(s) { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; }
  /* Stück i laden und prüfen */
  async function chunk(e, i) {
    for (let k = 0; ; k++) {
      try {
        const s = await get(`c/${e.s}/${i}`);
        if (typeof s !== 'string') throw new Error('Stück ' + (i + 1) + ' fehlt – wird am PC gerade neu hochgeladen?');
        const u = unb64(s);
        if (e.h?.[i] && hex(await crypto.subtle.digest('SHA-256', u)).slice(0, e.h[i].length) !== e.h[i]) throw new Error('Prüfsumme falsch (Stück ' + (i + 1) + ')');
        return u;
      } catch (err) { if (k >= 2 || !navigator.onLine) throw err; await new Promise(r => setTimeout(r, 1500 * (k + 1))); }
    }
  }
  /* ganze Datei in den Speicher (für kleine Dateien wie .olreg) */
  async function blob(e, onProg) {
    const parts = [];
    for (let i = 0; i < e.n; i++) { parts.push(await chunk(e, i)); onProg && onProg(Math.min((i + 1) * e.cs, e.size), e.size); }
    const b = new Blob(parts);
    if (b.size !== e.size) throw new Error(`Größe stimmt nicht (${b.size} statt ${e.size} Bytes)`);
    return b;
  }
  return { cfg, index, chunk, blob };
})();
