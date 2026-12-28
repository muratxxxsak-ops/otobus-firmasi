import type { Company, LedgerCategory } from "./types.js";

/** Bütün para hareketleri buradan geçer; kasa ile defter her zaman eşit kalır. Tutarlar tam ₺'ye yuvarlanır. */
export function post(c: Company, dakika: number, kategori: LedgerCategory, tutar: number, aciklama: string): number {
  const t = Math.round(tutar);
  if (t === 0) return 0;
  c.kasa += t;
  if (c.gunluk) {
    if (kategori === "bilet") c.gunluk.bilet += t;
    if (kategori === "ceza") c.gunluk.ceza++;
    if (kategori === "odul") c.gunluk.odul += t;
    if (kategori !== "otobus-alim" && kategori !== "sube-acilis" && kategori !== "eklenti" && kategori !== "kar-payi") c.gunluk.net += t;
  }
  c.ledger.toplam[kategori] = (c.ledger.toplam[kategori] ?? 0) + t;
  c.ledger.son.unshift({ dakika, kategori, tutar: t, aciklama });
  if (c.ledger.son.length > 50) c.ledger.son.length = 50;
  return t;
}

export function ledgerBalance(c: Company): number {
  return Object.values(c.ledger.toplam).reduce((s, v) => s + (v ?? 0), c.ledger.acilis);
}
