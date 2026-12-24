/**
 * Firma kimliği (renk, şerit, logo, slogan) ve otogar peronları.
 * Kimlik sadece görünüştür, oyunda avantaj vermez.
 */
import type { City } from "@otobus/data";
import type { Bus, Company, Trip, World } from "./types.js";

export const FIRMA_RENKLERI = [
  "#0284c7", "#dc2626", "#16a34a", "#9333ea", "#ea580c", "#0d9488", "#db2777", "#ca8a04",
  "#4f46e5", "#65a30d", "#be123c", "#0891b2", "#7c3aed", "#b45309", "#15803d", "#1d4ed8",
  "#c026d3", "#475569", "#e11d48", "#059669",
] as const;
export const SERIT_RENKLERI = ["#ffffff", "#facc15", "#111827", "#f97316", "#22d3ee", "#a3e635"] as const;
export const LOGO_SEKILLERI = ["daire", "kalkan", "yildiz", "kare", "elmas", "ucgen"] as const;
export const DESENLER = ["duz", "serit", "cift", "dalga"] as const;
export type LogoSekli = (typeof LOGO_SEKILLERI)[number];
export type Desen = (typeof DESENLER)[number];

export interface FirmaKimligi { renk: string; serit: string; sekil: LogoSekli; desen: Desen; slogan: string }

const RENK = /^#[0-9a-f]{6}$/i;

/** Yeni firmaya, başkasının kullanmadığı ilk rengi verir. */
export function varsayilanKimlik(w: World, sira: number): FirmaKimligi {
  const kullanilan = new Set(w.firmalar.map((f) => f.kimlik?.renk));
  const renk = FIRMA_RENKLERI.find((r) => !kullanilan.has(r)) ?? FIRMA_RENKLERI[sira % FIRMA_RENKLERI.length]!;
  return { renk, serit: SERIT_RENKLERI[sira % SERIT_RENKLERI.length]!, sekil: LOGO_SEKILLERI[sira % LOGO_SEKILLERI.length]!, desen: DESENLER[sira % DESENLER.length]!, slogan: "" };
}

export function kimlikHatasi(k: Partial<FirmaKimligi>): string | undefined {
  if (k.renk !== undefined && !RENK.test(k.renk)) return "Geçersiz renk";
  if (k.serit !== undefined && !RENK.test(k.serit)) return "Geçersiz şerit rengi";
  if (k.sekil !== undefined && !LOGO_SEKILLERI.includes(k.sekil)) return "Geçersiz logo şekli";
  if (k.desen !== undefined && !DESENLER.includes(k.desen)) return "Geçersiz desen";
  if (k.slogan !== undefined && k.slogan.trim().length > 40) return "Slogan en fazla 40 karakter olabilir";
  return undefined;
}

export function firmaBasHarfleri(f: Company): string {
  const k = f.ad.split(/\s+/).filter((x) => x && !/^(turizm|seyahat|ve)$/i.test(x));
  return (k.length >= 2 ? k[0]![0]! + k[1]![0]! : (k[0] ?? f.ad).slice(0, 2)).toLocaleUpperCase("tr");
}

// ---------------------------------------------------------------- otogar

export type OtogarBoyu = "kucuk" | "orta" | "buyuk" | "dev";
export function otogarBoyu(c: City): OtogarBoyu {
  const n = c.nufusBin;
  return n < 300 ? "kucuk" : n < 1000 ? "orta" : n < 3000 ? "buyuk" : "dev";
}
export const PERON_SAYISI: Record<OtogarBoyu, number> = { kucuk: 8, orta: 14, buyuk: 22, dev: 32 };
export const peronSayisi = (c: City): number => PERON_SAYISI[otogarBoyu(c)];

/** Kalkıştan ne kadar önce perona yanaşır, varıştan sonra ne kadar kalır (oyun dakikası). */
export const PERON_ONCE_DK = 40;
export const PERON_SONRA_DK = 20;

export interface PerondakiOtobus {
  seferId: string; firmaId: string; otobusId: string; peron: number;
  /** "kalkacak": yolcu alıyor; "ara": ara durakta; "geldi": yolcu indiriyor. */
  hal: "kalkacak" | "ara" | "geldi";
  /** Kalkışına (ya da gelişinden beri) kalan dakika. */
  dk: number;
  nereye: string;
  saat: number;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Bir şehrin otogarında şu an perondaki otobüsler. Her otobüs sefer kimliğinden türeyen peronu alır, doluysa bir sonrakini. */
export function otogarDurumu(w: World, sehirId: string): PerondakiOtobus[] {
  const c = w.sehirler[sehirId];
  if (!c) return [];
  const n = peronSayisi(c);
  const adaylar: (Omit<PerondakiOtobus, "peron"> & { giris: number })[] = [];
  for (const t of w.seferler) {
    const i = t.duraklar.indexOf(sehirId);
    if (i < 0 || t.durum === "iptal") continue;
    if (i === 0 && t.durum === "satista" && t.kalkisDk - w.dakika <= PERON_ONCE_DK) {
      adaylar.push({ seferId: t.id, firmaId: t.firmaId, otobusId: t.otobusId, hal: "kalkacak", dk: Math.max(0, t.kalkisDk - w.dakika), nereye: t.duraklar[t.duraklar.length - 1]!, saat: t.kalkisDk, giris: t.kalkisDk - PERON_ONCE_DK });
    } else if (t.durum === "yolda" && i > 0 && i < t.duraklar.length - 1 && t.segment === i && t.segmentIlerlemeKm === 0 && t.durakBeklemeKalanDk > 0) {
      adaylar.push({ seferId: t.id, firmaId: t.firmaId, otobusId: t.otobusId, hal: "ara", dk: t.durakBeklemeKalanDk, nereye: t.duraklar[t.duraklar.length - 1]!, saat: w.dakika + t.durakBeklemeKalanDk, giris: w.dakika });
    } else if (t.durum === "tamamlandi" && i === t.duraklar.length - 1 && t.varisDk !== undefined && w.dakika - t.varisDk <= PERON_SONRA_DK) {
      adaylar.push({ seferId: t.id, firmaId: t.firmaId, otobusId: t.otobusId, hal: "geldi", dk: w.dakika - t.varisDk, nereye: sehirId, saat: t.varisDk, giris: t.varisDk });
    }
  }
  adaylar.sort((a, b) => a.giris - b.giris || (a.seferId < b.seferId ? -1 : 1));
  const dolu = new Set<number>();
  const out: PerondakiOtobus[] = [];
  for (const a of adaylar) {
    if (dolu.size >= n) break;
    let p = hash(a.seferId) % n;
    while (dolu.has(p)) p = (p + 1) % n;
    dolu.add(p);
    const { giris: _g, ...r } = a;
    out.push({ ...r, peron: p + 1 });
  }
  return out.sort((a, b) => a.peron - b.peron);
}

/** Şehirde seferi olmadan bekleyen otobüsler (yolda ya da peronda olmayanlar); bakımdakiler de burada durur. */
export function bekleyenOtobusler(w: World, sehirId: string, peronda = otogarDurumu(w, sehirId)): Bus[] {
  const yolda = new Set<string>();
  for (const t of w.seferler) if (t.durum === "yolda") yolda.add(t.otobusId);
  for (const o of peronda) yolda.add(o.otobusId);
  return w.otobusler.filter((b) => b.sehirId === sehirId && !yolda.has(b.id));
}

/** Seferin bu şehirdeki peronu (perondaysa), yoksa sefer kimliğinden beklenen peron. */
export function seferPeronu(w: World, t: Trip, sehirId: string): number {
  const p = otogarDurumu(w, sehirId).find((x) => x.seferId === t.id);
  if (p) return p.peron;
  const c = w.sehirler[sehirId];
  return c ? (hash(t.id) % peronSayisi(c)) + 1 : 1;
}

/** Şehrin önümüzdeki kalkışları (kalkış tablosu). */
export function kalkisTablosu(w: World, sehirId: string, adet = 8): { seferId: string; firmaId: string; saat: number; nereye: string; peron: number }[] {
  const out: { seferId: string; firmaId: string; saat: number; nereye: string; peron: number }[] = [];
  for (const t of w.seferler) {
    if (t.durum !== "satista" || t.duraklar[0] !== sehirId || t.kalkisDk < w.dakika) continue;
    out.push({ seferId: t.id, firmaId: t.firmaId, saat: t.kalkisDk, nereye: t.duraklar[t.duraklar.length - 1]!, peron: 0 });
  }
  out.sort((a, b) => a.saat - b.saat);
  const ilk = out.slice(0, adet);
  for (const k of ilk) k.peron = seferPeronu(w, w.seferler.find((t) => t.id === k.seferId)!, sehirId);
  return ilk;
}
