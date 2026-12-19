import { balance, type TripKind } from "@otobus/data";
import type { PriceRule } from "./types.js";

export interface PriceContext {
  nereden: string;
  nereye: string;
  km: number;
  tur: TripKind;
  koltukCarpani: number;
  yurtDisi: boolean;
  bayram: boolean;
  haftaSonu: boolean;
  etkinlikVarista: boolean;
  /** Gişe memurunun otomatik ayarı, -1..1 (bandın oranı). */
  memurAyari?: number;
}

export function tabanFiyat(ctx: Pick<PriceContext, "km" | "tur" | "koltukCarpani">): number {
  return ctx.km * balance.bilet.tabanTlPerKm * balance.bilet.turCarpani[ctx.tur] * ctx.koltukCarpani;
}

function uyar(rule: PriceRule, ctx: PriceContext): boolean {
  const k = rule.kapsam;
  if (k.nereden !== undefined && k.nereden !== ctx.nereden) return false;
  if (k.nereye !== undefined && k.nereye !== ctx.nereye) return false;
  if (k.yurtDisi !== undefined && k.yurtDisi !== ctx.yurtDisi) return false;
  if (k.bayram && !ctx.bayram) return false;
  if (k.haftaSonu && !ctx.haftaSonu) return false;
  if (rule.kademe === "etkinlik" && !ctx.etkinlikVarista) return false;
  return true;
}

function ozgulluk(rule: PriceRule): number {
  return Object.values(rule.kapsam).filter((v) => v !== undefined && v !== false).length;
}

/**
 * Fiyat kuralları (tasarım belgesi, "Bilet fiyatı"):
 * - "hat" kademesi (elle verilen fiyat) uyuyorsa her şeyin önüne geçer.
 * - Diğer kademelerden (etkinlik, takvim, genel) her birinde EN FAZLA BİR kural uygulanır: en özgül olan,
 *   eşitlikte en son eklenen. Kademeler birbiriyle çarpılır.
 * - Ardından gişe memurunun ±%10 ayarı.
 * - Sonuç taban fiyatın [1 - maxIndirim, maxArtisKat] aralığına sıkıştırılır.
 */
export function biletFiyati(ctx: PriceContext, kurallar: readonly PriceRule[]): number {
  const taban = tabanFiyat(ctx);
  const uyanlar = kurallar.filter((r) => uyar(r, ctx));
  const sec = (kademe: PriceRule["kademe"]) =>
    uyanlar
      .filter((r) => r.kademe === kademe)
      .sort((a, b) => ozgulluk(b) - ozgulluk(a) || b.eklenmeSirasi - a.eklenmeSirasi)[0];

  let fiyat: number;
  const hat = sec("hat");
  if (hat) {
    fiyat = hat.deger;
  } else {
    fiyat = taban;
    for (const kademe of ["etkinlik", "takvim", "genel"] as const) {
      const r = sec(kademe);
      if (r) fiyat *= r.deger;
    }
    const m = Math.max(-1, Math.min(1, ctx.memurAyari ?? 0));
    fiyat *= 1 + m * balance.bilet.gisememuruBant;
  }
  const alt = taban * (1 - balance.bilet.maxIndirim);
  const ust = taban * balance.bilet.maxArtisKat;
  return Math.round(Math.min(ust, Math.max(alt, fiyat)));
}
