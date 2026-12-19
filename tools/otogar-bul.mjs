// Her şehrin otogarını OpenStreetMap verisinden (OpenFreeMap vektör karoları) bulur.
// Kullanım: node tools/otogar-bul.mjs > packages/data/src/otogarlar.csv.ts
import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import { loadAllCities } from "../packages/data/src/cities.ts";

const Z = 14; // çoğu il için 7x7 karo (~15 km), GENIS illerde 13x13
const tj = await (await fetch("https://tiles.openfreemap.org/planet")).json();
const URL_T = tj.tiles[0];

const lon2x = (lon) => ((lon + 180) / 360) * 2 ** Z;
const lat2y = (lat) => ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** Z;
const km = (a, b) => { const r = Math.PI / 180, d1 = (b.lat - a.lat) * r, d2 = (b.lon - a.lon) * r; const h = Math.sin(d1 / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(d2 / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };

async function karo(x, y) {
  for (let deneme = 0; deneme < 3; deneme++) {
    const r = await fetch(URL_T.replace("{z}", Z).replace("{x}", x).replace("{y}", y));
    if (r.status === 204 || r.status === 404) return null;
    if (r.ok) return new VectorTile(new Pbf(new Uint8Array(await r.arrayBuffer())));
  }
  return null;
}

// Otogarı şehir merkezinden uzak olan iller ve adıyla tercih edilen otogarlar (elle doğrulandı)
const GENIS = new Set(["16", "21", "38", "57"]);
const TERCIH = { "34": /esenler/, "57": /otogar/ };

async function otogar(c) {
  const R = GENIS.has(c.id) ? 6 : 3;
  const cx = Math.floor(lon2x(c.lon)), cy = Math.floor(lat2y(c.lat));
  const adaylar = [];
  const isler = [];
  for (let dx = -R; dx <= R; dx++) for (let dy = -R; dy <= R; dy++) isler.push([cx + dx, cy + dy]);
  await Promise.all(isler.map(async ([x, y]) => {
    const t = await karo(x, y);
    const l = t?.layers.poi;
    if (!l) return;
    for (let i = 0; i < l.length; i++) {
      const f = l.feature(i);
      const p = f.properties;
      if (p.subclass !== "bus_station") continue;
      const g = f.toGeoJSON(x, y, Z).geometry;
      const [lon, lat] = g.type === "Point" ? g.coordinates : g.coordinates[0][0] ?? g.coordinates[0];
      const ad = String(p["name:tr"] ?? p.name ?? "");
      adaylar.push({ ad, lat, lon });
    }
  }));
  const puan = (a) => {
    const n = a.ad.toLocaleLowerCase("tr");
    let s = km(c, a); // merkeze yakın olan iyi
    if (/otogar|terminal|автогара|ktel|κτελ|avtovağzal|автовокзал|autobuska|автобуска|автобекеті|ავტოსადგური|پایانه/.test(n)) s -= 30;
    if (/şehirlerarası|şehirler ?arası|sehirlerarasi|merkez|central|централна|mərkəzi|στ\. υπεραστικών|υπεραστικών/.test(n)) s -= 25;
    if (n.includes(c.ad.toLocaleLowerCase("tr"))) s -= 5;
    if (TERCIH[c.id]?.test(n)) s -= 100;
    if (/şehir ?içi|dolmuş|minibüs|durak|köy|mini|depolama|hareket noktası|geçici|σιδηροδρομικ|to mestia|batı|kuzey|güney|doğu|yüreğir|cezaevi/.test(n)) s += 40;
    return s;
  };
  adaylar.sort((a, b) => puan(a) - puan(b));
  console.error(`${c.id} ${c.ad}: ` + adaylar.slice(0, 4).map((a) => `${a.ad || "?"} (${km(c, a).toFixed(1)} km, ${puan(a).toFixed(0)})`).join(" | "));
  return adaylar[0] ?? null;
}

const sehirler = loadAllCities();
const sonuc = [];
for (let i = 0; i < sehirler.length; i += 6) {
  const parca = sehirler.slice(i, i + 6);
  const bulunan = await Promise.all(parca.map(otogar));
  parca.forEach((c, j) => sonuc.push({ c, o: bulunan[j] }));
}
const satirlar = sonuc.map(({ c, o }) => {
  if (!o) { console.error(`BULUNAMADI ${c.id} ${c.ad}`); return `${c.id},${c.lat},${c.lon},${c.ad} Otogarı (yaklaşık),0`; }
  const d = km(c, o);
  if (d > 12) console.error(`UZAK ${c.ad}: ${o.ad} ${d.toFixed(1)} km`);
  return `${c.id},${o.lat.toFixed(5)},${o.lon.toFixed(5)},${(o.ad || `${c.ad} Otogarı`).replace(/,/g, " ")},1`;
});
console.log("// OpenStreetMap verisinden (OpenFreeMap karoları) tools/otogar-bul.mjs ile üretildi. kaynak=1: haritadan bulundu, 0: il merkezi kullanıldı.");
console.log("export const OTOGARLAR_CSV = `id,lat,lon,ad,kaynak");
console.log(satirlar.join("\n"));
console.log("`;");
