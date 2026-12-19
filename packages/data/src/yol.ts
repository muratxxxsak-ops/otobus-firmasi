import YOL from "./yol-agi.json";

/**
 * Otogarlar arası gerçek karayolu ağı (OpenStreetMap, bkz. tools/yol-agi.mjs ve tools/yol-sadele.mjs).
 * q: koordinat ölçeği; n: düğümler (lon,lat delta); e: [a, b, km*10, sınıf, araNoktaSayısı, (dlon,dlat)...]
 * Sınıf: 0 otoyol, 1 devlet yolu (trunk), 2 ana yol, 3 il yolu.
 */
export const YOL_AGI: { q: number; n: number[]; e: number[] } = YOL;
