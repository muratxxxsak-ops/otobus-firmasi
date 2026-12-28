import { sinirKarari } from "./sinir.js";
import { balance, busType, type Bolge } from "@otobus/data";
import { gun, yazTatiliMi } from "./calendar.js";
import { haberEkle } from "./ekonomi.js";
import { post } from "./ledger.js";
import { chance, int, next, range, type RngState } from "./rng.js";
import type { Bus, Company, HavaOlayi, Kart, OlayTuru, OtoKararTuru, SpeedRule, Trip, World } from "./types.js";

// ---------------------------------------------------------------- olasılıklar (saf fonksiyonlar, testlenir)

export interface SurusBaglami {
  hiz: SpeedRule;
  soforYildiz: number;
  takograf: boolean;
  gps: boolean;
  /** Havanın kaza çarpanı (açık hava = 1). */
  havaKaza: number;
  yorgun: boolean;
  /** Otobüs durumu 0-100. */
  durum: number;
}

export type DakikaOlayi = "radar" | "polis" | "kaza" | "kapanma" | "ariza" | "yolcu";

/** Bir sürüş dakikasında (km kadar yol) her olayın olma olasılığı. */
export function olayOlasiliklari(c: SurusBaglami, km: number): Record<DakikaOlayi, number> {
  const o = balance.olay;
  const beceri = 1.3 - 0.1 * c.soforYildiz; // 3 yıldız = 1, 5 yıldız = 0,8, 1 yıldız = 1,2
  const radarCeza = km * o.radarKm * o.radarCeza[c.hiz] * (c.takograf ? 0.5 : 1) * (c.gps ? 0.4 : 1) * beceri;
  const kaza = km * o.kazaKm * o.kazaCarpan[c.hiz] * (c.yorgun ? o.kazaCarpan.yorgun : 1) * c.havaKaza * beceri;
  const eksik = Math.max(0, (60 - c.durum) / 60);
  const ariza = km * (o.arizaTabanKm + eksik * eksik * o.arizaEkKm);
  return {
    radar: Math.min(1, radarCeza),
    polis: o.polisSaat / 60,
    kaza: Math.min(1, kaza),
    kapanma: o.kapanmaSaat / 60,
    ariza: Math.min(1, ariza),
    yolcu: o.yolcuOlayiSaat / 60,
  };
}

const SIRA: DakikaOlayi[] = ["radar", "polis", "kaza", "kapanma", "ariza", "yolcu"];

/** Bu dakikada olan olaylar (en fazla biri: aynı dakikada iki olay oyuncuyu boğar). */
export function dakikaOlayi(r: RngState, c: SurusBaglami, km: number): DakikaOlayi | null {
  const p = olayOlasiliklari(c, km);
  const u = next(r);
  let birikim = 0;
  for (const t of SIRA) {
    birikim += p[t];
    if (u < birikim) return t;
  }
  return null;
}

// ---------------------------------------------------------------- hava

const KAR_BOLGELERI = new Set<Bolge | "Yurt dışı">(["Doğu Anadolu", "Karadeniz", "İç Anadolu"]);

/** Gün başında o günün hava olaylarını üretir ve haber bandına yazar. */
export function havaUret(w: World): void {
  const g = gun(w.dakika);
  w.hava = w.hava.filter((h) => h.gun >= g);
  const sehirler = Object.values(w.sehirler).filter((c) => !c.yurtDisi);
  for (let i = 0; i < balance.hava.gunlukOlay; i++) {
    const c = sehirler[Math.floor(next(w.rng) * sehirler.length)]!;
    if (w.hava.some((h) => h.sehirId === c.id && h.gun === g)) continue;
    let tur: HavaOlayi["tur"];
    const u = next(w.rng);
    if (!yazTatiliMi(g) && KAR_BOLGELERI.has(c.bolge) && u < 0.5) tur = "kar";
    else tur = u < 0.75 ? "sis" : "yagmur";
    w.hava.push({ sehirId: c.id, gun: g, tur });
    haberEkle(w, "hava", `${c.ad} çevresinde ${balance.hava[tur].ad.toLocaleLowerCase("tr")}: otobüsler yavaş ilerliyor`);
  }
}

/** Seferin bulunduğu yoldaki hava: segmentin iki ucundaki en kötü hava. */
export function havaEtkisi(w: World, t: Trip): { hiz: number; kaza: number; tur?: HavaOlayi["tur"] } {
  const g = gun(w.dakika);
  const a = t.duraklar[t.segment], b = t.duraklar[t.segment + 1];
  let sonuc: { hiz: number; kaza: number; tur?: HavaOlayi["tur"] } = { hiz: 1, kaza: 1 };
  for (const h of w.hava) {
    if (h.gun !== g || (h.sehirId !== a && h.sehirId !== b)) continue;
    const e = balance.hava[h.tur];
    if (e.hiz < sonuc.hiz) sonuc = { hiz: e.hiz, kaza: e.kaza, tur: h.tur };
  }
  return sonuc;
}

// ---------------------------------------------------------------- kartlar

type Secenek = Kart["secenekler"][number];

/** Otomatik karara bağlanabilen kartların seçenekleri (ayar ekranı için). */
export const OTO_KARAR_SECENEKLERI: Record<OtoKararTuru, { id: string; ad: string }[]> = {
  mola: [{ id: "ver", ad: "Mola ver" }, { id: "atla", ad: "Molayı atla" }],
  kaza: [{ id: "ikram", ad: "Özür ve ikram" }, { id: "iade", ad: "Biletin yarısını iade et" }, { id: "hicbir", ad: "Hiçbir şey yapma" }],
  kapanma: [{ id: "bekle", ad: "Bekle" }, { id: "sap", ad: "Alternatif yoldan sap (şoför 3 yıldız ve üstüyse)" }],
  ariza: [{ id: "yardim", ad: "Yol yardımı çağır" }, { id: "aktar", ad: "Yolcuları aktar" }],
};
export const OTO_KARAR_ADLARI: Record<OtoKararTuru, string> = { mola: "Mola zamanı", kaza: "Kaza", kapanma: "Yol kapandı", ariza: "Arıza" };

function kartAc(w: World, t: Trip, f: Company, tur: OlayTuru, baslik: string, metin: string, secenekler: Secenek[], varsayilan: string, yeniId: (o: string) => string): void {
  // Kartta hangi otobüs olduğu görünsün (plaka ve güzergâh)
  const plaka = w.otobusler.find((b) => b.id === t.otobusId)?.plaka;
  const nereye = w.sehirler[t.duraklar[t.duraklar.length - 1]!]?.ad;
  if (plaka) baslik = `${baslik} · ${plaka}${nereye ? ` → ${nereye}` : ""}`;
  const kart: Kart = { id: yeniId("C"), firmaId: f.id, seferId: t.id, tur, baslik, metin, secenekler, varsayilan, sonDk: w.dakika + balance.olay.kartSuresiDk };
  if (!f.insan) {
    // Botlar ve oyuncu yokken: varsayılan seçenek hemen uygulanır.
    kartUygula(w, kart, varsayilan);
    return;
  }
  // Oyuncu bu kart türü için otomatik karar seçtiyse sorulmaz
  const oto = f.otoKarar?.[tur as OtoKararTuru];
  // Tek seçenek varsa sormanın anlamı yok: hemen uygulanır (sonucu seferin olaylarına yazılır)
  if (secenekler.length === 1) {
    w.kartlar.push(kart);
    kartUygula(w, kart, secenekler[0]!.id);
    return;
  }
  if (oto && secenekler.some((s) => s.id === oto)) {
    w.kartlar.push(kart);
    kartUygula(w, kart, oto);
    return;
  }
  w.kartlar.push(kart);
  t.kartId = kart.id;
}

function log(w: World, t: Trip, tur: OlayTuru, metin: string): void {
  t.olaylar.push({ dakika: w.dakika, tur, metin });
  if (t.olaylar.length > 20) t.olaylar.shift();
}

const yolcuSayisi = (t: Trip) => t.biletler.filter((x) => !x.gelmeyecek).length;

/** Kartı seçilen seçenekle kapatır. */
export function kartUygula(w: World, kart: Kart, secim: string): void {
  w.kartlar = w.kartlar.filter((k) => k.id !== kart.id);
  const t = w.seferler.find((x) => x.id === kart.seferId);
  const f = w.firmalar.find((x) => x.id === kart.firmaId);
  if (!t || !f) return;
  if (t.kartId === kart.id) t.kartId = undefined;
  const b = w.otobusler.find((x) => x.id === t.otobusId)!;
  const o = balance.olay;
  const sofor = w.personel.find((p) => p.id === t.soforId);
  const secenek = kart.secenekler.find((s) => s.id === secim) ?? kart.secenekler.find((s) => s.id === kart.varsayilan)!;
  if (kart.sinir) { sinirKarari(w, t, f, kart.sinir, []); return; }
  log(w, t, kart.tur, `${kart.baslik}: ${secenek.ad}`);
  switch (`${kart.tur}:${secenek.id}`) {
    case "mola:ver":
      t.beklemeDk += o.molaDk;
      t.surusDk = 0;
      t.yorgun = false;
      t.olayEtkisi += 0.05;
      if (sofor) sofor.moral = Math.min(100, sofor.moral + 10);
      break;
    case "mola:atla":
      t.surusDk = 0;
      t.yorgun = true;
      if (sofor) sofor.moral = Math.max(0, sofor.moral - 10);
      break;
    case "kaza:ikram":
      post(f, w.dakika, "ikram", -yolcuSayisi(t) * 50, `Kaza sonrası yolculara ikram`);
      t.olayEtkisi -= 0.3;
      break;
    case "kaza:iade": {
      const iade = Math.round(t.biletler.filter((x) => !x.gelmeyecek).reduce((s, x) => s + x.fiyat, 0) * 0.5);
      const tutar = post(f, w.dakika, "iade", -iade, `Kaza sonrası yarım bilet iadesi`);
      t.gelir += tutar;
      t.olayEtkisi -= 0.05;
      break;
    }
    case "kaza:hicbir":
      t.olayEtkisi -= 0.8;
      break;
    case "kapanma:bekle":
      t.beklemeDk += int(w.rng, o.kapanmaBekleDk.min, o.kapanmaBekleDk.max);
      t.olayEtkisi -= 0.15;
      break;
    case "kapanma:sap": {
      const ek = int(w.rng, o.sapmaEkKm.min, o.sapmaEkKm.max);
      t.segmentKm[t.segment]! += ek;
      t.olayEtkisi -= 0.02;
      break;
    }
    case "ariza:yardim":
      post(f, w.dakika, "tamir", -o.yolYardimiTl, `Yol yardımı`);
      t.beklemeDk += o.yolYardimiDk;
      b.durum = Math.min(100, b.durum + 15);
      t.olayEtkisi -= 0.4;
      break;
    case "ariza:aktar": {
      // Yolcular arkadan gelen otobüse aktarılır: biletleri iade edilir, firma puanı az zarar görür.
      const kalan = t.biletler.filter((x) => !x.gelmeyecek && x.inis > t.segment);
      const iade = kalan.reduce((s, x) => s + x.fiyat, 0);
      const tutar = post(f, w.dakika, "iade", -iade, `Arıza: ${kalan.length} yolcu aktarıldı, biletler iade`);
      t.gelir += tutar;
      post(f, w.dakika, "tamir", -o.yolYardimiTl, `Yol yardımı`);
      t.beklemeDk += o.yolYardimiDk;
      b.durum = Math.min(100, b.durum + 15);
      t.olayEtkisi -= 0.1;
      break;
    }
  }
}

/** Mola zamanı geldiyse kart açar. */
export function molaKontrol(w: World, t: Trip, f: Company, yeniId: (o: string) => string): void {
  if (t.surusDk < balance.olay.molaSurusDk || t.kartId) return;
  kartAc(w, t, f, "mola", "Mola zamanı", "Şoför 4,5 saattir direksiyonda. Kural 45 dakika mola.", [
    { id: "ver", ad: "Mola ver", aciklama: "45 dk rötar, yolcu ve şoför dinlenir" },
    { id: "atla", ad: "Molayı atla", aciklama: "Zaman kazanırsın ama kaza riski artar, polis ceza keser" },
  ], "ver", yeniId);
}

/** Yolda olan bir olayı başlatır. */
export function olayBaslat(w: World, t: Trip, tur: DakikaOlayi, yeniId: (o: string) => string): void {
  const f = w.firmalar.find((x) => x.id === t.firmaId)!;
  const b = w.otobusler.find((x) => x.id === t.otobusId)!;
  const o = balance.olay;
  const sofor = w.personel.find((p) => p.id === t.soforId);
  const hostes = w.personel.find((p) => p.id === t.hostesId);
  const nerede = w.sehirler[t.duraklar[t.segment]!]!.ad + "-" + w.sehirler[t.duraklar[t.segment + 1]!]!.ad;
  // Aynı seferde art arda radar ya da polis çevirmesi olmaz: son 90 dakikada aynısı olduysa geçilir
  if ((tur === "radar" || tur === "polis") && t.olaylar.some((x) => x.tur === tur && w.dakika - x.dakika < 90)) return;
  switch (tur) {
    case "radar": {
      post(f, w.dakika, "ceza", -o.radarCezaTl, `Radar cezası (${nerede})`);
      if (sofor) sofor.moral = Math.max(0, sofor.moral - 5);
      log(w, t, "radar", `Radara yakalandı: ${o.radarCezaTl.toLocaleString("tr-TR")} ₺ ceza`);
      break;
    }
    case "polis": {
      if (t.yorgun) {
        post(f, w.dakika, "ceza", -o.molaIhlaliCezaTl, `Mola ihlali cezası (${nerede})`);
        log(w, t, "polis", `Trafik polisi: mola ihlali, ${o.molaIhlaliCezaTl.toLocaleString("tr-TR")} ₺ ceza`);
      } else if (t.hiz === "hizli" && chance(w.rng, o.polisHizCeza)) {
        post(f, w.dakika, "ceza", -o.hizCezaTl, `Hız cezası (${nerede})`);
        log(w, t, "polis", `Trafik polisi: hız cezası ${o.hizCezaTl.toLocaleString("tr-TR")} ₺`);
      } else {
        log(w, t, "polis", "Trafik polisi kontrolü: her şey yolunda");
      }
      break;
    }
    case "kaza": {
      const kusur = Math.min(0.9, Math.max(0.1, 0.35 + (t.hiz === "hizli" ? 0.2 : 0) + (t.yorgun ? 0.2 : 0) - 0.05 * ((sofor?.yildiz ?? 3) - 3)));
      const kusurlu = chance(w.rng, kusur);
      const hasar = Math.round(range(w.rng, o.kazaHasarTl.min, o.kazaHasarTl.max) * (busType(b.tip).fiyatYeni / 140_000));
      b.durum = Math.max(0, b.durum - o.kazaDurumKaybi);
      t.beklemeDk += int(w.rng, o.kazaRotarDk.min, o.kazaRotarDk.max);
      let metin: string;
      if (kusurlu) {
        const s = balance.sigorta[f.sigorta];
        const odenen = Math.round(hasar * (1 - s.karsilama));
        post(f, w.dakika, "tamir", -odenen, `Kaza hasarı (${s.ad} %${Math.round(s.karsilama * 100)} karşıladı)`);
        if (sofor) sofor.moral = Math.max(0, sofor.moral - 15);
        metin = `${nerede} yolunda kaza. Şoför kusurlu. Hasar ${hasar.toLocaleString("tr-TR")} ₺, sigorta sonrası sana ${odenen.toLocaleString("tr-TR")} ₺.`;
      } else {
        metin = `${nerede} yolunda kaza. Karşı taraf kusurlu, hasarı onun sigortası ödüyor. Rötar var.`;
      }
      log(w, t, "kaza", metin);
      if (f.insan) haberEkle(w, "firma", `${f.ad} otobüsü ${nerede} yolunda kazaya karıştı, yaralı yok`);
      kartAc(w, t, f, "kaza", "Kaza", `${metin} Yolculara ne yapalım?`, [
        { id: "ikram", ad: "Özür ve ikram", aciklama: "Yolcu başı 50 ₺, puan biraz düşer" },
        { id: "iade", ad: "Biletin yarısını iade et", aciklama: "Pahalı ama puan korunur" },
        { id: "hicbir", ad: "Hiçbir şey yapma", aciklama: "Para gitmez, puan çok düşer" },
      ], "ikram", yeniId);
      break;
    }
    case "kapanma": {
      const secenekler: Secenek[] = [{ id: "bekle", ad: "Bekle", aciklama: "1-2,5 saat rötar" }];
      if ((sofor?.yildiz ?? 0) >= 3) secenekler.push({ id: "sap", ad: "Alternatif yoldan sap", aciklama: "15-45 km fazla yol, rötar az" });
      kartAc(w, t, f, "kapanma", "Yol kapandı", `${nerede} yolunda başka bir aracın kazası yüzünden yol kapandı.${secenekler.length === 1 ? " Şoförün tecrübesi alternatif yol için yetmiyor." : ""}`, secenekler, "bekle", yeniId);
      break;
    }
    case "ariza": {
      kartAc(w, t, f, "ariza", "Arıza", `Otobüs ${nerede} yolunda arızalandı (durum %${Math.round(b.durum)}).`, [
        { id: "yardim", ad: "Yol yardımı çağır", aciklama: `${o.yolYardimiTl.toLocaleString("tr-TR")} ₺, 1,5 saat bekleme, yolcular kızar` },
        { id: "aktar", ad: "Yolcuları aktar", aciklama: "Kalan biletler iade edilir, puan az etkilenir" },
      ], "yardim", yeniId);
      break;
    }
    case "yolcu": {
      const olaylar = ["Hasta yolcu", "Kayıp bagaj", "İki yolcu kavga etti"];
      const ad = olaylar[Math.floor(next(w.rng) * olaylar.length)]!;
      const iyi = chance(w.rng, hostes ? 0.3 + 0.13 * hostes.yildiz : 0.25);
      t.olayEtkisi += iyi ? 0.1 : -0.2;
      log(w, t, "yolcu", `${ad}: ${iyi ? (hostes ? `${hostes.ad.split(" ")[0]} durumu güzel idare etti` : "şoför idare etti") : "kimse ilgilenmedi, yolcular şikâyetçi"}`);
      break;
    }
  }
}

/** Bir sürüş dakikasının olay bağlamı. */
export function surusBaglami(w: World, t: Trip, b: Bus, havaKaza: number): SurusBaglami {
  const sofor = w.personel.find((p) => p.id === t.soforId);
  return {
    hiz: t.hiz,
    soforYildiz: sofor?.yildiz ?? 3,
    takograf: b.eklentiler.includes("takograf"),
    gps: b.eklentiler.includes("gps"),
    havaKaza,
    yorgun: t.yorgun,
    durum: b.durum,
  };
}

/** Süresi dolan kartları varsayılan seçenekle kapatır. */
export function kartZamanAsimi(w: World): void {
  for (const k of [...w.kartlar]) if (w.dakika >= k.sonDk) kartUygula(w, k, k.varsayilan);
}

/** Gün başı: sigorta primi. */
export function sigortaPrimi(w: World): void {
  for (const f of w.firmalar) {
    if (f.uyku) continue;
    const n = w.otobusler.filter((b) => b.firmaId === f.id).length;
    const s = balance.sigorta[f.sigorta];
    if (n > 0) post(f, w.dakika, "sigorta", -n * s.gunlukPrimOtobus, `${s.ad} primi (${n} otobüs)`);
  }
}
