import { balance } from "@otobus/data";
import type { City } from "@otobus/data";
import { bayram, haftaSonuMu, SAHIL_ILLERI, yazTatiliMi } from "./calendar.js";

/** Çekim modeli: iki şehir arası günlük yolcu havuzu (tüm firmalar için toplam). */
export function gunlukHavuz(a: City, b: City, km: number): number {
  const { k, a: us, b: mesafeUs } = balance.talep;
  if (km <= 0) return 0;
  return (k * Math.pow(a.nufusBin, us) * Math.pow(b.nufusBin, us)) / Math.pow(Math.max(km, 30), mesafeUs);
}

/**
 * Kalkış saatine göre talep. Kısa yolda gece yarısından sonra az yolcu olur; uzun yolda gece otobüsü sevilir.
 * Profilin günlük ortalaması 1'dir: toplam talep değişmez, saatlere dağılır.
 */
const KISA = [0.35, 0.25, 0.2, 0.2, 0.3, 0.6, 1.0, 1.3, 1.35, 1.25, 1.15, 1.1, 1.1, 1.1, 1.15, 1.2, 1.3, 1.4, 1.35, 1.25, 1.1, 0.9, 0.7, 0.5];
const UZUN = [1.0, 0.7, 0.5, 0.4, 0.4, 0.5, 0.7, 0.9, 1.0, 1.0, 1.0, 0.95, 0.9, 0.9, 0.95, 1.0, 1.05, 1.1, 1.15, 1.25, 1.35, 1.4, 1.35, 1.2];
const ortala = (d: number[]) => { const o = d.reduce((s, x) => s + x, 0) / d.length; return d.map((x) => x / o); };
const KISA_N = ortala(KISA), UZUN_N = ortala(UZUN);
export function saatCarpani(kalkisDk: number, km: number): number {
  const s = Math.floor((((kalkisDk % 1440) + 1440) % 1440) / 60);
  const u = Math.max(0, Math.min(1, (km - 250) / 350)); // 250 km altı kısa, 600 km üstü uzun yol
  return KISA_N[s]! * (1 - u) + UZUN_N[s]! * u;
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
