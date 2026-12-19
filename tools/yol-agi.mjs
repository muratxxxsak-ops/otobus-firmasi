// OpenStreetMap ana yollarından (otoyol, devlet yolu, ana yol) oyunun yol ağını üretir.
// Kaynak: OpenFreeMap vektör karoları. Kullanım: npx vite-node tools/yol-agi.mjs 9,10 motorway,trunk,primary,secondary
// Sonra: npx vite-node tools/yol-sadele.mjs /tmp/yol/ham.json
// Çıktı: ham düğüm/kenar listesi (büyük, repoya girmez)
import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import { writeFileSync } from "node:fs";

// Birden çok yakınlaştırma düzeyi birleştirilebilir ("9,10"): her düzeyin sadeleştirmesi farklı kavşakları koparır, birleşim daha sağlam.
const ZLER = String(process.argv[2] ?? "9").split(",").map(Number);
const SINIF = { motorway: 0, trunk: 1, primary: 2, secondary: 3 };
const KULLAN = new Set(process.argv[3] ? process.argv[3].split(",") : ["motorway", "trunk", "primary"]);
const BBOX = { lonMin: 18, lonMax: 52, latMin: 34.3, latMax: 46.5 };
const Q = Number(process.argv[4] ?? 1e4); // düğüm birleştirme hassasiyeti: 1e4 = 0,0001 derece (~10 m)

const tj = await (await fetch("https://tiles.openfreemap.org/planet")).json();
const karolar = [];
for (const Z of ZLER) {
  const lon2x = (lon) => ((lon + 180) / 360) * 2 ** Z;
  const lat2y = (lat) => ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** Z;
  for (let x = Math.floor(lon2x(BBOX.lonMin)); x <= Math.floor(lon2x(BBOX.lonMax)); x++)
    for (let y = Math.floor(lat2y(BBOX.latMax)); y <= Math.floor(lat2y(BBOX.latMin)); y++) karolar.push([Z, x, y]);
}
console.error(`${karolar.length} karo indiriliyor (z${ZLER})`);

const koord = [];
const kenar = new Map(); // "a-b" -> sınıf
// Karo sınırında kesilen yolların uçları birbirine tam oturmaz; uç noktaları yakındaki düğüme yapıştırılır.
const YAPISMA = 0.004; // derece (~400 m)
const izgara = new Map();
// Karo sadeleştirmesi kavşaktaki ortak noktayı silebilir; ara noktalar da yakın düğüme (ARA_YAPISMA) yapıştırılır.
const ARA_YAPISMA = 0.0008; // derece (~80 m)
function yapistir(lon, lat, r) {
  const gx = Math.floor(lon / YAPISMA), gy = Math.floor(lat / YAPISMA);
  let en = -1, ed = r * r;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    for (const i of izgara.get(`${gx + dx},${gy + dy}`) ?? []) {
      const d = (koord[i][0] - lon) ** 2 + (koord[i][1] - lat) ** 2;
      if (d < ed) { ed = d; en = i; }
    }
  }
  if (en >= 0) return en;
  const i = koord.length;
  koord.push([Math.round(lon * Q) / Q, Math.round(lat * Q) / Q]);
  const k = `${gx},${gy}`;
  (izgara.get(k) ?? izgara.set(k, []).get(k)).push(i);
  return i;
}
const ucId = (lon, lat) => yapistir(lon, lat, YAPISMA);
const id = (lon, lat) => yapistir(lon, lat, ARA_YAPISMA);

/** Doğru parçasını [0,E] karesine kırpar (Liang-Barsky). */
function kirp(x0, y0, x1, y1, E) {
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dy = y1 - y0;
  for (const [p, q] of [[-dx, x0], [dx, E - x0], [-dy, y0], [dy, E - y0]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [x0 + t0 * dx, y0 + t0 * dy, x0 + t1 * dx, y0 + t1 * dy];
}

let bitti = 0;
async function isle([Z, x, y]) {
  let r;
  for (let d = 0; d < 4; d++) { try { r = await fetch(tj.tiles[0].replace("{z}", Z).replace("{x}", x).replace("{y}", y)); if (r.ok || r.status === 204) break; } catch {} }
  if (!r?.ok) return;
  const t = new VectorTile(new Pbf(new Uint8Array(await r.arrayBuffer())));
  const l = t.layers.transportation;
  if (!l) return;
  for (let i = 0; i < l.length; i++) {
    const f = l.feature(i);
    if (!KULLAN.has(f.properties.class)) continue;
    // Karonun taşma payını kendimiz kırpıyoruz: böylece komşu karolardaki aynı yol, karo sınırında aynı noktada biter.
    const E = l.extent;
    const toLL = (px, py) => {
      const lon = ((x + px / E) / 2 ** Z) * 360 - 180;
      const n = Math.PI - (2 * Math.PI * (y + py / E)) / 2 ** Z;
      return [lon, (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))];
    };
    const cizgiler = [];
    for (const ring of f.loadGeometry()) {
      let cur = [];
      for (let p = 0; p + 1 < ring.length; p++) {
        const s = kirp(ring[p].x, ring[p].y, ring[p + 1].x, ring[p + 1].y, E);
        if (!s) { if (cur.length > 1) cizgiler.push(cur); cur = []; continue; }
        const a = toLL(s[0], s[1]), b = toLL(s[2], s[3]);
        if (cur.length === 0) cur.push(a);
        else { const son = cur[cur.length - 1]; if (Math.abs(son[0] - a[0]) > 1e-9 || Math.abs(son[1] - a[1]) > 1e-9) { if (cur.length > 1) cizgiler.push(cur); cur = [a]; } }
        cur.push(b);
      }
      if (cur.length > 1) cizgiler.push(cur);
    }
    for (const c of cizgiler) {
      let onceki = -1;
      for (let p = 0; p < c.length; p++) {
        const [lon, lat] = c[p];
        const n = p === 0 || p === c.length - 1 ? ucId(lon, lat) : id(lon, lat);
        if (onceki >= 0 && onceki !== n) {
          const k = onceki < n ? `${onceki}-${n}` : `${n}-${onceki}`;
          const s = SINIF[f.properties.class];
          if (!kenar.has(k) || kenar.get(k) > s) kenar.set(k, s);
        }
        onceki = n;
      }
    }
  }
  if (++bitti % 100 === 0) console.error(`${bitti}/${karolar.length}`);
}
for (let i = 0; i < karolar.length; i += 16) await Promise.all(karolar.slice(i, i + 16).map(isle));

// Derece-2 zincirlerini sadeleştirmeden önce bağlantı listesi
const komsu = koord.map(() => []);
for (const [k, s] of kenar) { const [a, b] = k.split("-").map(Number); komsu[a].push([b, s]); komsu[b].push([a, s]); }

// Ham ağı yaz: sadeleştirmeyi çalışma zamanına değil buraya bırakmak için düğüm/kenar olarak
const kullanilan = koord.map((_, i) => komsu[i].length > 0);
const yeniId = new Int32Array(koord.length).fill(-1);
const d = [];
let px = 0, py = 0, sayac = 0;
for (let i = 0; i < koord.length; i++) if (kullanilan[i]) {
  yeniId[i] = sayac++;
  const X = Math.round(koord[i][0] * Q), Y = Math.round(koord[i][1] * Q);
  d.push(X - px, Y - py); px = X; py = Y;
}
const k = [];
for (const [key, s] of kenar) { const [a, b] = key.split("-").map(Number); k.push(yeniId[a], yeniId[b], s); }
writeFileSync(process.argv[5] ?? "/tmp/yol/ham.json", JSON.stringify({ q: Q, d, k }));
console.error(`düğüm ${sayac}, kenar ${kenar.size}`);
