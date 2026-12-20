// Yeni duraklar (ilçeler, yurt dışı şehirleri) için gerçek konumu ve otogarı OpenStreetMap verisinden (OpenFreeMap karoları) bulur.
// Girdi: ad,lat,lon sütunları olan bir CSV (konum yaklaşık olabilir). Çıktı (stdout): aynı satırlar + merkez ve otogar sütunları.
// Kullanım: npx vite-node tools/durak-bul.mjs aday.csv > bulunan.csv
import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import { readFileSync } from "node:fs";

const tj = await (await fetch("https://tiles.openfreemap.org/planet")).json();
const URL_T = tj.tiles[0];
const lon2x = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const lat2y = (lat, z) => ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;
const km = (a, b) => { const r = Math.PI / 180, d1 = (b.lat - a.lat) * r, d2 = (b.lon - a.lon) * r; const h = Math.sin(d1 / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(d2 / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const sade = (s) => String(s ?? "").toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i").replace(/[^a-z0-9]/g, "");

const onbellek = new Map();
async function karo(z, x, y) {
  const k = `${z}/${x}/${y}`;
  if (onbellek.has(k)) return onbellek.get(k);
  let t = null;
  for (let deneme = 0; deneme < 3; deneme++) {
    const r = await fetch(URL_T.replace("{z}", z).replace("{x}", x).replace("{y}", y));
    if (r.status === 204 || r.status === 404) break;
    if (r.ok) { t = new VectorTile(new Pbf(new Uint8Array(await r.arrayBuffer()))); break; }
  }
  onbellek.set(k, t);
  return t;
}
async function ozellikler(lat, lon, z, R, katman, suz) {
  const cx = Math.floor(lon2x(lon, z)), cy = Math.floor(lat2y(lat, z));
  const out = [];
  const isler = [];
  for (let dx = -R; dx <= R; dx++) for (let dy = -R; dy <= R; dy++) isler.push([cx + dx, cy + dy]);
  await Promise.all(isler.map(async ([x, y]) => {
    const l = (await karo(z, x, y))?.layers[katman];
    if (!l) return;
    for (let i = 0; i < l.length; i++) {
      const f = l.feature(i);
      if (!suz(f.properties)) continue;
      const g = f.toGeoJSON(x, y, z).geometry;
      const [flon, flat] = g.type === "Point" ? g.coordinates : g.coordinates[0][0] ?? g.coordinates[0];
      out.push({ p: f.properties, lat: flat, lon: flon });
    }
  }));
  return out;
}

const OTOGAR_ADI = /otogar|terminal|автогара|ktel|κτελ|avtovağzal|автовокзал|autobuska|автобуска|ავტოსადგური|پایانه|gara|stanica|stacion|garaj/;
async function bul(r) {
  const yaklasik = { lat: Number(r.lat), lon: Number(r.lon) };
  const hedef = sade(r.ara ?? r.ad);
  // 1) Yerleşim noktası (place katmanı): adı tutan, yaklaşık konuma en yakın şehir/kasaba
  const yerler = await ozellikler(yaklasik.lat, yaklasik.lon, 10, 1, "place", (p) => ["city", "town", "village"].includes(p.class));
  const tutan = yerler
    .filter((y) => [y.p.name, y.p["name:tr"], y.p["name:latin"], y.p["name:en"], y.p.name_int].some((n) => n && (sade(n) === hedef || sade(n).startsWith(hedef) || hedef.startsWith(sade(n)) && sade(n).length > 3)))
    .map((y) => ({ ...y, d: km(yaklasik, y) }))
    .filter((y) => y.d < 40)
    .sort((a, b) => a.d - b.d);
  const merkez = tutan[0] ?? null;
  const m = merkez ?? yaklasik;
  // 2) Otogar (poi katmanı, bus_station): merkeze yakın, adında otogar/terminal geçen
  const adaylar = await ozellikler(m.lat, m.lon, 14, 2, "poi", (p) => p.subclass === "bus_station");
  const puan = (a) => {
    const n = String(a.p["name:tr"] ?? a.p.name ?? "").toLocaleLowerCase("tr");
    let s = km(m, a);
    if (OTOGAR_ADI.test(n)) s -= 6;
    if (/şehirlerarası|şehirler ?arası|merkez|central|централна|intercity|υπεραστικών/.test(n)) s -= 4;
    if (n.includes(String(r.ad).toLocaleLowerCase("tr"))) s -= 1;
    if (/şehir ?içi|dolmuş|minibüs|durak|köy|mini|hareket noktası|geçici|cep|duragi|durağı/.test(n)) s += 8;
    return s;
  };
  adaylar.sort((a, b) => puan(a) - puan(b));
  const o = adaylar.find((a) => km(m, a) < 6) ?? null;
  console.error(`${r.ad}: merkez ${merkez ? `${merkez.p.name} ${merkez.d.toFixed(1)} km` : "BULUNAMADI"} | otogar ${o ? `${o.p["name:tr"] ?? o.p.name ?? "?"} ${km(m, o).toFixed(1)} km` : "yok"} (${adaylar.length} aday)`);
  return { merkez: m, merkezBulundu: !!merkez, otogar: o, otogarAdi: o ? String(o.p["name:tr"] ?? o.p.name ?? "").replace(/,/g, " ") : "" };
}

const metin = readFileSync(process.argv[2], "utf8").trim().split("\n");
const bas = metin[0].split(",");
const satirlar = metin.slice(1).map((l) => Object.fromEntries(l.split(",").map((v, i) => [bas[i], v])));
console.log([...bas, "mlat", "mlon", "mbulundu", "olat", "olon", "oad"].join(","));
for (let i = 0; i < satirlar.length; i += 6) {
  const parca = satirlar.slice(i, i + 6);
  const sonuc = await Promise.all(parca.map(bul));
  parca.forEach((r, j) => {
    const s = sonuc[j];
    console.log([...bas.map((b) => r[b]), s.merkez.lat.toFixed(5), s.merkez.lon.toFixed(5), s.merkezBulundu ? 1 : 0,
      s.otogar ? s.otogar.lat.toFixed(5) : "", s.otogar ? s.otogar.lon.toFixed(5) : "", s.otogarAdi].join(","));
  });
}
