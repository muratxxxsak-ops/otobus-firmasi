/** Sıkıştırılmış 15 günlük sezon takvimi (tasarım belgesi: "Çelişkiler ve verilen kararlar"). */
export const DAKIKA_GUN = 24 * 60;

/** Kıyı tatil illeri (plaka): yaz tatilinde talep artar. */
export const SAHIL_ILLERI = new Set(["7", "9", "10", "17", "33", "35", "48"]);

export function gun(dakika: number): number {
  return Math.floor(dakika / DAKIKA_GUN) + 1;
}

export function saat(dakika: number): number {
  return Math.floor((dakika % DAKIKA_GUN) / 60);
}

export function haftaSonuMu(g: number): boolean {
  const m = g % 7;
  return m === 6 || m === 0;
}

export type Bayram = "Ramazan Bayramı" | "Kurban Bayramı";

export function bayram(g: number): Bayram | null {
  const s = ((g - 1) % 15) + 1;
  if (s === 4 || s === 5) return "Ramazan Bayramı";
  if (s === 11 || s === 12) return "Kurban Bayramı";
  return null;
}

export function yazTatiliMi(g: number): boolean {
  const s = ((g - 1) % 15) + 1;
  return s >= 7 && s <= 10;
}

/** "Gün 3, 14:05" biçiminde saat. */
export function formatZaman(dakika: number): string {
  const dk = dakika % 60;
  return `Gün ${gun(dakika)}, ${String(saat(dakika)).padStart(2, "0")}:${String(dk).padStart(2, "0")}`;
}
