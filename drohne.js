/* Drohnenflug in den 3D-Modellen: eine Drohne fliegt um das Modell und hält an den Teilen für Nahansichten.
   Aufruf aus modelle3d.js: Drohne.kann(w) → Seite geeignet?, Drohne.start(w, halter, ende), Drohne.stop().  w = Fenster der 3D-Seite (iframe).
   three.js wird nicht nochmal geladen, die Klassen kommen aus den Objekten der Seite. Einheit mm, z nach oben.
   Teile erkennt der Flug an userData.teil.k (Schlüssel aus 3d/tools/teile-einbetten.py) bzw. userData.t (Streckentrenner, Verbinder).
   Neues Teil = eine Zeile in TEILE. Große Anlage (Überleitstelle): die Seite liefert Halte und Bereiche selbst über __ue.flug() und den Start aus dem Messfahrzeug über __ue.startplatz(). Gelandet wird auf demselben Weg rückwärts (Halt „Messfahrzeug“, Knopf „Im Zug landen“ bis NAH vom Zug). Ebs-Nummer nur eintragen, wenn sie für genau dieses Teil feststeht. */
(() => {
// Schlüssel: [Name, Ebs-Nr., Reihenfolge am Ausleger, auch am 2. Ausleger zeigen]
const TEILE = { iso31: ['Isolator am Auslegerrohr', '13.07.31', 2], gg09b: ['Gelenkgabel am Auslegerrohr', '05.96.09', 2], iso32: ['Isolator im Auslegerrohr', '13.07.32', 3], oes70: ['Ösenschelle am Auslegerrohr', '05.98.56', 4],
  hk63: ['Hakenkloben am Stützrohr', '05.96.63', 5], hk64: ['Hakenkloben am Stützrohr', '05.96.64', 5], iso12: ['Isolator', '13.07.12', 6], abz42: ['Abzughalter', '05.98.62', 7], abz55: ['Abzughalter', '05.98.62', 7],
  sh650: ['Seitenhalter am Fahrdraht', '05.95.23', 8, 1], sh875: ['Seitenhalter am Fahrdraht', '05.95.23', 8, 1], sh1050: ['Seitenhalter am Fahrdraht', '05.95.23', 8, 1], sh1200: ['Seitenhalter am Fahrdraht', '05.95.23', 8, 1],
  sh31: ['Gebogener Seitenhalter', '05.96.31', 8, 1], kh60a: ['Klemmenhalter am Fahrdraht', '05.96.60', 8, 1], oes24a: ['Ösenschelle der Windsicherung', '05.96.24', 9], oes24b: ['Ösenschelle der Windsicherung', '05.96.24', 9],
  hs27a: ['Hakenschelle am Stützrohr', '05.96.27', 10], hs27b: ['Hakenschelle am Stützrohr', '05.96.27', 10], kh21a: ['Klemmenhalter für Seil', '05.93.21', 11], tdk69: ['Tragseildrehklemme', '05.96.69', 12, 1], iso14: ['Isolator am Spitzenrohr', '13.07.14', 13] };
const R = 310, HALT = 5200, NAH = 100000, OHNE = new Set(['sperr', 'sweep', 'mass']);   // Halbmesser Drohne + Luft [mm], Haltezeit je Teil [ms], Landeknopf bis zu diesem Abstand vom Zug [mm]
const warte = () => new Promise(r => setTimeout(r, 0)), grenz = (v, a, b) => Math.min(b, Math.max(a, v)), weich = t => t * t * (3 - 2 * t);
let F = null;

function seite(w) { const A = w.__pf || w.__ue || w.__fm || w.__kl; if (!A?.camera || !A.controls) return null;
  let s = A.scene || Object.values(A.groups || {})[0]?.g; while (s?.parent) s = s.parent; return s?.isScene ? { w, A, s, cam: A.camera, ctl: A.controls, V: A.camera.position.constructor } : null; }
const kann = w => { try { return !!seite(w); } catch { return false; } };

// ---------- Netze der Szene ----------
function netze(X) { const L = [], lage = new Map(Object.entries(X.A.groups || {}).map(([k, o]) => [o.g, k]));
  X.s.updateMatrixWorld(true);
  (function geh(o, k) { if (!o.visible) return; k = lage.get(o) || k; if (OHNE.has(k)) return;
    if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes.position && !(o.material.transparent && o.material.opacity < .9)) L.push({ o, k });
    o.children.forEach(c => geh(c, k)); })(X.s, '');
  const g = L[0].o.geometry; if (!g.boundingBox) g.computeBoundingBox(); X.B = g.boundingBox.constructor;
  L.forEach(m => { const G = m.o.geometry; if (!G.boundingBox) G.computeBoundingBox(); if (!G.boundingSphere) G.computeBoundingSphere(); m.b = G.boundingBox.clone().applyMatrix4(m.o.matrixWorld); });
  return L.filter(m => isFinite(m.b.min.x + m.b.max.x)); }

// ---------- Raster: Abstand jeder Zelle zum nächsten Teil (3 = eine Zelle) ----------
async function raster(X, L, boden, BR) { const B = BR || new X.B(); if (!BR) { L.forEach(m => B.union(m.b)); B.expandByScalar(3500); if (boden != null) B.min.z = Math.max(B.min.z, boden - 200); }
  const g = B.getSize(new X.V()), c = Math.max(70, Math.cbrt(g.x * g.y * g.z / 2.4e6)), nx = Math.ceil(g.x / c), ny = Math.ceil(g.y / c), nz = Math.ceil(g.z / c), D = new Uint8Array(nx * ny * nz).fill(255);
  const o = B.min, st = c * .8, ein = (x, y, z) => { const i = (x - o.x) / c | 0, j = (y - o.y) / c | 0, k = (z - o.z) / c | 0; if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) D[i + nx * (j + ny * k)] = 0; };
  let uhr = performance.now(); const S = [], u0 = B.min, u1 = B.max;   // N = Dreiecke im Bereich (nur bei großen Anlagen)
  let N = BR && new Float32Array(1 << 21), nN = 0;
  const weit = t => Math.max(t[0], t[3], t[6]) < u0.x || Math.min(t[0], t[3], t[6]) > u1.x || Math.max(t[1], t[4], t[7]) < u0.y || Math.min(t[1], t[4], t[7]) > u1.y || Math.max(t[2], t[5], t[8]) < u0.z || Math.min(t[2], t[5], t[8]) > u1.z;
  const teilen = () => { while (S.length) { const t = S.pop(); if (BR && weit(t)) continue; const l = (a, b) => (t[a] - t[b]) ** 2 + (t[a + 1] - t[b + 1]) ** 2 + (t[a + 2] - t[b + 2]) ** 2, a = l(0, 3), b = l(3, 6), d = l(6, 0), mx = Math.max(a, b, d);
        ein(t[0], t[1], t[2]); if (mx < st * st) { ein(t[3], t[4], t[5]); ein(t[6], t[7], t[8]); continue; }   // längste Kante halbieren
        const [u, v, r] = mx === a ? [0, 3, 6] : mx === b ? [3, 6, 0] : [6, 0, 3], h = [0, 1, 2].map(k => (t[u + k] + t[v + k]) / 2), s3 = k => [t[k], t[k + 1], t[k + 2]];
        S.push([...s3(u), ...h, ...s3(r)], [...h, ...s3(v), ...s3(r)]); } };
  for (const { o: m, b, M } of L) { if (BR && !b.intersectsBox(B)) continue; const p = m.geometry.attributes.position, ix = m.geometry.index, e = (M || m.matrixWorld).elements, n = p.count, P = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); P[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
    const nf = ix ? ix.count : n;
    if (BR) { for (let f = 0; f + 2 < nf; f += 3) { const a = (ix ? ix.getX(f) : f) * 3, v = (ix ? ix.getX(f + 1) : f + 1) * 3, d = (ix ? ix.getX(f + 2) : f + 2) * 3;   // schneller Weg: kleine Dreiecke ohne Teilen
      const x0 = Math.min(P[a], P[v], P[d]), x1 = Math.max(P[a], P[v], P[d]); if (x0 > u1.x || x1 < u0.x) continue; const y0 = Math.min(P[a + 1], P[v + 1], P[d + 1]), y1 = Math.max(P[a + 1], P[v + 1], P[d + 1]); if (y0 > u1.y || y1 < u0.y) continue; const z0 = Math.min(P[a + 2], P[v + 2], P[d + 2]), z1 = Math.max(P[a + 2], P[v + 2], P[d + 2]); if (z0 > u1.z || z1 < u0.z) continue;
      if (nN + 9 > N.length) { const g = new Float32Array(N.length * 2); g.set(N); N = g; } for (const k of [a, v, d]) { N[nN++] = P[k]; N[nN++] = P[k + 1]; N[nN++] = P[k + 2]; }
      if (x1 - x0 + y1 - y0 + z1 - z0 < st) { ein(P[a], P[a + 1], P[a + 2]); continue; } S.push([P[a], P[a + 1], P[a + 2], P[v], P[v + 1], P[v + 2], P[d], P[d + 1], P[d + 2]]); teilen(); } }
    else for (let f = 0; f + 2 < nf; f += 3) { const q = [0, 1, 2].map(k => (ix ? ix.getX(f + k) : f + k) * 3); S.push([P[q[0]], P[q[0] + 1], P[q[0] + 2], P[q[1]], P[q[1] + 1], P[q[1] + 2], P[q[2]], P[q[2] + 1], P[q[2] + 2]]);
      teilen(); }
    if (performance.now() - uhr > 40) { await warte(); uhr = performance.now(); } }
  // Abstand in zwei Durchgängen (3-4-5)
  const nb = []; for (let k = -1; k <= 0; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (k < 0 || j < 0 || (j === 0 && i < 0)) nb.push([i, j, k, i + nx * (j + ny * k), 2 + Math.abs(i) + Math.abs(j) + Math.abs(k)]);
  for (const s of [1, -1]) { for (let kk = 1; kk < nz - 1; kk++) { const k = s > 0 ? kk : nz - 1 - kk;
      for (let jj = 1; jj < ny - 1; jj++) { const j = s > 0 ? jj : ny - 1 - jj; for (let ii = 1; ii < nx - 1; ii++) { const i = s > 0 ? ii : nx - 1 - ii, q = i + nx * (j + ny * k); let v = D[q]; if (!v) continue;
        for (const x of nb) { const u = D[q + s * x[3]] + x[4]; if (u < v) v = u; } D[q] = v; } } } await warte(); }
  // Drohne braucht R, dazu eine Zelle für die Rasterung
  const soll = Math.ceil((R / c + 1) * 3);
  const frei = (x, y, z) => { if (boden != null && z < boden + 260) return false; const i = (x - o.x) / c | 0, j = (y - o.y) / c | 0, k = (z - o.z) / c | 0; return x < o.x || y < o.y || z < o.z || i >= nx || j >= ny || k >= nz || D[i + nx * (j + ny * k)] >= soll; };   // außerhalb steht nichts
  const linie = (a, b) => { const l = a.distanceTo(b), n = Math.ceil(l / (c * .6)) || 1; for (let i = 0; i <= n; i++) { const t = i / n; if (!frei(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)) return false; } return true; };
  return { B, c, frei, linie, N: N && N.slice(0, nN) }; }

// ---------- Große Anlage (Überleitstelle, 560 m): je Halteort ein eigenes Raster, dazwischen in der Höhe über allem ----------
async function anlage(X, A, sag) { const V = X.V, nah = new Set(A.nah), aus = new Set([...A.fern, ...A.ohne]), L = []; X.s.updateMatrixWorld(true);
  (function geh(o) { if (aus.has(o) || (!o.visible && !nah.has(o))) return;
    if (o.isMesh && o.geometry?.attributes.position && !(o.material.transparent && o.material.opacity < .9)) { const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); X.B ||= g.boundingBox.constructor;
      if (!o.isInstancedMesh) L.push({ o, b: g.boundingBox.clone().applyMatrix4(o.matrixWorld) });
      else for (let i = 0; i < o.count; i++) { const M = o.matrixWorld.clone(); o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); L.push({ o, M, b: g.boundingBox.clone().applyMatrix4(M) }); } }
    o.children.forEach(geh); })(X.s);
  const T = []; for (const [i, b] of A.bereiche.entries()) { sag(i); await warte(); T.push(await raster(X, L, A.boden, b.clone())); }
  const inn = p => T.find(g => g.B.containsPoint(p)), frei = (x, y, z) => { if (z > A.hoch - 300) return true; const g = inn(new V(x, y, z)); return !!g && g.frei(x, y, z); };
  const linie = (a, b) => { const l = a.distanceTo(b), n = Math.ceil(l / 60) || 1; for (let i = 0; i <= n; i++) { const t = i / n; if (!frei(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)) return false; } return true; };
  const auf = p => { const g = inn(p); if (!g) return [p.clone()]; return suche(X, g, p, new V(p.x, p.y, A.hoch)); };
  return { L: L.filter(m => !m.M), T, frei, linie, suche(a, b) { const g = inn(a); if (g && g === inn(b)) return suche(X, g, a, b); const p = auf(a), q = auf(b); return p && q && [...p, ...q.reverse()]; } }; }

// ---------- Weg: gerade, sonst A* im doppelten Raster, dann begradigt und Ecken gerundet ----------
function weg(X, G, a, b) { if (G.linie(a, b)) return [a.clone(), b.clone()]; const P = G.suche ? G.suche(a, b) : suche(X, G, a, b); return P && glatt(G, P); }
function suche(X, G, a, b) { const V = X.V; if (G.linie(a, b)) return [a.clone(), b.clone()];
  const s = G.c * 2, o = G.B.min, g = G.B.getSize(new V()), n = [g.x, g.y, g.z].map(v => Math.ceil(v / s)), id = (i, j, k) => i + n[0] * (j + n[1] * k), pkt = q => { const k = Math.floor(q / (n[0] * n[1])), r = q - k * n[0] * n[1], j = Math.floor(r / n[0]); return new V(o.x + (r - j * n[0] + .5) * s, o.y + (j + .5) * s, o.z + (k + .5) * s); };
  const nah = p => { let best = null, bd = 1e18; const m = [p.x - o.x, p.y - o.y, p.z - o.z].map((v, x) => grenz(Math.floor(v / s), 1, n[x] - 2)); for (let e = 1; e <= 3 && best == null; e++) for (let k = -e; k <= e; k++) for (let j = -e; j <= e; j++) for (let i = -e; i <= e; i++) { const u = [m[0] + i, m[1] + j, m[2] + k]; if (u.some((v, x) => v < 0 || v >= n[x])) continue;
      const q = id(...u), w = pkt(q), d = w.distanceToSquared(p); if (d < bd && G.frei(w.x, w.y, w.z) && G.linie(p, w)) { bd = d; best = q; } } return best; };
  const qa = nah(a), qb = nah(b); if (qa == null || qb == null) return null;
  const N = n[0] * n[1] * n[2], kost = new Float32Array(N).fill(1e18), von = new Int32Array(N).fill(-1), zu = new Uint8Array(N), H = [], z = pkt(qb);
  const rein = (f, q) => { let i = H.push([f, q]) - 1; while (i) { const p = (i - 1) >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } };
  const raus = () => { const r = H[0], l = H.pop(); if (H.length) { H[0] = l; let i = 0; for (;;) { let m = i; for (const k of [2 * i + 1, 2 * i + 2]) if (k < H.length && H[k][0] < H[m][0]) m = k; if (m === i) break; [H[m], H[i]] = [H[i], H[m]]; i = m; } } return r[1]; };
  kost[qa] = 0; rein(0, qa); let da = false;
  while (H.length) { const q = raus(); if (zu[q]) continue; zu[q] = 1; if (q === qb) { da = true; break; }
    const k0 = Math.floor(q / (n[0] * n[1])), r = q - k0 * n[0] * n[1], j0 = Math.floor(r / n[0]), i0 = r - j0 * n[0], p = pkt(q);
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if (!i && !j && !k) continue; const u = i0 + i, v = j0 + j, w = k0 + k; if (u < 0 || v < 0 || w < 0 || u >= n[0] || v >= n[1] || w >= n[2]) continue;
      const m = id(u, v, w); if (zu[m]) continue; const e = pkt(m), d = kost[q] + p.distanceTo(e); if (d >= kost[m] || !G.frei(e.x, e.y, e.z) || !G.linie(p, e)) continue; kost[m] = d; von[m] = q; rein(d + e.distanceTo(z), m); } }
  if (!da) return null;
  const P = [b.clone()]; for (let q = qb; q >= 0; q = von[q]) P.push(pkt(q)); P.push(a.clone()); return P.reverse(); }
function glatt(G, P) { const Z = [P[0]]; for (let i = 0; i < P.length - 1;) { let j = P.length - 1; while (j > i + 1 && !G.linie(P[i], P[j])) j--; Z.push(P[j]); i = j; }
  const E = [Z[0]]; for (let i = 1; i < Z.length - 1; i++) { const p = Z[i], u = Z[i - 1], v = Z[i + 1]; let r = Math.min(1500, p.distanceTo(u) * .45, p.distanceTo(v) * .45), ok = null;
    for (let k = 0; k < 4 && !ok; k++, r /= 2) { const p0 = p.clone().lerp(u, r / p.distanceTo(u)), p1 = p.clone().lerp(v, r / p.distanceTo(v)), Q = [];
      for (let t = 0; t <= 8; t++) Q.push(p0.clone().lerp(p, t / 8).lerp(p.clone().lerp(p1, t / 8), t / 8)); if (Q.every((x, t) => !t || G.linie(Q[t - 1], x))) ok = Q; }
    E.push(...(ok || [p])); }
  E.push(Z.at(-1)); return E; }

// ---------- Halte: was gezeigt wird ----------
function halte(X, L, w) { const A = X.A, H = [], B = X.B, hull = l => l.reduce((b, m) => b.union(m.b), new B()), dazu = (n, e, l, x = {}) => { if (l.length || x.b) H.push({ n, e, l, b: x.b || hull(l), ...x }); };
  const teile = l => { const M = new Map(); l.forEach(m => { const t = m.o.userData.teil; if (t) (M.get(t) || M.set(t, []).get(t)).push(m); }); return [...M].map(([t, l]) => ({ k: t.k, l, b: hull(l), z: hull(l).getCenter(new X.V()) })); };
  const erst = (T, zusatz, zweit) => { const da = new Set();
    return T.filter(t => TEILE[t.k] && (!zweit || TEILE[t.k][3])).sort((a, b) => TEILE[a.k][2] - TEILE[b.k][2]).forEach(t => { const [n, e] = TEILE[t.k]; if (da.has(n)) return; da.add(n); dazu(n, e, t.l, { u: zusatz }); }); };
  // Streckentrenner, Verbinder: Namen und Nummern stehen an den Teilen
  if (L.some(m => m.o.userData.t)) { const M = new Map();
    for (const m of L) { const t = m.o.userData.t; if (!t || !/^\d\d\.\d\d\.\d\d/.test(t.e || '') || /^(Bolzen|Splint|Sechskant)/.test(t.n)) continue;
      const s = m.b.getSize(new X.V()); if (Math.max(s.x, s.y, s.z) > 1300) continue; const n = t.n.split(/:|, Ø/)[0], k = `${n}|${t.g}|${t.i || ''}`; (M.get(k) || M.set(k, { n, e: t.e, l: [] }).get(k)).l.push(m); }
    const da = new Set(); [...M.values()].forEach(t => { const k = t.n.replace(/ [12]\b/, '') + t.e; if (da.has(k)) return; da.add(k); dazu(t.n, t.e.replace(/ Bl\..*$/, ''), t.l); });
    H.sort((a, b) => a.b.min.x + a.b.max.x - b.b.min.x - b.b.max.x); return { H, boden: null, alles: hull(L.filter(m => m.o.userData.t && m.b.max.x - m.b.min.x < 1700)) }; }
  // Parallelfeld: zwei Stützpunkte, Feldmitte, ein Hänger
  if (A.flug) { const F = A.flug(), da = new Set(), Hk = F.H.filter(h => h.k).sort((a, b) => a.a - b.a || (TEILE[a.k]?.[2] ?? 99) - (TEILE[b.k]?.[2] ?? 99)), erste = F.H.findIndex(h => h.k);
    const dg = F.H.filter(h => h.k === 'dg36' && !h.a).sort((a, b) => a.b.min.z - b.b.min.z), gel = (t, n) => t && dazu(n, '05.98.36', [], { b: t.b, u: t.u, r: t.r });
    F.H.forEach((h, i) => { if (i === erste) { gel(dg[0], 'Drehgelenk unten'); if (dg[1]) gel(dg.at(-1), 'Drehgelenk oben'); } if (i === erste) for (const t of Hk) { const q = TEILE[t.k], s = q && q[0] + t.a; if (!q || da.has(s) || (t.a && !q[3])) continue; da.add(s); dazu(q[0], q[1], [], { b: t.b, u: t.u, r: t.r }); } if (!h.k) dazu(h.n, h.e, [], { b: h.b, u: h.u, r: h.r }); });
    return { H, F, boden: F.boden }; }
  if (w.__pf) { const T = teile(L), xm = A.S.a * 500, K = A.KWR(), V = X.V, kl = (p, r) => new B(new V(p.x - r, p.y - r, p.z - r), new V(p.x + r, p.y + r, p.z + r));
    const s1 = T.filter(t => t.z.x < xm), s2 = T.filter(t => t.z.x >= xm); const dg = (s, u) => s.filter(t => t.k === 'dg36').sort((a, b) => a.z.z - b.z.z).slice(0, 1).forEach(t => dazu('Drehgelenk unten', '05.98.36', t.l, { u }));
    dg(s1, 'Stützpunkt 1'); erst(s1, 'Stützpunkt 1');
    const m1 = K[0].mitte, m2 = K[1].mitte, h = K[0].hg.reduce((a, b) => Math.abs(b.x - A.S.a / 2) < Math.abs(a.x - A.S.a / 2) ? b : a, K[0].hg[0]);
    if (h) dazu('Hänger', '', [], { b: new B().setFromPoints([K[0].fdP(h.x), K[0].tsP(h.x)]), u: 'Kettenwerk 1' });
    dazu('Fahrdrähte in Feldmitte', '', [], { b: new B().setFromPoints([m1, m2]).union(kl(m1, 60)).union(kl(m2, 60)) }); dg(s2, 'Stützpunkt 2'); erst(s2, 'Stützpunkt 2');
    const nah = L.filter(m => m.b.min.x > -2500 && m.b.max.x < 2500); return { H, boden: 0, alles: hull(nah) }; }
  // Mast mit oder ohne Ausleger
  const gr = k => L.filter(m => m.k === k), V = X.V, W = !!w.__kl, mast = L.filter(m => ['stiel', 'eck', 'diag', 'blech', 'kopf'].includes(m.k)), MB = hull(mast);
  dazu('Mastfuß', W ? '04.55.06' : '', gr('fuss'));
  const kl = gr('klaue').sort((a, b) => a.b.min.z - b.b.min.z), k0 = kl.filter(m => m.b.min.z < kl[0].b.min.z + 150).sort((a, b) => b.o.geometry.attributes.position.count - a.o.geometry.attributes.position.count)[0];
  if (k0) dazu('Klaue', '04.54.07', [k0]);
  const R3 = A.ausl?.() || [], GA = A.groups.ausl.g.children, viele = R3.length > 1, hoch = R3.filter(r => r.a.hz).length;
  R3.forEach((r, j) => { const n1 = R3[j + 1]?.n0 ?? GA.length, S = new Set(GA.slice(r.n0, n1)), T = teile(L.filter(m => S.has(m.o))), dg = T.filter(t => t.k === 'dg36').sort((a, b) => a.z.z - b.z.z), hs = !!r.a.hs, amM = R3.some(x => !x.a.hs) && R3.some(x => x.a.hs);
    const u = !viele ? '' : [hs ? 'an der Hängesäule' : amM ? 'am Mast' : '', hoch && hoch < R3.length ? (r.a.hz ? 'hochgezogen' : 'befahren') : ''].filter(Boolean).join(', ') || `Ausleger ${j + 1}`;
    const zw = j > 0; if (dg[0] && (!zw || (hs && !R3[j - 1].a.hs))) dazu('Drehgelenk unten', '05.98.36', dg[0].l, { u }); erst(T, u, zw); if (dg[1] && !zw) dazu('Drehgelenk oben', '05.98.36', dg[1].l, { u }); });
  const mg = gr('mga'); if (mg.length) { const MG = hull(mg), hs = mg.map(m => [m, m.b.max.z - m.b.min.z]).sort((a, b) => b[1] - a[1])[0];
    const am = mg.filter(m => m.b.min.y > MG.max.y - 900 && m.b.max.z - m.b.min.z < 1500), z0 = Math.min(...am.map(m => m.b.min.z)); dazu('Mehrgleisausleger am Mast', '04.58.01', am.filter(m => m.b.max.z < z0 + 1300)); if (hs[1] > 1500) dazu('Hängesäule', '04.58.04', [hs[0]]); }
  if (!R3.length && !mg.length) { const zm = (MB.min.z + MB.max.z) / 2, d = gr(W ? 'diag' : 'blech').sort((a, b) => Math.abs((a.b.min.z + a.b.max.z) / 2 - zm) - Math.abs((b.b.min.z + b.b.max.z) / 2 - zm)); dazu(W ? 'Diagonalen' : 'Bindeblech', '', d.slice(0, W ? 4 : 1)); }
  if (W) dazu('Maststoß', '04.10.12', gr('stoss'));
  const ko = gr('kopf'); if (ko.length) dazu('Mastkopf', '04.55.07', ko); else dazu('Mastkopf', '', mast.filter(m => m.b.max.z > MB.max.z - 400), { b: new B(new V(MB.min.x, MB.min.y, MB.max.z - 400), MB.max.clone()) });
  return { H, boden: Math.min(0, MB.min.z), alles: hull(L.filter(m => !['draht', 'gleis', 'fund'].includes(m.k))) }; }

// ---------- Standort je Halt: Blick auf das Teil frei, Drohne mit Abstand ----------
function standort(X, G, L, h, mitte) { const V = X.V, c = h.b.getCenter(new V()), gr = h.b.getSize(new V()), eig = new Set(h.l.map(m => m.o)), asp = X.cam.aspect, P = [c.clone()];
  if (h.l.length && !h.ueber) { h.l.forEach(({ o }) => { const p = o.geometry.attributes.position, n = Math.max(2, Math.round(12 / h.l.length)); for (let i = 0; i < n; i++) { const q = new V().fromBufferAttribute(p, Math.floor((i + .5) / n * p.count)).applyMatrix4(o.matrixWorld); if (h.b.containsPoint(q)) P.push(q); } }); if (P.length > 4) P.shift(); }
  // Große Anlage: Teile sind zusammengefasst, deshalb Punkte und Verdeckung aus den Dreiecken des Bereichs
  const N = G.T?.[h.r]?.N, dr = []; if (N) { const Q = [], w = Math.max(1500, gr.length() * 4), E = h.b.clone().expandByScalar(4), U = h.b.clone().expandByScalar(w);
    for (let i = 0; i < N.length; i += 9) { const x0 = Math.min(N[i], N[i + 3], N[i + 6]); if (x0 > U.max.x) continue; const x1 = Math.max(N[i], N[i + 3], N[i + 6]); if (x1 < U.min.x) continue;
      const y0 = Math.min(N[i + 1], N[i + 4], N[i + 7]), y1 = Math.max(N[i + 1], N[i + 4], N[i + 7]), z0 = Math.min(N[i + 2], N[i + 5], N[i + 8]), z1 = Math.max(N[i + 2], N[i + 5], N[i + 8]); if (y0 > U.max.y || y1 < U.min.y || z0 > U.max.z || z1 < U.min.z) continue;
      if (x0 >= E.min.x && x1 <= E.max.x && y0 >= E.min.y && y1 <= E.max.y && z0 >= E.min.z && z1 <= E.max.z) Q.push(i); else dr.push([i, x0, x1, y0, y1, z0, z1]); }
    for (let k = 0; k < 14 && Q.length; k++) { const i = Q[Math.floor((k + .5) / 14 * Q.length)]; P.push(new V(N[i], N[i + 1], N[i + 2])); } if (P.length > 4) P.shift(); }
  const verdeckt = (a, z) => { const lo = [Math.min(a.x, z.x), Math.min(a.y, z.y), Math.min(a.z, z.z)], hi = [Math.max(a.x, z.x), Math.max(a.y, z.y), Math.max(a.z, z.z)], dx = z.x - a.x, dy = z.y - a.y, dz = z.z - a.z;
    for (const t of dr) { if (t[1] > hi[0] || t[2] < lo[0] || t[3] > hi[1] || t[4] < lo[1] || t[5] > hi[2] || t[6] < lo[2]) continue;
      const i = t[0], ux = N[i + 3] - N[i], uy = N[i + 4] - N[i + 1], uz = N[i + 5] - N[i + 2], vx = N[i + 6] - N[i], vy = N[i + 7] - N[i + 1], vz = N[i + 8] - N[i + 2], px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, de = ux * px + uy * py + uz * pz; if (Math.abs(de) < 1e-6) continue;
      const sx = a.x - N[i], sy = a.y - N[i + 1], sz = a.z - N[i + 2], u = (sx * px + sy * py + sz * pz) / de; if (u < 0 || u > 1) continue; const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (dx * qx + dy * qy + dz * qz) / de; if (v < 0 || u + v > 1) continue;
      const s = (vx * qx + vy * qy + vz * qz) / de; if (s > 0 && s < .995) return true; } return false; };
  const and = N ? [] : L.filter(m => !eig.has(m.o) && m.k !== 'mgas'), aus = c.clone().sub(mitte).setZ(0); const v0 = aus.length() > 250 ? Math.atan2(aus.y, aus.x) : -Math.PI / 2 + .6;
  const g2 = gr.clone().multiplyScalar(.5), tan = Math.tan((h.ueber ? 31 : 26) * Math.PI / 180), K = [];
  for (const f of [1, 1.5, 2.2]) for (let a = 0; a < 24; a++) for (const e of [10, 25, -12, 42, -30]) { const w = a * Math.PI / 12, el = e * Math.PI / 180, cw = Math.cos(w), sw = Math.sin(w);
    // halbe Bildhöhe, die das Teil aus dieser Richtung braucht (Quader, hochkant zählt die Breite)
    const bn = Math.abs(sw) * g2.x + Math.abs(cw) * g2.y, ti = Math.abs(cw) * g2.x + Math.abs(sw) * g2.y, no = Math.max(60, g2.z * Math.cos(el) + ti * Math.abs(Math.sin(el)), bn / asp) * (h.ueber ? 1.25 : 1.7), d = Math.max(900, no / tan + ti * .6) * f;
    const dw = Math.abs(((w - v0) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI), p = new V(c.x + d * Math.cos(w) * Math.cos(el), c.y + d * Math.sin(w) * Math.cos(el), c.z + d * Math.sin(el));
    if (G.frei(p.x, p.y, p.z)) K.push({ p, d, no, g: Math.abs(dw - .7) * .16 + Math.abs(e - 10) * .004 + (f - 1) * .25 }); }
  K.sort((a, b) => a.g - b.g); let best = null; const ray = { origin: new V(), direction: new V() };
  for (const k of K.slice(0, 90)) { let gut = 0; for (const q of P) { if (N) { if (!verdeckt(k.p, q)) gut++; continue; } ray.origin.copy(k.p); ray.direction.copy(q).sub(k.p); const l = ray.direction.length(); ray.direction.divideScalar(l); let zu = false;
      for (const m of and) { const s = [], y = m.b; if (y.min.x > Math.max(k.p.x, q.x) || y.max.x < Math.min(k.p.x, q.x) || y.min.y > Math.max(k.p.y, q.y) || y.max.y < Math.min(k.p.y, q.y) || y.min.z > Math.max(k.p.z, q.z) || y.max.z < Math.min(k.p.z, q.z)) continue;
        m.o.raycast({ ray, near: 0, far: l - 3, camera: X.cam, params: {} }, s); if (s.length) { zu = true; break; } } if (!zu) gut++; }
    k.v = gut / P.length; const n = k.v - k.g; if (!best || n > best.n) best = { ...k, n }; if (k.v > .9) break; }
  if (!best || best.v < .3) return null;
  // Blickwinkel: Teil füllt gut die halbe Bildbreite
  return { ...h, c, p: best.p, v: best.v, fov: grenz(2 * Math.atan(best.no / best.d) * 180 / Math.PI, 9, 68) }; }

// ---------- Drohne (Kamerakugel zwischen zwei Holmen, echte Größe 494 x 330 mm, vorn = −y) ----------
// Zahlenfelder aus dem Fenster der 3D-Seite nehmen (F32), fremde lehnt three.js beim Zeichnen ab
function bau(X, L) { const m0 = L.find(m => m.o.material.isMeshStandardMaterial).o, M = m0.material.constructor, N = m0.constructor, Gr = Object.values(X.A.groups || {})[0]?.g.constructor || X.s.children.find(o => o.type === 'Group').constructor;
  let BG = m0.geometry.constructor; while (!Object.hasOwn(BG.prototype, 'setAttribute')) BG = Object.getPrototypeOf(BG); const BA = m0.geometry.attributes.position.constructor, F32 = X.w.Float32Array, V = X.V, d = new Gr(), prop = [];
  const mat = (color, x = {}) => new M({ color, metalness: .15, roughness: .5, side: 2, ...x }), hell = mat(0xf1f3f5), akz = mat(0xff6a13), dkl = mat(0x24292f), alu = mat(0xb9c0c7, { metalness: .6, roughness: .35 }), glas = mat(0xbfe3f2, { transparent: true, opacity: .28, roughness: .05, depthWrite: false });
  // Drehkörper: Profil [[r, h] …] um Achse a → b
  const dreh = (pr, a, b, mt, wo = d, n = 28) => { const x = b.clone().sub(a).normalize(), u = (Math.abs(x.z) < .9 ? new V(0, 0, 1) : new V(1, 0, 0)).cross(x).normalize(), v = x.clone().cross(u), P = [], pk = (i, j) => { const w = i / n * 2 * Math.PI, [r, h] = pr[j]; return a.clone().addScaledVector(x, h).addScaledVector(u, r * Math.cos(w)).addScaledVector(v, r * Math.sin(w)); };
    for (let i = 0; i < n; i++) for (let j = 0; j < pr.length - 1; j++) { const [A, B, C, D] = [pk(i, j), pk(i + 1, j), pk(i + 1, j + 1), pk(i, j + 1)]; for (const q of [A, B, C, A, C, D]) P.push(q.x, q.y, q.z); }
    const g = new BG(); g.setAttribute('position', new BA(new F32(P), 3)); g.computeVertexNormals(); const m = new N(g, mt); wo.add(m); return m; };
  const zyl = (r, a, b, mt, wo) => dreh([[0, 0], [r, 0], [r, a.distanceTo(b)], [0, a.distanceTo(b)]], a, b, mt, wo), v = (x, y, z) => new V(x, y, z);
  dreh(Array.from({ length: 15 }, (_, i) => [60 * Math.sin(i * Math.PI / 14), 60 - 60 * Math.cos(i * Math.PI / 14)]), v(0, 0, -60), v(0, 0, 60), glas);
  zyl(12, v(-13, 0, 0), v(13, 0, 0), dkl); zyl(8, v(0, 4, 0), v(0, -17, 0), dkl); zyl(4, v(-54, 0, 0), v(54, 0, 0), alu);
  zyl(5, v(-105, 47, 47), v(105, 47, 47), alu);
  for (const s of [-1, 1]) { dreh([[24, 0], [30, 8], [20, 45], [20, 100]], v(s * 52, 0, 0), v(s * 152, 0, 0), hell);
    zyl(5, v(s * 105, 47, 47), v(s * 120, 15, 12), alu);
    dreh([[0, 0], [14, 6], [25, 45], [29, 110], [29, 220], [25, 285], [14, 324], [0, 330]], v(s * 176, -165, -8), v(s * 176, 165, -8), hell); dreh([[25.6, 0], [28, 24]], v(s * 176, -120, -8), v(s * 176, -96, -8), akz); dreh([[29.6, 0], [29.6, 14]], v(s * 176, 40, -8), v(s * 176, 54, -8), akz);
    zyl(5.5, v(s * 175, -95, -105), v(s * 175, 95, -105), dkl); for (const y of [-58, 58]) { zyl(5, v(s * 175, y, -105), v(s * 175, y, -30), dkl);
      const y1 = Math.sign(y) * 85, o = v(s * 175, y1, 0); dreh([[68, 24], [72, 24], [72, 56], [68, 56], [68, 24]], o, v(o.x, y1, 1), akz, d, 40);
      for (let i = 0; i < 3; i++) { const w = i * 2.094 + .5; zyl(4, v(o.x + 12 * Math.cos(w), y1 + 12 * Math.sin(w), 28), v(o.x + 70 * Math.cos(w), y1 + 70 * Math.sin(w), 28), hell); }
      zyl(14, v(o.x, y1, 14), v(o.x, y1, 46), dkl); const pg = new Gr(); pg.position.set(o.x, y1, 48); d.add(pg); prop.push([pg, s * Math.sign(y)]);
      const bl = new BG(), Q = []; for (let i = 0; i < 3; i++) { const w = i * 2.094, x = (r, q, z) => Q.push(r * Math.cos(w) - q * Math.sin(w), r * Math.sin(w) + q * Math.cos(w), z); x(6, -5, 2); x(40, -9, 3); x(40, 7, -2); x(6, -5, 2); x(40, 7, -2); x(6, 5, -2); x(40, -9, 3); x(63, -3, 1); x(40, 7, -2); }
      bl.setAttribute('position', new BA(new F32(Q), 3)); bl.computeVertexNormals(); pg.add(new N(bl, dkl)); } }
  d.name = 'drohne'; return { d, prop }; }

// ---------- RPS-Logo als Hologramm über der Drohne (Form aus rps-logo-white.svg der Firmenseite, unverändert) ----------
// P = Punkte x, y in halben SVG-Einheiten, D = Dreiecke, E = Umrisse der drei Buchstaben [Start, Anzahl], nT = Dreiecke der Buchstaben (danach der Schriftzug, flach)
const LOGO = { P: [1466,322,1447,378,1415,427,1374,467,1325,498,1270,518,1209,525,1161,525,1161,341,1214,341,1214,340,1231,337,1247,331,1261,322,1272,310,1281,296,1286,280,1288,262,1286,244,1280,227,1271,213,1258,200,1244,191,1227,185,1209,183,1191,185,1174,191,1159,200,1147,213,1137,227,1131,244,1129,262,1129,765,944,765,944,262,951,202,971,146,1002,98,1043,57,1093,26,1148,6,1209,-1,1269,6,1325,26,1374,57,1415,98,1446,146,1466,202,1473,262,1737,252,1777,283,1831,320,1890,363,1945,413,1985,472,2000,541,1998,583,1990,627,1972,669,1941,706,1893,737,1826,757,1736,764,1536,764,1536,592,1730,592,1747,594,1762,598,1775,601,1785,600,1793,594,1798,579,1799,552,1784,517,1746,481,1694,441,1636,397,1584,349,1546,293,1531,231,1537,170,1555,121,1583,83,1619,54,1661,35,1708,24,1757,20,1952,20,1952,192,1764,192,1754,193,1745,195,1737,197,1730,202,1725,207,1722,214,1721,223,626,89,222,89,244,20,686,20,213,120,599,120,536,192,190,192,181,223,509,223,445,295,158,295,149,326,418,326,355,398,126,398,116,429,328,429,265,501,94,501,84,532,238,532,174,604,62,604,52,635,147,635,84,707,30,707,20,738,57,738,0,802,864,308,851,354,830,395,803,432,770,464,732,490,689,509,904,763,644,763,381,452,483,335,607,335,607,334,624,332,639,325,652,316,663,305,672,291,677,276,679,260,677,244,672,229,664,216,654,205,641,196,627,190,611,187,742,36,773,58,800,84,823,114,842,147,857,182,865,220,868,260,655,969,655,895,660,877,674,863,695,858,715,863,729,877,734,895,730,914,717,928,697,933,686,911,698,909,707,904,710,895,708,887,703,882,695,880,687,882,681,887,679,895,679,969,794,969,794,927,792,919,785,913,776,912,767,915,761,922,759,931,761,941,767,947,777,950,781,949,785,948,789,947,789,968,788,969,789,970,775,970,755,965,742,953,738,932,743,911,756,897,776,891,797,896,810,908,815,925,815,969,832,969,832,893,853,893,853,969,848,859,853,864,854,870,853,877,848,882,842,883,836,882,832,877,830,870,832,864,836,859,842,858,869,969,869,860,890,860,890,969,954,969,954,895,959,877,972,863,993,858,1014,863,1028,876,1033,895,1028,914,1014,927,993,933,984,933,984,911,997,909,1005,904,1009,895,1007,887,1001,882,993,880,985,882,980,887,978,895,978,969,1099,897,1113,911,1117,931,1113,951,1099,965,1078,971,1056,965,1043,951,1038,931,1043,911,1056,897,1078,891,1068,914,1061,920,1059,931,1061,942,1068,949,1078,951,1088,949,1094,942,1097,931,1094,920,1088,914,1078,911,1177,893,1198,893,1198,939,1199,945,1203,950,1209,951,1215,950,1219,945,1220,939,1220,893,1242,893,1242,944,1238,959,1227,968,1212,971,1203,970,1194,966,1187,958,1181,966,1174,970,1163,971,1148,968,1137,959,1133,944,1133,893,1154,893,1154,939,1156,945,1159,950,1166,951,1172,950,1175,945,1176,939,1176,893,1338,937,1330,955,1316,967,1295,971,1274,965,1260,951,1255,931,1261,911,1276,897,1295,891,1313,894,1326,903,1333,914,1293,943,1283,930,1304,915,1303,913,1300,912,1294,911,1285,914,1278,922,1276,931,1279,941,1286,948,1296,951,1306,949,1313,944,1317,935,1351,969,1351,893,1370,893,1370,908,1371,908,1375,899,1382,894,1391,892,1395,892,1395,914,1390,914,1381,916,1375,922,1373,932,1373,969,1517,859,1517,880,1484,880,1480,880,1477,881,1476,888,1488,900,1509,915,1521,936,1518,951,1508,964,1489,969,1451,969,1451,947,1488,947,1492,948,1495,947,1496,939,1484,926,1462,908,1451,889,1455,872,1466,863,1479,860,1517,860,1535,893,1556,893,1556,938,1557,945,1561,949,1568,951,1576,949,1579,945,1581,938,1581,893,1601,893,1601,942,1599,955,1592,964,1579,970,1579,1001,1558,1001,1558,970,1551,968,1545,964,1541,960,1538,954,1536,948,1536,942,1536,893,1614,950,1641,950,1644,951,1646,951,1647,946,1639,938,1623,929,1615,916,1619,903,1628,895,1641,893,1666,893,1666,912,1642,912,1639,911,1637,911,1636,915,1645,923,1661,933,1670,946,1666,959,1657,967,1643,969,1614,969,1717,893,1717,913,1702,913,1702,941,1703,945,1705,948,1709,949,1717,949,1717,969,1706,969,1691,966,1683,956,1681,941,1681,873,1702,873,1702,893,1807,937,1800,955,1786,967,1765,971,1744,965,1730,951,1725,931,1731,911,1745,897,1765,891,1783,894,1796,903,1803,914,1763,943,1753,930,1774,915,1772,913,1770,912,1764,911,1755,914,1748,922,1746,931,1749,941,1756,948,1766,951,1776,949,1783,944,1787,935,1821,969,1821,917,1825,903,1837,894,1853,891,1862,893,1870,897,1877,903,1883,896,1890,892,1902,891,1916,894,1927,903,1932,917,1932,969,1910,969,1910,924,1909,917,1905,913,1899,911,1895,912,1891,914,1887,918,1887,969,1866,969,1866,924,1864,917,1861,913,1854,911,1848,913,1844,917,1843,924,1843,969,1945,969,1945,950,1971,950,1974,951,1976,951,1977,946,1969,938,1953,929,1945,916,1949,903,1958,895,1971,893,1996,893,1996,912,1972,912,1969,911,1967,911,1967,915,1975,923,1991,933,2000,946,1996,959,1987,967,1973,969,1944,969,712,968,686,911,709,911,735,968],
  D: [47,48,0,0,1,2,2,3,4,4,5,6,6,7,8,9,10,11,31,32,33,33,34,35,35,36,37,37,38,39,39,40,41,41,42,43,43,44,45,45,46,47,47,0,2,2,4,6,6,8,9,30,31,33,33,35,37,37,39,41,41,43,45,45,47,2,2,6,9,30,33,37,37,41,45,2,9,11,29,30,37,2,11,12,28,29,37,2,12,13,27,28,37,2,13,14,26,27,37,45,2,14,25,26,37,45,14,15,24,25,37,45,15,16,23,24,37,45,16,17,22,23,37,45,17,18,22,37,45,45,18,19,21,22,45,45,19,20,20,21,45,50,51,52,52,53,54,54,55,56,56,57,58,58,59,60,60,61,62,62,63,64,64,65,66,74,75,76,76,77,78,78,79,80,80,81,82,82,83,84,84,85,86,86,87,88,50,52,54,54,56,58,58,60,62,62,64,66,74,76,78,78,80,82,82,84,86,86,88,89,49,50,54,54,58,62,62,66,67,74,78,82,82,86,89,62,67,68,73,74,82,82,89,90,62,68,69,82,90,91,54,62,69,82,91,92,54,69,70,82,92,93,54,70,71,82,93,94,54,71,72,82,94,95,49,54,72,82,95,96,96,49,72,73,82,96,96,72,73,99,100,97,97,98,99,103,104,101,101,102,103,107,108,105,105,106,107,111,112,109,109,110,111,115,116,113,113,114,115,119,120,117,117,118,119,123,124,121,121,122,123,126,127,125,161,162,128,128,129,130,130,131,132,132,133,134,134,135,136,136,137,138,139,140,141,153,154,155,155,156,157,157,158,159,159,160,161,161,128,130,130,132,134,134,136,138,152,153,155,155,157,159,159,161,130,130,134,138,151,152,155,155,159,130,130,138,139,150,151,155,130,139,141,149,150,155,130,141,142,148,149,155,130,142,143,147,148,155,130,143,144,146,147,155,130,144,145,146,155,130,130,145,146,183,184,163,163,164,165,165,166,167,167,168,169,169,170,171,171,172,173,173,174,175,182,183,163,165,167,169,169,171,173,173,175,176,182,163,165,169,173,176,181,182,165,169,176,177,180,181,165,169,177,178,180,165,169,169,178,179,179,180,169,211,212,185,197,198,199,200,201,202,202,203,204,204,205,206,206,207,208,208,209,210,210,211,185,196,197,199,199,200,202,202,204,206,206,208,210,210,185,186,195,196,199,210,186,187,194,195,199,210,187,188,194,199,202,210,188,189,193,194,202,206,210,189,193,202,206,206,189,190,192,193,206,206,190,191,191,192,206,215,216,213,213,214,215,227,228,217,217,218,219,219,220,221,221,222,223,223,224,225,225,226,227,227,217,219,219,221,223,223,225,227,227,219,223,231,232,229,229,230,231,254,255,233,233,234,235,235,236,237,237,238,239,239,240,241,241,242,243,243,244,245,253,254,233,235,237,239,239,241,243,243,245,246,253,233,235,243,246,247,252,253,235,239,243,247,251,252,235,239,247,248,251,235,239,239,248,249,250,251,239,239,249,250,264,270,271,269,270,264,264,265,266,266,267,256,256,257,258,258,259,260,260,261,262,262,263,264,264,271,272,268,269,264,256,258,260,262,264,272,268,264,266,260,262,272,279,268,266,260,272,273,278,279,266,260,273,274,278,266,256,260,274,275,277,278,256,260,275,276,276,277,256,256,260,276,312,313,280,280,281,282,288,289,290,290,291,292,292,293,294,294,295,296,297,298,299,299,300,301,301,302,303,303,304,305,312,280,282,287,288,290,290,292,294,294,296,297,297,299,301,301,303,305,311,312,282,287,290,294,301,305,306,310,311,282,286,287,294,301,306,307,310,282,283,285,286,294,301,307,308,309,310,283,284,285,294,297,301,308,309,283,284,284,294,297,297,308,309,309,284,297,340,341,314,314,315,316,316,317,318,318,319,320,320,321,322,322,323,324,324,325,326,326,327,328,339,340,314,314,316,318,318,320,322,322,324,326,326,328,329,339,314,318,326,329,330,338,339,318,322,326,330,337,338,318,322,330,331,336,337,318,322,331,332,335,336,318,322,332,333,335,318,322,322,333,334,334,335,322,355,356,342,342,343,344,346,347,348,348,349,350,350,351,352,354,355,342,342,344,345,346,348,350,350,352,353,354,342,345,346,350,353,353,354,345,345,346,353,358,359,360,363,364,365,365,366,367,367,368,369,369,370,371,375,376,377,377,378,379,379,380,381,362,363,365,365,367,369,369,371,372,375,377,379,365,369,372,374,375,379,365,372,373,365,373,374,362,365,374,362,374,379,361,362,379,360,361,379,358,360,379,358,379,381,390,391,392,392,393,394,394,395,396,396,397,398,399,400,401,401,402,403,403,404,405,389,390,392,392,394,396,396,398,399,399,401,403,403,405,406,389,392,396,396,399,403,388,389,396,387,388,396,386,387,396,386,396,403,385,386,403,384,385,403,383,384,403,383,403,406,429,430,407,407,408,409,412,413,414,414,415,416,416,417,418,418,419,420,424,425,426,426,427,428,428,429,407,407,409,410,412,414,416,416,418,420,423,424,426,428,407,410,411,412,416,416,420,421,423,426,428,428,410,411,416,421,422,423,428,411,416,422,423,423,411,416,446,431,432,437,438,439,439,440,441,441,442,443,443,444,445,446,432,433,436,437,439,439,441,443,443,445,446,435,436,439,443,446,433,435,439,443,443,433,434,434,435,443,473,474,447,447,448,449,449,450,451,451,452,453,453,454,455,455,456,457,457,458,459,459,460,461,472,473,447,447,449,451,451,453,455,455,457,459,459,461,462,472,447,451,459,462,463,471,472,451,455,459,463,470,471,451,455,463,464,469,470,451,455,464,465,468,469,451,455,465,466,468,451,455,455,466,467,467,468,455,506,507,475,475,476,477,477,478,479,479,480,481,482,483,484,484,485,486,486,487,488,488,489,490,497,498,499,505,506,475,475,477,479,479,481,482,482,484,486,486,488,490,497,499,500,505,475,479,486,490,491,496,497,500,504,505,479,486,491,492,495,496,500,503,504,479,486,492,493,495,500,501,502,503,479,482,486,493,495,501,502,502,479,482,482,493,494,494,495,502,502,482,494,508,509,510,514,515,516,516,517,518,518,519,520,520,521,522,526,527,528,528,529,530,508,510,511,514,516,518,518,520,522,525,526,528,528,530,531,508,511,512,513,514,518,518,522,523,518,523,524,518,524,525,513,518,525,513,525,528,512,513,528,508,512,528,508,528,531,535,536,533,533,534,535], E: [0,49,49,48,97,4,101,4,105,4,109,4,113,4,117,4,121,4,125,3,128,35], nT: 423 };
const LB = 260, LZ = 195;   // Breite, Höhe der Mitte über der Drohne [mm]; bleibt im Freiraum R des Flugwegs
function hologramm(X, L) { const m0 = L.find(m => m.o.material.isMeshStandardMaterial).o, M = m0.material.constructor, N = m0.constructor, F32 = X.w.Float32Array, BA = m0.geometry.attributes.position.constructor, g = new (X.A.groups ? Object.values(X.A.groups)[0].g.constructor : X.s.children.find(o => o.type === 'Group').constructor)();
  let BG = m0.geometry.constructor; while (!Object.hasOwn(BG.prototype, 'setAttribute')) BG = Object.getPrototypeOf(BG);
  // heller Grund: kräftiges Blau, dunkler Grund: helles Türkis
  const h = X.s.background, hell = !h?.isColor || h.r + h.g + h.b > 1.2, farbe = hell ? [.01, .47, .66] : [.45, .93, 1], zeit = { value: 0 };
  const mat = (art, deck) => { const m = new M({ color: hell ? 0x0378a8 : 0x73edff, side: 2, transparent: true, opacity: deck, depthWrite: art < 2 });
    m.onBeforeCompile = s => { s.uniforms.uZeit = zeit; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOrt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOrt = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOrt;\nuniform float uZeit;').replace('#include <dithering_fragment>', `#include <dithering_fragment>
        vec3 hc = vec3(${farbe.map(v => v.toFixed(3)).join(', ')}); float hw = smoothstep(.9, 1., sin(vOrt.z * .035 - uZeit * 1.6));
        ${art === 2 ? `gl_FragColor = vec4(hc, ${deck.toFixed(2)} * (1. - vOrt.z));` : `float hl = .5 + .5 * sin(vOrt.z * 1.6); gl_FragColor = vec4(mix(hc${art ? ' * .55' : ''}, vec3(1.), hw * .35), ${deck.toFixed(2)} * (.8 + .2 * hl));`}`); };
    m.customProgramCacheKey = () => `rps${art}${hell}`; return m; };
  const netz = (Q, m) => { const b = new BG(); b.setAttribute('position', new BA(new F32(Q), 3)); b.computeVertexNormals(); const n = new N(b, m); g.add(n); return n; };
  const k = LB / 2000, t = 9, { P, D, E, nT } = LOGO, pk = (i, y) => [(P[i * 2] - 1000) * k, y, (500 - P[i * 2 + 1]) * k], V1 = [], V2 = [], S = [];
  for (let i = 0; i < D.length; i++) { if (i < nT) { V1.push(...pk(D[i], -t)); V2.push(...pk(D[i], t)); } else V1.push(...pk(D[i], 0)); }
  for (let e = 0; e < E.length; e += 2) for (let i = 0; i < E[e + 1]; i++) { const a = E[e] + i, b = E[e] + (i + 1) % E[e + 1]; S.push(...pk(a, -t), ...pk(b, -t), ...pk(b, t), ...pk(a, -t), ...pk(b, t), ...pk(a, t)); }
  netz(S, mat(1, .8)); netz(V2, mat(1, .8)); netz(V1, mat(0, .92));
  // Lichtkegel von der Kugel zum Logo, z von 0 (unten) bis 1
  const K = []; for (let i = 0; i < 32; i++) { const [a, b] = [i, i + 1].map(j => j * Math.PI / 16), p = (w, z) => [Math.cos(w) * (z ? 105 : 9), Math.sin(w) * (z ? 14 : 9), z]; K.push(...p(a, 0), ...p(b, 0), ...p(b, 1), ...p(a, 0), ...p(b, 1), ...p(a, 1)); }
  const c = netz(K, mat(2, hell ? .3 : .4)); c.position.z = 61 - LZ; c.scale.z = LZ - 61 - LB * .25 - 4;
  g.name = 'rps-hologramm'; g.visible = false; return { g, zeit }; }

// ---------- Flug ----------
async function start(w, halter, ende) { stop(); const X = seite(w); if (!X) return false; const f = F = { w, X, ende, aus: false }, { cam, ctl } = X, V = X.V;
  const el = f.el = document.createElement('div'); el.className = 'd3f'; el.innerHTML = `<div class="d3fk" role="status"><b>Drohne wird startklar gemacht …</b><span></span></div>
    <div class="d3fb"><button type="button" class="d3fa" aria-label="Voriges Teil">◀</button><button type="button" class="d3fp">Pause</button><button type="button" class="d3fw" aria-label="Nächstes Teil">▶</button><button type="button" class="d3fs">Drohne sehen</button><button type="button" class="d3fl" style="display:none">Im Zug landen</button><button type="button" class="d3fe">Beenden</button></div>`;
  halter.appendChild(el); const $ = s => el.querySelector(s), B = [...el.querySelectorAll('.d3fa,.d3fp,.d3fw,.d3fs')]; B.forEach(b => { b.disabled = true; }); $('.d3fe').onclick = stop;
  f.alt = { p: cam.position.clone(), q: cam.quaternion.clone(), t: ctl.target.clone(), fov: cam.fov, near: cam.near, far: cam.far, dmp: ctl.enableDamping, min: ctl.minDistance, max: ctl.maxDistance };
  const text = (a, b) => { $('.d3fk b').textContent = a; $('.d3fk span').textContent = b; };
  // Im Flug nur das Bild: Knöpfe, Maßzahlen und Bedienfeld der Seite solange weg
  const st = f.stil = w.document.createElement('style'); st.textContent = '#view>:not(canvas){visibility:hidden!important}aside{display:none!important}#app{height:100vh!important;grid-template-columns:1fr!important;grid-template-rows:minmax(0,1fr)!important}#view{height:100%!important}'; w.document.head.appendChild(st); w.dispatchEvent(new w.Event('resize'));
  f.mass = w.document.getElementById('e_mass'); if (f.mass?.checked) f.mass.click(); else f.mass = null;   // Parallelfeld: Maßpunkte sitzen auf den Klemmen
  try { await new Promise(r => setTimeout(r, 60)); if (F !== f) return false;
    // Überleitstelle: das Messfahrzeug hält an einer freien Stelle, öffnet die Dachluke und liefert den Startweg
    if (X.A.startplatz) { const o = X.A.flug().hoch; text('Messfahrzeug öffnet die Dachluke …', ''); f.platz = await X.A.startplatz(o, () => F !== f); if (F !== f) { X.A.platzZu?.(); return false; } if (f.platz) { ctl.enableDamping = false; cam.position.copy(f.platz.auge); ctl.target.copy(f.platz.blick); cam.fov = cam.aspect < 1 ? 62 : 46; cam.updateProjectionMatrix(); ctl.update(); X.A.mal?.(); await new Promise(r => setTimeout(r, 1900)); if (F !== f) return false; } }
    const gross = X.A.flug, L0 = gross ? [] : netze(X), { H, boden, alles, F: An } = halte(X, L0, w), G = gross ? await anlage(X, An, i => text('Drohne wird startklar gemacht …', `Umgebung ${i + 1} / ${An.bereiche.length}`)) : await raster(X, L0, boden), L = gross ? G.L : L0; if (F !== f) return false;
    const mitte = gross ? null : alles.getCenter(new V()), mm = gross || w.__pf || boden == null ? mitte : new V(0, 0, 0), S = [];
    const ue = gross ? { n: 'Überblick', e: '', l: [], ...An.ueber } : standort(X, G, L, { n: 'Überblick', e: '', l: [], b: alles, ueber: 1 }, mm); if (ue) S.push(ue);
    for (const [i, h] of H.entries()) { text('Drohne wird startklar gemacht …', `${i + 1} / ${H.length}`); await warte(); if (F !== f) return false; const s = standort(X, G, L, h, gross ? An.bereiche[h.r].getCenter(new V()) : mm); if (s) S.push(s); }
    f.weggelassen = H.filter(h => !S.some(s => s.b === h.b)).map(h => h.n); f.S = S; f.G = G; G.T?.forEach(g => { g.N = null; });   // Speicher frei
    if (!S.length) throw new Error('kein Halt');
    if (f.platz) { const P = f.platz.P, p = P.at(-1).clone(), c = P[0].clone(); S.push({ n: 'Messfahrzeug', e: '', u: 'Dachluke offen', l: [], p, c, fov: 40 }); }   // letzter Halt: über dem Zug
    lauf(f, L, G, S, $, text); B.forEach(b => { b.disabled = false; }); return true;
  } catch (e) { console.warn('Drohne', e); if (F === f) { text('Hier kann die Drohne nicht fliegen.', ''); } return false; } }

function lauf(f, L, G, S, $, text) { const { X, w } = f, { cam, ctl } = X, V = X.V, ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches, { d, prop } = bau(X, L), holo = hologramm(X, L); X.s.add(d, holo.g); f.d = d; f.holo = holo.g;
  f.such = X.A.MF?.Z.nacht ? X.A.MF.suchlicht() : null;   // Überleitstelle bei Nacht: Suchscheinwerfer auf das gezeigte Teil
  f.lande = f.platz ? X.A.MF?.landelicht() : null;   // Lampen um die Dachluke, an beim Anflug auf den Zug
  ctl.enableDamping = false; ctl.minDistance = 0; ctl.maxDistance = Infinity; ctl.update(); cam.near = Math.min(cam.near, 20);
  const wink = v => [Math.atan2(v.y, v.x), Math.asin(grenz(v.z / v.length(), -1, 1))], um = (a, b, t) => a + (((b - a) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) * t;
  let i = 0, von = null, pf = null, ab0 = f.platz && !ruhig ? { t: 0, P: f.platz.P } : null, len = 0, t0 = 0, dau = 0, hier = S[0].p.clone(), [az, elv] = wink(S[0].c.clone().sub(S[0].p)), ab = S[0].c.distanceTo(S[0].p), fov = S[0].fov, halt = 0, pause = false, aussen = false, misch = null, letzt = 0, seh = null, neig = 0, landen = false, lz = null;   // landen = unterwegs zum Zug, lz = Sinkflug in die Dachluke
  const kopf = () => { const s = S[i]; text(s.n, [s.e && `Ebs ${s.e}`, s.u, `${i + 1}\u00a0/\u00a0${S.length}`].filter(Boolean).join(' · ')); };
  const zu = n => { if (ab0) { ab0 = null; seh = null; misch = { t: 0, p: cam.position.clone(), z: ctl.target.clone(), fov: cam.fov }; } i = (n + S.length) % S.length; const s = S[i], P = ruhig ? null : weg(X, G, hier, s.p); f.wege = (f.wege || 0) + 1; f.gesprungen = (f.gesprungen || 0) + (!ruhig && !P ? 1 : 0); halt = 0; kopf();
    if (!P) { hier.copy(s.p); [az, elv] = wink(s.c.clone().sub(s.p)); ab = s.c.distanceTo(s.p); fov = s.fov; pf = null; seh = null; return; }
    pf = P; pf.l = [0]; for (let k = 1; k < P.length; k++) pf.l.push(pf.l[k - 1] + P[k].distanceTo(P[k - 1])); len = pf.l.at(-1); von = { az, el: elv, ab, fov }; t0 = 0; dau = grenz(len / 1.9, 1300, 11000); };
  // Landung: zum Halt über dem Zug fliegen, dann den Startweg rückwärts durch die Dachluke
  const land = () => { if (landen) return; if (pause) an(false); zu(S.length - 1); landen = true; text('Drohne fliegt zum Zug', ''); for (const k of ['.d3fa', '.d3fw', '.d3fs', '.d3fl']) $(k).disabled = true; };
  const auf = l => { let k = 1; while (k < pf.length - 1 && pf.l[k] < l) k++; return pf[k - 1].clone().lerp(pf[k], grenz((l - pf.l[k - 1]) / (pf.l[k] - pf.l[k - 1] || 1), 0, 1)); };
  const an = p => { pause = p; $('.d3fp').textContent = p ? 'Weiter' : 'Pause'; if (!p) { misch = { t: 0, p: cam.position.clone(), z: ctl.target.clone(), fov: cam.fov }; seh = null; } };
  // Blick von außen: schräg hinter der Drohne, möglichst ohne Teile dazwischen
  const hinten = () => { const s = S[i], v = hier.clone().sub(s.c).setZ(0); if (v.length() < 1) v.set(0, -1, 0); v.normalize(); let b = null;
    for (const g of [40, -40, 75, -75, 15, 110, -110]) { const r = g * Math.PI / 180, p = new V(v.x * Math.cos(r) - v.y * Math.sin(r), v.x * Math.sin(r) + v.y * Math.cos(r), 0).multiplyScalar(2300).add(hier); p.z += 750; b ||= p; if (G.linie(hier, p)) return p; } return b; };
  const bild = z => { if (F !== f) return; f.raf = w.requestAnimationFrame(bild); const dt = Math.min(120, letzt ? z - letzt : 16); letzt = z;
    if (!ruhig) prop.forEach(([p, s]) => { p.rotation.z += s * dt * .045; });
    if (!pause) { const s = S[i];
      if (ab0) { ab0.t += dt; const P = ab0.P, D = [2600, 1500, 3000]; let q = ab0.t, k = 0; while (k < D.length && q >= D[k]) q -= D[k++]; [az, elv] = wink(s.c.clone().sub(P[0])); if (k >= D.length || k >= P.length - 1) { hier.copy(P.at(-1)); neig = 0; fov = 55; ab = s.c.distanceTo(hier); zu(0); } else { hier.copy(P[k]).lerp(P[k + 1], weich(q / D[k])); f.start = k; } }
      else if (lz) { lz.t += dt; const P = lz.P, D = ruhig ? [0, 0, 0] : [3000, 1700, 3000]; let q = lz.t, k = 0; while (k < D.length && q >= D[k]) q -= D[k++]; lz.k = k; neig *= .9;
        if (k < D.length) { hier.copy(P[k]).lerp(P[k + 1], weich(q / D[k])); if (k < 2) { const r = P.at(-1).clone().sub(hier); if (Math.hypot(r.x, r.y) > 50) [az, elv] = wink(r); ab = r.length(); } } else { hier.copy(P.at(-1)); if (!lz.zu) { lz.zu = true; X.A.platzZu?.(); text('Drohne ist im Zug gelandet', ''); $('.d3fp').disabled = true; } if (q > 2000) return stop(); } }
      else if (pf) { t0 += dt; const t = grenz(t0 / dau, 0, 1), e = weich(t), alt = hier.clone(); hier.copy(auf(len * e)); const [a1, e1] = wink(s.c.clone().sub(hier)), k = weich(grenz(t * 1.25, 0, 1)); az = um(von.az, a1, k); elv = von.el + (e1 - von.el) * k; ab = von.ab + (s.c.distanceTo(hier) - von.ab) * k;
        const m = Math.max(von.fov, s.fov, 45); fov = t < .5 ? von.fov + (m - von.fov) * weich(t * 2) : m + (s.fov - m) * weich(t * 2 - 1); neig += (grenz(hier.distanceTo(alt) / dt * .09, 0, .22) - neig) * .08; if (t >= 1) { pf = null; halt = 0; } }
      else if (landen) { lz = { t: 0, k: 0, P: [...f.platz.P].reverse() }; aussen = false; misch = { t: 0, p: cam.position.clone(), z: ctl.target.clone(), fov: cam.fov }; text('Landung im Messfahrzeug', ''); }
      else { neig *= .9; halt += dt; if (halt > HALT) zu(i + 1); } }
    d.position.copy(hier); d.rotation.set(0, 0, 0); d.rotation.order = 'ZXY'; d.rotation.z = az + Math.PI / 2; d.rotation.x = neig; d.visible = aussen || pause || !!ab0 || !!lz;
    if (f.platz) $('.d3fl').style.display = !ab0 && Math.hypot(hier.x - f.platz.P[0].x, hier.y - f.platz.P[0].y) < NAH ? '' : 'none';
    if (!pause) { const r = new V(Math.cos(az) * Math.cos(elv), Math.sin(az) * Math.cos(elv), Math.sin(elv)); let p, q, fo;
      if (ab0 || lz) { p = f.platz.auge.clone(); q = f.platz.blick.clone().lerp(hier, .75); fo = cam.aspect < 1 ? 62 : 46; }
      else if (aussen) { const h = hinten(); if (!seh) seh = h.clone(); else seh.lerp(h, 1 - Math.exp(-dt / 700)); p = seh.clone(); const z = S[i].c.clone().sub(hier), zl = z.length() || 1; q = hier.clone().addScaledVector(z, Math.min(.3, (cam.aspect < 1 ? 380 : 900) / zl)); fo = cam.aspect < 1 ? 52 : 38; }
      else { p = hier.clone(); q = hier.clone().addScaledVector(r, Math.max(ab, 200)); fo = fov; }
      if (misch) { misch.t += dt / (ruhig ? 1 : 900); const k = weich(grenz(misch.t, 0, 1)); if (k >= 1) misch = null; else { p = misch.p.clone().lerp(p, k); q = misch.z.clone().lerp(q, k); fo = misch.fov + (fo - misch.fov) * k; if (!aussen && !lz) d.visible = k < .5; } }
      cam.position.copy(p); ctl.target.copy(q); cam.fov = fo; cam.updateProjectionMatrix(); ctl.update(); }
    // In der eigenen Kamera steht die Drohne nicht im Bild
    if (d.visible && cam.position.distanceTo(hier) < 420) d.visible = false;
    // Logo schwebt mit, bleibt aufrecht und dreht sich immer zum Betrachter
    const hg = holo.g; hg.visible = d.visible; if (hg.visible) { if (!ruhig) holo.zeit.value = z / 1000 % 1000; hg.position.copy(hier); hg.position.z += LZ; hg.rotation.z = Math.atan2(cam.position.y - hier.y, cam.position.x - hier.x) + Math.PI / 2 + (ruhig ? 0 : Math.sin(z / 1300) * .22); }
    if (f.such) { const w1 = Math.max(ab, 200); f.such.richte(hier, new V(Math.cos(az) * Math.cos(elv), Math.sin(az) * Math.cos(elv), Math.sin(elv)).multiplyScalar(w1).add(hier), w1 * Math.tan(fov * Math.PI / 360) * .62 * Math.min(1, Math.max(cam.aspect, .7)), !d.visible && cam.position.distanceTo(hier) < 420, ruhig ? 0 : z / 1000, lz ? lz.k > 1 : !!ab0 && !f.start); }
    f.lande?.zeig(!ab0 && !lz?.zu && (landen || i === S.length - 1), ruhig ? 0 : z / 1000, dt);
    X.A.mal?.(); };
  f.stand = () => ({ i, n: S.length, name: S[i].n, fliegt: !!pf, pause, hier: hier.clone(), frei: G.frei(hier.x, hier.y, hier.z), halt }); f.zu = zu; f.pfad = () => pf;
  $('.d3fa').onclick = () => { if (pause) an(false); zu(i - 1); }; $('.d3fw').onclick = () => { if (pause) an(false); zu(i + 1); }; $('.d3fp').onclick = () => an(!pause);
  $('.d3fl').onclick = land;
  $('.d3fs').onclick = () => { aussen = !aussen; $('.d3fs').textContent = aussen ? 'Kamerabild' : 'Drohne sehen'; if (pause) an(false); else { misch = { t: 0, p: cam.position.clone(), z: ctl.target.clone(), fov: cam.fov }; seh = null; } };
  const v = ctl.domElement; f.zieh = () => { if (!pause) an(true); }; v.addEventListener('pointerdown', f.zieh); v.addEventListener('wheel', f.zieh, { passive: true }); f.v = v;
  misch = { t: 0, p: cam.position.clone(), z: ctl.target.clone(), fov: cam.fov }; kopf(); if (ab0) { hier.copy(ab0.P[0]); text('Start aus dem Messfahrzeug', ''); } f.raf = w.requestAnimationFrame(bild); }

function stop() { const f = F; if (!f) return; F = null; f.el.remove(); const { X, alt } = f;
  try { f.such?.weg(); f.lande?.weg(); X.A.platzZu?.(); f.stil.remove(); f.mass?.click(); f.w.dispatchEvent(new f.w.Event('resize')); f.w.cancelAnimationFrame(f.raf); f.v?.removeEventListener('pointerdown', f.zieh); f.v?.removeEventListener('wheel', f.zieh);
    if (f.d) { X.s.remove(f.d, f.holo); for (const g of [f.d, f.holo]) g.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); const { cam, ctl } = X;
      ctl.enableDamping = false; ctl.update(); cam.fov = alt.fov; cam.near = alt.near; cam.far = alt.far; ctl.minDistance = alt.min; ctl.maxDistance = alt.max; ctl.target.copy(alt.t); cam.position.copy(alt.p); cam.quaternion.copy(alt.q); cam.updateProjectionMatrix(); ctl.update(); ctl.enableDamping = alt.dmp; X.A.mal?.(); }
  } catch {} f.ende?.(); }

window.Drohne = { kann, start, stop, weg, get flug() { return F; } };
})();
