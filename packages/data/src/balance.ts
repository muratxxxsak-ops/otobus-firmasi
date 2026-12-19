/**
 * Oyunun bütün sayıları burada. Denge testleri bu değerleri ölçer; değiştirmek için kod değil bu dosya düzenlenir.
 * Paralar oyun ölçeğindedir (bkz. tasarım belgesi, "Denge sorunları").
 */
export type BusTypeId = "2+2" | "2+1" | "1+1" | "cift-katli";
export type FuelType = "dizel" | "lpg" | "benzin";
export type TripKind = "direkt" | "ekspres" | "normal";

export interface BusType {
  id: BusTypeId;
  ad: string;
  koltuk: number;
  bagaj: number;
  fiyatYeni: number;
  biletCarpani: number;
  dagYoluYasak: boolean;
}

export const balance = {
  zaman: {
    /** 1 simülasyon adımı = 1 oyun dakikası = 1 gerçek saniye (1x hızda). */
    dakikaPerAdim: 1,
    sezonGun: 15,
  },
  baslangic: { para: 300_000 },
  filo: {
    maxOtobus: 81,
    ikinciElFiyatOrani: { min: 0.55, max: 0.7 },
    tipler: [
      { id: "2+2", ad: "2+2 ekonomi", koltuk: 46, bagaj: 60, fiyatYeni: 140_000, biletCarpani: 1.0, dagYoluYasak: false },
      { id: "2+1", ad: "2+1 konfor", koltuk: 37, bagaj: 50, fiyatYeni: 190_000, biletCarpani: 1.3, dagYoluYasak: false },
      { id: "1+1", ad: "1+1 VIP", koltuk: 27, bagaj: 40, fiyatYeni: 240_000, biletCarpani: 1.7, dagYoluYasak: false },
      { id: "cift-katli", ad: "Çift katlı", koltuk: 70, bagaj: 80, fiyatYeni: 280_000, biletCarpani: 0.95, dagYoluYasak: true },
    ] satisfies BusType[],
    /** Otobüsün ortalama seyir hızı (km/sa), "normal" sürüş kuralıyla. */
    seyirHiziKmSa: 75,
    durakBeklemeDk: 10,
  },
  yakit: {
    dizel: { litreFiyat: 45, litrePer100Km: 30, menzilKm: 1200, alisFarki: 0 },
    lpg: { litreFiyat: 22, litrePer100Km: 45, menzilKm: 500, alisFarki: -0.05 },
    benzin: { litreFiyat: 50, litrePer100Km: 40, menzilKm: 800, alisFarki: -0.15 },
    maxSapma: 0.15,
    tekHaberMaxEtki: 0.06,
  } satisfies Record<FuelType, unknown> & { maxSapma: number; tekHaberMaxEtki: number },
  sube: { kucukIl: 60_000, ortaIl: 90_000, buyukSehir: 120_000, yurtDisi: 150_000, kapatmaIade: 0.4, subesizTalepCarpani: 0.5 },
  bilet: {
    tabanTlPerKm: 1.4,
    turCarpani: { normal: 1.0, ekspres: 1.1, direkt: 1.25 } satisfies Record<TripKind, number>,
    maxArtisKat: 2.5,
    maxIndirim: 0.5,
    gisememuruBant: 0.1,
    satisAcilisDk: 24 * 60,
    gelmeyenOran: { min: 0.03, max: 0.08 },
    gecKalanOran: { min: 0.02, max: 0.05 },
  },
  talep: {
    /** Çekim modeli: günlük yolcu = k * (P1^a * P2^a) / km^b, P bin kişi. */
    k: 0.9,
    a: 0.8,
    b: 1.2,
    takvim: { haftaSonu: 1.3, bayram: 2.0, yazTatiliSahil: 1.5, etkinlik: 2.5 },
    /** Logit seçim katsayıları. */
    secim: { fiyat: 3.0, puan: 0.8, konfor: 0.6, sure: 0.4 },
    /** Satışların zamana dağılımı: yoğunluk ~ (t/T)^us; us=2 → son çeyrekte satışların ~%58'i. */
    satisEgrisiUs: 2,
  },
  gider: {
    /** Bir sefer için personel maliyeti, sefer saati başına. */
    personelTlPerSaat: 220,
    bakimTlPerKm: 1.5,
    yolUcretiTlPerKm: 1.2,
  },
  /** Kuş uçuşu mesafeyi karayolu mesafesine çeviren geçici katsayı (Aşama 1'de gerçek yol grafiği gelince kalkar). */
  karayoluKatsayisi: 1.3,
} as const;

export type Balance = typeof balance;

export function busType(id: BusTypeId): BusType {
  const t = balance.filo.tipler.find((x) => x.id === id);
  if (!t) throw new Error(`Bilinmeyen otobüs tipi: ${id}`);
  return t;
}
