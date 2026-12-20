// Ham yol ağını (tools/yol-agi.mjs çıktısı) oyunda kullanılacak küçük grafa çevirir:
// en büyük bağlı bileşen, derece-2 zincirlerinin tek kenara indirilmesi, çizgi sadeleştirme.
// Kullanım: npx vite-node tools/yol-sadele.mjs /tmp/yol/ham.json
import { readFileSync, writeFileSync } from "node:fs";
import { loadAllCities } from "../packages/data/src/cities.ts";

const ANA_YOL_TERCIH_KM = 2; // il yolu düğümü, bu kadar km daha yakın değilse ana yol düğümü seçilir
const ham = JSON.parse(readFileSync(process.argv[2] ?? "/tmp/yol/ham.json", "utf8"));
const Q = ham.q;
const n = ham.d.length / 2;
const X = new Int32Array(n), Y = new Int32Array(n);
{ let x = 0, y = 0; for (let i = 0; i < n; i++) { x += ham.d[2 * i]; y += ham.d[2 * i + 1]; X[i] = x; Y[i] = y; } }
const kmAB = (ax, ay, bx, by) => {
  const r = Math.PI / 180 / Q, d1 = (by - ay) * r, d2 = (bx - ax) * r;
  const h = Math.sin(d1 / 2) ** 2 + Math.cos(ay * r) * Math.cos(by * r) * Math.sin(d2 / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const adj = Array.from({ length: n }, () => []);
for (let i = 0; i < ham.k.length; i += 3) { const a = ham.k[i], b = ham.k[i + 1], s = ham.k[i + 2]; adj[a].push(b, s); adj[b].push(a, s); }

// Kopuk uçları bağla: karo sadeleştirmesi kavşakları birkaç yüz metre kopuk bırakabiliyor.
// Çıkmaz bir uç, yakınındaki (yol üzerinden uzak) bir düğüme bağlanır.
const UC_R = Number(process.argv[5] ?? 0.004) * Q; // Q biriminde
{
  const G = UC_R, izg = new Map();
  for (let i = 0; i < n; i++) { const k = `${Math.floor(X[i] / G)},${Math.floor(Y[i] / G)}`; (izg.get(k) ?? izg.set(k, []).get(k)).push(i); }
  const yakin = (s, lim) => { // s'den yol üzerinden lim km içindeki düğümler
    const d = new Map([[s, 0]]), q = [s];
    while (q.length) { const u = q.shift(); for (let k = 0; k < adj[u].length; k += 2) { const v = adj[u][k]; const nd = d.get(u) + kmAB(X[u], Y[u], X[v], Y[v]); if (nd < lim && nd < (d.get(v) ?? Infinity)) { d.set(v, nd); q.push(v); } } }
    return d;
  };
  let eklenen = 0; const yeniK = [];
  for (let s = 0; s < n; s++) {
    if (adj[s].length !== 2) continue;
    const cs = Math.cos(Y[s] / Q * Math.PI / 180);
    const gx = Math.floor(X[s] / G), gy = Math.floor(Y[s] / G);
    const ic = yakin(s, 3);
    let en = -1, ed = UC_R * UC_R;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const i of izg.get(`${gx + dx},${gy + dy}`) ?? []) {
      if (ic.has(i)) continue;
      const d = ((X[i] - X[s]) * cs) ** 2 + (Y[i] - Y[s]) ** 2;
      if (d < ed) { ed = d; en = i; }
    }
    if (en >= 0) { yeniK.push([s, en, adj[s][1]]); eklenen++; }
  }
  for (const [a, b, c] of yeniK) { adj[a].push(b, c); adj[b].push(a, c); }
  console.error(`kopuk uç bağlandı: ${eklenen}`);
}

// En büyük bileşen
const comp = new Int32Array(n).fill(-1); const boy = [];
for (let s = 0; s < n; s++) if (comp[s] < 0) {
  const st = [s]; comp[s] = boy.length; let sz = 0;
  while (st.length) { const u = st.pop(); sz++; for (let k = 0; k < adj[u].length; k += 2) { const v = adj[u][k]; if (comp[v] < 0) { comp[v] = boy.length; st.push(v); } } }
  boy.push(sz);
}
const BUYUK = boy.indexOf(Math.max(...boy));
const icinde = (i) => comp[i] === BUYUK;

// Otogarlara en yakın düğümler korunur (rota orada başlar/biter). İlçelerde en yakın düğüm çoğu zaman
// karo sadeleştirmesinde kopmuş bir mahalle yolu olur; birkaç km içindeki ana yol düğümü tercih edilir.
const sinifi = (i) => { let m = 9; for (let k = 1; k < adj[i].length; k += 2) m = Math.min(m, adj[i][k]); return m; };
const korunan = new Set();
for (const c of loadAllCities()) {
  if (c.feribot) continue;
  let en = -1, ep = Infinity; const cx = c.lon * Q, cy = c.lat * Q, cs = Math.cos(c.lat * Math.PI / 180);
  for (let i = 0; i < n; i++) {
    if (!icinde(i)) continue;
    const dkm = Math.sqrt((Y[i] - cy) ** 2 + ((X[i] - cx) * cs) ** 2) / Q * 111;
    const p = dkm + (sinifi(i) >= 3 ? ANA_YOL_TERCIH_KM : 0);
    if (p < ep) { ep = p; en = i; }
  }
  korunan.add(en);
}

// Kısa çıkmaz uçları buda (otogar yolları hariç)
const derece = new Int32Array(n);
const silindi = new Uint8Array(n);
for (let i = 0; i < n; i++) if (icinde(i)) derece[i] = adj[i].length / 2; else silindi[i] = 1;
const CIKMAZ_KM = 5;
for (let tur = 0; tur < 3; tur++) {
  for (let s = 0; s < n; s++) {
    if (silindi[s] || derece[s] !== 1 || korunan.has(s)) continue;
    // s'den derece-2 boyunca yürü
    const yol = [s]; let onceki = -1, u = s, km = 0;
    for (;;) {
      let v = -1;
      for (let k = 0; k < adj[u].length; k += 2) { const w = adj[u][k]; if (w !== onceki && !silindi[w]) { v = w; break; } }
      if (v < 0) break;
      km += kmAB(X[u], Y[u], X[v], Y[v]);
      onceki = u; u = v;
      if (derece[u] !== 2 || korunan.has(u)) break;
      yol.push(u);
    }
    if (km < CIKMAZ_KM) { for (const w of yol) silindi[w] = 1; derece[u]--; }
  }
}

const komsular = (u) => { const o = []; for (let k = 0; k < adj[u].length; k += 2) if (!silindi[adj[u][k]]) o.push(adj[u][k], adj[u][k + 1]); return o; };
for (let i = 0; i < n; i++) if (!silindi[i]) derece[i] = komsular(i).length / 2;
const tut = (i) => !silindi[i] && (derece[i] !== 2 || korunan.has(i));

// Douglas-Peucker
function sadele(p, eps) {
  if (p.length <= 2) return p;
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1;
  const st = [[0, p.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    const [ax, ay] = p[a], [bx, by] = p[b]; const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = p[i]; let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
      const d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2; if (d > md) { md = d; mi = i; }
    }
    if (md > eps * eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return p.filter((_, i) => keep[i]);
}
const EPS = Number(process.argv[3] ?? 2); // Q biriminde (0,001 derece x EPS)

const yeni = new Int32Array(n).fill(-1); const dug = [];
for (let i = 0; i < n; i++) if (tut(i)) { yeni[i] = dug.length; dug.push(i); }
const gorulen = new Set(); const kenarlar = [];
for (const s of dug) {
  const ks = komsular(s);
  for (let k = 0; k < ks.length; k += 2) {
    let onceki = s, u = ks[k], sinif = ks[k + 1], km = kmAB(X[s], Y[s], X[u], Y[u]);
    const pts = [[X[s], Y[s]], [X[u], Y[u]]];
    while (!tut(u)) {
      const kk = komsular(u); let v = -1, vs = 0;
      for (let q = 0; q < kk.length; q += 2) if (kk[q] !== onceki) { v = kk[q]; vs = kk[q + 1]; break; }
      if (v < 0) break;
      km += kmAB(X[u], Y[u], X[v], Y[v]); sinif = Math.max(sinif, vs);
      onceki = u; u = v; pts.push([X[u], Y[u]]);
    }
    if (!tut(u)) continue;
    // aynı zinciri iki uçtan iki kez yazmamak için: ilk ve ikinci noktayla anahtarla
    const key = s < u ? `${s}|${u}|${pts[1]}` : `${u}|${s}|${pts[pts.length - 2]}`;
    if (gorulen.has(key) || s === u && pts.length < 3) continue;
    gorulen.add(key);
    kenarlar.push({ a: yeni[s], b: yeni[u], km, sinif, pts });
  }
}


// Sadece otogarlar arası en kısa (en hızlı) rotalarda kullanılan kenarları tut.
const HIZ = [100, 90, 80, 70]; // sim-core/src/yol.ts SINIF_HIZ ile aynı olmalı // sınıf -> km/sa (rota seçimi için)
const agirlik = (e) => e.km / HIZ[e.sinif];
const N = dug.length;
const eAdj = Array.from({ length: N }, () => []);
kenarlar.forEach((e, i) => { eAdj[e.a].push(i); eAdj[e.b].push(i); });
function dijkstra(s) {
  const dist = new Float64Array(N).fill(Infinity), par = new Int32Array(N).fill(-1);
  dist[s] = 0; const h = [[0, s]];
  const push = (x) => { h.push(x); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
  const pop = () => { const t = h[0], l = h.pop(); if (h.length) { h[0] = l; let i = 0; for (;;) { const a = 2 * i + 1, b = a + 1; let m = i; if (a < h.length && h[a][0] < h[m][0]) m = a; if (b < h.length && h[b][0] < h[m][0]) m = b; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return t; };
  while (h.length) {
    const [d, u] = pop(); if (d > dist[u]) continue;
    for (const ei of eAdj[u]) { const e = kenarlar[ei]; const v = e.a === u ? e.b : e.a; const nd = d + agirlik(e); if (nd < dist[v]) { dist[v] = nd; par[v] = ei; push([nd, v]); } }
  }
  return par;
}
const sehirDugum = [...korunan].map((i) => yeni[i]);
const kullan = new Uint8Array(kenarlar.length);
for (const s of sehirDugum) {
  const par = dijkstra(s);
  for (const t of sehirDugum) { let u = t; while (u !== s && par[u] >= 0) { const e = kenarlar[par[u]]; kullan[par[u]] = 1; u = e.a === u ? e.b : e.a; } }
}
// Yeniden zincirle: kullanılan grafta derece-2 olan düğümleri birleştir
const kDer = new Int32Array(N); kenarlar.forEach((e, i) => { if (kullan[i]) { kDer[e.a]++; kDer[e.b]++; } });
const sehirSet = new Set(sehirDugum);
const kTut = (u) => kDer[u] > 0 && (kDer[u] !== 2 || sehirSet.has(u));
const son = []; const bitti2 = new Uint8Array(kenarlar.length);
const yon = (e, u) => (e.a === u ? e.pts : [...e.pts].reverse());
for (let s = 0; s < N; s++) {
  if (!kTut(s)) continue;
  for (const ei of eAdj[s]) {
    if (!kullan[ei] || bitti2[ei]) continue;
    let e = kenarlar[ei]; bitti2[ei] = 1;
    let u = e.a === s ? e.b : e.a; let pts = yon(e, s); let km = e.km, sinif = e.sinif;
    while (!kTut(u)) {
      const sonraki = eAdj[u].find((x) => kullan[x] && !bitti2[x]);
      if (sonraki === undefined) break;
      bitti2[sonraki] = 1; const f = kenarlar[sonraki];
      pts = pts.concat(yon(f, u).slice(1)); km += f.km; sinif = Math.max(sinif, f.sinif);
      u = f.a === u ? f.b : f.a;
    }
    son.push({ a: s, b: u, km, sinif, ara: sadele(pts, EPS).slice(1, -1) });
  }
}
const kullanilanDug = []; const yeni2 = new Int32Array(N).fill(-1);
for (const e of son) for (const u of [e.a, e.b]) if (yeni2[u] < 0) { yeni2[u] = kullanilanDug.length; kullanilanDug.push(dug[u]); }

const nOut = []; { let px = 0, py = 0; for (const i of kullanilanDug) { nOut.push(X[i] - px, Y[i] - py); px = X[i]; py = Y[i]; } }
const eOut = [];
for (const e of son) {
  eOut.push(yeni2[e.a], yeni2[e.b], Math.round(e.km * 10), e.sinif, e.ara.length);
  let px = X[dug[e.a]], py = Y[dug[e.a]];
  for (const [x, y] of e.ara) { eOut.push(x - px, y - py); px = x; py = y; }
}
const out = process.argv[4] ?? "apps/client/public/yol-agi.json";
writeFileSync(out, JSON.stringify({ q: Q, n: nOut, e: eOut }));
console.error(`son: düğüm ${kullanilanDug.length}, kenar ${son.length}, ara nokta ${son.reduce((s, e) => s + e.ara.length, 0)}, toplam km ${Math.round(son.reduce((s, e) => s + e.km, 0))}`);
