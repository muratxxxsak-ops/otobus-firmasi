import type { BusTypeId, City, FuelType, TripKind } from "@otobus/data";
import type { RngState } from "./rng.js";

export type LedgerCategory =
  | "bilet" | "iade" | "otobus-alim" | "sube-acilis" | "yakit" | "personel" | "bakim" | "yol-ucreti" | "odul" | "diger";

export interface Ledger {
  acilis: number;
  /** Kategori bazında toplamlar (gelir +, gider -). Kasa her zaman acilis + toplamların toplamıdır. */
  toplam: Partial<Record<LedgerCategory, number>>;
  /** Son hareketler (arayüz için, en fazla 50). */
  son: { dakika: number; kategori: LedgerCategory; tutar: number; aciklama: string }[];
}

export interface Company {
  id: string;
  ad: string;
  insan: boolean;
  kasa: number;
  ledger: Ledger;
  subeler: string[];
  /** 1-5 arası firma puanı. */
  puan: number;
  fiyatKurallari: PriceRule[];
  tasinanYolcu: number;
}

export interface Bus {
  id: string;
  firmaId: string;
  tip: BusTypeId;
  yakit: FuelType;
  /** 0-100 araç durumu. */
  durum: number;
  /** Duruyorsa bulunduğu şehir. Yoldaysa son çıktığı şehir. */
  sehirId: string;
  toplamKm: number;
}

export type SpeedRule = "yavas" | "normal" | "hizli";
export type TripStatus = "satista" | "yolda" | "tamamlandi" | "iptal";

export interface Ticket {
  /** Durak indeksleri: binis < inis. */
  binis: number;
  inis: number;
  fiyat: number;
  gelmeyecek: boolean;
}

export interface Trip {
  id: string;
  firmaId: string;
  otobusId: string;
  duraklar: string[];
  tur: TripKind;
  kalkisDk: number;
  hiz: SpeedRule;
  durum: TripStatus;
  /** Durak i ile i+1 arası km. */
  segmentKm: number[];
  /** Her segmentte satılmış koltuk sayısı (kapasiteyi asla geçemez). */
  dolu: number[];
  biletler: Ticket[];
  /** Yolculuk ilerlemesi. */
  segment: number;
  segmentIlerlemeKm: number;
  durakBeklemeKalanDk: number;
  varisDk?: number;
  gelir: number;
  gider: number;
}

export type PriceTier = "hat" | "etkinlik" | "takvim" | "genel";

export interface PriceRule {
  id: string;
  kademe: PriceTier;
  /** "hat" için mutlak fiyat (₺); diğerleri için çarpan (1.3 = +%30). */
  deger: number;
  kapsam: { nereden?: string; nereye?: string; yurtDisi?: boolean; bayram?: boolean; haftaSonu?: boolean };
  eklenmeSirasi: number;
}

export interface CityEvent {
  sehirId: string;
  gun: number;
  ad: string;
}

export interface World {
  surum: 1;
  tohum: number;
  rng: RngState;
  dakika: number;
  sehirler: Record<string, City>;
  firmalar: Company[];
  otobusler: Bus[];
  seferler: Trip[];
  etkinlikler: CityEvent[];
  /** Haber bandının yakıt fiyatlarına etkisi (1 = başlangıç fiyatı). */
  yakitCarpani: Record<FuelType, number>;
  sonrakiId: number;
}
