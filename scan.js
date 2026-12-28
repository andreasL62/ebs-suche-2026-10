'use strict';
/* Code 2 (Online-Abgleich) und Code 3 (OneDrive-Ordner) für neue Kollegen direkt in der App mit der Kamera einlesen (v297).
   Die App liest den QR-Code selbst und speichert den Zugang nur auf diesem Gerät (EBS_SETUP in app.js). Kein Bild wird gespeichert
   oder gesendet, alles läuft offline. Leser: BarcodeDetector des Geräts, sonst lib/jsqr.min.js (iPhone).
   Knöpfe mit data-scan öffnen das Fenster (Daten, Regulieren ohne Baustelle, ⚙ → Online-Abgleich). */
window.EBS_SCAN = (() => {
  const TEILE = [['olsync', '2', 'Online-Abgleich', 'ebs2.sync'], ['od', '3', 'OneDrive-Ordner', 'ebs2.shareLink']];
  const lese = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
  const da = k => k === 'ebs2.sync' ? !!window.EBS_DIST?.cfg() : !!window.EBS_LINK?.();
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  let w = null, strom = null, lauf = 0, bd = null, neu = false, vor = null, gesehen = new Map();

  let jsqrP = null;
  const jsqrLaden = () => window.jsQR ? Promise.resolve() : (jsqrP ||= new Promise((ok, nein) => { const s = document.createElement('script');
    s.src = 'lib/jsqr.min.js'; s.onload = ok; s.onerror = () => { jsqrP = null; s.remove(); nein(new Error('Leser fehlt')); }; document.head.append(s); }));
  /* mittleres Quadrat (Anteil a) auf höchstens px Kantenlänge verkleinern und lesen */
  function leseQuadrat(quelle, b, h, a, px) {
    const s = Math.min(b, h) * a, z = Math.round(Math.min(px, s)); if (z < 40) return '';
    cv.width = cv.height = z; cx.drawImage(quelle, (b - s) / 2, (h - s) / 2, s, s, 0, 0, z, z);
    return window.jsQR?.(cx.getImageData(0, 0, z, z).data, z, z, { inversionAttempts: 'dontInvert' })?.data || '';
  }
  async function mitGeraet(quelle) {
    if (!bd) return [];
    try { return (await bd.detect(quelle)).map(c => c.rawValue).filter(Boolean); } catch { bd = null; return []; }
  }

  const $w = s => w.querySelector(s);
  function melde(t, art) { const m = $w('[data-m]'); m.textContent = t; m.className = 'scm ' + (art || ''); }
  function zeige() {
    TEILE.forEach(([k, , , sk]) => $w(`[data-t="${k}"]`).classList.toggle('ok', da(sk)));
    const alle = TEILE.every(t => da(t[3]));
    $w('[data-x]').textContent = alle ? 'Fertig' : 'Schließen';
    return alle;
  }
  /* gelesenen Text prüfen und übernehmen */
  function nimm(t) {
    if (!w) return;
    const z = gesehen.get(t) || 0; gesehen.set(t, Date.now()); if (Date.now() - z < 4000) return;   // derselbe Code steht noch im Bild
    const teile = TEILE.filter(([k]) => new RegExp(`(^|[#&?\\s])${k}=`).test(t));
    if (!teile.length) return melde(/^https:\/\/andreasl62\.github\.io\/ebs-suche-2026-10\/?$/i.test(t)
      ? 'Das ist Code 1, die App hast du schon. Halte die Kamera auf Code 2 oder 3.' : 'Das ist kein Code für diese App. Halte die Kamera auf Code 2 oder 3.', 'err');
    const alt = teile.map(x => lese(x[3])), hatte = teile.map(x => da(x[3]));
    const got = window.EBS_SETUP(t);
    if (!got.length) return melde('Dieser Code ist nicht gültig. Bitte einen neuen zeigen lassen.', 'err');
    const anders = teile.filter((x, i) => hatte[i] && lese(x[3]) !== alt[i]);
    if (anders.length && !confirm(`Auf diesem Gerät ist schon ein anderer Zugang eingerichtet (${anders.map(x => x[2]).join(' und ')}). Durch den neuen ersetzen?`)) {
      teile.forEach((x, i) => { if (hatte[i]) try { localStorage.setItem(x[3], alt[i]); } catch {} });
      gesehen.set(t, Date.now()); return melde('Nichts geändert.');
    }
    if (teile.some((x, i) => lese(x[3]) !== alt[i])) neu = true;
    navigator.vibrate?.(60);
    if (zeige()) { stopp(); $w('.scv').hidden = true; $w('[data-foto]').hidden = true; melde('✓ Beide Zugänge sind übernommen, nur auf diesem Gerät.', 'ok'); $w('[data-x]').focus(); return; }
    const fehlt = TEILE.find(x => !da(x[3]));
    melde(`✓ ${got.join(' und ')} übernommen. Jetzt Code ${fehlt[1]} zeigen.`, 'ok');
  }

  function stopp() { lauf++; strom?.getTracks().forEach(t => t.stop()); strom = null; const v = w?.querySelector('video'); if (v) v.srcObject = null; }
  async function start() {
    stopp(); const l = lauf, v = $w('video');
    melde('Kamera startet …');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NotFoundError' });
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (l !== lauf || !w) { s.getTracks().forEach(t => t.stop()); return; }
      strom = s; v.srcObject = s; await v.play().catch(() => {});
    } catch (e) {
      if (l !== lauf || !w) return;
      $w('.scv').hidden = true;
      return melde((e.name === 'NotAllowedError' ? 'Die Kamera ist für diese App nicht erlaubt. Erlaube sie in den Einstellungen des Geräts' : 'Die Kamera lässt sich hier nicht öffnen. Versuch es noch einmal')
        + ' oder nimm den Code mit „Foto vom Code“ auf.', 'err');
    }
    melde('Halte die Kamera auf Code 2 oder 3, einer nach dem anderen.');
    let n = 0;
    while (l === lauf && w) {
      if (v.readyState >= 2 && v.videoWidth) {
        const c = await mitGeraet(v); if (l !== lauf || !w) return;
        const a = c.length ? c : [leseQuadrat(v, v.videoWidth, v.videoHeight, [1, .7][n++ % 2], 800)].filter(Boolean);
        for (const t of a) { if (l !== lauf) return; nimm(t); }
      }
      await new Promise(r => setTimeout(r, 120));
    }
  }
  async function foto(f) {
    if (!f) return;
    melde('Foto wird gelesen …');
    await jsqrLaden().catch(() => {});
    let b; try { b = await createImageBitmap(f); } catch { return melde('Das Bild lässt sich nicht lesen.', 'err'); }
    let c = await mitGeraet(b);
    for (const a of [1, .75, .5]) for (const px of [1600, 1000, 600]) { if (c.length) break; const t = leseQuadrat(b, b.width, b.height, a, px); if (t) c = [t]; }
    for (const px of [1600, 1000]) { if (c.length) break;            // Code sitzt nicht in der Mitte: ganzes Bild
      const k = Math.min(1, px / Math.max(b.width, b.height)), x = cv.width = Math.round(b.width * k), y = cv.height = Math.round(b.height * k);
      cx.drawImage(b, 0, 0, x, y); const t = window.jsQR?.(cx.getImageData(0, 0, x, y).data, x, y, { inversionAttempts: 'dontInvert' })?.data; if (t) c = [t]; }
    b.close(); if (!w) return;
    gesehen.clear(); if (c.length) c.forEach(nimm); else melde('Kein Code gefunden. Geh näher heran, sodass nur ein Code im Bild ist.', 'err');
  }

  function zu() {
    if (!w) return; stopp(); w.remove(); w = null;
    document.removeEventListener('visibilitychange', sicht);
    if (vor?.isConnected) vor.focus({ preventScroll: true });
    if (neu) { neu = false; window.EBS_LINK_NEU?.(); window.OLREG?.zugangNeu?.(); }
  }
  // App im Hintergrund: Kamera aus, danach wieder an
  function sicht() { if (!w || $w('.scv').hidden) return; if (document.hidden) stopp(); else start(); }

  async function auf() {
    if (w) return; vor = document.activeElement; neu = false; gesehen.clear();
    w = document.createElement('div'); w.className = 'scan'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', 'Code 2 und 3 einlesen');
    w.innerHTML = `<div class="scb"><h3>Code 2 und 3 einlesen</h3>
      <div class="sct">${TEILE.map(([k, n, t]) => `<span data-t="${k}"><b>${n}</b> ${t}</span>`).join('')}</div>
      <div class="scv"><video playsinline muted autoplay></video><i></i></div>
      <p class="scm" data-m role="status"></p>
      <div class="row"><button type="button" class="primarybtn" data-x>Schließen</button>
      <label class="filebtn" data-foto>Foto vom Code<input type="file" accept="image/*" capture="environment"></label></div></div>`;
    document.body.append(w);
    $w('[data-x]').onclick = zu; w.onclick = e => { if (e.target === w) zu(); };
    w.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); zu(); } });
    $w('input').onchange = e => { const f = e.target.files[0]; e.target.value = ''; foto(f); };
    document.addEventListener('visibilitychange', sicht);
    zeige(); $w('[data-x]').focus({ preventScroll: true });
    start();                                          // gleich im Antippen, sonst fragt das iPhone nicht nach der Kamera
    try { if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) bd = new BarcodeDetector({ formats: ['qr_code'] }); } catch {}
    jsqrLaden().catch(() => { if (!bd && w) melde('Der Code-Leser fehlt noch auf diesem Gerät. Bitte einmal mit Netz öffnen.', 'err'); });
  }
  document.addEventListener('click', e => { if (e.target.closest?.('[data-scan]')) auf(); });
  return auf;
})();
