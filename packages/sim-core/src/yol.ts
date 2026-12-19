import { balance, YOL_AGI } from "@otobus/data";
import { haversineKm, type LatLon } from "./geo.js";

/** [boylam, enlem] */
export type Nokta = [number, number];

interface Kenar { a: number; b: number; km: number; sinif: number; ara: Nokta[] }
interface Graf { lon: Float64Array; lat: Float64Array; kenar: Kenar[]; komsu: number[][] }

/** Rota seçiminde yol sınıfına göre ortalama hız (km/sa): otobüs otoyolu tercih eder. */
const SINIF_HIZ = [100, 90, 80, 70];
/** Otogarı en yakın ana yol düğümüne bağlayan şehir içi yolun kıvrım payı. */
const BAGLANTI_KATSAYI = 1.3;

let graf: Graf | null = null;
function yukle(): Graf {
  if (graf) return graf;
  const { q, n, e } = YOL_AGI;
  const N = n.length / 2;
  const lon = new Float64Array(N), lat = new Float64Array(N);
  let x = 0, y = 0;
  for (let i = 0; i < N; i++) { x += n[2 * i]!; y += n[2 * i + 1]!; lon[i] = x / q; lat[i] = y / q; }
  const kenar: Kenar[] = [];
  const komsu: number[][] = Array.from({ length: N }, () => []);
  for (let i = 0; i < e.length; ) {
    const a = e[i++]!, b = e[i++]!, km = e[i++]! / 10, sinif = e[i++]!, m = e[i++]!;
    let px = Math.round(lon[a]! * q), py = Math.round(lat[a]! * q);
    const ara: Nokta[] = [];
    for (let j = 0; j < m; j++) { px += e[i++]!; py += e[i++]!; ara.push([px / q, py / q]); }
    komsu[a]!.push(kenar.length); komsu[b]!.push(kenar.length);
    kenar.push({ a, b, km, sinif, ara });
  }
  return (graf = { lon, lat, kenar, komsu });
}

function enYakinDugum(g: Graf, p: LatLon): { i: number; km: number } {
  let en = 0, ed = Infinity;
  const cs = Math.cos((p.lat * Math.PI) / 180);
  for (let i = 0; i < g.lon.length; i++) {
    const d = (g.lat[i]! - p.lat) ** 2 + ((g.lon[i]! - p.lon) * cs) ** 2;
    if (d < ed) { ed = d; en = i; }
  }
  return { i: en, km: haversineKm(p, { lat: g.lat[en]!, lon: g.lon[en]! }) };
}

export interface Rota {
  km: number;
  /** Otogardan otogara yol çizgisi. */
  cizgi: Nokta[];
  /** false: yol ağına bağlı değil (feribot vb.), kuş uçuşu tahmini. */
  karayolu: boolean;
}

export interface Durak extends LatLon { id: string; feribot?: boolean }

/** Ağa bağlanmak için otogarın en fazla bu kadar uzakta olması gerekir. */
const AZAMI_BAGLANTI_KM = 15;

function dijkstra(g: Graf, s: number, t: number): number[] | null {
  const N = g.lon.length;
  const dist = new Float64Array(N).fill(Infinity), par = new Int32Array(N).fill(-1);
  dist[s] = 0;
  const h: [number, number][] = [[0, s]];
  const yukari = (i: number) => { while (i > 0) { const p = (i - 1) >> 1; if (h[p]![0] <= h[i]![0]) break; [h[p], h[i]] = [h[i]!, h[p]!]; i = p; } };
  const asagi = () => { let i = 0; for (;;) { const a = 2 * i + 1, b = a + 1; let m = i; if (a < h.length && h[a]![0] < h[m]![0]) m = a; if (b < h.length && h[b]![0] < h[m]![0]) m = b; if (m === i) return; [h[m], h[i]] = [h[i]!, h[m]!]; i = m; } };
  while (h.length) {
    const [d, u] = h[0]!; const son = h.pop()!; if (h.length) { h[0] = son; asagi(); }
    if (u === t) break;
    if (d > dist[u]!) continue;
    for (const ei of g.komsu[u]!) {
      const k = g.kenar[ei]!; const v = k.a === u ? k.b : k.a;
      const nd = d + k.km / SINIF_HIZ[k.sinif]!;
      if (nd < dist[v]!) { dist[v] = nd; par[v] = ei; h.push([nd, v]); yukari(h.length - 1); }
    }
  }
  if (s !== t && par[t]! < 0) return null;
  const yol: number[] = [];
  for (let u = t; u !== s; ) { const ei = par[u]!; yol.push(ei); const k = g.kenar[ei]!; u = k.a === u ? k.b : k.a; }
  return yol.reverse();
}

const onbellek = new Map<string, Rota>();

/** İki otogar arası gerçek karayolu rotası. Aynı çift için her zaman aynı sonucu verir. */
export function rota(a: Durak, b: Durak): Rota {
  const anahtar = `${a.id}>${b.id}`;
  const var_ = onbellek.get(anahtar);
  if (var_) return var_;
  const r = hesapla(a, b);
  onbellek.set(anahtar, r);
  return r;
}

function kusUcusu(a: LatLon, b: LatLon): Rota {
  return { km: haversineKm(a, b) * balance.karayoluKatsayisi, cizgi: [[a.lon, a.lat], [b.lon, b.lat]], karayolu: false };
}

function hesapla(a: Durak, b: Durak): Rota {
  if (a.id === b.id) return { km: 0, cizgi: [[a.lon, a.lat]], karayolu: true };
  if (a.feribot || b.feribot) return kusUcusu(a, b);
  const g = yukle();
  const sa = enYakinDugum(g, a), sb = enYakinDugum(g, b);
  if (sa.km > AZAMI_BAGLANTI_KM || sb.km > AZAMI_BAGLANTI_KM) return kusUcusu(a, b);
  const yol = dijkstra(g, sa.i, sb.i);
  if (!yol) return kusUcusu(a, b);
  const cizgi: Nokta[] = [[a.lon, a.lat], [g.lon[sa.i]!, g.lat[sa.i]!]];
  let km = (sa.km + sb.km) * BAGLANTI_KATSAYI;
  let u = sa.i;
  for (const ei of yol) {
    const k = g.kenar[ei]!;
    km += k.km;
    const ara = k.a === u ? k.ara : [...k.ara].reverse();
    u = k.a === u ? k.b : k.a;
    cizgi.push(...ara, [g.lon[u]!, g.lat[u]!]);
  }
  cizgi.push([b.lon, b.lat]);
  return { km, cizgi, karayolu: true };
}

/** Çizgi boyunca 0..1 oranındaki nokta (otobüsün haritadaki yeri). */
const uzunluklar = new WeakMap<Nokta[], number[]>();
function birikimli(cizgi: Nokta[]): number[] {
  let uz = uzunluklar.get(cizgi);
  if (uz) return uz;
  uz = [0];
  for (let i = 1; i < cizgi.length; i++) {
    const p = cizgi[i - 1]!, q = cizgi[i]!;
    uz.push(uz[i - 1]! + haversineKm({ lon: p[0], lat: p[1] }, { lon: q[0], lat: q[1] }));
  }
  uzunluklar.set(cizgi, uz);
  return uz;
}

export function cizgiNoktasi(cizgi: Nokta[], oran: number): Nokta {
  if (cizgi.length === 1 || oran <= 0) return cizgi[0]!;
  const uz = birikimli(cizgi);
  const hedef = Math.min(1, oran) * uz[uz.length - 1]!;
  // ikili arama
  let lo = 1, hi = cizgi.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (uz[m]! >= hedef) hi = m; else lo = m + 1; }
  for (let i = lo; i < cizgi.length; i++) {
    if (uz[i]! >= hedef) {
      const p = cizgi[i - 1]!, q = cizgi[i]!; const L = uz[i]! - uz[i - 1]!;
      const t = L > 0 ? (hedef - uz[i - 1]!) / L : 0;
      return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    }
  }
  return cizgi[cizgi.length - 1]!;
}

/** Ağdaki bütün yolların çizgileri ve sınıfları (haritada otobüslerin kullandığı ana yolları göstermek için). */
export function yolCizgileri(): { sinif: number; cizgi: Nokta[] }[] {
  const g = yukle();
  return g.kenar.map((k) => ({
    sinif: k.sinif,
    cizgi: [[g.lon[k.a]!, g.lat[k.a]!] as Nokta, ...k.ara, [g.lon[k.b]!, g.lat[k.b]!] as Nokta],
  }));
}
