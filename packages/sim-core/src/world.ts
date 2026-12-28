import { balance, busType, eklenti, loadAllCities, type BusTypeId, type City, type EklentiId, type FuelType, type IkramId, type TripKind } from "@otobus/data";
import { pazarlamaFaydasi, reklamGunBasi, reklamKomutu, REKLAM_KOMUTLARI, sadakatMaliyeti, type ReklamKomutu } from "./reklam.js";
import { kimlikHatasi, varsayilanKimlik, type FirmaKimligi } from "./kimlik.js";
import { bayram, gun, haftaSonuMu } from "./calendar.js";
import { gunlukHavuz, paylar, saatCarpani, satisOrani, takvimCarpani, type Offer } from "./demand.js";
import { roadKm } from "./geo.js";
import { post } from "./ledger.js";
import { biletFiyati, tabanFiyat } from "./pricing.js";
import { chance, createRng, poisson, range } from "./rng.js";
import type { Bus, Company, Hat, IkAyar, OtoKararTuru, Personel, PriceRule, SpeedRule, Trip, World } from "./types.js";
import { IK_VARSAYILAN, ikAdimi } from "./ik.js";
import {
  adaylariTamamla, ekonomiAdimi, haberEkle, ikramMaliyeti, konforPuani, personelBul, personeliBirak, puanIsle, yeniPersonel,
} from "./ekonomi.js";
import { botAdimi, personelTransferi } from "./bot.js";
import { feribotKuraliHatasi, feribotSegmentleri, feribotUcreti, gerekenIzinler, sinirEkSureleri, sinirGecisi, sinirKarari, sinirNoktalari } from "./sinir.js";
import { BORSA_KOMUTLARI, bankaKurtarma, borsaGunBasi, borsaKomutu, borsaSaatlik, hisseFiyatiHesapla, iflasKontrol, yeniHisse, type BorsaKomutu } from "./borsa.js";
import { bosGun, gorevDegistir, gorevGunBasi, gorevleriGuncelle, gorevTopla, ilkGorevler, kaliciGorevler, seferGorevleri } from "./gorev.js";
import { dakikaOlayi, havaEtkisi, havaUret, kartUygula, OTO_KARAR_SECENEKLERI, kartZamanAsimi, molaKontrol, olayBaslat, sigortaPrimi, surusBaglami } from "./olaylar.js";

export const HIZ: Record<SpeedRule, { hiz: number; yakit: number }> = {
  yavas: { hiz: 0.9, yakit: 0.92 },
  normal: { hiz: 1, yakit: 1 },
  hizli: { hiz: 1.15, yakit: 1.2 },
};

/** Ekspres sayılması için ara durakların hepsinin en az bu nüfusta (bin; Eskişehir ve üstü) olması gerekir. */
export const EKSPRES_NUFUS_ESIGI = 750;
/** Aynı yolcu havuzunu paylaşan seferler: kalkışları en fazla bu kadar dakika farklı olanlar. */
export const RAKIP_PENCERE_DK = 180;
/** Günde kaç zaman dilimi var (havuz dilimlere bölünür). */
export const GUNLUK_DILIM = 4;
/** Bir otobüsün bir sonraki seferine en az bu kadar dakika sonra çıkabilmesi gerekir. */
export const DONUS_ARASI_DK = 15;

export function createWorld(tohum: number, sehirler: City[] = loadAllCities()): World {
  const w: World = {
    surum: KAYIT_SURUMU,
    tohum,
    rng: createRng(tohum),
    dakika: 0,
    sehirler: Object.fromEntries(sehirler.map((c) => [c.id, c])),
    firmalar: [],
    otobusler: [],
    seferler: [],
    etkinlikler: [],
    yakitCarpani: { dizel: 1, lpg: 1, benzin: 1 },
    sonrakiId: 1,
    teklifler: [],
    personel: [],
    haberler: [],
    kartlar: [],
    hava: [],
  };
  adaylariTamamla(w, (o) => yeniId(w, o));
  return w;
}

/** Eski sürüm kayıtlarını yeni sürüme taşır (eksik alanlar varsayılanla doldurulur). */
export const KAYIT_SURUMU = 14;

export function kayitGoc(w: World): World {
  const v = w as unknown as { surum: number };
  if (v.surum === KAYIT_SURUMU) return w;
  if (v.surum < 2) gocV2(w);
  // v3: yol olayları
  w.kartlar ??= [];
  w.hava ??= [];
  for (const f of w.firmalar) {
    f.sigorta ??= "zorunlu";
    f.acenteler ??= [];
    f.hatlar ??= [];
  }
  for (const t of w.seferler) {
    t.planlananVarisDk ??= t.kalkisDk + tahminiSureDk(t.segmentKm, t.hiz);
    t.surusDk ??= 0;
    t.yorgun ??= false;
    t.beklemeDk ??= 0;
    t.olayEtkisi ??= 0;
    t.olaylar ??= [];
  }
  // v4: görevler
  for (const f of w.firmalar) {
    if (f.gorevler) continue;
    f.gunluk = bosGun();
    f.dun = bosGun();
    f.gorevler = [];
    f.ziyaret = [];
    f.rozetler = [];
    f.gorevDegisti = false;
    if (f.insan) kaliciGorevler(w, f);
  }
  // v5: plakalar
  for (const b of w.otobusler) b.plaka ??= yeniPlaka(w, firma(w, b.firmaId)!, b.sehirId);
  // v6: borsa ve kredi
  w.teklifler ??= [];
  for (const f of w.firmalar) {
    if (f.hisse) continue;
    f.hisse = yeniHisse(f);
    f.alislar = {};
    f.netGecmis = [];
    f.borc = 0;
  }
  // v7: yurt dışı izinleri
  for (const f of w.firmalar) f.izinler ??= [];
  // v9: reklam ve sadakat
  for (const f of w.firmalar) { f.reklamlar ??= []; f.sadakat ??= false; }
  // v10: ilçe durakları ve yeni yurt dışı şehirleri (eski kayıtta olmayan şehirler eklenir)
  if (v.surum < 10) for (const c of loadAllCities()) w.sehirler[c.id] ??= c;
  // v11: otomatik İK (oyuncu firmalarında açık başlar)
  if (v.surum < 11) for (const f of w.firmalar) if (f.insan) f.ik ??= { ...IK_VARSAYILAN };
  // v12: molalar oyuncu firmalarında kendiliğinden verilir (her seferde kart açmasın)
  if (v.surum < 12) for (const f of w.firmalar) if (f.insan) f.otoKarar ??= { mola: "ver" };
  // v13: düzeltilen otogar konumları ve adları (ör. Konya yeni terminal) eski kayda da geçer
  // v13: Konya; v14: Kars, Batman, Sinop otogarları gerçek şehirlerarası terminale taşındı
  if (v.surum < 14) for (const c of loadAllCities()) { const e = w.sehirler[c.id]; if (e) { e.lat = c.lat; e.lon = c.lon; e.otogarAdi = c.otogarAdi; } }
  // v8: firma kimliği
  w.firmalar.forEach((f, i) => { f.kimlik ??= varsayilanKimlik(w, i); });
  for (const f of w.firmalar) if (!f.hisse.fiyat) { f.hisse.fiyat = hisseFiyatiHesapla(w, f); f.hisse.gecmis = [f.hisse.fiyat]; }
  w.surum = KAYIT_SURUMU as World["surum"];
  return w;
}

function gocV2(w: World): void {
  w.personel ??= [];
  w.haberler ??= [];
  for (const f of w.firmalar) {
    f.yorumlar ??= [];
    for (let i = 0; i < balance.personel.baslangicSofor; i++) soforVer(w, f.id);
  }
  for (const b of w.otobusler) {
    b.eklentiler ??= [];
    otobuseSoforAta(w, b);
  }
  for (const t of w.seferler) {
    t.ikram ??= "yok";
    if (t.durum === "satista" || t.durum === "yolda") t.soforId ??= w.otobusler.find((b) => b.id === t.otobusId)?.soforId;
  }
  adaylariTamamla(w, (o) => yeniId(w, o));
}

function soforVer(w: World, firmaId: string): void {
  const p = yeniPersonel(w, yeniId(w, "P"), "sofor", balance.personel.baslangicSoforYildiz);
  p.firmaId = firmaId;
  w.personel.push(p);
}

/** Boştaki bir şoförü (varsa) otobüse atar. */
function otobuseSoforAta(w: World, b: Bus): void {
  if (b.soforId) return;
  const p = w.personel.find((x) => x.firmaId === b.firmaId && x.rol === "sofor" && !x.otobusId);
  if (p) { p.otobusId = b.id; b.soforId = p.id; }
}

export function yeniId(w: World, onek: string): string {
  return `${onek}${w.sonrakiId++}`;
}

export const firma = (w: World, id: string) => w.firmalar.find((f) => f.id === id);
export const otobus = (w: World, id: string) => w.otobusler.find((b) => b.id === id);
export const sefer = (w: World, id: string) => w.seferler.find((t) => t.id === id);

export function sehir(w: World, id: string): City {
  const c = w.sehirler[id];
  if (!c) throw new Error(`Bilinmeyen şehir: ${id}`);
  return c;
}

// ---------------------------------------------------------------- komutlar

export type Command =
  | { tip: "firmaKur"; ad: string; insan: boolean; ilkSube: string; /** Çok oyunculuda firmanın sahibi olan oyuncu. */ sahip?: string; /** Otomatik İK açık başlasın (oyunda açık, testlerde kapalı). */ ik?: boolean }
  | { tip: "firmaKimlik"; firmaId: string; kimlik: Partial<FirmaKimligi> }
  /** Yalnızca oda kurucusunun telefonu üretir: sahibi çevrimdışı olan firma uyur ya da uyanır. */
  | { tip: "firmaUyku"; firmaId: string; uyku: boolean }
  | { tip: "otobusAl"; firmaId: string; otobusTipi: BusTypeId; yakit: FuelType; ikinciEl: boolean; sehirId: string }
  | { tip: "subeAc"; firmaId: string; sehirId: string }
  | {
    tip: "seferAc"; firmaId: string; otobusId: string; duraklar: string[]; kalkisDk: number; hiz: SpeedRule; ikram?: IkramId;
    /** Verilirse aynı otobüsle ters yönde dönüş seferi de açılır: varıştan beklemeDk sonra kalkar. */
    donus?: { beklemeDk: number };
  }
  | { tip: "acenteAc"; firmaId: string; sehirId: string }
  | {
    tip: "hatAc"; firmaId: string; otobusId: string; duraklar: string[]; kalkisDk: number; hiz: SpeedRule; ikram?: IkramId;
    donusBeklemeDk: number; tekrarBeklemeDk: number;
  }
  | { tip: "hatKapat"; firmaId: string; hatId: string }
  | { tip: "personelZam"; firmaId: string; personelId: string }
  | { tip: "gorevTopla"; firmaId: string; gorevId: string }
  | { tip: "gorevDegistir"; firmaId: string; gorevId: string }
  | { tip: "seferIptal"; firmaId: string; seferId: string }
  | { tip: "fiyatKuraliEkle"; firmaId: string; kural: Omit<PriceRule, "id" | "eklenmeSirasi"> }
  | { tip: "fiyatKuraliSil"; firmaId: string; kuralId: string }
  | { tip: "personelAl"; firmaId: string; personelId: string }
  | { tip: "personelCikar"; firmaId: string; personelId: string }
  | { tip: "personelAta"; firmaId: string; personelId: string; otobusId: string | null }
  | { tip: "ikAyar"; firmaId: string; ayar: Partial<IkAyar> }
  | { tip: "otoKarar"; firmaId: string; tur: OtoKararTuru; secim: string | null }
  | { tip: "bakimYap"; firmaId: string; otobusId: string }
  | { tip: "eklentiTak"; firmaId: string; otobusId: string; eklenti: EklentiId }
  | { tip: "eklentiIptal"; firmaId: string; otobusId: string; eklenti: EklentiId }
  | { tip: "kartSec"; firmaId: string; kartId: string; secenek: string }
  | { tip: "sigortaSec"; firmaId: string; sigorta: "zorunlu" | "kasko" }
  | { tip: "izinAl"; firmaId: string; ulke: string }
  | { tip: "sinirKontrol"; firmaId: string; kartId: string; reddedilen: number[] }
  | BorsaKomutu
  | ReklamKomutu;

export type Result = { ok: true; id?: string; donusId?: string } | { ok: false; hata: string };

const hata = (m: string): Result => ({ ok: false, hata: m });

export function subeFiyati(w: World, f: Company, c: City): number {
  if (f.subeler.length === 0) return 0; // ilk şube her zaman ücretsiz
  const s = balance.sube;
  if (c.yurtDisi) return s.yurtDisi;
  if (c.il) return s.ilce;
  if (c.nufusBin >= 4000) return s.buyukSehir;
  if (c.nufusBin >= 1000) return s.ortaIl;
  return s.kucukIl;
}

export function otobusFiyati(tip: BusTypeId, yakit: FuelType, ikinciEl: boolean, oran = 1): number {
  const yeni = busType(tip).fiyatYeni * (1 + balance.yakit[yakit].alisFarki);
  return Math.round(ikinciEl ? yeni * oran : yeni);
}

export function seferTuru(w: World, duraklar: string[]): TripKind {
  if (duraklar.length === 2) return "direkt";
  const ara = duraklar.slice(1, -1);
  return ara.every((id) => sehir(w, id).nufusBin >= EKSPRES_NUFUS_ESIGI) ? "ekspres" : "normal";
}

export function segmentler(w: World, duraklar: string[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < duraklar.length; i++) {
    out.push(roadKm(sehir(w, duraklar[i]!), sehir(w, duraklar[i + 1]!)));
  }
  return out;
}

/** Tahmini sefer süresi (dakika). */
/** Yurt dışı seferlerinde süreye eklenenler: segment başına sınır beklemesi ve feribot segmentleri. */
export interface SureEki { ekDk?: number[]; feribot?: number[] }

/** Bir seferin süre eki (sınır ve feribot). */
export function seferEki(w: World, duraklar: string[], segmentKm = segmentler(w, duraklar)): SureEki {
  return { ekDk: sinirEkSureleri(segmentKm.length, sinirNoktalari(w, duraklar, segmentKm)), feribot: feribotSegmentleri(w, duraklar) };
}
const tripEki = (t: Trip): SureEki => ({ ekDk: sinirEkSureleri(t.segmentKm.length, t.sinirlar ?? []), feribot: t.feribotSeg });

export function tahminiSureDk(segmentKm: number[], hiz: SpeedRule, ek?: SureEki): number {
  const v = (balance.filo.seyirHiziKmSa * HIZ[hiz].hiz) / 60;
  const feribot = new Set(ek?.feribot ?? []);
  const yol = segmentKm.reduce((s, k, i) => s + (feribot.has(i) ? 0 : k), 0) / v;
  // 4,5 saatlik her sürüşten sonra 45 dakika mola
  const mola = Math.floor(yol / balance.olay.molaSurusDk) * balance.olay.molaDk;
  const ekler = (ek?.ekDk ?? []).reduce((s, x) => s + x, 0) + feribot.size * balance.yurtDisi.feribotSuresiDk;
  return Math.ceil(yol + mola + ekler + Math.max(0, segmentKm.length - 1) * balance.filo.durakBeklemeDk);
}

/** Otobüsün bir sonraki seferi için nerede ve en erken ne zaman müsait olacağı. */
export function otobusMusaitlik(w: World, b: Bus): { sehirId: string; enErkenDk: number } {
  const aktif = w.seferler.filter((t) => t.otobusId === b.id && (t.durum === "satista" || t.durum === "yolda"));
  if (aktif.length === 0) return { sehirId: b.sehirId, enErkenDk: Math.max(w.dakika, b.bakimBitisDk ?? 0) };
  const son = aktif.reduce((a, t) => (t.kalkisDk > a.kalkisDk ? t : a));
  return {
    sehirId: son.duraklar[son.duraklar.length - 1]!,
    enErkenDk: son.kalkisDk + tahminiSureDk(son.segmentKm, son.hiz, tripEki(son)) + DONUS_ARASI_DK,
  };
}

export function applyCommand(w: World, cmd: Command): Result {
  switch (cmd.tip) {
    case "firmaKur": {
      const ad = cmd.ad.trim();
      if (ad.length < 2 || ad.length > 30) return hata("Firma adı 2-30 karakter olmalı");
      if (w.firmalar.some((f) => f.ad.toLocaleLowerCase("tr") === ad.toLocaleLowerCase("tr"))) return hata("Bu adda bir firma var");
      if (!w.sehirler[cmd.ilkSube]) return hata("Bilinmeyen şehir");
      const para = balance.baslangic.para;
      const f: Company = {
        id: yeniId(w, "F"),
        ad,
        insan: cmd.insan,
        kasa: para,
        ledger: { acilis: para, toplam: {}, son: [] },
        subeler: [cmd.ilkSube],
        puan: 3,
        fiyatKurallari: [],
        tasinanYolcu: 0,
        yorumlar: [],
        sigorta: "zorunlu",
        acenteler: [],
        hatlar: [],
        gunluk: bosGun(),
        dun: bosGun(),
        gorevler: [],
        ziyaret: [],
        rozetler: [],
        gorevDegisti: false,
        hisse: { fiyat: 0, gecmis: [], sahipler: {} },
        alislar: {},
        netGecmis: [],
        borc: 0,
        izinler: [],
        kimlik: varsayilanKimlik(w, w.firmalar.length),
        reklamlar: [],
        sadakat: false,
        ...(cmd.insan ? { ik: { ...IK_VARSAYILAN, acik: !!cmd.ik } } : {}),
        ...(cmd.insan && cmd.ik ? { otoKarar: { mola: "ver" } } : {}),
      };
      f.hisse = yeniHisse(f);
      if (cmd.sahip) {
        if (w.firmalar.some((x) => x.sahip === cmd.sahip)) return hata("Bu oyuncunun zaten bir firması var");
        f.sahip = cmd.sahip;
      }
      w.firmalar.push(f);
      f.hisse.fiyat = hisseFiyatiHesapla(w, f);
      f.hisse.gecmis.push(f.hisse.fiyat);
      if (f.insan) ilkGorevler(w, f);
      for (let i = 0; i < balance.personel.baslangicSofor; i++) soforVer(w, f.id);
      return { ok: true, id: f.id };
    }
    case "otobusAl": {
      const f = firma(w, cmd.firmaId);
      if (!f) return hata("Firma bulunamadı");
      if (!f.subeler.includes(cmd.sehirId)) return hata("Otobüs sadece şubesi olan bir şehre teslim edilir");
      if (!balance.filo.tipler.some((t) => t.id === cmd.otobusTipi)) return hata("Bilinmeyen otobüs tipi");
      if (w.otobusler.filter((b) => b.firmaId === f.id).length >= balance.filo.maxOtobus) {
        return hata(`En fazla ${balance.filo.maxOtobus} otobüs olabilir`);
      }
      const o = balance.filo.ikinciElFiyatOrani;
      let oran = cmd.ikinciEl ? range(w.rng, o.min, o.max) : 1;
      // İkinci elde kasa en düşük fiyata yetiyorsa, parası yeten bir otobüs bulunur (aralığın içinden)
      if (cmd.ikinciEl) { const yeni = otobusFiyati(cmd.otobusTipi, cmd.yakit, false); if (yeni * oran > f.kasa) oran = Math.max(o.min, f.kasa / yeni); }
      const fiyat = otobusFiyati(cmd.otobusTipi, cmd.yakit, cmd.ikinciEl, oran);
      if (f.kasa < fiyat) return hata(`Kasada yeterli para yok: en az ${Math.round(otobusFiyati(cmd.otobusTipi, cmd.yakit, cmd.ikinciEl, cmd.ikinciEl ? o.min : 1)).toLocaleString("tr-TR")} ₺ gerekiyor`);
      const b: Bus = {
        id: yeniId(w, "B"),
        plaka: yeniPlaka(w, f, cmd.sehirId),
        firmaId: f.id,
        tip: cmd.otobusTipi,
        yakit: cmd.yakit,
        durum: cmd.ikinciEl ? Math.round(range(w.rng, 55, 75)) : 100,
        sehirId: cmd.sehirId,
        toplamKm: 0,
        eklentiler: [],
      };
      post(f, w.dakika, "otobus-alim", -fiyat, `${busType(b.tip).ad} alındı`);
      w.otobusler.push(b);
      otobuseSoforAta(w, b);
      return { ok: true, id: b.id };
    }
    case "subeAc": {
      const f = firma(w, cmd.firmaId);
      if (!f) return hata("Firma bulunamadı");
      const c = w.sehirler[cmd.sehirId];
      if (!c) return hata("Bilinmeyen şehir");
      if (f.subeler.includes(c.id)) return hata("Bu şehirde zaten şube var");
      if (c.yurtDisi && f.subeler.length > 0 && !f.izinler.includes(c.ulke)) return hata(`${c.ulke} için önce uluslararası sefer izni al`);
      const fiyat = subeFiyati(w, f, c);
      if (f.kasa < fiyat) return hata("Kasada yeterli para yok");
      post(f, w.dakika, "sube-acilis", -fiyat, `${c.ad} şubesi açıldı`);
      f.subeler.push(c.id);
      return { ok: true };
    }
    case "seferAc": {
      const f = firma(w, cmd.firmaId);
      if (!f) return hata("Firma bulunamadı");
      const b = otobus(w, cmd.otobusId);
      if (!b || b.firmaId !== f.id) return hata("Otobüs bu firmanın değil");
      const d = cmd.duraklar;
      if (d.length < 2) return hata("En az kalkış ve varış şehri gerekir");
      if (d.length > 12) return hata("En fazla 12 durak olabilir");
      if (d.some((id) => !w.sehirler[id])) return hata("Bilinmeyen şehir");
      if (new Set(d).size !== d.length) return hata("Bir şehir aynı seferde iki kez olamaz");
      const feribotHatasi = feribotKuraliHatasi(w, d);
      if (feribotHatasi) return hata(feribotHatasi);
      const izinsiz = gerekenIzinler(w, d).filter((u) => !f.izinler.includes(u));
      if (izinsiz.length) return hata(`Uluslararası sefer izni gerekiyor: ${izinsiz.join(", ")} (Şubeler bölümünden alınır)`);
      if (!Number.isInteger(cmd.kalkisDk) || cmd.kalkisDk < w.dakika) return hata("Kalkış saati geçmişte");
      const m = otobusMusaitlik(w, b);
      if (m.sehirId !== d[0]) return hata(`Otobüs o saatte ${sehir(w, m.sehirId).ad} şehrinde olacak`);
      if (cmd.kalkisDk < m.enErkenDk) return hata(b.bakimBitisDk && b.bakimBitisDk > cmd.kalkisDk ? "Otobüs o saatte bakımda" : "Otobüs o saatte başka bir seferde");
      if (!b.soforId) return hata("Otobüsün şoförü yok: Personel bölümünden şoför ata");
      const ikram: IkramId = cmd.ikram ?? (b.hostesId ? "su" : "yok");
      if (ikram !== "yok" && !b.hostesId) return hata("İkram için otobüste host/hostes olmalı");
      const segmentKm = segmentler(w, d);
      const sinirlar = sinirNoktalari(w, d, segmentKm);
      const feribotSeg = feribotSegmentleri(w, d);
      const ek = { ekDk: sinirEkSureleri(segmentKm.length, sinirlar), feribot: feribotSeg };
      const t: Trip = {
        id: yeniId(w, "S"),
        firmaId: f.id,
        otobusId: b.id,
        duraklar: [...d],
        tur: seferTuru(w, d),
        kalkisDk: cmd.kalkisDk,
        hiz: cmd.hiz,
        ikram,
        durum: "satista",
        segmentKm,
        dolu: segmentKm.map(() => 0),
        biletler: [],
        segment: 0,
        segmentIlerlemeKm: 0,
        durakBeklemeKalanDk: 0,
        gelir: 0,
        gider: 0,
        planlananVarisDk: cmd.kalkisDk + tahminiSureDk(segmentKm, cmd.hiz, ek),
        surusDk: 0,
        yorgun: false,
        beklemeDk: 0,
        olayEtkisi: 0,
        olaylar: [],
      };
      if (sinirlar.length) t.sinirlar = sinirlar;
      if (feribotSeg.length) t.feribotSeg = feribotSeg;
      w.seferler.push(t);
      if (cmd.donus) {
        const bekleme = Math.max(balance.donusEnAzBeklemeDk, Math.round(cmd.donus.beklemeDk));
        const r = applyCommand(w, {
          tip: "seferAc", firmaId: f.id, otobusId: b.id, duraklar: [...d].reverse(),
          kalkisDk: t.planlananVarisDk + bekleme, hiz: cmd.hiz, ikram: cmd.ikram,
        });
        if (!r.ok) {
          // İkisi birlikte açılır ya da hiçbiri açılmaz.
          w.seferler.pop();
          return hata(`Dönüş seferi açılamadı: ${r.hata}`);
        }
        t.esSeferId = r.id;
        sefer(w, r.id!)!.esSeferId = t.id;
        return { ok: true, id: t.id, donusId: r.id };
      }
      return { ok: true, id: t.id };
    }
    case "seferIptal": {
      const f = firma(w, cmd.firmaId);
      const t = sefer(w, cmd.seferId);
      if (!f || !t || t.firmaId !== f.id) return hata("Sefer bulunamadı");
      if (t.durum !== "satista") return hata("Sadece kalkmamış sefer iptal edilebilir");
      const iade = t.biletler.reduce((s, x) => s + x.fiyat, 0);
      post(f, w.dakika, "iade", -iade, `Sefer iptali, ${t.biletler.length} bilet iade`);
      t.gelir -= iade;
      t.biletler = [];
      t.dolu = t.dolu.map(() => 0);
      t.durum = "iptal";
      return { ok: true };
    }
    case "fiyatKuraliEkle": {
      const f = firma(w, cmd.firmaId);
      if (!f) return hata("Firma bulunamadı");
      const k = cmd.kural;
      if (!(k.deger > 0)) return hata("Kural değeri pozitif olmalı");
      if (k.kademe !== "hat" && (k.deger < 0.3 || k.deger > 3)) return hata("Çarpan 0,3 ile 3 arasında olmalı");
      if (k.kademe === "hat" && (k.kapsam.nereden === undefined || k.kapsam.nereye === undefined)) {
        return hata("Hat fiyatı için nereden ve nereye gerekir");
      }
      const r: PriceRule = { ...k, kapsam: { ...k.kapsam }, id: yeniId(w, "K"), eklenmeSirasi: w.sonrakiId };
      f.fiyatKurallari.push(r);
      return { ok: true, id: r.id };
    }
    case "fiyatKuraliSil": {
      const f = firma(w, cmd.firmaId);
      if (!f) return hata("Firma bulunamadı");
      const n = f.fiyatKurallari.length;
      f.fiyatKurallari = f.fiyatKurallari.filter((r) => r.id !== cmd.kuralId);
      return f.fiyatKurallari.length < n ? { ok: true } : hata("Kural bulunamadı");
    }
    case "personelAl": {
      const f = firma(w, cmd.firmaId);
      const p = personelBul(w, cmd.personelId);
      if (!f || !p) return hata("Aday bulunamadı");
      if (p.firmaId !== null) return hata("Bu kişi başka bir yerde çalışıyor");
      p.firmaId = f.id;
      // Boş koltuğu olan ilk otobüse otomatik atanır
      const b = p.rol === "evrak" ? undefined : w.otobusler.find((x) => x.firmaId === f.id && (p.rol === "sofor" ? !x.soforId : !x.hostesId) && !otobusAktif(w, x.id));
      if (b) atama(p, b);
      return { ok: true, id: p.id };
    }
    case "personelCikar": {
      const p = personelBul(w, cmd.personelId);
      if (!p || p.firmaId !== cmd.firmaId) return hata("Çalışan bulunamadı");
      if (p.otobusId && otobusYolda(w, p.otobusId)) return hata("Otobüs yolda: çalışan otobüs varınca çıkarılabilir");
      personeliBirak(w, p);
      return { ok: true };
    }
    case "ikAyar": {
      const f = firma(w, cmd.firmaId);
      if (!f) return hata("Firma bulunamadı");
      const y = { ...(f.ik ?? IK_VARSAYILAN), ...cmd.ayar };
      if (!Number.isInteger(y.minYildiz) || y.minYildiz < 1 || y.minYildiz > 5) return hata("Yıldız 1-5 arası olmalı");
      f.ik = { acik: !!y.acik, minYildiz: y.minYildiz, hostes: !!y.hostes, yedek: !!y.yedek, iyilestir: !!y.iyilestir };
      return { ok: true };
    }
    case "otoKarar": {
      const f = firma(w, cmd.firmaId);
      if (!f) return hata("Firma bulunamadı");
      if (!(cmd.tur in OTO_KARAR_SECENEKLERI)) return hata("Bu karar otomatik yapılamaz");
      if (cmd.secim !== null && !OTO_KARAR_SECENEKLERI[cmd.tur].some((s) => s.id === cmd.secim)) return hata("Geçersiz seçim");
      f.otoKarar ??= {};
      if (cmd.secim === null) delete f.otoKarar[cmd.tur];
      else {
        f.otoKarar[cmd.tur] = cmd.secim;
        // Bekleyen aynı türdeki kartlar da hemen bu seçimle kapanır
        for (const k of w.kartlar.filter((x) => x.firmaId === f.id && x.tur === cmd.tur && !x.sinir && x.secenekler.some((s) => s.id === cmd.secim))) kartUygula(w, k, cmd.secim);
      }
      return { ok: true };
    }
    case "personelAta": {
      const p = personelBul(w, cmd.personelId);
      if (!p || p.firmaId !== cmd.firmaId) return hata("Çalışan bulunamadı");
      if (p.rol === "evrak" && cmd.otobusId) return hata("Evrak memuru otobüse atanmaz: bütün sınır kontrollerini merkezden yapar");
      const b = cmd.otobusId ? otobus(w, cmd.otobusId) : undefined;
      if (cmd.otobusId && (!b || b.firmaId !== cmd.firmaId)) return hata("Otobüs bulunamadı");
      if ((b?.id ?? undefined) === p.otobusId) { p.bekledigiOtobusId = undefined; return { ok: true }; }
      // Çalışanın otobüsü ya da hedef otobüs yoldaysa atama bekler: otobüs şehre varınca yapılır
      if ((p.otobusId && otobusYolda(w, p.otobusId)) || (b && otobusYolda(w, b.id))) {
        p.bekledigiOtobusId = b?.id ?? BOSA;
        return { ok: true, id: "bekliyor" };
      }
      ataSimdi(w, p, b);
      return { ok: true };
    }
    case "bakimYap": {
      const f = firma(w, cmd.firmaId);
      const b = otobus(w, cmd.otobusId);
      if (!f || !b || b.firmaId !== f.id) return hata("Otobüs bulunamadı");
      if (otobusAktif(w, b.id)) return hata("Açık seferi olan otobüs bakıma giremez");
      if (b.bakimBitisDk && b.bakimBitisDk > w.dakika) return hata("Otobüs zaten bakımda");
      if (!f.subeler.includes(b.sehirId)) return hata("Bakım sadece şubesi olan şehirde yapılır");
      const b2 = bakimBilgisi(b);
      if (b2.kayip < 1) return hata("Otobüs zaten bakımlı");
      if (f.kasa < b2.ucret) return hata("Kasada yeterli para yok");
      post(f, w.dakika, "bakim", -b2.ucret, `${b.id} bakımı`);
      b.bakimBitisDk = w.dakika + b2.sureDk;
      return { ok: true };
    }
    case "eklentiTak": {
      const f = firma(w, cmd.firmaId);
      const b = otobus(w, cmd.otobusId);
      if (!f || !b || b.firmaId !== f.id) return hata("Otobüs bulunamadı");
      const e = balance.eklentiler.find((x) => x.id === cmd.eklenti);
      if (!e) return hata("Bilinmeyen eklenti");
      if (b.eklentiler.includes(e.id)) return hata("Bu eklenti zaten takılı");
      if (b.bekleyenEklentiler?.includes(e.id)) return hata("Bu eklenti zaten sırada, otobüs varınca takılacak");
      // Yoldaki otobüse eklenti sıraya alınır: otobüs varınca takılır, parası o zaman ödenir
      if (otobusYolda(w, b.id)) {
        (b.bekleyenEklentiler ??= []).push(e.id);
        return { ok: true, id: "bekliyor" };
      }
      if (f.kasa < e.fiyat) return hata("Kasada yeterli para yok");
      post(f, w.dakika, "eklenti", -e.fiyat, `${b.plaka}: ${e.ad} takıldı`);
      b.eklentiler.push(e.id);
      return { ok: true };
    }
    case "eklentiIptal": {
      const b = otobus(w, cmd.otobusId);
      if (!b || b.firmaId !== cmd.firmaId) return hata("Otobüs bulunamadı");
      b.bekleyenEklentiler = (b.bekleyenEklentiler ?? []).filter((x) => x !== cmd.eklenti);
      if (!b.bekleyenEklentiler.length) delete b.bekleyenEklentiler;
      return { ok: true };
    }
    case "acenteAc": {
      const f = firma(w, cmd.firmaId);
      const c = w.sehirler[cmd.sehirId];
      if (!f || !c) return hata("Bulunamadı");
      if (f.subeler.includes(c.id)) return hata("Bu şehirde zaten şuben var");
      if (f.acenteler.includes(c.id)) return hata("Bu şehirde zaten acenten var");
      if (f.kasa < balance.acente.kurulus) return hata("Kasada yeterli para yok");
      post(f, w.dakika, "acente", -balance.acente.kurulus, `${c.ad} acentesi ile anlaşıldı`);
      f.acenteler.push(c.id);
      return { ok: true };
    }
    case "hatAc": {
      const f = firma(w, cmd.firmaId);
      if (!f) return hata("Firma bulunamadı");
      if (f.hatlar.some((h) => h.aktif && h.otobusId === cmd.otobusId)) return hata("Bu otobüs zaten tekrarlı bir hatta");
      const r = applyCommand(w, {
        tip: "seferAc", firmaId: f.id, otobusId: cmd.otobusId, duraklar: cmd.duraklar, kalkisDk: cmd.kalkisDk, hiz: cmd.hiz, ikram: cmd.ikram,
        donus: { beklemeDk: cmd.donusBeklemeDk },
      });
      if (!r.ok) return r;
      const h: Hat = {
        id: yeniId(w, "H"), otobusId: cmd.otobusId, duraklar: [...cmd.duraklar], hiz: cmd.hiz, ikram: sefer(w, r.id!)!.ikram,
        donusBeklemeDk: Math.max(balance.donusEnAzBeklemeDk, cmd.donusBeklemeDk), tekrarBeklemeDk: Math.max(balance.donusEnAzBeklemeDk, cmd.tekrarBeklemeDk),
        aktif: true, tur: 1,
      };
      f.hatlar.push(h);
      hataBagla(w, h, r.id!, r.donusId!);
      return { ok: true, id: h.id, donusId: r.donusId };
    }
    case "gorevTopla":
    case "gorevDegistir": {
      const f = firma(w, cmd.firmaId);
      if (!f) return hata("Firma bulunamadı");
      const h = cmd.tip === "gorevTopla" ? gorevTopla(w, f, cmd.gorevId) : gorevDegistir(w, f, cmd.gorevId);
      return h ? hata(h) : { ok: true };
    }
    case "personelZam": {
      const f = firma(w, cmd.firmaId);
      const p = personelBul(w, cmd.personelId);
      if (!f || !p || p.firmaId !== f.id) return hata("Çalışan bulunamadı");
      // %15 zam: moral +25. Maaş en fazla yıldızın taban maaşının 2 katı olabilir.
      const tavan = balance.personel.maas[p.rol][p.yildiz]! * 2;
      if (p.maas >= tavan) return hata("Maaşı zaten en üst seviyede");
      p.maas = Math.min(tavan, Math.round(p.maas * 1.15));
      p.moral = Math.min(100, p.moral + 25);
      return { ok: true };
    }
    case "hatKapat": {
      const f = firma(w, cmd.firmaId);
      const h = f?.hatlar.find((x) => x.id === cmd.hatId);
      if (!f || !h) return hata("Hat bulunamadı");
      h.aktif = false;
      return { ok: true };
    }
    case "kartSec": {
      const k = w.kartlar.find((x) => x.id === cmd.kartId);
      if (!k || k.firmaId !== cmd.firmaId) return hata("Bu olayın süresi doldu");
      if (!k.secenekler.some((s) => s.id === cmd.secenek)) return hata("Geçersiz seçim");
      kartUygula(w, k, cmd.secenek);
      return { ok: true };
    }
    case "sigortaSec": {
      const f = firma(w, cmd.firmaId);
      if (!f) return hata("Firma bulunamadı");
      if (!(cmd.sigorta in balance.sigorta)) return hata("Bilinmeyen sigorta");
      f.sigorta = cmd.sigorta;
      return { ok: true };
    }
    case "firmaUyku": {
      const f = firma(w, cmd.firmaId);
      if (!f || !f.insan) return hata("Firma bulunamadı");
      if (!!f.uyku === cmd.uyku) return { ok: true };
      if (cmd.uyku) {
        f.uyku = true;
        f.uykuBas = { dk: w.dakika, kasa: f.kasa };
        haberEkle(w, "firma", `${f.ad} çevrimdışı: sahibi dönene kadar maaş, faiz ve sigorta işlemez, banka beklemede`);
      } else {
        delete f.uyku;
        const b = f.uykuBas;
        delete f.uykuBas;
        const fark = b ? f.kasa - b.kasa : 0;
        const sure = b ? Math.round((w.dakika - b.dk) / 60) : 0;
        haberEkle(w, "firma", `${f.ad} geri döndü: yokken ${sure} oyun saati geçti, kasa ${fark >= 0 ? "+" : ""}${fark.toLocaleString("tr-TR")} ₺`);
      }
      return { ok: true };
    }
    case "firmaKimlik": {
      const f = firma(w, cmd.firmaId);
      if (!f) return hata("Firma bulunamadı");
      const h = kimlikHatasi(cmd.kimlik);
      if (h) return hata(h);
      const k = cmd.kimlik;
      f.kimlik = { renk: k.renk ?? f.kimlik.renk, serit: k.serit ?? f.kimlik.serit, sekil: k.sekil ?? f.kimlik.sekil, desen: k.desen ?? f.kimlik.desen, slogan: (k.slogan ?? f.kimlik.slogan).trim() };
      return { ok: true };
    }
    case "izinAl": {
      const f = firma(w, cmd.firmaId);
      if (!f) return hata("Firma bulunamadı");
      if (!Object.values(w.sehirler).some((c) => c.yurtDisi && c.ulke === cmd.ulke)) return hata("Bu ülkeye sefer yapılamaz");
      if (f.izinler.includes(cmd.ulke)) return hata("Bu ülkenin izni zaten var");
      const ucret = balance.yurtDisi.izinUcreti;
      if (f.kasa < ucret) return hata("Kasada yeterli para yok");
      post(f, w.dakika, "diger", -ucret, `${cmd.ulke} uluslararası sefer izni`);
      f.izinler.push(cmd.ulke);
      return { ok: true };
    }
    case "sinirKontrol": {
      const f = firma(w, cmd.firmaId);
      const k = w.kartlar.find((x) => x.id === cmd.kartId);
      if (!f || !k || k.firmaId !== f.id || !k.sinir) return hata("Kontrol bulunamadı");
      const t = sefer(w, k.seferId);
      w.kartlar = w.kartlar.filter((x) => x !== k);
      if (!t) return hata("Sefer bulunamadı");
      if (t.kartId === k.id) t.kartId = undefined;
      const red = [...new Set(cmd.reddedilen.filter((i) => Number.isInteger(i) && i >= 0 && i < k.sinir!.yolcular.length))];
      const r = sinirKarari(w, t, f, k.sinir, red);
      return { ok: true, id: r.kacan === 0 && r.yanlis === 0 ? "hatasiz" : `${r.kacan}-${r.yanlis}` };
    }
    default:
      if (BORSA_KOMUTLARI.has(cmd.tip)) return borsaKomutu(w, cmd as BorsaKomutu);
      if (REKLAM_KOMUTLARI.has(cmd.tip)) return reklamKomutu(w, cmd as ReklamKomutu);
      return hata("Bilinmeyen komut");
  }
}

function hataBagla(w: World, h: Hat, gidisId: string, donusId: string): void {
  const g = sefer(w, gidisId)!, d = sefer(w, donusId)!;
  g.hatId = h.id; g.hatYon = "gidis";
  d.hatId = h.id; d.hatYon = "donus";
}

/** Tekrarlı hattın gidişi kalkınca bir sonraki tur (gidiş + dönüş) açılır; böylece biletler bir tur önceden satılır. */
function hattiSurdur(w: World, t: Trip): void {
  if (!t.hatId || t.hatYon !== "gidis") return;
  const f = firma(w, t.firmaId)!;
  const h = f.hatlar.find((x) => x.id === t.hatId);
  if (!h?.aktif) return;
  const don = t.esSeferId ? sefer(w, t.esSeferId) : undefined;
  if (!don) return;
  // Bu tur rötarlı kalktıysa sonraki tur o kadar geç planlanır: rötar turdan tura taşınmaz, yeni biletler gerçek saate satılır
  const rotar = Math.max(0, w.dakika - t.kalkisDk);
  const r = applyCommand(w, {
    tip: "seferAc", firmaId: f.id, otobusId: h.otobusId, duraklar: h.duraklar, kalkisDk: don.planlananVarisDk + rotar + h.tekrarBeklemeDk,
    hiz: h.hiz, ikram: h.ikram, donus: { beklemeDk: h.donusBeklemeDk },
  });
  if (r.ok) {
    h.tur++;
    hataBagla(w, h, r.id!, r.donusId!);
  } else {
    h.aktif = false;
    if (f.insan) haberEkle(w, "firma", `${f.ad}: ${h.duraklar.map((id) => sehir(w, id).ad).join("-")} hattı durdu (${r.hata})`);
  }
}

const BOSA = "-";

function otobusYolda(w: World, otobusId: string): boolean {
  return w.seferler.some((t) => t.otobusId === otobusId && t.durum === "yolda");
}

function ataSimdi(w: World, p: Personel, b: Bus | undefined): void {
  p.bekledigiOtobusId = undefined;
  const eski = p.otobusId ? otobus(w, p.otobusId) : undefined;
  if (eski?.soforId === p.id) eski.soforId = undefined;
  if (eski?.hostesId === p.id) eski.hostesId = undefined;
  p.otobusId = undefined;
  if (b) {
    const yerindeki = personelBul(w, p.rol === "sofor" ? b.soforId : b.hostesId);
    if (yerindeki) yerindeki.otobusId = undefined;
    atama(p, b);
  }
}

/** Bekleyen ekip atamaları: ilgili otobüsler artık yolda değilse yapılır. */
/** Sıradaki eklentiler: otobüs yolda değilse takılır (para yetmezse sırada bekler). */
function bekleyenEklentiler(w: World): void {
  for (const b of w.otobusler) {
    if (!b.bekleyenEklentiler?.length || otobusYolda(w, b.id)) continue;
    const f = firma(w, b.firmaId);
    if (!f) continue;
    for (const id of [...b.bekleyenEklentiler]) {
      const e = balance.eklentiler.find((x) => x.id === id);
      if (!e || b.eklentiler.includes(id)) { b.bekleyenEklentiler = b.bekleyenEklentiler.filter((x) => x !== id); continue; }
      if (f.kasa < e.fiyat) continue;
      post(f, w.dakika, "eklenti", -e.fiyat, `${b.plaka}: ${e.ad} takıldı (sıradaydı)`);
      b.eklentiler.push(id);
      b.bekleyenEklentiler = b.bekleyenEklentiler.filter((x) => x !== id);
    }
    if (!b.bekleyenEklentiler.length) delete b.bekleyenEklentiler;
  }
}

function bekleyenAtamalar(w: World): void {
  for (const p of w.personel) {
    if (!p.bekledigiOtobusId || !p.firmaId) continue;
    const b = p.bekledigiOtobusId === BOSA ? undefined : otobus(w, p.bekledigiOtobusId);
    if (p.bekledigiOtobusId !== BOSA && (!b || b.firmaId !== p.firmaId)) { p.bekledigiOtobusId = undefined; continue; }
    if ((p.otobusId && otobusYolda(w, p.otobusId)) || (b && otobusYolda(w, b.id))) continue;
    ataSimdi(w, p, b);
  }
}

function otobusAktif(w: World, otobusId: string): boolean {
  return w.seferler.some((t) => t.otobusId === otobusId && (t.durum === "satista" || t.durum === "yolda"));
}

function atama(p: { id: string; rol: string; otobusId?: string }, b: Bus): void {
  p.otobusId = b.id;
  if (p.rol === "sofor") b.soforId = p.id;
  else b.hostesId = p.id;
}

/** Bakım ücreti ve süresi (otobüs fiyatıyla ölçeklenir). */
export function bakimBilgisi(b: Bus): { kayip: number; ucret: number; sureDk: number } {
  const k = balance.bakim;
  const kayip = Math.max(0, 100 - b.durum);
  const olcek = busType(b.tip).fiyatYeni / 140_000;
  return {
    kayip,
    ucret: Math.round(kayip * k.puanBasinaTl * olcek),
    sureDk: Math.min(k.maxDk, Math.round(k.sabitDk + kayip * k.puanBasinaDk)),
  };
}

// ---------------------------------------------------------------- satış

function etkinlikVar(w: World, sehirId: string, g: number): boolean {
  return w.etkinlikler.some((e) => e.sehirId === sehirId && e.gun === g);
}

function ciftKm(t: Trip, i: number, j: number): number {
  let s = 0;
  for (let k = i; k < j; k++) s += t.segmentKm[k]!;
  return s;
}

/** Seferin i→j durakları arası bilet fiyatı. */
export function seferBiletFiyati(w: World, t: Trip, i: number, j: number, memurAyari = 0): number {
  const f = firma(w, t.firmaId)!;
  const b = otobus(w, t.otobusId)!;
  const g = gun(t.kalkisDk);
  const nereden = t.duraklar[i]!;
  const nereye = t.duraklar[j]!;
  return biletFiyati(
    {
      nereden,
      nereye,
      km: ciftKm(t, i, j),
      tur: t.tur,
      koltukCarpani: busType(b.tip).biletCarpani,
      yurtDisi: sehir(w, nereden).yurtDisi || sehir(w, nereye).yurtDisi,
      bayram: bayram(g) !== null,
      haftaSonu: haftaSonuMu(g),
      etkinlikVarista: etkinlikVar(w, nereye, g),
      memurAyari,
    },
    f.fiyatKurallari,
  );
}

function teklif(w: World, t: Trip, i: number, j: number): Offer {
  const f = firma(w, t.firmaId)!;
  const b = otobus(w, t.otobusId)!;
  const km = ciftKm(t, i, j);
  const direktKm = roadKm(sehir(w, t.duraklar[i]!), sehir(w, t.duraklar[j]!));
  const araDurak = j - i - 1;
  const sureOrani = (km + araDurak * (balance.filo.durakBeklemeDk / 60) * balance.filo.seyirHiziKmSa) / direktKm;
  const konfor = konforPuani(b);
  return {
    fiyat: seferBiletFiyati(w, t, i, j),
    // Donanımlı otobüse yolcu biraz daha fazla ödemeye razıdır.
    referansFiyat: tabanFiyat({ km: direktKm, tur: "normal", koltukCarpani: 1 }) * (1 + konfor * 0.5),
    puan: f.puan,
    koltukCarpani: busType(b.tip).biletCarpani + konfor,
    sureOrani,
    pazarlama: pazarlamaFaydasi(w, f, t.duraklar[i]!, b),
  };
}

/** Bir seferin i→j için beklenen toplam satışı (bütün satış penceresi boyunca). */
export function beklenenSatis(w: World, t: Trip, i: number, j: number): number {
  const a = sehir(w, t.duraklar[i]!);
  const bSehir = sehir(w, t.duraklar[j]!);
  const g = gun(t.kalkisDk);
  const km = roadKm(a, bSehir);
  let havuz = gunlukHavuz(a, bSehir, km) * takvimCarpani(g, bSehir, etkinlikVar(w, bSehir.id, g)) * saatCarpani(t.kalkisDk, km);
  havuz /= GUNLUK_DILIM;
  const f = firma(w, t.firmaId)!;
  havuz *= satisKanaliCarpani(f, a.id);

  const rakipler: { t: Trip; i: number; j: number }[] = [];
  for (const r of w.seferler) {
    if (r.durum !== "satista" || Math.abs(r.kalkisDk - t.kalkisDk) > RAKIP_PENCERE_DK) continue;
    const ri = r.duraklar.indexOf(a.id);
    const rj = r.duraklar.indexOf(bSehir.id);
    if (ri >= 0 && rj > ri) rakipler.push({ t: r, i: ri, j: rj });
  }
  const offers = rakipler.map((x) => teklif(w, x.t, x.i, x.j));
  const p = paylar(offers);
  const k = rakipler.findIndex((x) => x.t === t);
  return k < 0 ? 0 : havuz * p[k]!;
}

function bosKoltuk(w: World, t: Trip, i: number, j: number): number {
  const kap = busType(otobus(w, t.otobusId)!.tip).koltuk;
  let enAz = kap;
  for (let k = i; k < j; k++) enAz = Math.min(enAz, kap - t.dolu[k]!);
  return enAz;
}

function satisAdimi(w: World, t: Trip): void {
  const pencere = balance.bilet.satisAcilisDk;
  const acilis = t.kalkisDk - pencere;
  if (w.dakika < acilis) return;
  const gecen = w.dakika - acilis;
  const oran = satisOrani(pencere, gecen, gecen + 1);
  if (oran <= 0) return;
  const f = firma(w, t.firmaId)!;
  const gelmeyen = (balance.bilet.gelmeyenOran.min + balance.bilet.gelmeyenOran.max) / 2;
  const n = t.duraklar.length;
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const beklenen = beklenenSatis(w, t, i, j) * oran;
      let adet = poisson(w.rng, beklenen);
      adet = Math.min(adet, bosKoltuk(w, t, i, j));
      if (adet <= 0) continue;
      const fiyat = seferBiletFiyati(w, t, i, j);
      for (let a = 0; a < adet; a++) {
        t.biletler.push({ binis: i, inis: j, fiyat, gelmeyecek: chance(w.rng, gelmeyen) });
      }
      for (let k = i; k < j; k++) t.dolu[k]! += adet;
      const tutar = post(f, w.dakika, "bilet", fiyat * adet, `${sehir(w, t.duraklar[i]!).ad}-${sehir(w, t.duraklar[j]!).ad} ${adet} bilet`);
      t.gelir += tutar;
      if (satisKanali(f, t.duraklar[i]!) === "acente") {
        t.gelir += post(f, w.dakika, "acente", -tutar * balance.acente.komisyon, `${sehir(w, t.duraklar[i]!).ad} acente komisyonu`);
      }
    }
  }
}

// ---------------------------------------------------------------- yolculuk

function yolAdimi(w: World, t: Trip): void {
  const f = firma(w, t.firmaId)!;
  const b = otobus(w, t.otobusId)!;
  if (t.kartId) return; // oyuncunun kararı bekleniyor
  if (t.beklemeDk > 0) {
    t.beklemeDk--;
    return;
  }
  if (t.durakBeklemeKalanDk > 0) {
    t.durakBeklemeKalanDk--;
    return;
  }
  const segKm = t.segmentKm[t.segment]!;
  if (t.feribotSeg?.includes(t.segment)) {
    // Hazar feribotu: otobüs gemide, şoför dinlenir, yakıt harcanmaz
    if (t.segmentIlerlemeKm === 0) feribotUcreti(w, t, f);
    t.segmentIlerlemeKm = Math.min(segKm, t.segmentIlerlemeKm + segKm / balance.yurtDisi.feribotSuresiDk);
    t.surusDk = 0;
    t.yorgun = false;
    if (t.segmentIlerlemeKm >= segKm - 1e-9) segmentBitti(w, t, f, b);
    return;
  }
  molaKontrol(w, t, f, (o) => yeniId(w, o));
  if (t.kartId || t.beklemeDk > 0) return;
  const hava = havaEtkisi(w, t);
  const v = (balance.filo.seyirHiziKmSa * HIZ[t.hiz].hiz * hava.hiz) / 60;
  let km = Math.min(v, segKm - t.segmentIlerlemeKm);
  // Sınır kapısına gelince orada durur
  const sinir = t.sinirlar?.find((x) => x.seg === t.segment && !x.gecildi);
  let sinirda = false;
  if (sinir && t.segmentIlerlemeKm + km >= sinir.km) { km = Math.max(0, sinir.km - t.segmentIlerlemeKm); sinirda = true; }
  t.segmentIlerlemeKm += km;
  t.surusDk++;
  b.toplamKm += km;
  b.durum = Math.max(0, b.durum - km * balance.bakim.kmBasinaKayip);

  const y = balance.yakit[b.yakit];
  const ekBakim = b.eklentiler.reduce((s, e) => s + eklenti(e).bakimTlPerKm, 0);
  const hgs = b.eklentiler.includes("hgs") ? 0.9 : 1;
  const gider =
    (km / 100) * y.litrePer100Km * y.litreFiyat * w.yakitCarpani[b.yakit] * HIZ[t.hiz].yakit +
    km * (balance.gider.bakimTlPerKm + ekBakim) +
    km * balance.gider.yolUcretiTlPerKm * hgs;
  // Kuruş birikimini kaybetmemek için gider sefer üzerinde biriktirilir, durakta deftere işlenir.
  t.gider += gider;

  if (sinirda) { sinirGecisi(w, t, sinir!, f, (o) => yeniId(w, o)); return; }
  const olay = w.olaylarKapali ? null : dakikaOlayi(w.rng, surusBaglami(w, t, b, hava.kaza), km);
  if (olay) olayBaslat(w, t, olay, (o) => yeniId(w, o));

  if (t.segmentIlerlemeKm >= segKm - 1e-9) segmentBitti(w, t, f, b);
}

function segmentBitti(w: World, t: Trip, f: Company, b: Bus): void {
  t.segment++;
  t.segmentIlerlemeKm = 0;
  b.sehirId = t.duraklar[t.segment]!;
  if (t.segment >= t.duraklar.length - 1) seferBitir(w, t, f);
  else t.durakBeklemeKalanDk = balance.filo.durakBeklemeDk;
}

function seferBitir(w: World, t: Trip, f: Company): void {
  const yakitBakimYol = post(f, w.dakika, "yakit", -t.gider, `Sefer ${t.id} yakıt, bakım ve yol`);
  t.gider = -yakitBakimYol + ikramMaliyeti(t.ikram, t.biletler.filter((x) => !x.gelmeyecek).length);
  sadakatMaliyeti(w, f, t);
  t.durum = "tamamlandi";
  t.varisDk = w.dakika;
  const sofor = w.personel.find((p) => p.id === t.soforId);
  if (sofor) sofor.surus = { dk: t.surusDk, bitisDk: w.dakika };
  f.tasinanYolcu += t.biletler.filter((x) => !x.gelmeyecek).length;
  puanIsle(w, f, t, otobus(w, t.otobusId)!);
  seferGorevleri(w, f, t);
  const h = t.hatId ? f.hatlar.find((x) => x.id === t.hatId) : undefined;
  if (h) {
    h.yolcu = (h.yolcu ?? 0) + t.biletler.filter((x) => !x.gelmeyecek).length;
    h.gelir = (h.gelir ?? 0) + t.gelir;
    h.net = (h.net ?? 0) + t.gelir - t.gider;
    hatBakimi(w, f, otobus(w, t.otobusId)!);
  }
  t.ozet = { bilet: t.biletler.length, yolcu: t.biletler.filter((x) => !x.gelmeyecek).length };
  t.biletler = [];
}

/** Tekrarlı hattaki otobüs hiç boş kalmadığı için durum %60'ın altına inince durakta hızlı servis bakımı yapılır (%25 pahalı, beklemeden). */
function hatBakimi(w: World, f: Company, b: Bus): void {
  if (b.durum >= 60) return;
  const ucret = Math.round(bakimBilgisi(b).ucret * 1.25);
  if (f.kasa < ucret) {
    if (f.insan) haberEkle(w, "firma", `${f.ad}: ${b.plaka} hatta yıprandı (durum %${Math.round(b.durum)}) ama kasada bakım parası yok`);
    return;
  }
  post(f, w.dakika, "bakim", -ucret, `${b.plaka} hat hızlı servis bakımı`);
  b.durum = 100;
}

function kalkis(w: World, t: Trip): void {
  const f = firma(w, t.firmaId)!;
  const b = otobus(w, t.otobusId)!;
  if (!b.soforId) {
    // Şoförsüz otobüs kalkamaz: sefer iptal, biletler iade, puan düşer.
    const iade = t.biletler.reduce((s, x) => s + x.fiyat, 0);
    post(f, w.dakika, "iade", -iade, `Şoför yok, sefer ${t.id} iptal`);
    t.gelir -= iade;
    t.biletler = [];
    t.dolu = t.dolu.map(() => 0);
    t.durum = "iptal";
    f.puan = Math.max(1, f.puan - 0.1);
    if (f.insan) haberEkle(w, "firma", `${f.ad}: şoför olmadığı için ${sehir(w, t.duraklar[0]!).ad} seferi iptal edildi`);
    return;
  }
  t.soforId = b.soforId;
  t.hostesId = b.hostesId;
  const ikram = t.hostesId ? t.ikram : "yok";
  t.ikram = ikram;
  const yolcu = t.biletler.filter((x) => !x.gelmeyecek).length;
  const ik = ikramMaliyeti(ikram, yolcu);
  if (ik > 0) post(f, w.dakika, "ikram", -ik, `Sefer ${t.id} ikram (${yolcu} yolcu)`);
  t.durum = "yolda";
  t.segment = 0;
  t.segmentIlerlemeKm = 0;
  // Şoför önceki seferden mola süresi kadar dinlenmeden çıkıyorsa direksiyon süresi kaldığı yerden sayılır
  const sofor = w.personel.find((p) => p.id === t.soforId);
  t.surusDk = sofor?.surus && w.dakika - sofor.surus.bitisDk < balance.olay.molaDk ? sofor.surus.dk : 0;
  hattiSurdur(w, t);
}

/** Simülasyonu 1 oyun dakikası ilerletir. */
export function step(w: World): void {
  w.dakika++;
  if (w.dakika % 1440 === 0) { gorevGunBasi(w); borsaGunBasi(w); reklamGunBasi(w); }
  if (w.dakika % 60 === 0) borsaSaatlik(w);
  ekonomiAdimi(w, (o) => yeniId(w, o));
  if (w.dakika % 10 === 0) for (const f of w.firmalar) if (f.insan) gorevleriGuncelle(w, f);
  if (w.dakika % 1440 === 0) {
    havaUret(w);
    sigortaPrimi(w);
    personelTransferi(w);
    bankaKurtarma(w);
    // Eski biten seferler arşivden düşer (listeler ve hesaplar hızlı kalsın): botlarda 3, oyuncularda 10 gün
    const insan = new Set(w.firmalar.filter((f) => f.insan).map((f) => f.id));
    w.seferler = w.seferler.filter((t) => (t.durum !== "tamamlandi" && t.durum !== "iptal") || (t.varisDk ?? t.kalkisDk) > w.dakika - (insan.has(t.firmaId) ? 10 : 3) * 1440);
  }
  // Botların biten seferlerinden yalnızca son 10'u tutulur (kararları için yeter; kayıt küçük kalır).
  if (w.dakika % 360 === 0) arsivBuda(w);
  botAdimi(w);
  kartZamanAsimi(w);
  bekleyenAtamalar(w);
  bekleyenEklentiler(w);
  // İş ilanı her oyun saatinde tamamlanır: işe alınan ya da rakiplerin kaptığı adayın yerine yenisi gelir
  if (w.dakika % 60 === 0) adaylariTamamla(w, (o) => yeniId(w, o));
  ikAdimi(w);
  iflasKontrol(w);
  for (const b of w.otobusler) {
    if (b.bakimBitisDk !== undefined && w.dakika >= b.bakimBitisDk) {
      b.durum = 100;
      b.bakimBitisDk = undefined;
    }
  }
  for (const t of w.seferler) {
    if (t.durum === "satista") {
      if (w.dakika >= t.kalkisDk) {
        // Önceki seferi rötar yaptıysa otobüs gelene kadar beklenir (bu seferin de rötarı olur).
        const mesgul = w.seferler.some((x) => x !== t && x.otobusId === t.otobusId && x.durum === "yolda");
        if (!mesgul) kalkis(w, t);
      }
      else satisAdimi(w, t);
    } else if (t.durum === "yolda") {
      yolAdimi(w, t);
    }
  }
}

export function run(w: World, dakika: number): void {
  for (let i = 0; i < dakika; i++) step(w);
}

export interface SeferTaslagi {
  firmaId: string;
  otobusId: string;
  duraklar: string[];
  kalkisDk: number;
  hiz: SpeedRule;
  ikram?: IkramId;
}

export interface GiseTahmini {
  km: number;
  sureDk: number;
  tur: TripKind;
  /** Beklenen toplam yolcu (kapasiteyle sınırlı). */
  beklenen: number;
  /** %90 olasılıkla satışın düşeceği aralık. */
  min: number;
  max: number;
  /** Uçtan uca bilet fiyatı. */
  fiyat: number;
}

/**
 * Gişe tahmini: henüz açılmamış bir seferin kaç yolcu bulacağı. Satışlar rastgele (Poisson) geldiği için
 * tek sayı değil %90 aralık verilir. Satış penceresinin sadece kalan kısmı hesaba katılır.
 */
export function giseTahmini(w: World, s: SeferTaslagi): GiseTahmini | null {
  if (s.duraklar.length < 2) return null;
  const seg = segmentler(w, s.duraklar);
  const km = seg.reduce((a, x) => a + x, 0);
  const tur = seferTuru(w, s.duraklar);
  const sureDk = tahminiSureDk(seg, s.hiz, seferEki(w, s.duraklar, seg));
  const b = otobus(w, s.otobusId);
  if (!b) return { km, sureDk, tur, beklenen: 0, min: 0, max: 0, fiyat: 0 };
  const sahte: Trip = {
    id: "__tahmin", firmaId: s.firmaId, otobusId: b.id, duraklar: s.duraklar, tur, kalkisDk: s.kalkisDk, hiz: s.hiz,
    ikram: s.ikram ?? "yok", durum: "satista", segmentKm: seg, dolu: seg.map(() => 0), biletler: [], segment: 0,
    segmentIlerlemeKm: 0, durakBeklemeKalanDk: 0, gelir: 0, gider: 0,
    planlananVarisDk: 0, surusDk: 0, yorgun: false, beklemeDk: 0, olayEtkisi: 0, olaylar: [],
  };
  w.seferler.push(sahte);
  let ortalama = 0, fiyat = 0;
  try {
    for (let i = 0; i < s.duraklar.length - 1; i++) for (let j = i + 1; j < s.duraklar.length; j++) ortalama += beklenenSatis(w, sahte, i, j);
    fiyat = seferBiletFiyati(w, sahte, 0, s.duraklar.length - 1);
  } finally {
    w.seferler.pop();
  }
  const pencere = balance.bilet.satisAcilisDk;
  ortalama *= satisOrani(pencere, Math.max(0, w.dakika - (s.kalkisDk - pencere)), pencere);
  const kap = busType(b.tip).koltuk;
  const yay = 1.645 * Math.sqrt(ortalama) + ortalama * 0.05;
  return {
    km, sureDk, tur, fiyat,
    beklenen: Math.min(kap, ortalama),
    min: Math.max(0, Math.min(kap, Math.floor(ortalama - yay))),
    max: Math.min(kap, Math.ceil(ortalama + yay)),
  };
}

/** Bir şehirde biletin nereden satıldığı: kendi şuben, acente ya da sadece internet. */
export function satisKanali(f: Company, sehirId: string): "sube" | "acente" | "internet" {
  if (f.subeler.includes(sehirId)) return "sube";
  if (f.acenteler.includes(sehirId)) return "acente";
  return "internet";
}

export function satisKanaliCarpani(f: Company, sehirId: string): number {
  const k = satisKanali(f, sehirId);
  return k === "sube" ? 1 : k === "acente" ? balance.acente.talepCarpani : balance.sube.subesizTalepCarpani;
}

/**
 * Sefer planı: her durağa tahmini varış ve oradan kalkış dakikası (molalar ve durak beklemesi dahil).
 * Son durağın kalkışı yoktur. tahminiSureDk ile aynı kuralları kullanır.
 */
export function durakSaatleri(segmentKm: number[], hiz: SpeedRule, kalkisDk: number, ek?: SureEki): { varisDk: number; kalkisDk?: number }[] {
  const v = (balance.filo.seyirHiziKmSa * HIZ[hiz].hiz) / 60;
  const feribot = new Set(ek?.feribot ?? []);
  const out: { varisDk: number; kalkisDk?: number }[] = [{ varisDk: kalkisDk, kalkisDk }];
  let saat = kalkisDk, surus = 0;
  segmentKm.forEach((km, i) => {
    if (feribot.has(i)) {
      saat += balance.yurtDisi.feribotSuresiDk;
      surus = 0;
    } else {
      const dk = km / v;
      const onceki = Math.floor(surus / balance.olay.molaSurusDk);
      surus += dk;
      saat += dk + (Math.floor(surus / balance.olay.molaSurusDk) - onceki) * balance.olay.molaDk;
    }
    saat += ek?.ekDk?.[i] ?? 0;
    const son = i === segmentKm.length - 1;
    out.push({ varisDk: Math.ceil(saat), kalkisDk: son ? undefined : Math.ceil(saat) + balance.filo.durakBeklemeDk });
    if (!son) saat += balance.filo.durakBeklemeDk;
  });
  return out;
}

/** Arayüz için sefer özeti: satılan bilet, kapasite, uçtan uca bilet fiyatı, varış saati. */
export function seferOzeti(w: World, t: Trip): { bilet: number; kapasite: number; fiyat: number; varisDk: number } {
  const b = otobus(w, t.otobusId);
  const kapasite = b ? busType(b.tip).koltuk : 0;
  const bilet = t.ozet?.bilet ?? t.biletler.length;
  const fiyat = t.durum === "satista" || t.durum === "yolda" ? seferBiletFiyati(w, t, 0, t.duraklar.length - 1) : 0;
  const varisDk = t.varisDk ?? Math.max(t.planlananVarisDk, w.dakika + (t.durum === "yolda" ? t.beklemeDk : 0));
  return { bilet, kapasite, fiyat, varisDk };
}

function arsivBuda(w: World): void {
  const bot = new Set(w.firmalar.filter((f) => !f.insan).map((f) => f.id));
  const sayac = new Map<string, number>();
  const tut = new Set<Trip>();
  for (let i = w.seferler.length - 1; i >= 0; i--) {
    const t = w.seferler[i]!;
    if (t.durum !== "tamamlandi" && t.durum !== "iptal") { tut.add(t); continue; }
    const n = sayac.get(t.firmaId) ?? 0;
    if (n < (bot.has(t.firmaId) ? 10 : 80)) tut.add(t);
    sayac.set(t.firmaId, n + 1);
  }
  if (tut.size !== w.seferler.length) w.seferler = w.seferler.filter((t) => tut.has(t));
}

const HARF: Record<string, string> = { Ç: "C", Ğ: "G", İ: "I", Ö: "O", Ş: "S", Ü: "U" };
/** Firma adının baş harfleri (en az 2, en fazla 3 harf). */
export function firmaHarfleri(ad: string): string {
  const harfler = ad.toLocaleUpperCase("tr").replace(/[ÇĞİÖŞÜ]/g, (h) => HARF[h] ?? h).replace(/[^A-Z ]/g, "").split(/\s+/).filter(Boolean);
  let s = harfler.map((k) => k[0]).join("").slice(0, 3);
  if (s.length < 2) s = (harfler[0] ?? "OT").slice(0, 2).padEnd(2, "X");
  return s;
}

/** Yeni otobüs plakası: teslim şehrinin plaka kodu + firma harfleri + sıra numarası (ör. 34 KT 101). */
export function yeniPlaka(w: World, f: Company, sehirId: string): string {
  sehirId = w.sehirler[sehirId]?.il ?? sehirId;
  const kod = /^\d+$/.test(sehirId) ? sehirId.padStart(2, "0") : sehirId.slice(0, 2);
  const harf = firmaHarfleri(f.ad);
  const kullanilan = new Set(w.otobusler.map((b) => b.plaka));
  for (let n = 101; ; n++) {
    const p = `${kod} ${harf} ${n}`;
    if (!kullanilan.has(p)) return p;
  }
}

/** Otobüs şu an ne yapıyor? */
export function otobusDurumu(w: World, b: Bus): "bakimda" | "yolda" | "planli" | "bosta" {
  if (b.bakimBitisDk !== undefined) return "bakimda";
  let planli = false;
  for (const t of w.seferler) {
    if (t.otobusId !== b.id) continue;
    if (t.durum === "yolda") return "yolda";
    if (t.durum === "satista") planli = true;
  }
  return planli ? "planli" : "bosta";
}
