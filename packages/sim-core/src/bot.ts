import { balance, busType, type BusTypeId } from "@otobus/data";
import { gunlukHavuz } from "./demand.js";
import { haberEkle } from "./ekonomi.js";
import { post } from "./ledger.js";
import { roadKm } from "./geo.js";
import { chance, int, next } from "./rng.js";
import type { Bus, Company, World } from "./types.js";
import {
  applyCommand, bakimBilgisi, giseTahmini, otobusFiyati, otobusMusaitlik, sehir, segmentler, subeFiyati,
  tahminiSureDk, type Command,
} from "./world.js";

export type BotZorluk = "kolay" | "orta" | "zor";
/** Denge simülasyonundaki otomatik oyuncular: iyi oynayan "usta", kötü yöneten "acemi". */
export type OyuncuTipi = BotZorluk | "usta" | "acemi";

/** Zorluğa göre bot davranışı. */
const AYAR: Record<OyuncuTipi, {
  /** En fazla otobüs. */ maxOtobus: number;
  /** Kasada tutulacak yedek para. */ yedek: number;
  /** En iyi hattı seçme isabeti (0-1): düşükse rastgele hat seçer. */ isabet: number;
  /** Aday hat sayısı. */ aday: number;
  ikinciEl: boolean;
  hostes: boolean;
  fiyatSavasi: boolean;
  bakimEsik: number;
  transfer: boolean;
}> = {
  kolay: { maxOtobus: 6, yedek: 60_000, isabet: 0.4, aday: 5, ikinciEl: true, hostes: false, fiyatSavasi: false, bakimEsik: 35, transfer: false },
  orta: { maxOtobus: 14, yedek: 45_000, isabet: 0.75, aday: 10, ikinciEl: true, hostes: true, fiyatSavasi: true, bakimEsik: 55, transfer: false },
  zor: { maxOtobus: 25, yedek: 35_000, isabet: 0.95, aday: 16, ikinciEl: true, hostes: true, fiyatSavasi: true, bakimEsik: 65, transfer: true },
  usta: { maxOtobus: 81, yedek: 40_000, isabet: 1, aday: 20, ikinciEl: true, hostes: true, fiyatSavasi: true, bakimEsik: 65, transfer: false },
  acemi: { maxOtobus: 81, yedek: 0, isabet: 0.2, aday: 30, ikinciEl: false, hostes: false, fiyatSavasi: false, bakimEsik: 0, transfer: false },
};

export const BOT_ADLARI = [
  "Anadolu Ekspres", "Kervan Turizm", "Mavi Yol", "Yıldız Seyahat", "Hilal Turizm", "Doğu Yıldızı", "Ege Ekspres", "Karadeniz Hattı",
  "Toros Turizm", "Marmara Seyahat", "Kuzey Yolu", "Güney Ekspres", "Akdeniz Turizm", "Bozkır Seyahat", "Çınar Turizm", "Lale Ekspres",
  "Sultan Turizm", "Kartal Seyahat", "Gökkuşağı Turizm", "Pamuk Ekspres", "Zümrüt Yolu", "Sedir Turizm", "Bereket Seyahat", "Simit Ekspres",
  "Fırat Turizm", "Dicle Seyahat", "Kapadokya Ekspres", "Boğaziçi Turizm",
];

export const MAX_BOT = 28;

/** Bot firmalarını kurar. Büyük şehirlerden başlarlar (en kalabalık 30 il arasından). */
export function botlariKur(w: World, sayi: number, zorluk: BotZorluk): string[] {
  const n = Math.min(MAX_BOT, Math.max(0, sayi));
  const buyukler = Object.values(w.sehirler).filter((c) => !c.yurtDisi).sort((a, b) => b.nufusBin - a.nufusBin).slice(0, 30);
  const idler: string[] = [];
  for (let i = 0; i < n; i++) {
    const ad = BOT_ADLARI.find((x) => !w.firmalar.some((f) => f.ad === x)) ?? `Bot Turizm ${i + 1}`;
    const sehirId = buyukler[int(w.rng, 0, Math.min(buyukler.length - 1, 4 + i * 2))]!.id;
    const r = applyCommand(w, { tip: "firmaKur", ad, insan: false, ilkSube: sehirId });
    if (!r.ok) continue;
    const f = w.firmalar.find((x) => x.id === r.id)!;
    f.bot = { zorluk, sonKarar: -int(w.rng, 0, 29) };
    idler.push(f.id);
  }
  return idler;
}

const cmd = (w: World, c: Command) => applyCommand(w, c).ok;

/** Her dakika çağrılır; her bot 30 dakikada bir karar verir (botlar farklı dakikalara dağıtılmıştır). */
export function botAdimi(w: World): void {
  for (const f of w.firmalar) {
    if (!f.bot) continue;
    if (w.dakika - f.bot.sonKarar < 30) continue;
    f.bot.sonKarar = w.dakika;
    botKarar(w, f);
  }
}

function otobusleri(w: World, f: Company): Bus[] {
  return w.otobusler.filter((b) => b.firmaId === f.id);
}

function bosta(w: World, b: Bus): boolean {
  return !w.seferler.some((t) => t.otobusId === b.id && (t.durum === "satista" || t.durum === "yolda")) &&
    !(b.bakimBitisDk && b.bakimBitisDk > w.dakika);
}

function botKarar(w: World, f: Company): void {
  const a = AYAR[f.bot!.zorluk];
  const filo = otobusleri(w, f);

  // 1) Ekip: şoförsüz otobüse şoför, zor/orta botlar host da alır.
  for (const b of filo) {
    if (!b.soforId) ekipAl(w, f, "sofor", a.yedek);
    // Hostes maaşı ekonomi otobüste ikramla geri dönmez: botlar sadece konfor/VIP otobüse hostes alır.
    if (a.hostes && !b.hostesId && busType(b.tip).biletCarpani > 1.2 && f.kasa > a.yedek * 2) ekipAl(w, f, "hostes", a.yedek);
  }

  // 2) Bakım
  for (const b of filo) {
    if (b.durum < a.bakimEsik && bosta(w, b) && f.subeler.includes(b.sehirId) && f.kasa - bakimBilgisi(b).ucret > a.yedek) {
      cmd(w, { tip: "bakimYap", firmaId: f.id, otobusId: b.id });
    }
  }

  // 2b) Zor bot ucuz ve etkili eklentileri takar
  if (f.bot!.zorluk === "zor" || f.bot!.zorluk === "usta") {
    for (const b of filo) {
      for (const e of ["usb", "klima", "takograf"] as const) {
        if (!b.eklentiler.includes(e) && f.subeler.includes(b.sehirId) && f.kasa > a.yedek * 3) cmd(w, { tip: "eklentiTak", firmaId: f.id, otobusId: b.id, eklenti: e });
      }
    }
  }

  // 3) Otobüs al
  if (filo.length < a.maxOtobus) {
    const z = f.bot!.zorluk;
    const tip: BusTypeId = z === "acemi" ? "1+1" : (z === "zor" || z === "usta") && filo.length >= 3 && chance(w.rng, 0.3) ? "2+1" : "2+2";
    const fiyat = otobusFiyati(tip, "dizel", a.ikinciEl, 0.7);
    // Yeni otobüs için en az bir sefer parası da kalsın
    if (f.kasa - fiyat > a.yedek + 20_000) {
      const sehirId = f.subeler[int(w.rng, 0, f.subeler.length - 1)]!;
      cmd(w, { tip: "otobusAl", firmaId: f.id, otobusTipi: tip, yakit: "dizel", ikinciEl: a.ikinciEl, sehirId });
    }
  }

  // 4) Şube: bol parası varsa otobüslerinin en çok gittiği şubesiz şehre şube açar.
  if (f.kasa > a.yedek * 4 && filo.length >= 3) {
    const sayim = new Map<string, number>();
    for (const t of w.seferler) if (t.firmaId === f.id) for (const d of t.duraklar) if (!f.subeler.includes(d)) sayim.set(d, (sayim.get(d) ?? 0) + 1);
    const enCok = [...sayim].sort((x, y) => y[1] - x[1])[0];
    if (enCok && enCok[1] >= 3) {
      const c = sehir(w, enCok[0]);
      if (!c.yurtDisi && f.kasa - subeFiyati(w, f, c) > a.yedek * 2) cmd(w, { tip: "subeAc", firmaId: f.id, sehirId: c.id });
    }
  }

  // 5) Filosu dolan bot parayı kasada biriktirmez: gün başında fazlanın çoğunu ortaklarına kâr payı olarak dağıtır
  // (yoksa rakiplerin kasası her gün yüz binlerce lira şişiyordu)
  if (filo.length >= a.maxOtobus && w.dakika % 1440 < 30) {
    const tavan = a.yedek * 8 + filo.length * 25_000;
    if (f.kasa > tavan) post(f, w.dakika, "kar-payi", -(f.kasa - tavan) * 0.9, "Ortaklara kâr payı");
  }

  // 6) Boştaki otobüslere hat
  for (const b of otobusleri(w, f)) {
    if (!b.soforId || !bosta(w, b)) continue;
    hatAc(w, f, b);
  }

  // 6) Fiyat savaşı: doluluğa göre genel fiyat çarpanını ayarla
  if (a.fiyatSavasi) fiyatAyarla(w, f);
  // Acemi: fahiş fiyat koyar
  if (f.bot!.zorluk === "acemi" && !f.fiyatKurallari.some((r) => r.kademe === "genel")) cmd(w, { tip: "fiyatKuraliEkle", firmaId: f.id, kural: { kademe: "genel", deger: 1.8, kapsam: {} } });
}

function ekipAl(w: World, f: Company, rol: "sofor" | "hostes", yedek: number): void {
  const adaylar = w.personel.filter((p) => p.firmaId === null && p.rol === rol && f.kasa - p.maas * 5 > yedek);
  if (adaylar.length === 0) return;
  // Zor bot en tecrübeliyi, kolay bot en ucuzu seçer.
  adaylar.sort((x, y) => (f.bot!.zorluk === "kolay" ? x.maas - y.maas : y.yildiz - x.yildiz));
  cmd(w, { tip: "personelAl", firmaId: f.id, personelId: adaylar[0]!.id });
}

/** Otobüsün bulunduğu şehirden en kârlı görünen hattı seçip tekrarlı gidiş-dönüş açar. */
function hatAc(w: World, f: Company, b: Bus): void {
  const a = AYAR[f.bot!.zorluk];
  const m = otobusMusaitlik(w, b);
  const nereden = sehir(w, m.sehirId);
  const kalkisDk = Math.ceil((Math.max(w.dakika, m.enErkenDk) + 120) / 30) * 30;
  // Adaylar: çekim havuzu en büyük şehirler (100-900 km). Botlar ilçelere hat açmaz: ilçeler oyuncuya rakibi az pazar bırakır.
  const adaylar = Object.values(w.sehirler)
    .filter((c) => c.id !== nereden.id && !c.feribot && !c.yurtDisi && !c.il)
    .map((c) => {
      const km = roadKm(nereden, c);
      return { c, km, havuz: km >= 100 && km <= 900 ? gunlukHavuz(nereden, c, km) * Math.sqrt(km) : 0 };
    })
    .filter((x) => x.havuz > 0)
    .sort((x, y) => y.havuz - x.havuz)
    .slice(0, a.aday);
  if (adaylar.length === 0) return;
  let secilen = adaylar[0]!;
  let kalkis = kalkisDk;
  if (chance(w.rng, a.isabet)) {
    let enIyi = -Infinity;
    // Akıllı botlar kalkışı yolcunun çok olduğu saate (en çok 4 saat sonrasına) kaydırabilir; bekleme de maliyettir
    const kaydirmalar = a.isabet >= 0.75 ? [0, 120, 240] : [0];
    for (const x of adaylar) {
      const d = [nereden.id, x.c.id];
      const sure = tahminiSureDk(segmentler(w, d), "normal");
      const y = balance.yakit[b.yakit];
      const gider = x.km * ((y.litrePer100Km / 100) * y.litreFiyat + balance.gider.bakimTlPerKm + balance.gider.yolUcretiTlPerKm);
      for (const ek of kaydirmalar) {
        const t = giseTahmini(w, { firmaId: f.id, otobusId: b.id, duraklar: d, kalkisDk: kalkisDk + ek, hiz: "normal" });
        if (!t) continue;
        // Saat başına kâr: gidiş + (dönüşü de benzer varsay)
        const kar = (t.beklenen * t.fiyat - gider) / (sure + 30 + ek);
        if (kar > enIyi) { enIyi = kar; secilen = x; kalkis = kalkisDk + ek; }
      }
    }
  } else {
    secilen = adaylar[Math.floor(next(w.rng) * adaylar.length)]!;
  }
  const hiz = f.bot!.zorluk === "acemi" || (f.bot!.zorluk === "kolay" && chance(w.rng, 0.3)) ? "hizli" : "normal";
  cmd(w, {
    tip: "hatAc", firmaId: f.id, otobusId: b.id, duraklar: [nereden.id, secilen.c.id], kalkisDk: kalkis, hiz,
    ikram: b.hostesId ? (busType(b.tip).biletCarpani > 1.2 ? "sicak" : "su") : "yok", donusBeklemeDk: 60, tekrarBeklemeDk: 60,
  });
}

function fiyatAyarla(w: World, f: Company): void {
  const son = w.seferler.filter((t) => t.firmaId === f.id && t.durum === "tamamlandi").slice(-10);
  if (son.length < 3) return;
  let dolu = 0, kap = 0;
  for (const t of son) {
    const k = busType(w.otobusler.find((b) => b.id === t.otobusId)?.tip ?? "2+2").koltuk;
    dolu += Math.max(...t.dolu);
    kap += k;
  }
  const oran = dolu / kap;
  const kural = f.fiyatKurallari.find((r) => r.kademe === "genel" && Object.keys(r.kapsam).length === 0);
  const simdiki = kural?.deger ?? 1;
  let yeni = simdiki;
  if (oran > 0.9) yeni = simdiki * 1.05;
  else if (oran < 0.55) yeni = simdiki * 0.95;
  yeni = Math.round(Math.min(1.35, Math.max(0.75, yeni)) * 100) / 100;
  if (yeni === simdiki) return;
  if (kural) cmd(w, { tip: "fiyatKuraliSil", firmaId: f.id, kuralId: kural.id });
  cmd(w, { tip: "fiyatKuraliEkle", firmaId: f.id, kural: { kademe: "genel", deger: yeni, kapsam: {} } });
}

/** Gün başı: zor botlar morali düşük tecrübeli çalışanları rakiplerden transfer eder. */
export function personelTransferi(w: World): void {
  for (const f of w.firmalar) {
    if (!f.bot || !AYAR[f.bot.zorluk].transfer) continue;
    const hedef = w.personel.find((p) =>
      p.firmaId !== null && p.firmaId !== f.id && p.yildiz >= 4 && p.moral < 50 &&
      !(p.otobusId && w.seferler.some((t) => t.otobusId === p.otobusId && (t.durum === "satista" || t.durum === "yolda"))));
    if (!hedef) continue;
    const eski = w.firmalar.find((x) => x.id === hedef.firmaId)!;
    if (eski.uyku) continue;
    const b = hedef.otobusId ? w.otobusler.find((x) => x.id === hedef.otobusId) : undefined;
    if (b?.soforId === hedef.id) b.soforId = undefined;
    if (b?.hostesId === hedef.id) b.hostesId = undefined;
    hedef.otobusId = undefined;
    hedef.firmaId = f.id;
    hedef.moral = 80;
    if (eski.insan) haberEkle(w, "personel", `${f.ad}, ${eski.ad} firmasından ${hedef.ad} adlı ${hedef.rol === "sofor" ? "şoförü" : "hostesi"} transfer etti`);
  }
}

/** Firma değeri (kasa + otobüslerin bugünkü değeri + şubeler). Sıralama ve denge testleri için. */
export function firmaDegeri(w: World, f: Company): number {
  const otobus = otobusleri(w, f).reduce((s, b) => s + busType(b.tip).fiyatYeni * 0.6 * (0.5 + b.durum / 200), 0);
  const sube = f.subeler.length * balance.sube.kucukIl * 0.4;
  return Math.round(f.kasa + otobus + sube - (f.borc ?? 0));
}

