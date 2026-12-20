import { balance } from "@otobus/data";
import type { City } from "@otobus/data";
import { bayram, haftaSonuMu, SAHIL_ILLERI, yazTatiliMi } from "./calendar.js";

/** Çekim modeli: iki şehir arası günlük yolcu havuzu (tüm firmalar için toplam). */
export function gunlukHavuz(a: City, b: City, km: number): number {
  const { k, a: us, b: mesafeUs } = balance.talep;
  if (km <= 0) return 0;
  return (k * Math.pow(a.nufusBin, us) * Math.pow(b.nufusBin, us)) / Math.pow(Math.max(km, 30), mesafeUs);
}

/** Takvim çarpanı (hafta sonu, bayram, yaz tatili, etkinlik). Çarpanlar birbiriyle çarpılır. */
export function takvimCarpani(g: number, varis: City, etkinlikVar: boolean): number {
  const t = balance.talep.takvim;
  let c = 1;
  if (haftaSonuMu(g)) c *= t.haftaSonu;
  if (bayram(g)) c *= t.bayram;
  if (yazTatiliMi(g) && SAHIL_ILLERI.has(varis.il ?? varis.id)) c *= t.yazTatiliSahil;
  if (etkinlikVar) c *= t.etkinlik;
  return c;
}

export interface Offer {
  fiyat: number;
  referansFiyat: number;
  puan: number;
  koltukCarpani: number;
  /** Bu seferin süresi / direkt sürenin oranı (1 = direkt). */
  sureOrani: number;
  /** Reklam bilinirliği ve sadakat kartından gelen ek fayda. */
  pazarlama?: number;
}

/** Bir teklifin faydası (logit). */
export function fayda(o: Offer): number {
  const s = balance.talep.secim;
  return (
    -s.fiyat * (o.fiyat / o.referansFiyat - 1) +
    s.puan * (o.puan - 3) +
    s.konfor * (o.koltukCarpani - 1) -
    s.sure * (o.sureOrani - 1) +
    (o.pazarlama ?? 0)
  );
}

/**
 * Teklifler arasında pay dağılımı. "Dışarıdaki seçenek" (fayda 0: başka ulaşım, yolculuktan vazgeçme)
 * da paya katılır; böylece tek firma bile havuzun tamamını alamaz ve pahalı bilet yolcu kaçırır.
 */
export function paylar(teklifler: Offer[]): number[] {
  const e = teklifler.map((o) => Math.exp(fayda(o)));
  const toplam = e.reduce((s, x) => s + x, 1);
  return e.map((x) => x / toplam);
}

/** Satış penceresinde [t0, t1] dakikaları arasına düşen satış oranı; yoğunluk kalkışa yaklaştıkça artar. */
export function satisOrani(pencereDk: number, t0: number, t1: number): number {
  const p = balance.talep.satisEgrisiUs + 1;
  const F = (t: number) => Math.pow(Math.min(1, Math.max(0, t / pencereDk)), p);
  return F(t1) - F(t0);
}
