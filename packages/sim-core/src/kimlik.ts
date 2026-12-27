/**
 * Firma kimliği (renk, şerit, logo, slogan) ve otogar peronları.
 * Kimlik sadece görünüştür, oyunda avantaj vermez.
 */
import { balance, type City } from "@otobus/data";
import { sinirEkSureleri } from "./sinir.js";
import type { Bus, Company, Trip, World } from "./types.js";
import { HIZ, tahminiSureDk } from "./world.js";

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

/** Otobüslerin sıradaki işi: yoldaysa -Infinity, değilse kalkmamış ilk seferinin planlanan saati. */
function siradakiIsler(w: World): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of w.seferler) {
    if (t.durum === "yolda") m.set(t.otobusId, -Infinity);
    else if (t.durum === "satista") m.set(t.otobusId, Math.min(m.get(t.otobusId) ?? Infinity, t.kalkisDk));
  }
  return m;
}

/**
 * Bir şehrin otogarında şu an perondaki otobüsler. Önceki seferinden henüz dönmemiş otobüs peronda sayılmaz
 * (yoksa gelmemiş otobüs için kalkış ve son çağrı anonsu yapılır). Her otobüs sefer kimliğinden türeyen peronu alır, doluysa bir sonrakini.
 */
export function otogarDurumu(w: World, sehirId: string): PerondakiOtobus[] {
  const c = w.sehirler[sehirId];
  if (!c) return [];
  const n = peronSayisi(c);
  const siradaki = siradakiIsler(w);
  const adaylar: (Omit<PerondakiOtobus, "peron"> & { giris: number })[] = [];
  for (const t of w.seferler) {
    const i = t.duraklar.indexOf(sehirId);
    if (i < 0 || t.durum === "iptal") continue;
    if (i === 0 && t.durum === "satista" && t.kalkisDk - w.dakika <= PERON_ONCE_DK) {
      if (siradaki.get(t.otobusId)! < t.kalkisDk) continue;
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
export function seferPeronu(w: World, t: Trip, sehirId: string, peronda = otogarDurumu(w, sehirId)): number {
  const p = peronda.find((x) => x.seferId === t.id);
  if (p) return p.peron;
  const c = w.sehirler[sehirId];
  return c ? (hash(t.id) % peronSayisi(c)) + 1 : 1;
}

/** Planlanan saati bundan çok geçmiş sefer tabloda gösterilmez (oyun dakikası). */
export const TABLO_GECIKME_DK = 360;

/**
 * Şehrin kalkış tablosu: önümüzdeki kalkışlar ve saati geçtiği hâlde kalkmamış (rötarlı) seferler, planlanan saate göre sıralı.
 * Rötarlılar, sırada başka kalkış varken listenin en fazla yarısını doldurur; yer yetmezse en eskiler düşer.
 * Listede olmak "kalkıyor" demek değildir: durum için panoDurumu, peronda olanlar (ve anons) için otogarDurumu kullanılır.
 */
export function kalkisTablosu(w: World, sehirId: string, adet = 8): { seferId: string; firmaId: string; saat: number; nereye: string; peron: number }[] {
  const geciken: Trip[] = [], gelecek: Trip[] = [];
  for (const t of w.seferler) {
    if (t.durum !== "satista" || t.duraklar[0] !== sehirId || t.kalkisDk < w.dakika - TABLO_GECIKME_DK) continue;
    (t.kalkisDk < w.dakika ? geciken : gelecek).push(t);
  }
  const saateGore = (a: Trip, b: Trip) => a.kalkisDk - b.kalkisDk;
  geciken.sort(saateGore);
  gelecek.sort(saateGore);
  const gecikenYeri = Math.min(geciken.length, Math.max(Math.floor(adet / 2), adet - gelecek.length));
  const ilk = [...geciken.slice(geciken.length - gecikenYeri), ...gelecek.slice(0, adet - gecikenYeri)];
  const peronda = otogarDurumu(w, sehirId);
  return ilk.map((t) => ({ seferId: t.id, firmaId: t.firmaId, saat: t.kalkisDk, nereye: t.duraklar[t.duraklar.length - 1]!, peron: seferPeronu(w, t, sehirId, peronda) }));
}

// ---------------------------------------------------------------- pano durumu

/** Kalkışa bu kadar ve daha az dakika kala biniş, sonra son çağrı başlar. */
export const BINIS_DK = 10;
export const SON_CAGRI_DK = 2;

export interface PanoDurumu { tur: "zamaninda" | "binis" | "rotar" | "sonCagri"; metin: string }

/** Yoldaki seferin varışına kalan tahmini dakika (kalan yol, molalar, durak ve sınır beklemeleri; geçilmiş sınır sayılmaz). */
function kalanYolDk(t: Trip): number {
  const i = t.segment;
  const seg = t.segmentKm.slice(i);
  const ekDk = sinirEkSureleri(t.segmentKm.length, (t.sinirlar ?? []).filter((x) => !x.gecildi)).slice(i);
  const feribot = (t.feribotSeg ?? []).filter((x) => x >= i).map((x) => x - i);
  let dusulecek: number;
  if (feribot.includes(0)) {
    dusulecek = (t.segmentIlerlemeKm / seg[0]!) * balance.yurtDisi.feribotSuresiDk;
  } else {
    // Son moladan beri sürülen süre yola eklenip sonuçtan düşülür: sıradaki mola doğru yere denk gelir
    const kmDk = (balance.filo.seyirHiziKmSa * HIZ[t.hiz].hiz) / 60;
    seg[0] = seg[0]! - t.segmentIlerlemeKm + t.surusDk * kmDk;
    dusulecek = t.surusDk;
  }
  return Math.max(1, Math.ceil(tahminiSureDk(seg, t.hiz, { ekDk, feribot }) - dusulecek) + t.beklemeDk + t.durakBeklemeKalanDk);
}

/** Otobüs bu seferden önceki işlerindeyse kalkış şehrine tahmini geliş dakikası; şimdiden oradaysa undefined. */
function otobusGelisi(w: World, t: Trip): number | undefined {
  let gelis: number | undefined;
  const onceki: Trip[] = [];
  for (const x of w.seferler) {
    if (x === t || x.otobusId !== t.otobusId) continue;
    if (x.durum === "yolda") gelis = w.dakika + kalanYolDk(x);
    else if (x.durum === "satista" && x.kalkisDk < t.kalkisDk) onceki.push(x);
  }
  onceki.sort((a, b) => a.kalkisDk - b.kalkisDk);
  for (const x of onceki) {
    // Önceki sefer geç kalkarsa gecikmesi bu sefere de taşınır
    const sure = x.planlananVarisDk - x.kalkisDk;
    gelis = Math.max(gelis ?? 0, x.kalkisDk, w.dakika) + sure;
  }
  return gelis;
}

/**
 * Kalkış tablosunda seferin durumu. Dünyayı değiştirmez, rastgelelik kullanmaz.
 * Otobüs hâlâ başka seferdeyse ama yetişecekse biniş saatine kadar "Zamanında" yazar; o saatte hâlâ gelmediyse rötardır.
 * Kalkmış, bitmiş, iptal ya da bulunamayan sefer tabloda yer almaz; bunlar için "zamaninda" döner.
 */
export function panoDurumu(w: World, seferId: string): PanoDurumu {
  const t = w.seferler.find((x) => x.id === seferId);
  if (!t || t.durum !== "satista") return { tur: "zamaninda", metin: "Zamanında" };
  const kalan = t.kalkisDk - w.dakika;
  const gelis = otobusGelisi(w, t);
  const gecikme = Math.max(gelis ?? 0, w.dakika) - t.kalkisDk;
  if (gecikme > 0 || (gelis !== undefined && kalan <= BINIS_DK)) {
    return { tur: "rotar", metin: `Rötar ${Math.max(5, Math.ceil(gecikme / 5) * 5)} dk` };
  }
  if (kalan <= SON_CAGRI_DK) return { tur: "sonCagri", metin: "Son çağrı" };
  if (kalan <= BINIS_DK) return { tur: "binis", metin: "Biniş" };
  return { tur: "zamaninda", metin: "Zamanında" };
}
