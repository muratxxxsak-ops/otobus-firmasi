/**
 * Yurt dışı seferleri: sınır kapısında bekleme, uluslararası sefer izni, Hazar feribotu ve
 * sınırda kimlik kontrolü mini oyunu.
 */
import { balance, ERKEK_ADLARI, KADIN_ADLARI, SINIR_KAPILARI, SOYADLARI, type City } from "@otobus/data";
import { bayram, gun } from "./calendar.js";
import { haberEkle } from "./ekonomi.js";
import { post } from "./ledger.js";
import { chance, next, range, type RngState } from "./rng.js";
import type { Company, Kart, SinirKontrolu, SinirNoktasi, SinirYolcu, Trip, World } from "./types.js";
import { rota } from "./yol.js";

const Y = () => balance.yurtDisi;
const sec = <T>(r: RngState, l: readonly T[]): T => l[Math.floor(next(r) * l.length)]!;
export const TURKIYE = "Türkiye";
const ulkesi = (c: City) => (c.yurtDisi ? c.ulke : TURKIYE);

/** Bu segment Hazar feribotuyla mı geçilir (Bakü ile Kazakistan arası). */
export function feribotMu(a: City, b: City): boolean {
  return (a.id === "BAK" && !!b.feribot) || (b.id === "BAK" && !!a.feribot);
}

/** Polilinin, verilen noktaya en yakın köşesinin baştan oranı (0-1). */
function enYakinOran(cizgi: [number, number][], lat: number, lon: number): number {
  let en = 0, enD = Infinity;
  const uz = [0];
  for (let i = 1; i < cizgi.length; i++) {
    const [x0, y0] = cizgi[i - 1]!, [x1, y1] = cizgi[i]!;
    uz.push(uz[i - 1]! + Math.hypot((x1 - x0) * Math.cos((y0 * Math.PI) / 180), y1 - y0));
  }
  cizgi.forEach(([x, y], i) => {
    const d = Math.hypot((x - lon) * Math.cos((lat * Math.PI) / 180), y - lat);
    if (d < enD) { enD = d; en = i; }
  });
  const top = uz[uz.length - 1]!;
  return top > 0 ? uz[en]! / top : 0.5;
}

/** Seferin sınır geçişleri: her biri bir segmentin belli bir km'sinde. */
export function sinirNoktalari(w: World, duraklar: string[], segmentKm: number[]): SinirNoktasi[] {
  const out: SinirNoktasi[] = [];
  for (let i = 0; i + 1 < duraklar.length; i++) {
    const a = w.sehirler[duraklar[i]!]!, b = w.sehirler[duraklar[i + 1]!]!;
    const ua = ulkesi(a), ub = ulkesi(b);
    if (ua === ub || feribotMu(a, b)) continue;
    const km = segmentKm[i]!;
    if (ua === TURKIYE || ub === TURKIYE) {
      const yabanci = ua === TURKIYE ? b : a;
      const kapi = SINIR_KAPILARI[yabanci.sinirKapisi ?? ""];
      const r = rota(a, b);
      const oran = kapi && r.cizgi.length > 1 ? enYakinOran(r.cizgi, kapi.lat, kapi.lon) : 0.5;
      out.push({ seg: i, km: Math.max(1, Math.min(km - 1, Math.round(km * oran))), tur: "kapi", kapi: yabanci.sinirKapisi ?? "Sınır", giris: ub, gecildi: false });
    } else {
      out.push({ seg: i, km: Math.round(km / 2), tur: "ab", kapi: `${ua}-${ub} sınırı`, giris: ub, gecildi: false });
    }
  }
  return out;
}

export function feribotSegmentleri(w: World, duraklar: string[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < duraklar.length; i++) if (feribotMu(w.sehirler[duraklar[i]!]!, w.sehirler[duraklar[i + 1]!]!)) out.push(i);
  return out;
}

/** Süre tahmini için segment başına ek dakika (ortalama sınır beklemesi). */
export function sinirEkSureleri(segmentSayisi: number, sinirlar: SinirNoktasi[]): number[] {
  const ek = Array.from({ length: segmentSayisi }, () => 0);
  for (const s of sinirlar) ek[s.seg]! += s.tur === "kapi" ? (Y().kapiBeklemeMin + Y().kapiBeklemeMax) / 2 : (Y().abBeklemeMin + Y().abBeklemeMax) / 2;
  return ek;
}

/** Seferin uğradığı yabancı ülkeler (izin gerekir). */
export function gerekenIzinler(w: World, duraklar: string[]): string[] {
  return [...new Set(duraklar.map((id) => w.sehirler[id]!).filter((c) => c.yurtDisi).map((c) => c.ulke))];
}

/** Kazakistan'a Bakü'den feribotla gidilir: Kazakistan şehrinin önceki/sonraki durağı Bakü ya da Kazakistan olmalı. */
export function feribotKuraliHatasi(w: World, duraklar: string[]): string | undefined {
  for (let i = 0; i + 1 < duraklar.length; i++) {
    const a = w.sehirler[duraklar[i]!]!, b = w.sehirler[duraklar[i + 1]!]!;
    if (!!a.feribot === !!b.feribot) continue;
    if (!feribotMu(a, b)) return "Kazakistan'a karayolu yok: Bakü'yü ara durak ekle, oradan Hazar feribotuyla geçilir";
  }
  return undefined;
}

// ---------------------------------------------------------------- sınırda olanlar

const TARIH0 = Date.UTC(2026, 5, 1); // oyunun 1. günü: 1 Haziran 2026
export function oyunTarihi(dakika: number, ekGun = 0): string {
  const d = new Date(TARIH0 + (gun(dakika) - 1 + ekGun) * 86_400_000);
  return `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${d.getUTCFullYear()}`;
}

const YUZLER = ["👨", "👩", "🧔", "👱‍♀️", "👴", "👵", "👦", "👧", "🧑", "👨‍🦰", "👩‍🦱", "🧓"];

function yolcuUret(w: World, ulke: string, sorun?: SinirYolcu["sorun"]): SinirYolcu {
  const r = w.rng;
  const kadin = chance(r, 0.5);
  const ad = `${sec(r, kadin ? KADIN_ADLARI : ERKEK_ADLARI)} ${sec(r, SOYADLARI)}`;
  const foto = sec(r, YUZLER);
  const vizeGerekli = (Y().vizeli as readonly string[]).includes(ulke);
  const y: SinirYolcu = {
    ad, biletAdi: ad, dogum: `${String(Math.floor(range(r, 1, 29))).padStart(2, "0")}.${String(Math.floor(range(r, 1, 13))).padStart(2, "0")}.${Math.floor(range(r, 1950, 2006))}`,
    pasaportBitis: oyunTarihi(w.dakika, Math.floor(range(r, 60, 3000))), vize: vizeGerekli ? "var" : "gerekmez", foto, belgeFoto: foto,
  };
  if (sorun === "pasaport") y.pasaportBitis = oyunTarihi(w.dakika, -Math.floor(range(r, 1, 400)));
  if (sorun === "vize") y.vize = "yok";
  if (sorun === "isim") {
    const [a, s] = ad.split(" ");
    y.biletAdi = `${a} ${sec(r, SOYADLARI.filter((x) => x !== s))}`;
  }
  if (sorun === "sahte") { let f = sec(r, YUZLER); while (f === foto) f = sec(r, YUZLER); y.belgeFoto = f; }
  if (sorun) y.sorun = sorun;
  return y;
}

function yolcudakiler(t: Trip, seg: number): number {
  return t.biletler.filter((x) => !x.gelmeyecek && x.binis <= seg && x.inis > seg).length;
}

/** Otobüs sınır noktasına geldi: bekleme ve kimlik kontrolü. */
export function sinirGecisi(w: World, t: Trip, s: SinirNoktasi, f: Company, yeniId: (o: string) => string): void {
  s.gecildi = true;
  const y = Y();
  const bayramMi = !!bayram(gun(w.dakika));
  const bekle = s.tur === "kapi"
    ? Math.round(range(w.rng, y.kapiBeklemeMin, y.kapiBeklemeMax) * (bayramMi ? y.bayramCarpani : 1))
    : Math.round(range(w.rng, y.abBeklemeMin, y.abBeklemeMax));
  t.beklemeDk += bekle;
  t.olaylar.push({ dakika: w.dakika, tur: "sinir", metin: `${s.kapi}: ${Math.round(bekle / 6) / 10} saat sınır beklemesi${bayramMi ? " (bayram yoğunluğu)" : ""}` });
  if (s.tur !== "kapi") return;
  const n = Math.min(y.kontrolYolcu, yolcudakiler(t, s.seg));
  if (n === 0) return;
  const sorunlu = Math.min(n, Math.floor(range(w.rng, 0, y.sorunluMax + 1)));
  const turler: NonNullable<SinirYolcu["sorun"]>[] = (Y().vizeli as readonly string[]).includes(s.giris) ? ["pasaport", "vize", "isim", "sahte"] : ["pasaport", "isim", "sahte"];
  const yolcular: SinirYolcu[] = [];
  for (let i = 0; i < n; i++) yolcular.push(yolcuUret(w, s.giris, i < sorunlu ? sec(w.rng, turler) : undefined));
  // karıştır
  for (let i = yolcular.length - 1; i > 0; i--) { const j = Math.floor(range(w.rng, 0, i + 1)); [yolcular[i], yolcular[j]] = [yolcular[j]!, yolcular[i]!]; }
  const kontrol: SinirKontrolu = { kapi: s.kapi, ulke: s.giris, bugun: oyunTarihi(w.dakika), yolcular };
  const memur = enIyiMemur(w, f);
  if (!f.insan || memur) {
    // Evrak memuru (ya da bot) kendisi kontrol eder; tecrübesine göre hata yapar
    const hataOrani = memur ? y.evrakHata[memur.yildiz]! : y.botHata;
    const red = yolcular.map((p, i) => ({ p, i })).filter(({ p }) => (p.sorun ? !chance(w.rng, hataOrani) : chance(w.rng, hataOrani / 3))).map(({ i }) => i);
    sinirKarari(w, t, f, kontrol, red, memur ? `${memur.ad} (evrak memuru)` : undefined);
    return;
  }
  const kart: Kart = {
    id: yeniId("K"), firmaId: f.id, seferId: t.id, tur: "sinir", baslik: `${s.kapi} sınır kapısı: kimlik kontrolü`,
    metin: `Yolcuların belgelerini bilet kayıtlarıyla karşılaştır. Sorunlu yolcuyu kaçırırsan otobüs bekletilir ve ceza yersin; gerçek yolcuyu reddedersen bileti iade edilir ve puanın düşer.`,
    secenekler: [{ id: "hepsi", ad: "Hepsini geçir", aciklama: "Kontrol etmeden onayla" }], varsayilan: "hepsi", sonDk: w.dakika + 30, sinir: kontrol,
  };
  w.kartlar.push(kart);
  t.kartId = kart.id;
}

function enIyiMemur(w: World, f: Company) {
  let en: (typeof w.personel)[number] | undefined;
  for (const p of w.personel) if (p.firmaId === f.id && p.rol === "evrak" && (!en || p.yildiz > en.yildiz)) en = p;
  return en;
}

/** Kontrol sonucu: kaçırılan sorunlu yolcu ceza ve bekleme, reddedilen gerçek yolcu iade ve puan. */
export function sinirKarari(w: World, t: Trip, f: Company, k: SinirKontrolu, reddedilen: number[], kim?: string): { kacan: number; yanlis: number; dogru: number } {
  const y = Y();
  const red = new Set(reddedilen);
  let kacan = 0, yanlis = 0, dogru = 0;
  k.yolcular.forEach((p, i) => {
    if (p.sorun && !red.has(i)) kacan++;
    else if (!p.sorun && red.has(i)) yanlis++;
    else dogru++;
  });
  if (kacan > 0) {
    post(f, w.dakika, "ceza", -y.kacirmaCeza * kacan, `${k.kapi}: ${kacan} sorunlu yolcu kaçırıldı`);
    t.beklemeDk += y.kacirmaBeklemeDk;
  }
  if (yanlis > 0) {
    const ort = t.biletler.length ? t.biletler.reduce((s, x) => s + x.fiyat, 0) / t.biletler.length : 0;
    const iade = Math.round(ort * yanlis);
    if (iade > 0) { post(f, w.dakika, "iade", -iade, `${k.kapi}: ${yanlis} yolcu haksız yere reddedildi`); t.gelir -= iade; }
    f.puan = Math.max(1, f.puan - y.yanlisRedPuan * yanlis);
  }
  f.sinirDogru = (f.sinirDogru ?? 0) + (kacan === 0 && yanlis === 0 ? dogru : 0);
  const sonuc = kacan === 0 && yanlis === 0 ? "hatasız" : `${kacan} kaçan, ${yanlis} haksız red`;
  t.olaylar.push({ dakika: w.dakika, tur: "sinir", metin: `${k.kapi} kimlik kontrolü${kim ? ` (${kim})` : ""}: ${sonuc}` });
  if (f.insan && kacan > 0) haberEkle(w, "firma", `${f.ad}: ${k.kapi} kapısında belgesi sorunlu ${kacan} yolcu yakalandı, otobüs bekletildi`);
  return { kacan, yanlis, dogru };
}

/** Feribot segmentine girerken ücret (bir kez). */
export function feribotUcreti(w: World, t: Trip, f: Company): void {
  post(f, w.dakika, "yol-ucreti", -Y().feribotUcreti, `Hazar feribotu (${t.id})`);
  t.olaylar.push({ dakika: w.dakika, tur: "sinir", metin: `Otobüs Hazar feribotuna bindi (~${Math.round(Y().feribotSuresiDk / 60)} saat)` });
}
