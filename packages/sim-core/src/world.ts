import { balance, busType, loadAllCities, type BusTypeId, type City, type FuelType, type TripKind } from "@otobus/data";
import { bayram, gun, haftaSonuMu } from "./calendar.js";
import { gunlukHavuz, paylar, satisOrani, takvimCarpani, type Offer } from "./demand.js";
import { roadKm } from "./geo.js";
import { post } from "./ledger.js";
import { biletFiyati, tabanFiyat } from "./pricing.js";
import { chance, createRng, poisson, range } from "./rng.js";
import type { Bus, Company, PriceRule, SpeedRule, Trip, World } from "./types.js";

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
  return {
    surum: 1,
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
  };
}

function yeniId(w: World, onek: string): string {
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
  | { tip: "firmaKur"; ad: string; insan: boolean; ilkSube: string }
  | { tip: "otobusAl"; firmaId: string; otobusTipi: BusTypeId; yakit: FuelType; ikinciEl: boolean; sehirId: string }
  | { tip: "subeAc"; firmaId: string; sehirId: string }
  | { tip: "seferAc"; firmaId: string; otobusId: string; duraklar: string[]; kalkisDk: number; hiz: SpeedRule }
  | { tip: "seferIptal"; firmaId: string; seferId: string }
  | { tip: "fiyatKuraliEkle"; firmaId: string; kural: Omit<PriceRule, "id" | "eklenmeSirasi"> }
  | { tip: "fiyatKuraliSil"; firmaId: string; kuralId: string };

export type Result = { ok: true; id?: string } | { ok: false; hata: string };

const hata = (m: string): Result => ({ ok: false, hata: m });

export function subeFiyati(w: World, f: Company, c: City): number {
  if (f.subeler.length === 0) return 0; // ilk şube her zaman ücretsiz
  const s = balance.sube;
  if (c.yurtDisi) return s.yurtDisi;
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
export function tahminiSureDk(segmentKm: number[], hiz: SpeedRule): number {
  const v = (balance.filo.seyirHiziKmSa * HIZ[hiz].hiz) / 60;
  const yol = segmentKm.reduce((s, k) => s + k, 0) / v;
  return Math.ceil(yol + Math.max(0, segmentKm.length - 1) * balance.filo.durakBeklemeDk);
}

/** Otobüsün bir sonraki seferi için nerede ve en erken ne zaman müsait olacağı. */
export function otobusMusaitlik(w: World, b: Bus): { sehirId: string; enErkenDk: number } {
  const aktif = w.seferler.filter((t) => t.otobusId === b.id && (t.durum === "satista" || t.durum === "yolda"));
  if (aktif.length === 0) return { sehirId: b.sehirId, enErkenDk: w.dakika };
  const son = aktif.reduce((a, t) => (t.kalkisDk > a.kalkisDk ? t : a));
  return {
    sehirId: son.duraklar[son.duraklar.length - 1]!,
    enErkenDk: son.kalkisDk + tahminiSureDk(son.segmentKm, son.hiz) + DONUS_ARASI_DK,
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
      };
      w.firmalar.push(f);
      return { ok: true, id: f.id };
    }
    case "otobusAl": {
      const f = firma(w, cmd.firmaId);
      if (!f) return hata("Firma bulunamadı");
      if (!f.subeler.includes(cmd.sehirId)) return hata("Otobüs sadece şubesi olan bir şehre teslim edilir");
      if (w.otobusler.filter((b) => b.firmaId === f.id).length >= balance.filo.maxOtobus) {
        return hata(`En fazla ${balance.filo.maxOtobus} otobüs olabilir`);
      }
      const o = balance.filo.ikinciElFiyatOrani;
      const oran = cmd.ikinciEl ? range(w.rng, o.min, o.max) : 1;
      const fiyat = otobusFiyati(cmd.otobusTipi, cmd.yakit, cmd.ikinciEl, oran);
      if (f.kasa < fiyat) return hata("Kasada yeterli para yok");
      const b: Bus = {
        id: yeniId(w, "B"),
        firmaId: f.id,
        tip: cmd.otobusTipi,
        yakit: cmd.yakit,
        durum: cmd.ikinciEl ? Math.round(range(w.rng, 55, 75)) : 100,
        sehirId: cmd.sehirId,
        toplamKm: 0,
      };
      post(f, w.dakika, "otobus-alim", -fiyat, `${busType(b.tip).ad} alındı`);
      w.otobusler.push(b);
      return { ok: true, id: b.id };
    }
    case "subeAc": {
      const f = firma(w, cmd.firmaId);
      if (!f) return hata("Firma bulunamadı");
      const c = w.sehirler[cmd.sehirId];
      if (!c) return hata("Bilinmeyen şehir");
      if (f.subeler.includes(c.id)) return hata("Bu şehirde zaten şube var");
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
      if (d.some((id) => sehir(w, id).feribot)) return hata("Feribot hatları henüz açılmadı");
      if (!Number.isInteger(cmd.kalkisDk) || cmd.kalkisDk < w.dakika) return hata("Kalkış saati geçmişte");
      const m = otobusMusaitlik(w, b);
      if (m.sehirId !== d[0]) return hata(`Otobüs o saatte ${sehir(w, m.sehirId).ad} şehrinde olacak`);
      if (cmd.kalkisDk < m.enErkenDk) return hata("Otobüs o saatte başka bir seferde");
      const segmentKm = segmentler(w, d);
      const t: Trip = {
        id: yeniId(w, "S"),
        firmaId: f.id,
        otobusId: b.id,
        duraklar: [...d],
        tur: seferTuru(w, d),
        kalkisDk: cmd.kalkisDk,
        hiz: cmd.hiz,
        durum: "satista",
        segmentKm,
        dolu: segmentKm.map(() => 0),
        biletler: [],
        segment: 0,
        segmentIlerlemeKm: 0,
        durakBeklemeKalanDk: 0,
        gelir: 0,
        gider: 0,
      };
      w.seferler.push(t);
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
  }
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
  return {
    fiyat: seferBiletFiyati(w, t, i, j),
    referansFiyat: tabanFiyat({ km: direktKm, tur: "normal", koltukCarpani: 1 }),
    puan: f.puan,
    koltukCarpani: busType(b.tip).biletCarpani,
    sureOrani,
  };
}

/** Bir seferin i→j için beklenen toplam satışı (bütün satış penceresi boyunca). */
export function beklenenSatis(w: World, t: Trip, i: number, j: number): number {
  const a = sehir(w, t.duraklar[i]!);
  const bSehir = sehir(w, t.duraklar[j]!);
  const g = gun(t.kalkisDk);
  let havuz = gunlukHavuz(a, bSehir, roadKm(a, bSehir)) * takvimCarpani(g, bSehir, etkinlikVar(w, bSehir.id, g));
  havuz /= GUNLUK_DILIM;
  const f = firma(w, t.firmaId)!;
  if (!f.subeler.includes(a.id)) havuz *= balance.sube.subesizTalepCarpani;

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
    }
  }
}

// ---------------------------------------------------------------- yolculuk

function yolAdimi(w: World, t: Trip): void {
  const f = firma(w, t.firmaId)!;
  const b = otobus(w, t.otobusId)!;
  if (t.durakBeklemeKalanDk > 0) {
    t.durakBeklemeKalanDk--;
    return;
  }
  const segKm = t.segmentKm[t.segment]!;
  const v = (balance.filo.seyirHiziKmSa * HIZ[t.hiz].hiz) / 60;
  const km = Math.min(v, segKm - t.segmentIlerlemeKm);
  t.segmentIlerlemeKm += km;
  b.toplamKm += km;
  b.durum = Math.max(0, b.durum - km * 0.004);

  const y = balance.yakit[b.yakit];
  const gider =
    (km / 100) * y.litrePer100Km * y.litreFiyat * w.yakitCarpani[b.yakit] * HIZ[t.hiz].yakit +
    km * balance.gider.bakimTlPerKm +
    km * balance.gider.yolUcretiTlPerKm;
  // Kuruş birikimini kaybetmemek için gider sefer üzerinde biriktirilir, durakta deftere işlenir.
  t.gider += gider;

  if (t.segmentIlerlemeKm >= segKm - 1e-9) {
    t.segment++;
    t.segmentIlerlemeKm = 0;
    b.sehirId = t.duraklar[t.segment]!;
    if (t.segment >= t.duraklar.length - 1) seferBitir(w, t, f);
    else t.durakBeklemeKalanDk = balance.filo.durakBeklemeDk;
  }
}

function seferBitir(w: World, t: Trip, f: Company): void {
  const sure = w.dakika - t.kalkisDk;
  const personel = (sure / 60) * balance.gider.personelTlPerSaat;
  const yakitBakimYol = post(f, w.dakika, "yakit", -t.gider, `Sefer ${t.id} yakıt, bakım ve yol`);
  const p = post(f, w.dakika, "personel", -personel, `Sefer ${t.id} personel`);
  t.gider = -(yakitBakimYol + p);
  t.durum = "tamamlandi";
  t.varisDk = w.dakika;
  f.tasinanYolcu += t.biletler.filter((x) => !x.gelmeyecek).length;
}

function kalkis(w: World, t: Trip): void {
  t.durum = "yolda";
  t.segment = 0;
  t.segmentIlerlemeKm = 0;
}

/** Simülasyonu 1 oyun dakikası ilerletir. */
export function step(w: World): void {
  w.dakika++;
  for (const t of w.seferler) {
    if (t.durum === "satista") {
      if (w.dakika >= t.kalkisDk) kalkis(w, t);
      else satisAdimi(w, t);
    } else if (t.durum === "yolda") {
      yolAdimi(w, t);
    }
  }
}

export function run(w: World, dakika: number): void {
  for (let i = 0; i < dakika; i++) step(w);
}
