import { parseCsv } from "./csv.js";
import { ILLER_CSV } from "./iller.csv.js";
import { YURTDISI_CSV } from "./yurtdisi.csv.js";
import { OTOGARLAR_CSV } from "./otogarlar.csv.js";
import { ILCELER_CSV } from "./ilceler.csv.js";

export type Bolge =
  | "Marmara" | "Ege" | "Akdeniz" | "İç Anadolu" | "Karadeniz" | "Doğu Anadolu" | "Güneydoğu Anadolu";

export interface City {
  /** Türkiye için plaka ("34"), ilçe için "<plaka>-<ad>" ("7-alanya"), yurt dışı için 3 harf ("SOF"). */
  id: string;
  ad: string;
  ulke: string;
  bolge: Bolge | "Yurt dışı";
  /** Otogarın konumu: otobüsler buraya gelir, harita bunu gösterir. */
  lat: number;
  lon: number;
  /** İl/şehir merkezinin konumu. */
  merkez: { lat: number; lon: number };
  otogarAdi: string;
  /** Bin kişi cinsinden yaklaşık nüfus. */
  nufusBin: number;
  yurtDisi: boolean;
  sinirKapisi?: string;
  /** İlçe durağıysa bağlı olduğu ilin plakası. */
  il?: string;
  /** İlçe durağıysa bağlı olduğu ilin adı. */
  ilAdi?: string;
  /** Karayoluyla ulaşılamaz, Hazar feribotu gerekir. */
  feribot?: boolean;
}

const BOLGELER: readonly string[] = [
  "Marmara", "Ege", "Akdeniz", "İç Anadolu", "Karadeniz", "Doğu Anadolu", "Güneydoğu Anadolu",
];

function num(v: string | undefined, field: string, row: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`${field} sayı değil (satır ${row}): ${v}`);
  return n;
}

export function loadIller(): Omit<City, "merkez" | "otogarAdi">[] {
  return parseCsv(ILLER_CSV).map((r, i) => {
    if (!BOLGELER.includes(r.bolge ?? "")) throw new Error(`Bilinmeyen bölge: ${r.bolge}`);
    return {
      id: String(num(r.plaka, "plaka", i + 2)),
      ad: r.ad ?? "",
      ulke: "Türkiye",
      bolge: r.bolge as Bolge,
      lat: num(r.lat, "lat", i + 2),
      lon: num(r.lon, "lon", i + 2),
      nufusBin: num(r.nufus_bin, "nufus_bin", i + 2),
      yurtDisi: false,
    };
  });
}

/** İl merkezi dışındaki ilçe durakları; bölgesi bağlı olduğu ilden gelir. */
export function loadIlceler(): Omit<City, "merkez" | "otogarAdi">[] {
  const iller = new Map(loadIller().map((c) => [c.id, c]));
  return parseCsv(ILCELER_CSV).map((r, i) => {
    const il = iller.get(String(num(r.il, "il", i + 2)));
    if (!il) throw new Error(`Bilinmeyen il (satır ${i + 2}): ${r.il}`);
    const ad = r.ad ?? "";
    return {
      id: `${il.id}-${ilceKodu(ad)}`,
      ad,
      ulke: "Türkiye",
      bolge: il.bolge,
      lat: num(r.lat, "lat", i + 2),
      lon: num(r.lon, "lon", i + 2),
      nufusBin: num(r.nufus_bin, "nufus_bin", i + 2),
      yurtDisi: false,
      il: il.id,
      ilAdi: il.ad,
    };
  });
}

/** "Karadeniz Ereğli" -> "karadenizeregli" */
export function ilceKodu(ad: string): string {
  return ad.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
}

const FERIBOT = new Set(["AKT", "ALM"]);

export function loadYurtDisi(): Omit<City, "merkez" | "otogarAdi">[] {
  return parseCsv(YURTDISI_CSV).map((r, i) => ({
    id: r.kod ?? "",
    ad: r.ad ?? "",
    ulke: r.ulke ?? "",
    bolge: "Yurt dışı" as const,
    lat: num(r.lat, "lat", i + 2),
    lon: num(r.lon, "lon", i + 2),
    nufusBin: num(r.nufus_bin, "nufus_bin", i + 2),
    yurtDisi: true,
    sinirKapisi: r.sinir_kapisi,
    feribot: FERIBOT.has(r.kod ?? "") || undefined,
  }));
}

const OTOGAR = new Map(parseCsv(OTOGARLAR_CSV).map((r) => [r.id ?? "", r]));

/** Şehrin konumunu OpenStreetMap'ten bulunan otogarına taşır (bkz. tools/otogar-bul.mjs). */
function otogaraTasi(c: Omit<City, "merkez" | "otogarAdi">): City {
  const o = OTOGAR.get(c.id);
  const merkez = { lat: c.lat, lon: c.lon };
  if (!o) return { ...c, merkez, otogarAdi: `${c.ad} Otogarı` };
  return { ...c, lat: Number(o.lat), lon: Number(o.lon), merkez, otogarAdi: o.ad || `${c.ad} Otogarı` };
}

export function loadAllCities(): City[] {
  return [...loadIller(), ...loadIlceler(), ...loadYurtDisi()].map(otogaraTasi);
}
