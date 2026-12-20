/**
 * Çok oyunculu oda: ayrı sunucu yok. Odayı kuran telefon (kurucu) dünyayı yürütür,
 * komutları sıraya koyar ve sıralı komut günlüğünü (log) depoya yazar. Diğer telefon aynı
 * tohumlu simülasyonu aynı komutlarla aynı dakikalarda çalıştırır; böylece iki dünya birebir aynı kalır.
 * Ara ara tam kayıt ve özet (hash) yazılır: bir telefon kayarsa kayıttan yeniden kurulur.
 * Kurucu kaybolursa (nabız durursa) diğer telefon kuruculuğu devralır.
 *
 * Bu dosya taşıma katmanından bağımsızdır: Firestore, tarayıcı içi sahte depo ya da testteki bellek deposu
 * aynı `OdaDepo` arayüzünü uygular.
 */
import { botlariKur } from "./bot.js";
import type { World } from "./types.js";
import { applyCommand, createWorld, kayitGoc, step, type Command, type Result } from "./world.js";

/** Protokol sürümü: uyumsuz değişiklikte artar, eski sürümdeki telefon odaya katılamaz. */
export const ODA_PROTOKOLU = 1;
/** Kaç oyun dakikada bir tam kayıt yazılır. */
export const KAYIT_ARALIGI_DK = 240;
/** Kurucu en geç bu kadar ms'de bir yazar (nabız). */
export const NABIZ_MS = 2000;
/** Bu kadar ms nabız gelmezse kurucu gitmiş sayılır. */
export const DEVIR_MS = 12000;
/** Oyuncu nabzı bu kadar eskiyse oyuncu çevrimdışı sayılır. */
export const OYUNCU_ZAMAN_ASIMI_MS = 30000;

export interface LogKaydi {
  /** Sıra numarası (1'den başlar, hiç boşluk olmaz). */
  s: number;
  /** Komutun uygulandığı oyun dakikası (o dakikanın adımından önce). */
  d: number;
  /** Komutu gönderen oyuncu. */
  o: string;
  /** İstek kimliği (sonucu gönderene göstermek için). */
  i: string;
  c?: Command;
  /** Kurucu komutu reddettiyse sebebi (komut uygulanmaz). */
  red?: string;
}

export interface OdaDurumu {
  protokol: number;
  kurucu: string;
  /** Kurucunun dünyasının dakikası: misafir buraya kadar ilerleyebilir. */
  adim: number;
  hiz: number;
  /** Son kayıttan bu yana komutlar (JSON). */
  log: string[];
  logSon: number;
  kayitDk: number;
  hash: { dk: number; h: string };
  /** Her kurucu yazışında bir artar. */
  nabiz: number;
}

export interface Oyuncu {
  ad: string;
  /** Oyuncunun istediği hız (0 = dur). */
  hiz: number;
  /** Oyuncunun kendi saatine göre son görülme (ms). */
  nabiz: number;
}

export interface Istek {
  id: string;
  o: string;
  c: Command;
}

export interface OdaDepo {
  /** Oda yoksa kurar (varsa false). */
  olustur(d: OdaDurumu, kayit: string): Promise<boolean>;
  durumOku(): Promise<OdaDurumu | null>;
  durumDinle(cb: (d: OdaDurumu) => void): () => void;
  kayitOku(): Promise<{ dk: number; veri: string } | null>;
  /** Yalnızca kurucu hâlâ `ben` ve nabız `nabiz` ise yazar (kayıt da verildiyse aynı anda). */
  kurucuYaz(ben: string, nabiz: number, d: Partial<OdaDurumu>, kayit?: { dk: number; veri: string }): Promise<boolean>;
  /** Kurucu `eski` ve nabız `nabiz` iken `yeni` kurucu olur ve nabız `nabiz + 1` olur. */
  devral(eski: string, nabiz: number, yeni: string): Promise<boolean>;
  istekGonder(i: Istek): Promise<void>;
  istekleriDinle(cb: (liste: Istek[]) => void): () => void;
  istekSil(ids: string[]): Promise<void>;
  oyuncuYaz(oid: string, o: Oyuncu): Promise<void>;
  oyunculariDinle(cb: (o: Record<string, Oyuncu>) => void): () => void;
}

/** Anahtar sırasından bağımsız dünya özeti (FNV-1a, 2 x 32 bit). */
export function dunyaOzeti(w: World): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
  const ekle = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ c, 0x5bd1e995) ^ (h2 >>> 15);
    }
  };
  const gez = (v: unknown): void => {
    if (v === null || v === undefined) { ekle("~"); return; }
    if (typeof v === "number") { ekle(String(v)); ekle(","); return; }
    if (typeof v === "string") { ekle(v); ekle("\u0001"); return; }
    if (typeof v === "boolean") { ekle(v ? "T" : "F"); return; }
    if (Array.isArray(v)) { ekle("["); for (const x of v) gez(x); ekle("]"); return; }
    if (typeof v === "object") {
      ekle("{");
      for (const k of Object.keys(v as object).sort()) {
        const x = (v as Record<string, unknown>)[k];
        if (x === undefined) continue;
        ekle(k); ekle(":"); gez(x);
      }
      ekle("}");
    }
  };
  gez(w);
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

/** Komut başka oyuncunun firmasına dokunuyor mu? */
function yetkiHatasi(w: World, o: string, c: Command): string | undefined {
  if (c.tip === "firmaKur") return undefined;
  if (c.tip === "firmaUyku") return "Bu komutu yalnızca oda verir";
  const firmaId = (c as { firmaId?: string }).firmaId;
  const f = w.firmalar.find((x) => x.id === firmaId);
  if (!f || f.sahip !== o) return "Bu firma senin değil";
  return undefined;
}

let istekSayaci = 0;
export function istekId(oid: string): string {
  istekSayaci++;
  return `${oid.slice(0, 6)}-${Date.now().toString(36)}-${istekSayaci}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export interface OdaKurulumu {
  oid: string;
  oyuncuAdi: string;
  firmaAdi: string;
  ilkSube: string;
  tohum: number;
  botSayisi: number;
  zorluk: "kolay" | "orta" | "zor";
}

export class Oda {
  w: World;
  rol: "kurucu" | "misafir";
  readonly oid: string;
  private depo: OdaDepo;
  private durum: OdaDurumu;
  private log: LogKaydi[] = [];
  private uygulanan: number;
  private bekleyen: Istek[] = [];
  private islenen = new Set<string>();
  private silinecek: string[] = [];
  private oyuncular: Record<string, Oyuncu> = {};
  private sonNabizDegisimi: number;
  private sonYazma = 0;
  private yaziliyor = false;
  private kayitGerekli = false;
  private kirli = false;
  private yukleniyor = false;
  private kapat: (() => void)[] = [];
  private istedigimHiz = 1;
  /** Kendi isteklerimin sonucu (istek kimliği ile). */
  onSonuc?: (istekId: string, r: Result) => void;
  /** Dünya değişti (arayüz yenilensin). */
  onDegisim?: () => void;
  /** Bilgi mesajı (devir, yeniden eşitleme). */
  onBilgi?: (metin: string) => void;
  /** Test ve tanı için sayaçlar. */
  readonly sayac = { yenidenYukleme: 0, devir: 0, yazma: 0 };
  saat: () => number;

  private constructor(depo: OdaDepo, oid: string, w: World, durum: OdaDurumu, saat: () => number) {
    this.depo = depo;
    this.oid = oid;
    this.w = w;
    this.durum = durum;
    this.saat = saat;
    this.rol = durum.kurucu === oid ? "kurucu" : "misafir";
    this.uygulanan = 0;
    this.sonNabizDegisimi = saat();
  }

  /** Yeni oda kurar; kurucu bu telefondur. */
  static async kur(depo: OdaDepo, k: OdaKurulumu, saat: () => number = Date.now): Promise<Oda | string> {
    const w = createWorld(k.tohum);
    const r = applyCommand(w, { tip: "firmaKur", ad: k.firmaAdi, insan: true, ilkSube: k.ilkSube, sahip: k.oid, ik: true });
    if (!r.ok) return r.hata;
    botlariKur(w, k.botSayisi, k.zorluk);
    const veri = JSON.stringify(w);
    const durum: OdaDurumu = {
      protokol: ODA_PROTOKOLU, kurucu: k.oid, adim: w.dakika, hiz: 1, log: [], logSon: 0,
      kayitDk: w.dakika, hash: { dk: w.dakika, h: dunyaOzeti(w) }, nabiz: 0,
    };
    if (!(await depo.olustur(durum, veri))) return "Bu oda kodu kullanılıyor, tekrar dene";
    const oda = new Oda(depo, k.oid, w, durum, saat);
    await oda.baslat(k.oyuncuAdi);
    return oda;
  }

  /** Var olan odaya katılır (ya da sayfa yenilenince geri döner). */
  static async katil(depo: OdaDepo, oid: string, oyuncuAdi: string, saat: () => number = Date.now): Promise<Oda | string> {
    const durum = await depo.durumOku();
    if (!durum) return "Böyle bir oda yok";
    if (durum.protokol !== ODA_PROTOKOLU) return "Oda başka bir oyun sürümünde kurulmuş, iki telefonda da sayfayı yenileyin";
    const kayit = await depo.kayitOku();
    if (!kayit) return "Oda kaydı okunamadı";
    const oda = new Oda(depo, oid, kayitGoc(JSON.parse(kayit.veri)), durum, saat);
    oda.durumIsle(durum);
    oda.yetis(Infinity);
    await oda.baslat(oyuncuAdi);
    return oda;
  }

  private async baslat(oyuncuAdi: string): Promise<void> {
    this.kapat.push(this.depo.durumDinle((d) => this.durumIsle(d)));
    this.kapat.push(this.depo.istekleriDinle((l) => this.istekleriIsle(l)));
    this.kapat.push(this.depo.oyunculariDinle((o) => { this.oyuncular = o; }));
    this.oyuncuAdi = oyuncuAdi;
    await this.nabizGonder();
  }
  private oyuncuAdi = "";
  private sonOyuncuNabzi = 0;

  private async nabizGonder(): Promise<void> {
    this.sonOyuncuNabzi = this.saat();
    try {
      await this.depo.oyuncuYaz(this.oid, { ad: this.oyuncuAdi, hiz: this.istedigimHiz, nabiz: this.saat() });
    } catch { /* ağ yok: sonraki nabızda */ }
  }

  durdur(): void {
    for (const k of this.kapat) k();
    this.kapat = [];
  }

  /** Bu oyuncunun firması (henüz yoksa undefined). */
  get firmam() { return this.w.firmalar.find((f) => f.sahip === this.oid); }
  get hiz(): number { return this.durum.hiz; }
  get kurucuId(): string { return this.durum.kurucu; }
  get geride(): number { return this.durum.adim - this.w.dakika; }
  oyuncuListesi(): { oid: string; ad: string; hiz: number; cevrimici: boolean }[] {
    const simdi = this.saat();
    return Object.entries(this.oyuncular).map(([oid, o]) => ({ oid, ad: o.ad, hiz: o.hiz, cevrimici: oid === this.oid || simdi - o.nabiz < OYUNCU_ZAMAN_ASIMI_MS }));
  }

  /** Komutu gönderir; sonucu onSonuc ile gelir. Kurucu kendi komutunu hemen sıraya koyar. */
  gonder(c: Command): string {
    const i: Istek = { id: istekId(this.oid), o: this.oid, c };
    if (this.rol === "kurucu") this.bekleyen.push(i);
    else this.depo.istekGonder(i).catch(() => this.onSonuc?.(i.id, { ok: false, hata: "Bağlantı yok, komut gönderilemedi" }));
    return i.id;
  }

  hizIste(h: number): void {
    this.istedigimHiz = h;
    void this.nabizGonder();
  }

  private durumIsle(d: OdaDurumu): void {
    if (d.nabiz !== this.durum.nabiz || d.kurucu !== this.durum.kurucu) this.sonNabizDegisimi = this.saat();
    const eskiKurucu = this.durum.kurucu;
    if (this.rol === "kurucu") {
      // Kendi yazışımızın yankısı ya da kuruculuğu kaybetmemiz
      if (d.kurucu !== this.oid) {
        this.rol = "misafir";
        this.durum = d;
        this.onBilgi?.("Oyunu artık diğer telefon yürütüyor");
        void this.yenidenYukle();
      }
      return;
    }
    this.durum = d;
    if (d.kurucu === this.oid && eskiKurucu !== this.oid) {
      // Sayfa yenilenip geri dönen kurucu: bu telefon kurucu olarak devam eder
      this.rol = "kurucu";
    }
    for (const satir of d.log) {
      const e = JSON.parse(satir) as LogKaydi;
      if (e.s > this.uygulanan && !this.log.some((x) => x.s === e.s)) this.log.push(e);
    }
    this.log.sort((a, b) => a.s - b.s);
    if (this.rol === "kurucu") {
      // Geri dönen kurucu, sıradaki numarayı günlükten devam ettirir
      this.durum.logSon = Math.max(d.logSon, this.durum.logSon);
    }
  }

  /** Bu dakikaya ait günlük kayıtlarını uygular. false: kayma var, yeniden yüklenmeli. */
  private dakikaKomutlari(): boolean {
    while (this.log.length > 0) {
      const e = this.log[0]!;
      if (e.s <= this.uygulanan) { this.log.shift(); continue; }
      if (e.s !== this.uygulanan + 1) return false;
      if (e.d < this.w.dakika) return false;
      if (e.d > this.w.dakika) break;
      this.log.shift();
      this.uygula(e);
    }
    return true;
  }

  private uygula(e: LogKaydi): void {
    let r: Result;
    if (e.red || !e.c) r = { ok: false, hata: e.red ?? "Geçersiz komut" };
    else r = applyCommand(this.w, e.c);
    this.uygulanan = e.s;
    this.islenen.add(e.i);
    if (e.o === this.oid) this.onSonuc?.(e.i, r);
  }

  /** Misafir: kurucunun dakikasına kadar ilerler (en fazla `azami` adım). */
  private yetis(azami: number): void {
    let n = 0;
    while (this.w.dakika < this.durum.adim && n < azami) {
      if (!this.dakikaKomutlari()) { void this.yenidenYukle(); return; }
      step(this.w);
      n++;
      if (this.w.dakika === this.durum.hash.dk && dunyaOzeti(this.w) !== this.durum.hash.h) {
        this.onBilgi?.("Dünyalar kaydı, kayıttan yeniden eşitleniyor");
        void this.yenidenYukle();
        return;
      }
    }
    if (this.w.dakika === this.durum.adim && !this.dakikaKomutlari()) void this.yenidenYukle();
  }

  /** Son kayıttan ve günlükten dünyayı baştan kurar. */
  async yenidenYukle(): Promise<void> {
    if (this.yukleniyor) return;
    this.yukleniyor = true;
    try {
      this.sayac.yenidenYukleme++;
      let d: OdaDurumu | null, kayit: { dk: number; veri: string } | null;
      try {
        d = await this.depo.durumOku();
        kayit = await this.depo.kayitOku();
      } catch {
        this.yenidenYuklenecek = true;
        return;
      }
      if (!d || !kayit) return;
      this.yenidenYuklenecek = false;
      this.w = kayitGoc(JSON.parse(kayit.veri));
      this.durum = d;
      this.sonNabizDegisimi = this.saat();
      this.log = [];
      this.uygulanan = 0;
      this.rol = d.kurucu === this.oid ? "kurucu" : "misafir";
      const kayitlar = d.log.map((s) => JSON.parse(s) as LogKaydi).sort((a, b) => a.s - b.s);
      // Kayıttan önceki komutlar zaten kayıtta: kayıt dakikasından itibarenkiler uygulanır
      const ilk = kayitlar.find((e) => e.d >= kayit.dk);
      this.uygulanan = ilk ? ilk.s - 1 : d.logSon;
      this.log = kayitlar.filter((e) => e.s > this.uygulanan);
      this.yukleniyor = false;
      this.yetis(Infinity);
      this.onDegisim?.();
    } finally {
      this.yukleniyor = false;
    }
  }

  private yenidenYuklenecek = false;

  private istekleriIsle(liste: Istek[]): void {
    if (this.rol !== "kurucu") return;
    for (const i of liste) {
      if (this.islenen.has(i.id) || this.bekleyen.some((x) => x.id === i.id)) continue;
      this.bekleyen.push(i);
    }
  }

  /**
   * Saat tıkı: arayüz bunu 1000/hız ms'de bir çağırır (hız 0 iken de saniyede bir).
   * `adimAt` false ise dünya ilerlemez (duraklatma), ama istekler işlenir ve nabız yazılır.
   */
  tik(): void {
    const simdi = this.saat();
    if (simdi - this.sonOyuncuNabzi > 10000) void this.nabizGonder();
    if (this.yukleniyor) return;
    if (this.yenidenYuklenecek) { void this.yenidenYukle(); return; }
    if (this.rol === "kurucu") this.kurucuTik(simdi);
    else this.misafirTik(simdi);
  }

  private etkinHiz(simdi: number): number {
    const istekler = Object.entries(this.oyuncular)
      .filter(([oid, o]) => oid === this.oid || simdi - o.nabiz < OYUNCU_ZAMAN_ASIMI_MS)
      .map(([oid, o]) => (oid === this.oid ? this.istedigimHiz : o.hiz));
    if (!istekler.includes(this.istedigimHiz)) istekler.push(this.istedigimHiz);
    // Duraklatma ancak herkes isterse; yoksa en yavaş isteyenin hızı
    const calisan = istekler.filter((h) => h > 0);
    return calisan.length === 0 ? 0 : Math.min(...calisan);
  }

  private kurucuTik(simdi: number): void {
    if (!this.dakikaKomutlari()) { void this.yenidenYukle(); return; }
    for (const i of this.bekleyen) {
      if (this.islenen.has(i.id)) continue;
      let c: Command | undefined = i.c;
      let red = yetkiHatasi(this.w, i.o, i.c);
      if (c.tip === "firmaKur") c = { ...c, insan: true, sahip: i.o };
      if (red) c = undefined;
      const e: LogKaydi = { s: ++this.durum.logSon, d: this.w.dakika, o: i.o, i: i.id, ...(c ? { c } : { red: red! }) };
      this.durum.log.push(JSON.stringify(e));
      this.uygula(e);
      if (i.o !== this.oid) this.silinecek.push(i.id);
      this.kirli = true;
    }
    this.bekleyen = [];
    this.uykuDenetle(simdi);
    const hiz = this.etkinHiz(simdi);
    if (hiz !== this.durum.hiz) { this.durum.hiz = hiz; this.kirli = true; }
    if (hiz > 0) {
      step(this.w);
      this.durum.adim = this.w.dakika;
      if (this.w.dakika % KAYIT_ARALIGI_DK === 0) this.kayitGerekli = true;
    }
    this.onDegisim?.();
    if (this.kirli || this.kayitGerekli || simdi - this.sonYazma >= NABIZ_MS) void this.yaz();
  }

  /** Sahibi çevrimdışı olan oyuncu firması uyur, dönünce uyanır (günlüğe yazılır, iki telefonda aynı işler). */
  private uykuIlk = 0;
  private uykuDenetle(simdi: number): void {
    // Kuruculuğun ilk anlarında oyuncu nabızları henüz gelmemiş olabilir
    if (!this.uykuIlk) this.uykuIlk = simdi;
    if (simdi - this.uykuIlk < OYUNCU_ZAMAN_ASIMI_MS) return;
    for (const f of this.w.firmalar) {
      if (!f.insan || !f.sahip) continue;
      const o = this.oyuncular[f.sahip];
      const cevrimici = f.sahip === this.oid || (!!o && simdi - o.nabiz < OYUNCU_ZAMAN_ASIMI_MS);
      if (!!f.uyku === !cevrimici) continue;
      const c: Command = { tip: "firmaUyku", firmaId: f.id, uyku: !cevrimici };
      const e: LogKaydi = { s: ++this.durum.logSon, d: this.w.dakika, o: this.oid, i: `uyku-${f.id}-${this.durum.logSon}`, c };
      this.durum.log.push(JSON.stringify(e));
      this.uygula(e);
      this.kirli = true;
    }
  }

  private async yaz(): Promise<void> {
    if (this.yaziliyor) { this.kirli = true; return; }
    this.yaziliyor = true;
    this.kirli = false;
    this.sonYazma = this.saat();
    const nabiz = this.durum.nabiz;
    let kayit: { dk: number; veri: string } | undefined;
    const d: Partial<OdaDurumu> = { adim: this.durum.adim, hiz: this.durum.hiz, logSon: this.durum.logSon, nabiz: nabiz + 1 };
    if (this.kayitGerekli) {
      this.kayitGerekli = false;
      const dk = this.w.dakika;
      kayit = { dk, veri: JSON.stringify(this.w) };
      d.kayitDk = dk;
      d.hash = { dk, h: dunyaOzeti(this.w) };
      this.durum.log = this.durum.log.filter((s) => (JSON.parse(s) as LogKaydi).d >= dk);
      this.durum.kayitDk = dk;
      this.durum.hash = d.hash;
    }
    d.log = [...this.durum.log];
    const silinecek = this.silinecek;
    this.silinecek = [];
    try {
      const ok = await this.depo.kurucuYaz(this.oid, nabiz, d, kayit);
      this.sayac.yazma++;
      if (!ok) {
        this.rol = "misafir";
        this.onBilgi?.("Oyunu artık diğer telefon yürütüyor");
        this.yaziliyor = false;
        await this.yenidenYukle();
        return;
      }
      this.durum.nabiz = nabiz + 1;
      this.sonNabizDegisimi = this.saat();
      if (silinecek.length) await this.depo.istekSil(silinecek).catch(() => {});
    } catch {
      // Ağ hatası: bir sonraki tıkta yeniden denenir; kayıt da yeniden denenir
      if (kayit) this.kayitGerekli = true;
      this.silinecek.push(...silinecek);
      this.kirli = true;
    } finally {
      this.yaziliyor = false;
    }
  }

  /** Kurucu ise bekleyen her şeyi hemen yazar (telefon arka plana atılırken çağrılır). */
  async bosalt(): Promise<void> {
    if (this.rol !== "kurucu") return;
    for (let i = 0; i < 50 && this.yaziliyor; i++) await new Promise((r) => setTimeout(r, 20));
    await this.yaz();
  }

  private misafirTik(simdi: number): void {
    const geride = this.durum.adim - this.w.dakika;
    // Çok gerideyse hızlıca yetiş, değilse tıkta bir adım
    this.yetis(geride > 3 ? 120 : 1);
    this.onDegisim?.();
    if (simdi - this.sonNabizDegisimi > DEVIR_MS && this.w.dakika === this.durum.adim) void this.devral();
  }

  private devralmaDeneniyor = false;
  private async devral(): Promise<void> {
    if (this.devralmaDeneniyor) return;
    this.devralmaDeneniyor = true;
    try {
      const eski = this.durum.kurucu;
      const nabiz = this.durum.nabiz;
      const ok = await this.depo.devral(eski, nabiz, this.oid);
      this.sonNabizDegisimi = this.saat();
      if (ok && this.rol === "misafir") {
        this.rol = "kurucu";
        this.durum.kurucu = this.oid;
        this.durum.nabiz = nabiz + 1;
        this.sayac.devir++;
        this.onBilgi?.("Diğer telefon çıktı, oyunu artık bu telefon yürütüyor");
      }
    } catch { /* ağ yok: sonra tekrar */ } finally {
      this.devralmaDeneniyor = false;
    }
  }
}

/** Testler ve tek tarayıcıda deneme için bellek içi depo. Aynı `BellekOdasi` birden çok istemciye verilir. */
export class BellekOdasi {
  durum: OdaDurumu | null = null;
  kayit: { dk: number; veri: string } | null = null;
  istekler = new Map<string, Istek>();
  oyuncular: Record<string, Oyuncu> = {};
  /** true iken yazışlar sessizce kaybolur (ağ kopması). */
  private dinleyiciler = { durum: new Set<(d: OdaDurumu) => void>(), istek: new Set<(l: Istek[]) => void>(), oyuncu: new Set<(o: Record<string, Oyuncu>) => void>() };
  /** Bildirimler hemen değil, `dagit()` çağrılınca gider (gerçek ağ gibi gecikmeli). */
  private kuyruk: (() => void)[] = [];
  anlik = false;

  private bildir(f: () => void): void {
    if (this.anlik) f();
    else this.kuyruk.push(f);
  }
  dagit(): void {
    while (this.kuyruk.length) this.kuyruk.shift()!();
  }

  private durumYay(): void {
    const d = structuredClone(this.durum!);
    for (const cb of this.dinleyiciler.durum) this.bildir(() => cb(structuredClone(d)));
  }
  private istekYay(): void {
    const l = [...this.istekler.values()].map((x) => structuredClone(x));
    for (const cb of this.dinleyiciler.istek) this.bildir(() => cb(l));
  }
  private oyuncuYay(): void {
    const o = structuredClone(this.oyuncular);
    for (const cb of this.dinleyiciler.oyuncu) this.bildir(() => cb(o));
  }

  /** Bir istemcinin depoya bakışı; `kopuk` true iken o istemcinin ağı yoktur. */
  istemci(): OdaDepo & { kopuk: boolean } {
    const oda = this;
    const kendi = { durum: new Set<(d: OdaDurumu) => void>(), istek: new Set<(l: Istek[]) => void>(), oyuncu: new Set<(o: Record<string, Oyuncu>) => void>() };
    const ag = () => { if (depo.kopuk) throw new Error("ağ yok"); };
    const depo: OdaDepo & { kopuk: boolean } = {
      kopuk: false,
      async olustur(d, kayit) {
        ag();
        if (oda.durum) return false;
        oda.durum = structuredClone(d);
        oda.kayit = { dk: d.kayitDk, veri: kayit };
        return true;
      },
      async durumOku() { ag(); return oda.durum ? structuredClone(oda.durum) : null; },
      durumDinle(cb) {
        const s = (d: OdaDurumu) => { if (!depo.kopuk) cb(d); };
        oda.dinleyiciler.durum.add(s); kendi.durum.add(s);
        if (oda.durum) { const d = structuredClone(oda.durum); oda.bildir(() => s(d)); }
        return () => { oda.dinleyiciler.durum.delete(s); };
      },
      async kayitOku() { ag(); return oda.kayit ? { ...oda.kayit } : null; },
      async kurucuYaz(ben, nabiz, d, kayit) {
        ag();
        if (!oda.durum || oda.durum.kurucu !== ben || oda.durum.nabiz !== nabiz) return false;
        Object.assign(oda.durum, structuredClone(d));
        if (kayit) oda.kayit = { ...kayit };
        oda.durumYay();
        return true;
      },
      async devral(eski, nabiz, yeni) {
        ag();
        if (!oda.durum || oda.durum.kurucu !== eski || oda.durum.nabiz !== nabiz) return false;
        oda.durum.kurucu = yeni;
        oda.durum.nabiz = nabiz + 1;
        oda.durumYay();
        return true;
      },
      async istekGonder(i) { ag(); oda.istekler.set(i.id, structuredClone(i)); oda.istekYay(); },
      istekleriDinle(cb) {
        const s = (l: Istek[]) => { if (!depo.kopuk) cb(l); };
        oda.dinleyiciler.istek.add(s);
        return () => { oda.dinleyiciler.istek.delete(s); };
      },
      async istekSil(ids) { ag(); for (const id of ids) oda.istekler.delete(id); oda.istekYay(); },
      async oyuncuYaz(oid, o) { ag(); oda.oyuncular[oid] = { ...o }; oda.oyuncuYay(); },
      oyunculariDinle(cb) {
        const s = (o: Record<string, Oyuncu>) => { if (!depo.kopuk) cb(o); };
        oda.dinleyiciler.oyuncu.add(s);
        return () => { oda.dinleyiciler.oyuncu.delete(s); };
      },
    };
    return depo;
  }
}
