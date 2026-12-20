/**
 * Oyunun bütün sayıları burada. Denge testleri bu değerleri ölçer; değiştirmek için kod değil bu dosya düzenlenir.
 * Paralar oyun ölçeğindedir (bkz. tasarım belgesi, "Denge sorunları").
 */
export type BusTypeId = "2+2" | "2+1" | "1+1" | "cift-katli";
export type FuelType = "dizel" | "lpg" | "benzin";
export type TripKind = "direkt" | "ekspres" | "normal";
export type PersonelRol = "sofor" | "hostes" | "evrak";
export type IkramId = "yok" | "su" | "sicak" | "yemek";
export type EklentiId = "klima" | "ekran" | "wifi" | "usb" | "muzik" | "diz" | "hgs" | "takograf" | "gps";

export interface Eklenti {
  id: EklentiId;
  ad: string;
  fiyat: number;
  /** Yolcu memnuniyetine ve seçimine katkı (konfor puanı). */
  konfor: number;
  /** Km başına ek bakım gideri (₺). */
  bakimTlPerKm: number;
  aciklama: string;
}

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
  yurtDisi: {
    /** Her ülke için tek seferlik uluslararası sefer izni. */
    izinUcreti: 25_000,
    /** Türkiye sınır kapısında bekleme (dk); bayramda x1,5. */
    kapiBeklemeMin: 60, kapiBeklemeMax: 240, bayramCarpani: 1.5,
    /** İki yabancı ülke arasındaki sınırda bekleme. */
    abBeklemeMin: 20, abBeklemeMax: 60,
    /** Hazar feribotu (Bakü-Aktau): otobüs başı ücret ve geçiş süresi. */
    feribotUcreti: 15_000, feribotSuresiDk: 1200,
    /** Kimlik kontrolü: gösterilen yolcu, en fazla sorunlu yolcu, kaçırılan sorunlu yolcu cezası ve bekletme. */
    kontrolYolcu: 6, sorunluMax: 3, kacirmaCeza: 12_000, kacirmaBeklemeDk: 60,
    /** Gerçek yolcuyu reddetmek: bilet iadesi ve puan kaybı. */
    yanlisRedPuan: 0.05,
    /** Evrak memurunun hata oranı (yıldız 1 -> 5). Memur yoksa bot firmaların hata oranı. */
    evrakHata: [0, 0.15, 0.11, 0.08, 0.05, 0.02], botHata: 0.08,
    /** Vize isteyen ülkeler (oyun kuralı: Schengen). */
    vizeli: ["Bulgaristan", "Yunanistan", "Romanya"],
  },
  /** Reklam, sadakat kartı ve sponsor giydirmesi. Bilinirlik yolcunun seçim faydasına eklenir. */
  reklam: {
    billboard: { ucret: 15_000, etki: 0.15, sureDk: 2 * 1440 },
    sosyal: { ucret: 40_000, etki: 0.08, sureDk: 2 * 1440 },
    bayram: { ucret: 60_000, etki: 0.1, sureDk: 3 * 1440 },
    /** Aynı yerde süren kampanya varken yenisinin etkisi bu oranla azalır. */
    azalan: 0.5,
    enFazla: 0.4,
    /** Fayda katsayısı: 0.15 bilinirlik ≈ %25 daha fazla pay. */
    faydaKatsayi: 1.5,
    sadakatKurulus: 50_000,
    /** Kart sahibi yolcu fiyat %15 pahalı olsa bile tercih eder (fiyat katsayısı 3 x 0.15). */
    sadakatFayda: 0.45,
    /** Bedava biletlerin maliyeti: bilet gelirinin %3'ü. */
    sadakatMaliyet: 0.03,
    sadakatEnAzPuan: 3,
    sponsorGunluk: 800,
  },
  borsa: { hisseSayisi: 1_000_000, kurucuPayi: 0.6, kontrolPayi: 0.51, komisyon: 0.01, satisBeklemeDk: 60, temettuOrani: 0.1, havaMin: 0.7, havaMax: 1.3, botSatisPrimi: 0.2, gecmisSaat: 72 },
  kredi: { limitOrani: 0.5, gunlukFaiz: 0.02 },
  iflas: { sureDk: 1440, satinAlinanKasaPayi: 0.5 },
  sube: { ilce: 45_000, kucukIl: 60_000, ortaIl: 90_000, buyukSehir: 120_000, yurtDisi: 150_000, kapatmaIade: 0.4, subesizTalepCarpani: 0.5 },
  /** Şube olmayan şehirde bilet satan yerel acente: ucuz kurulur, satış başına komisyon alır. */
  acente: { kurulus: 5_000, komisyon: 0.1, talepCarpani: 0.8 },
  /** Gidiş-dönüş seferinde dönüşün varıştan en az kaç dakika sonra kalkabileceği. */
  donusEnAzBeklemeDk: 30,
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
    k: 0.6,
    a: 0.8,
    b: 1.2,
    takvim: { haftaSonu: 1.3, bayram: 2.0, yazTatiliSahil: 1.5, etkinlik: 2.5 },
    /** Logit seçim katsayıları. */
    secim: { fiyat: 3.0, puan: 0.8, konfor: 0.6, sure: 0.4 },
    /** Satışların zamana dağılımı: yoğunluk ~ (t/T)^us; us=2 → son çeyrekte satışların ~%58'i. */
    satisEgrisiUs: 2,
  },
  gider: {
    /** Lastik, yağ gibi sürekli aşınma gideri (km başına). */
    bakimTlPerKm: 1.5,
    yolUcretiTlPerKm: 1.2,
  },
  personel: {
    /** Günlük maaş, yıldıza göre (indeks = yıldız). Her oyun günü 00:00'da ödenir. */
    maas: { sofor: [0, 1200, 1600, 2100, 2700, 3400], hostes: [0, 800, 1050, 1350, 1700, 2100], evrak: [0, 900, 1150, 1450, 1800, 2200] },
    /** Yeni firmaya verilen ilk şoförler. */
    baslangicSofor: 3,
    baslangicSoforYildiz: 2,
    /** İş ilanında bekleyen aday sayısı (her gün yarısı yenilenir). */
    adaySayisi: 10,
    /** Her firma için ilana eklenen aday (bütün firmalar aynı ilandan alır), en fazla adayEnFazla. */
    firmaBasinaAday: 2,
    adayEnFazla: 40,
    /** Sürüş saati başına moral kaybı, boşta saat başına kazanç. */
    moralKayipSaat: 1.2,
    moralKazancSaat: 2,
    /** Morali bu değerin altına düşen çalışanın günlük istifa ihtimali. */
    istifaMoral: 25,
    istifaOlasilik: 0.3,
  },
  bakim: {
    /** Durum puanı başına bakım ücreti (₺), otobüs fiyatına göre ölçeklenir (140 bin ₺ = 1). */
    puanBasinaTl: 350,
    /** Bakım süresi: sabit + kayıp puan başına dakika; en fazla 6 saat. */
    sabitDk: 120,
    puanBasinaDk: 4,
    maxDk: 360,
    /** Km başına durum kaybı. */
    kmBasinaKayip: 0.004,
  },
  ikram: {
    yok: { ad: "İkram yok", yolcuBasiTl: 0, etki: [-0.1, -0.5] },
    su: { ad: "Su + kek", yolcuBasiTl: 8, etki: [0, 0] },
    sicak: { ad: "Sıcak içecek + atıştırmalık", yolcuBasiTl: 20, etki: [0.15, 0.3] },
    yemek: { ad: "Yemek servisi", yolcuBasiTl: 45, etki: [0.25, 0.6] },
    /** etki: [kısa yol, uzun yol] memnuniyet katkısı; uzun yol eşiği. */
    uzunYolKm: 300,
  } satisfies Record<IkramId, { ad: string; yolcuBasiTl: number; etki: [number, number] }> & { uzunYolKm: number },
  eklentiler: [
    { id: "klima", ad: "Klima", fiyat: 8_000, konfor: 0.15, bakimTlPerKm: 0.15, aciklama: "Yazın şart; yoksa şikâyet gelir" },
    { id: "ekran", ad: "Koltuk arkası ekran", fiyat: 12_000, konfor: 0.15, bakimTlPerKm: 0.1, aciklama: "Uzun yolda yolcuyu oyalar" },
    { id: "wifi", ad: "Wi-Fi", fiyat: 6_000, konfor: 0.1, bakimTlPerKm: 0.05, aciklama: "Genç yolcu sever" },
    { id: "usb", ad: "USB şarj", fiyat: 2_000, konfor: 0.05, bakimTlPerKm: 0.02, aciklama: "Ucuz ama yolcu fark eder" },
    { id: "muzik", ad: "Müzik sistemi", fiyat: 3_000, konfor: 0.05, bakimTlPerKm: 0.02, aciklama: "Kulaklıkla kişisel müzik" },
    { id: "diz", ad: "Geniş diz mesafesi", fiyat: 15_000, konfor: 0.2, bakimTlPerKm: 0, aciklama: "Rahat koltuk, yüksek puan" },
    { id: "hgs", ad: "HGS", fiyat: 1_500, konfor: 0, bakimTlPerKm: 0, aciklama: "Otoyol ve köprü ücretinde %10 indirim" },
    { id: "takograf", ad: "Takograf ve hız uyarıcı", fiyat: 5_000, konfor: 0, bakimTlPerKm: 0.02, aciklama: "Radar cezası riskini düşürür" },
    { id: "gps", ad: "GPS yol bilgisi", fiyat: 4_000, konfor: 0, bakimTlPerKm: 0.02, aciklama: "Radar noktalarını gösterir" },
  ] satisfies Eklenti[],
  puan: {
    /** Bir seferin firma puanına etkisi: alfa = min(maxAlfa, yolcu / yolcuOlcek). */
    maxAlfa: 0.15,
    yolcuOlcek: 300,
    /** Ortalama fiyatın tabanın bu katını aşması "fırsatçı firma" yorumu getirir. */
    acgozluEsik: 1.4,
    acgozluCeza: 0.8,
    hizliCeza: 0.3,
  },
  olay: {
    /** Km başına radar noktası. */
    radarKm: 1 / 120,
    /** Radarda ceza yeme olasılığı, sürüş kuralına göre. */
    radarCeza: { yavas: 0, normal: 0.04, hizli: 0.45 },
    radarCezaTl: 2_500,
    /** Saatte trafik polisi kontrolü olasılığı. */
    polisSaat: 0.06,
    polisHizCeza: 0.35,
    molaIhlaliCezaTl: 6_000,
    hizCezaTl: 3_000,
    /** Km başına kaza olasılığı (normal sürüş, 3 yıldızlı şoför, açık hava). */
    kazaKm: 1 / 60_000,
    kazaCarpan: { yavas: 0.6, normal: 1, hizli: 2.2, yorgun: 2.5 },
    kazaHasarTl: { min: 15_000, max: 60_000 },
    kazaRotarDk: { min: 60, max: 180 },
    kazaDurumKaybi: 20,
    /** Saatte "başkasının kazası, yol kapandı" olasılığı. */
    kapanmaSaat: 0.025,
    kapanmaBekleDk: { min: 60, max: 150 },
    sapmaEkKm: { min: 15, max: 45 },
    /** Arıza: km başına taban olasılık + durum 60'ın altına indikçe karesel artış. */
    arizaTabanKm: 1 / 400_000,
    arizaEkKm: 1 / 2_500,
    yolYardimiTl: 8_000,
    yolYardimiDk: 90,
    /** Saatte yolcu olayı olasılığı. */
    yolcuOlayiSaat: 0.05,
    /** 4,5 saat kesintisiz sürüşten sonra 45 dakika mola. */
    molaSurusDk: 270,
    molaDk: 45,
    /** Karar kartı bu kadar oyun dakikası içinde cevaplanmazsa varsayılan seçenekle kapanır. */
    kartSuresiDk: 20,
    /** Rötar puan cezası: her 30 dakikada bir, en fazla 1 puan. */
    rotarCezaYarimSaat: 0.15,
  },
  hava: {
    /** Günlük hava olayı sayısı ve etkileri. */
    gunlukOlay: 3,
    kar: { hiz: 0.6, kaza: 2, ad: "Kar" },
    sis: { hiz: 0.8, kaza: 1.5, ad: "Sis" },
    yagmur: { hiz: 0.9, kaza: 1.3, ad: "Sağanak yağmur" },
  },
  sigorta: {
    zorunlu: { ad: "Zorunlu trafik", gunlukPrimOtobus: 100, karsilama: 0.3 },
    kasko: { ad: "Kapsamlı kasko", gunlukPrimOtobus: 400, karsilama: 0.9 },
  },
  haber: {
    /** Dakika başına yakıt haberi olasılığı (günde ortalama 1). */
    yakitHaberiDk: 1 / 1440,
    /** Her gün yakıt fiyatı başlangıca bu oranda yaklaşır. */
    ortalamayaDonus: 0.1,
    /** Her gün ertesi gün için ilan edilen etkinlik sayısı. */
    gunlukEtkinlik: 2,
  },
  /** Yol ağına bağlı olmayan (feribotlu) şehirler için kuş uçuşu mesafeyi karayoluna çeviren katsayı. */
  karayoluKatsayisi: 1.3,
} as const;

export type Balance = typeof balance;

export function eklenti(id: EklentiId): Eklenti {
  const e = balance.eklentiler.find((x) => x.id === id);
  if (!e) throw new Error(`Bilinmeyen eklenti: ${id}`);
  return e;
}

export function busType(id: BusTypeId): BusType {
  const t = balance.filo.tipler.find((x) => x.id === id);
  if (!t) throw new Error(`Bilinmeyen otobüs tipi: ${id}`);
  return t;
}
