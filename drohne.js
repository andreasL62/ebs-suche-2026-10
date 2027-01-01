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
    // Überleitstelle und Parallelfeld: das Messfahrzeug hält an einer freien Stelle, öffnet die Dachluke und liefert den Startweg
    if (X.A.startplatz) { const o = X.A.hoch ? X.A.hoch() : X.A.flug().hoch; text('Messfahrzeug öffnet die Dachluke …', ''); f.platz = await X.A.startplatz(o, () => F !== f); if (F !== f) { X.A.platzZu?.(); return false; } if (f.platz) { ctl.enableDamping = false; cam.position.copy(f.platz.auge); ctl.target.copy(f.platz.blick); cam.fov = cam.aspect < 1 ? 62 : 46; cam.updateProjectionMatrix(); ctl.update(); X.A.mal?.(); await new Promise(r => setTimeout(r, 1900)); if (F !== f) return false; } }
    const gross = X.A.flug, L0 = gross ? [] : netze(X), { H, boden, alles, F: An } = halte(X, L0, w), G = gross ? await anlage(X, An, i => text('Drohne wird startklar gemacht …', `Umgebung ${i + 1} / ${An.bereiche.length}`)) : await raster(X, L0, boden), L = gross ? G.L : L0; if (F !== f) return false;
    const mitte = gross ? null : alles.getCenter(new V()), mm = gross || w.__pf || boden == null ? mitte : new V(0, 0, 0), S = [];
    const ue = gross ? { n: 'Überblick', e: '', l: [], ...An.ueber } : standort(X, G, L, { n: 'Überblick', e: '', l: [], b: alles, ueber: 1 }, mm); if (ue) S.push(ue);
    for (const [i, h] of H.entries()) { text('Drohne wird startklar gemacht …', `${i + 1} / ${H.length}`); await warte(); if (F !== f) return false; const s = standort(X, G, L, h, gross ? An.bereiche[h.r].getCenter(new V()) : mm); if (s) S.push(s); }
    f.weggelassen = H.filter(h => !S.some(s => s.b === h.b)).map(h => h.n); f.S = S; f.G = G; G.T?.forEach(g => { g.N = null; });   // Speicher frei
    if (!S.length) throw new Error('kein Halt');
    if (f.platz) { const P = f.platz.P, p = P.at(-1).clone(), c = P[0].clone(); S.push({ n: 'Messfahrzeug', e: '', u: 'Dachluke offen', l: [], p, c, fov: 40 }); }   // letzter Halt: über dem Zug
    lauf(f, L, G, S, $, text); B.forEach(b => { b.disabled = false; }); return true;
  } catch (e) { console.warn('Drohne', e); if (F === f) { text('Hier kann die Drohne nicht fliegen.', ''); } return false; } }

function lauf(f, L, G, S, $, text) { const { X, w } = f, { cam, ctl } = X, V = X.V, ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches, { d, prop } = bau(X, L); X.s.add(d); f.d = d;
  f.such = X.A.MF?.Z.nacht ? X.A.MF.suchlicht() : null;   // bei Nacht: Suchscheinwerfer auf das gezeigte Teil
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
  const bild = z => { if (F !== f) return; f.raf = w.requestAnimationFrame(bild); X.A.mal?.();   /* 3D-Seiten zeichnen nur bei Bedarf: im Flug jedes Bild */ const dt = Math.min(120, letzt ? z - letzt : 16); letzt = z;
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
    if (f.d) { X.s.remove(f.d); f.d.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); const { cam, ctl } = X;
      ctl.enableDamping = false; ctl.update(); cam.fov = alt.fov; cam.near = alt.near; cam.far = alt.far; ctl.minDistance = alt.min; ctl.maxDistance = alt.max; ctl.target.copy(alt.t); cam.position.copy(alt.p); cam.quaternion.copy(alt.q); cam.updateProjectionMatrix(); ctl.update(); ctl.enableDamping = alt.dmp; X.A.mal?.(); }
  } catch {} f.ende?.(); }

window.Drohne = { kann, start, stop, weg, get flug() { return F; } };
})();
