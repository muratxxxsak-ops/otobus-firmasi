/** Haritada gece ve gündüz: oyun saatine göre örtü rengi, saydamlığı ve şehir ışıklarının gücü. */

/** Gün ışığı 0 (gece) … 1 (gündüz). Otogar sahnesiyle aynı eğri. */
export function gunIsigi(gunDakika: number): number {
  const saat = (((gunDakika % 1440) + 1440) % 1440) / 60;
  return Math.max(0, Math.min(1, (Math.sin(((saat - 6) / 12) * Math.PI) + 0.25) / 0.6));
}

export type GecePaleti = {
  /** Haritanın üstüne serilen yarı saydam örtünün rengi ve saydamlığı. */
  ortuRenk: string;
  ortuSaydam: number;
  /** Şehir, yol ve far ışıklarının gücü (0 … 1). */
  isik: number;
};

const AKSAM: [number, number, number] = [0xf9, 0x73, 0x16];
const GECE: [number, number, number] = [0x0a, 0x16, 0x3a];

function karistir(a: [number, number, number], b: [number, number, number], t: number): string {
  const c = a.map((x, i) => Math.round(x + (b[i]! - x) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export function gecePaleti(gunDakika: number): GecePaleti {
  const gun = gunIsigi(gunDakika);
  const karanlik = 1 - gun;
  // Gün ışığı yarıya inerken turuncu alacakaranlık, iyice inince koyu lacivert
  const lacivert = Math.max(0, Math.min(1, (karanlik - 0.4) / 0.5));
  return {
    ortuRenk: karistir(AKSAM, GECE, lacivert),
    ortuSaydam: Math.round((karanlik * 0.3 + lacivert * 0.36) * 1000) / 1000,
    isik: Math.round(Math.max(0, Math.min(1, (karanlik - 0.3) / 0.5)) * 1000) / 1000,
  };
}

/** Bütün dünyayı kaplayan dikdörtgen: örtü katmanının şekli. */
export const DUNYA_ORTUSU: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]] } }],
};
