import { parseCsv } from "./csv.js";
import { ILLER_CSV } from "./iller.csv.js";
import { YURTDISI_CSV } from "./yurtdisi.csv.js";

export type Bolge =
  | "Marmara" | "Ege" | "Akdeniz" | "İç Anadolu" | "Karadeniz" | "Doğu Anadolu" | "Güneydoğu Anadolu";

export interface City {
  /** Türkiye için plaka ("34"), yurt dışı için 3 harf ("SOF"). */
  id: string;
  ad: string;
  ulke: string;
  bolge: Bolge | "Yurt dışı";
  lat: number;
  lon: number;
  /** Bin kişi cinsinden yaklaşık nüfus. */
  nufusBin: number;
  yurtDisi: boolean;
  sinirKapisi?: string;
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

export function loadIller(): City[] {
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

const FERIBOT = new Set(["AKT", "ALM"]);

export function loadYurtDisi(): City[] {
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

export function loadAllCities(): City[] {
  return [...loadIller(), ...loadYurtDisi()];
}
