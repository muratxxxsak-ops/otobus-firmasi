import type { BusTypeId, City, EklentiId, FuelType, IkramId, PersonelRol, TripKind } from "@otobus/data";
import type { RngState } from "./rng.js";

export type LedgerCategory =
  | "bilet" | "iade" | "otobus-alim" | "sube-acilis" | "yakit" | "personel" | "bakim" | "yol-ucreti" | "ikram" | "eklenti" | "acente" | "ceza" | "sigorta" | "tamir" | "odul" | "diger"
  | "hisse" | "temettu" | "kredi" | "faiz" | "sube-satis" | "satin-alma" | "iflas" | "reklam" | "sadakat" | "sponsor" | "kar-payi";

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
  /** Çok oyunculuda firmayı yöneten oyuncunun kimliği. */
  sahip?: string;
  kasa: number;
  ledger: Ledger;
  subeler: string[];
  /** 1-5 arası firma puanı. */
  puan: number;
  fiyatKurallari: PriceRule[];
  tasinanYolcu: number;
  /** Son yolcu yorumları (en yenisi başta, en fazla 30). */
  yorumlar: Yorum[];
  sigorta: "zorunlu" | "kasko";
  /** Şube olmayan, acente ile bilet satılan şehirler. */
  acenteler: string[];
  /** Sürekli tekrarlanan gidiş-dönüş hatları. */
  hatlar: Hat[];
  /** Bugünün ve dünün özet sayıları (görev ödüllerinin ölçeği ve üst sınırı için). */
  gunluk: GunOzeti;
  dun: GunOzeti;
  gorevler: Gorev[];
  /** Sefer ulaştırılan şehirler (koleksiyonlar için). */
  ziyaret: string[];
  rozetler: string[];
  unvan?: string;
  /** Bugün günlük görev değiştirme hakkı kullanıldı mı. */
  gorevDegisti: boolean;
  /** Bot firmaysa davranış ayarı. */
  bot?: { zorluk: "kolay" | "orta" | "zor" | "usta" | "acemi"; sonKarar: number };
  /** Borsa: bu firmanın hisse defteri (firma kimliği ya da "piyasa" -> adet), fiyat ve saatlik geçmiş. */
  hisse: { fiyat: number; gecmis: number[]; sahipler: Record<string, number> };
  /** Başka firmaların hissesini en son ne zaman aldı (1 saat dolmadan satamaz). */
  alislar: Record<string, number>;
  /** Son 3 günün net kârı (yeni başta). */
  netGecmis: number[];
  /** Günlük ödül sınırına takılıp sonraki günlere kalan görev ödülü (sınır açıldıkça kasaya geçer). */
  bekleyenOdul?: number;
  /** Banka kredisi borcu. */
  borc: number;
  /** Kasa eksiye düştüğü dakika (1 gün süre tanınır). */
  eksiDk?: number;
  /** Çok oyunculuda sahibi çevrimdışıyken firma uyur: sabit giderler ve banka süresi durur. */
  uyku?: boolean;
  /** Otomatik insan kaynakları ayarı (sadece oyuncu firmaları). */
  ik?: IkAyar;
  /** Olay kartı türüne göre otomatik seçim: varsa kart sorulmadan bu seçenek uygulanır. */
  otoKarar?: Partial<Record<OtoKararTuru, string>>;
  /** Uykuya daldığı an ve o andaki kasa ("sen yokken" özeti için). */
  uykuBas?: { dk: number; kasa: number };
  /** Süren reklam kampanyaları (bilinirlik). */
  reklamlar: Reklam[];
  /** Sadakat kartı kuruldu mu. */
  sadakat: boolean;
  /** Renk, şerit, logo ve slogan (sadece görünüş). */
  kimlik: import("./kimlik.js").FirmaKimligi;
  /** Uluslararası sefer izni alınan ülkeler. */
  izinler: string[];
  /** Sınırda hatasız kontrol edilen kimlik sayısı. */
  sinirDogru?: number;
}

/** Kardeşler arası teklif (şube ya da kurucu hissesi satışı). */
export interface Teklif {
  id: string;
  tur: "sube" | "hisse";
  gonderen: string;
  alici: string;
  sehirId?: string;
  adet?: number;
  fiyat: number;
  sonDk: number;
}

/** Oyuncu kapatana kadar aynı otobüsle sürekli gidip gelen hat. */
export interface Hat {
  id: string;
  otobusId: string;
  duraklar: string[];
  hiz: SpeedRule;
  ikram: IkramId;
  /** Varış şehrinde dönüşten önce bekleme. */
  donusBeklemeDk: number;
  /** Başlangıç şehrine dönünce yeni turdan önce bekleme. */
  tekrarBeklemeDk: number;
  aktif: boolean;
  tur: number;
  /** Hattın biten seferlerinden toplamlar. */
  yolcu?: number;
  gelir?: number;
  net?: number;
}

export interface GunOzeti {
  /** Bilet geliri (ana gelir). */
  bilet: number;
  /** Yatırımlar (otobüs, şube, eklenti) hariç net. */
  net: number;
  ceza: number;
  odul: number;
  sefer: number;
}

export type GorevTuru = "gunluk" | "hat" | "basarim" | "koleksiyon" | "personel";
export type GorevOlcut =
  | "yolcu" | "rotarsizSefer" | "doluSefer" | "sehreSefer" | "toplamYolcu" | "cezasizGun" | "otobusSayisi" | "subeSayisi"
  | "puan" | "ziyaret" | "cezasizSefer" | "sefer" | "yurtDisiSefer" | "kar";

export interface Gorev {
  id: string;
  tur: GorevTuru;
  /** Benzersiz anahtar (başarımlar bir kez verilir). */
  anahtar: string;
  baslik: string;
  olcut: GorevOlcut;
  hedef: number;
  ilerleme: number;
  /** Para ödülü (₺). */
  odul: number;
  /** Ek ödül: rozet, unvan ya da çalışana yıldız. */
  ekOdul?: string;
  durum: "aktif" | "tamam" | "toplandi" | "bitti";
  bitisDk?: number;
  sehirId?: string;
  /** "ziyaret" ölçütü için gereken şehirler. */
  sehirler?: string[];
  personelId?: string;
}

/** Otomatik karara bağlanabilen kart türleri. */
export type OtoKararTuru = "mola" | "kaza" | "kapanma" | "ariza";
export type OlayTuru = "radar" | "polis" | "kaza" | "kapanma" | "ariza" | "mola" | "yolcu" | "hava" | "sinir";

/** Oyuncudan karar bekleyen olay kartı. Süresi dolarsa varsayılan seçenekle kapanır. */
export interface Kart {
  id: string;
  firmaId: string;
  seferId: string;
  tur: OlayTuru;
  baslik: string;
  metin: string;
  secenekler: { id: string; ad: string; aciklama: string }[];
  varsayilan: string;
  sonDk: number;
  /** Sınır kapısında kimlik kontrolü kartı. */
  sinir?: SinirKontrolu;
}

export interface SinirYolcu {
  ad: string;
  /** Bilet kaydındaki ad. */
  biletAdi: string;
  dogum: string;
  pasaportBitis: string;
  vize: "var" | "yok" | "gerekmez";
  foto: string;
  /** Pasaporttaki fotoğraf. */
  belgeFoto: string;
  /** Oyuncuya gösterilmez: sorunun türü. */
  sorun?: "pasaport" | "vize" | "isim" | "sahte";
}

export interface SinirKontrolu {
  kapi: string;
  ulke: string;
  bugun: string;
  yolcular: SinirYolcu[];
}

export interface SinirNoktasi {
  seg: number;
  km: number;
  tur: "kapi" | "ab";
  kapi: string;
  /** Girilen ülke. */
  giris: string;
  gecildi: boolean;
}

export interface HavaOlayi {
  sehirId: string;
  gun: number;
  tur: "kar" | "sis" | "yagmur";
}

export interface Yorum {
  dakika: number;
  seferId: string;
  yildiz: number;
  metin: string;
}

export interface IkAyar {
  acik: boolean;
  /** İlandan alınacak en düşük tecrübe yıldızı. */
  minYildiz: number;
  /** Hostes de alınıp yerleştirilsin mi. */
  hostes: boolean;
  /** Yorgun çalışanı dinlenmiş yedekle değiştir, her rolde 1 yedek tut. */
  yedek: boolean;
  /** Günde bir zayıf çalışanı ilandaki daha tecrübelisiyle değiştir. */
  iyilestir: boolean;
}

export interface Personel {
  id: string;
  /** null: iş ilanındaki aday. */
  firmaId: string | null;
  rol: PersonelRol;
  ad: string;
  /** 1-5 tecrübe yıldızı. */
  yildiz: number;
  /** Günlük maaş (₺). */
  maas: number;
  /** 0-100. */
  moral: number;
  /** Atandığı otobüs. */
  otobusId?: string;
  /** Otobüs yoldayken yapılan atama: otobüs bir şehre varınca binecek. */
  bekledigiOtobusId?: string;
  /** Şoförün son seferdeki kesintisiz sürüşü: mola süresi dolmadan yeni sefere çıkarsa yorgunluk sürer. */
  surus?: { dk: number; bitisDk: number };
}

export interface Haber {
  dakika: number;
  tur: "yakit" | "etkinlik" | "bayram" | "personel" | "firma" | "hava";
  metin: string;
}

export interface Bus {
  id: string;
  /** Kolay okunur plaka, ör. "34 KT 101". */
  plaka: string;
  /** Otobüs yoldayken seçilen eklentiler: otobüs varınca takılır, parası o zaman ödenir. */
  bekleyenEklentiler?: EklentiId[];
  /** Sponsor giydirmesi: günlük gelir getirir, firma rengi kısmen kaybolur. */
  sponsor?: boolean;
  firmaId: string;
  tip: BusTypeId;
  yakit: FuelType;
  /** 0-100 araç durumu. */
  durum: number;
  /** Duruyorsa bulunduğu şehir. Yoldaysa son çıktığı şehir. */
  sehirId: string;
  toplamKm: number;
  eklentiler: EklentiId[];
  soforId?: string;
  hostesId?: string;
  /** Bakımdaysa bitiş dakikası. */
  bakimBitisDk?: number;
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

export interface Reklam { tur: "billboard" | "sosyal" | "bayram"; sehirId?: string; etki: number; basDk: number; bitisDk: number }

export interface Trip {
  id: string;
  firmaId: string;
  otobusId: string;
  duraklar: string[];
  tur: TripKind;
  kalkisDk: number;
  hiz: SpeedRule;
  ikram: IkramId;
  durum: TripStatus;
  /** Durak i ile i+1 arası km. */
  segmentKm: number[];
  /** Her segmentte satılmış koltuk sayısı (kapasiteyi asla geçemez). */
  dolu: number[];
  biletler: Ticket[];
  /** Yurt dışı: sınır geçişleri ve Hazar feribotu segmentleri. */
  sinirlar?: SinirNoktasi[];
  feribotSeg?: number[];
  /** Sefer bitince bilet listesi kayıt küçük kalsın diye silinir, yerine sayılar kalır. */
  ozet?: { bilet: number; yolcu: number };
  /** Yolculuk ilerlemesi. */
  segment: number;
  segmentIlerlemeKm: number;
  durakBeklemeKalanDk: number;
  varisDk?: number;
  gelir: number;
  gider: number;
  /** Kalkışta otobüsteki ekip. */
  soforId?: string;
  hostesId?: string;
  /** Varışta yolcuların ortalama memnuniyeti (1-5). */
  memnuniyet?: number;
  /** Planlanan varış (rötar hesabı için). */
  planlananVarisDk: number;
  /** Son moladan beri sürüş dakikası. */
  surusDk: number;
  /** Mola atlandıysa şoför yorgun (kaza riski artar, polis ceza keser). */
  yorgun: boolean;
  /** Olay yüzünden bekleme (mola, kaza, kapanma, arıza). */
  beklemeDk: number;
  /** Cevap bekleyen kart varsa sefer durur. */
  kartId?: string;
  /** Memnuniyete olay katkıları (mola +, kaza -, vb.). */
  olayEtkisi: number;
  /** Gidiş-dönüş çiftinin diğer seferi. */
  esSeferId?: string;
  /** Tekrarlı hattın seferiyse hat ve yön. */
  hatId?: string;
  hatYon?: "gidis" | "donus";
  /** Yolculuk günlüğü. */
  olaylar: { dakika: number; tur: OlayTuru; metin: string }[];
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
  surum: 14;
  tohum: number;
  rng: RngState;
  dakika: number;
  sehirler: Record<string, City>;
  firmalar: Company[];
  otobusler: Bus[];
  seferler: Trip[];
  etkinlikler: CityEvent[];
  /** Firmaların çalışanları ve iş ilanındaki adaylar. */
  personel: Personel[];
  /** Haber bandı (en yenisi başta, en fazla 40). */
  haberler: Haber[];
  kartlar: Kart[];
  /** Testler ve "rahat mod" için: yol olayları kapalı. */
  olaylarKapali?: boolean;
  hava: HavaOlayi[];
  /** Haber bandının yakıt fiyatlarına etkisi (1 = başlangıç fiyatı). */
  yakitCarpani: Record<FuelType, number>;
  sonrakiId: number;
  teklifler: Teklif[];
}
