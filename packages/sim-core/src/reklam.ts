/** Reklam (bilinirlik), sadakat kartı ve sponsor giydirmesi. */
import { balance } from "@otobus/data";
import { bayram, gun } from "./calendar.js";
import { post } from "./ledger.js";
import type { Company, Trip, World } from "./types.js";

const R = () => balance.reklam;
export type ReklamTuru = "billboard" | "sosyal" | "bayram";

export type ReklamKomutu =
  | { tip: "reklamVer"; firmaId: string; tur: ReklamTuru; sehirId?: string }
  | { tip: "sadakatKur"; firmaId: string }
  | { tip: "sponsorAyarla"; firmaId: string; otobusId: string; acik: boolean };
export const REKLAM_KOMUTLARI = new Set(["reklamVer", "sadakatKur", "sponsorAyarla"]);

type Sonuc = { ok: true; id?: string } | { ok: false; hata: string };
const hata = (h: string): Sonuc => ({ ok: false, hata: h });

/** Bir firmanın bir şehirdeki bilinirliği (0-enFazla). Kampanya etkisi bitişe doğru azalır. */
export function bilinirlik(w: World, f: Company, sehirId: string): number {
  let top = 0;
  for (const r of f.reklamlar) {
    if (w.dakika >= r.bitisDk || w.dakika < r.basDk) continue;
    if (r.tur === "billboard" && r.sehirId !== sehirId) continue;
    if (r.tur === "bayram" && !bayram(gun(w.dakika))) continue;
    const kalan = (r.bitisDk - w.dakika) / (r.bitisDk - r.basDk);
    top += r.etki * (0.4 + 0.6 * kalan);
  }
  return Math.min(R().enFazla, top);
}

/** Yolcu seçimine eklenecek fayda: bilinirlik + sadakat kartı. */
export function pazarlamaFaydasi(w: World, f: Company, sehirId: string, b?: { sponsor?: boolean }): number {
  const sadakat = f.sadakat && f.puan >= R().sadakatEnAzPuan ? R().sadakatFayda : 0;
  // Sponsor giydirmeli otobüs firma bilinirliği getirmez
  return (b?.sponsor ? 0 : R().faydaKatsayi * bilinirlik(w, f, sehirId)) + sadakat;
}

export function reklamKomutu(w: World, cmd: ReklamKomutu): Sonuc {
  const f = w.firmalar.find((x) => x.id === cmd.firmaId);
  if (!f) return hata("Firma bulunamadı");
  switch (cmd.tip) {
    case "reklamVer": {
      const a = R()[cmd.tur];
      if (!a) return hata("Bilinmeyen reklam");
      if (cmd.tur === "billboard" && (!cmd.sehirId || !w.sehirler[cmd.sehirId])) return hata("Billboard için şehir seç");
      if (f.kasa < a.ucret) return hata("Kasada yeterli para yok");
      // Süren aynı kampanya varken yenisinin getirisi azalır
      const suren = f.reklamlar.filter((r) => r.tur === cmd.tur && r.bitisDk > w.dakika && (cmd.tur !== "billboard" || r.sehirId === cmd.sehirId)).length;
      const etki = a.etki * Math.pow(R().azalan, suren);
      post(f, w.dakika, "reklam", -a.ucret, cmd.tur === "billboard" ? `${w.sehirler[cmd.sehirId!]!.ad} billboardı` : cmd.tur === "sosyal" ? "Sosyal medya kampanyası" : "Bayram kampanyası");
      const r = { tur: cmd.tur, etki, basDk: w.dakika, bitisDk: w.dakika + a.sureDk, ...(cmd.tur === "billboard" ? { sehirId: cmd.sehirId } : {}) };
      f.reklamlar.push(r);
      return { ok: true };
    }
    case "sadakatKur": {
      if (f.sadakat) return hata("Sadakat kartı zaten var");
      if (f.kasa < R().sadakatKurulus) return hata("Kasada yeterli para yok");
      post(f, w.dakika, "sadakat", -R().sadakatKurulus, "Sadakat kartı kurulumu");
      f.sadakat = true;
      return { ok: true };
    }
    case "sponsorAyarla": {
      const b = w.otobusler.find((x) => x.id === cmd.otobusId);
      if (!b || b.firmaId !== f.id) return hata("Otobüs bulunamadı");
      if (cmd.acik) b.sponsor = true; else delete b.sponsor;
      return { ok: true };
    }
  }
}

/** Gün başı: sponsor geliri, biten kampanyaların silinmesi. */
export function reklamGunBasi(w: World): void {
  for (const f of w.firmalar) {
    f.reklamlar = f.reklamlar.filter((r) => r.bitisDk > w.dakika);
    const n = w.otobusler.filter((b) => b.firmaId === f.id && b.sponsor).length;
    if (n > 0) post(f, w.dakika, "sponsor", n * R().sponsorGunluk, `${n} otobüs sponsor giydirmesi`);
  }
}

/** Sefer bitince sadakat kartının bedava bilet maliyeti. */
export function sadakatMaliyeti(w: World, f: Company, t: Trip): void {
  if (!f.sadakat || t.gelir <= 0) return;
  const m = Math.round(t.gelir * R().sadakatMaliyet);
  if (m > 0) { post(f, w.dakika, "sadakat", -m, `Sadakat kartı bedava biletleri (${t.id})`); t.gider += m; }
}
