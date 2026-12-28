import {
  balance, busType, eklenti, ERKEK_ADLARI, ETKINLIKLER, KADIN_ADLARI, SOYADLARI,
  type FuelType, type IkramId, type PersonelRol,
} from "@otobus/data";
import { bayram, gun } from "./calendar.js";
import { post } from "./ledger.js";
import { tabanFiyat } from "./pricing.js";
import { chance, int, next, range, type RngState } from "./rng.js";
import type { Bus, Company, Haber, Personel, Trip, World } from "./types.js";

// ---------------------------------------------------------------- yardımcılar

const sec = <T>(r: RngState, l: readonly T[]): T => l[Math.floor(next(r) * l.length)]!;
const tl = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function haberEkle(w: World, tur: Haber["tur"], metin: string): void {
  w.haberler.unshift({ dakika: w.dakika, tur, metin });
  if (w.haberler.length > 40) w.haberler.length = 40;
}

// ---------------------------------------------------------------- personel

export function maas(rol: PersonelRol, yildiz: number): number {
  return balance.personel.maas[rol][yildiz]!;
}

export function yeniPersonel(w: World, id: string, rol: PersonelRol, yildiz?: number): Personel {
  const r = w.rng;
  const kadin = rol === "hostes" ? chance(r, 0.6) : chance(r, 0.05);
  // Tecrübe dağılımı: çoğu 2-3 yıldız, 5 yıldız nadir.
  const y = yildiz ?? sec(r, [1, 2, 2, 2, 3, 3, 3, 4, 4, 5]);
  return {
    id,
    firmaId: null,
    rol,
    ad: `${sec(r, kadin ? KADIN_ADLARI : ERKEK_ADLARI)} ${sec(r, SOYADLARI)}`,
    yildiz: y,
    maas: maas(rol, y),
    moral: int(r, 70, 95),
  };
}

export const adaylar = (w: World) => w.personel.filter((p) => p.firmaId === null);
export const calisanlar = (w: World, firmaId: string) => w.personel.filter((p) => p.firmaId === firmaId);
export const personelBul = (w: World, id: string | undefined) => (id ? w.personel.find((p) => p.id === id) : undefined);

/** İlandaki aday sayısı: firma sayısıyla büyür (her firma aynı ilandan alır). */
export function adayHedefi(w: World): number {
  const k = balance.personel;
  return Math.min(k.adayEnFazla, k.adaySayisi + k.firmaBasinaAday * w.firmalar.length);
}

/** İş ilanını tamamlar: eksik aday kadar yeni aday ekler (yarısı şoför, üçte biri hostes, en az 1 evrak memuru). */
export function adaylariTamamla(w: World, yeniId: (onek: string) => string): void {
  const n = adayHedefi(w);
  while (adaylar(w).length < n) {
    const a = adaylar(w);
    const sofor = a.filter((p) => p.rol === "sofor").length;
    const hostes = a.filter((p) => p.rol === "hostes").length;
    const evrak = a.filter((p) => p.rol === "evrak").length;
    const rol: PersonelRol = sofor < Math.ceil(n * 0.5) ? "sofor" : hostes < Math.ceil(n * 0.38) ? "hostes" : evrak < 1 ? "evrak" : "hostes";
    w.personel.push(yeniPersonel(w, yeniId("P"), rol));
  }
}

function otobusMesgul(w: World, otobusId: string): boolean {
  return w.seferler.some((t) => t.otobusId === otobusId && (t.durum === "satista" || t.durum === "yolda"));
}

function gunBasi(w: World, yeniId: (onek: string) => string): void {
  const g = gun(w.dakika);
  // Maaşlar
  for (const f of w.firmalar) {
    if (f.uyku) continue;
    const c = calisanlar(w, f.id);
    const toplam = c.reduce((s, p) => s + p.maas, 0);
    if (toplam > 0) post(f, w.dakika, "personel", -toplam, `${c.length} çalışanın günlük maaşı`);
  }
  // Morali çok düşen istifa eder (seferi yoksa)
  for (const p of [...w.personel]) {
    if (p.firmaId === null || p.moral >= balance.personel.istifaMoral) continue;
    if (p.otobusId && otobusMesgul(w, p.otobusId)) continue;
    const f = w.firmalar.find((x) => x.id === p.firmaId);
    if (f?.uyku) continue;
    if (!chance(w.rng, balance.personel.istifaOlasilik)) continue;
    personeliBirak(w, p);
    if (f?.insan) haberEkle(w, "personel", `${f.ad}: ${p.ad} yorgunluktan istifa etti`);
  }
  // İş ilanı: adayların yarısı başka iş buldu, yenileri geldi
  const a = adaylar(w);
  for (let i = 0; i < Math.floor(a.length / 2); i++) {
    const k = w.personel.indexOf(sec(w.rng, adaylar(w)));
    w.personel.splice(k, 1);
  }
  adaylariTamamla(w, yeniId);
  // Yakıt fiyatı yavaşça ortalamaya döner
  for (const y of ["dizel", "lpg", "benzin"] as FuelType[]) {
    w.yakitCarpani[y] = 1 + (w.yakitCarpani[y] - 1) * (1 - balance.haber.ortalamayaDonus);
  }
  // Ertesi günün etkinlikleri ilan edilir
  const turkiye = Object.values(w.sehirler).filter((c) => !c.yurtDisi);
  for (let i = 0; i < balance.haber.gunlukEtkinlik; i++) {
    // Büyük şehirlerde etkinlik daha sık
    let c = sec(w.rng, turkiye);
    if (chance(w.rng, 0.5)) c = turkiye.reduce((m, x) => (next(w.rng) * x.nufusBin > next(w.rng) * m.nufusBin ? x : m), c);
    if (w.etkinlikler.some((e) => e.sehirId === c.id && e.gun === g + 1)) continue;
    const ad = `${c.ad} ${sec(w.rng, ETKINLIKLER)}`;
    w.etkinlikler.push({ sehirId: c.id, gun: g + 1, ad });
    haberEkle(w, "etkinlik", `Yarın ${ad}: ${c.ad} yönüne talep artacak`);
  }
  w.etkinlikler = w.etkinlikler.filter((e) => e.gun >= g);
  const b = bayram(g);
  if (b) haberEkle(w, "bayram", `${b} başladı, otogarlar dolu`);
  const yarin = bayram(g + 1);
  if (yarin && !b) haberEkle(w, "bayram", `Yarın ${yarin}: bilet talebi ikiye katlanacak`);
}

/** Çalışanı işten çıkarır ya da istifa ettirir: otobüsten ayrılır ve iş ilanına geri döner. */
export function personeliBirak(w: World, p: Personel): void {
  const b = p.otobusId ? w.otobusler.find((x) => x.id === p.otobusId) : undefined;
  if (b?.soforId === p.id) b.soforId = undefined;
  if (b?.hostesId === p.id) b.hostesId = undefined;
  p.otobusId = undefined;
  p.bekledigiOtobusId = undefined;
  p.firmaId = null;
  p.moral = Math.max(p.moral, 60);
}

function moralGuncelle(w: World): void {
  const k = balance.personel;
  const yoldakiler = new Set<string>();
  for (const t of w.seferler) {
    if (t.durum !== "yolda") continue;
    if (t.soforId) yoldakiler.add(t.soforId);
    if (t.hostesId) yoldakiler.add(t.hostesId);
  }
  for (const p of w.personel) {
    if (p.firmaId === null) continue;
    if (yoldakiler.has(p.id)) p.moral = Math.max(0, p.moral - k.moralKayipSaat / 60);
    else p.moral = Math.min(100, p.moral + k.moralKazancSaat / 60);
  }
}

// ---------------------------------------------------------------- yakıt haberleri

const YAKIT_AD: Record<FuelType, [string, string]> = { dizel: ["Motorine", "Motorinde"], lpg: ["LPG'ye", "LPG'de"], benzin: ["Benzine", "Benzinde"] };

function yakitHaberi(w: World): void {
  const r = w.rng;
  const y = sec(r, ["dizel", "dizel", "lpg", "benzin"] as FuelType[]);
  const m = balance.yakit;
  const etki = range(r, -m.tekHaberMaxEtki, m.tekHaberMaxEtki);
  const once = w.yakitCarpani[y];
  const sonra = Math.min(1 + m.maxSapma, Math.max(1 - m.maxSapma, once + etki));
  w.yakitCarpani[y] = sonra;
  const fark = (sonra - once) * m[y].litreFiyat;
  if (Math.abs(fark) < 0.05) return;
  haberEkle(w, "yakit", fark > 0 ? `${YAKIT_AD[y][0]} ${tl(fark)} ₺ zam` : `${YAKIT_AD[y][1]} ${tl(-fark)} ₺ indirim`);
}

/** Her dakika çağrılır: gün başı işleri, haberler, moral. */
export function ekonomiAdimi(w: World, yeniId: (onek: string) => string): void {
  if (w.dakika % 1440 === 0) gunBasi(w, yeniId);
  if (chance(w.rng, balance.haber.yakitHaberiDk)) yakitHaberi(w);
  moralGuncelle(w);
}

// ---------------------------------------------------------------- konfor, memnuniyet, yorum

export function konforPuani(b: Bus): number {
  return b.eklentiler.reduce((s, e) => s + eklenti(e).konfor, 0);
}

export function ikramMaliyeti(ikram: IkramId, yolcu: number): number {
  return balance.ikram[ikram].yolcuBasiTl * yolcu;
}

interface MemnuniyetSonucu { puan: number; yorumlar: { yildiz: number; metin: string }[] }

/** Varışta yolcuların ortalama memnuniyeti ve bıraktıkları yorumlar. Kurallar tasarım belgesindeki gibi. */
export function memnuniyet(w: World, t: Trip, b: Bus): MemnuniyetSonucu {
  const k = balance.puan;
  const km = t.segmentKm.reduce((s, x) => s + x, 0);
  const uzun = km >= balance.ikram.uzunYolKm;
  const tip = busType(b.tip);
  const sofor = w.personel.find((p) => p.id === t.soforId);
  const hostes = w.personel.find((p) => p.id === t.hostesId);
  const notlar: { etki: number; iyi: string; kotu: string }[] = [];
  // Sıradan ama sorunsuz bir yolculuk 3 civarı puan alsın diye taban biraz yüksek.
  let p = 3.3;
  const ekle = (etki: number, iyi: string, kotu: string) => { p += etki; notlar.push({ etki, iyi, kotu }); };

  ekle((tip.biletCarpani - 1) * 0.8, `${tip.ad} koltuklar çok rahattı`, "Koltuklar dardı");
  ekle(konforPuani(b), "Otobüs her şeyiyle donanımlıydı", "Otobüste ne Wi-Fi vardı ne ekran");
  const ik = balance.ikram[t.ikram].etki[uzun ? 1 : 0];
  const vipYemekBekler = b.tip === "1+1" && t.ikram !== "yemek" ? -0.3 : 0;
  ekle(ik + vipYemekBekler, t.ikram === "yemek" ? "Yemek servisi harikaydı" : "İkramlar güzeldi", uzun ? "Bu kadar yolda bir bardak su bile verilmedi" : "İkram yetersizdi");
  if (hostes) {
    const ilk = hostes.ad.split(" ")[0]!;
    const unvan = (KADIN_ADLARI as readonly string[]).includes(ilk) ? "Hostes" : "Host";
    ekle((hostes.yildiz - 3) * 0.15, `${unvan} ${ilk} çok ilgiliydi`, `${unvan} ${ilk} ilgisizdi`);
  } else if (uzun) ekle(-0.2, "", "Otobüste host ya da hostes yoktu");
  if (sofor) ekle((sofor.yildiz - 3) * 0.1, "Şoför çok dikkatli sürdü", "Şoför sert fren yapıp durdu");
  if (b.durum < 60) ekle(-0.5 * ((60 - b.durum) / 60), "", "Otobüs çok eski ve bakımsızdı");
  if (t.hiz === "hizli") ekle(-k.hizliCeza, "", "Şoför çok hızlı sürdü, korktuk");
  // Açgözlülük: ortalama bilet fiyatı tabanın çok üstündeyse
  const biletler = t.biletler.filter((x) => !x.gelmeyecek);
  if (biletler.length > 0) {
    let oranTop = 0;
    for (const x of biletler) {
      let segKm = 0;
      for (let s = x.binis; s < x.inis; s++) segKm += t.segmentKm[s]!;
      oranTop += x.fiyat / tabanFiyat({ km: segKm, tur: t.tur, koltukCarpani: tip.biletCarpani });
    }
    const oran = oranTop / biletler.length;
    if (oran > k.acgozluEsik) ekle(-k.acgozluCeza, "", "Fırsatçı firma, bilete servet ödedik");
    else if (oran < 0.85) ekle(0.2, "Bu fiyata bu yolculuk kaçmaz", "");
  }
  // Rötar ve yolda yaşananlar
  const gec = (t.varisDk ?? w.dakika) - t.planlananVarisDk;
  if (gec > 15) ekle(-Math.min(1, Math.floor(gec / 30) * balance.olay.rotarCezaYarimSaat), "", `${gec >= 60 ? `${Math.floor(gec / 60)} saat${gec % 60 >= 5 ? ` ${Math.round(gec % 60)} dakika` : ""}` : `${Math.round(gec)} dakika`} rötar yaptı`);
  else if (gec < -10) ekle(0.1, "Tam vaktinde, hatta erken vardık", "");
  if (t.olayEtkisi) ekle(t.olayEtkisi, "Yolda çıkan sorunu güzel çözdüler", "Yolda yaşananlar kabustu");
  p += range(w.rng, -0.3, 0.3);
  const puan = Math.max(1, Math.min(5, p));

  // 1-2 yorum: en güçlü olumlu ve olumsuz etkilerden
  const yorumlar: { yildiz: number; metin: string }[] = [];
  const olumlu = notlar.filter((n) => n.etki > 0.05 && n.iyi).sort((a, c) => c.etki - a.etki)[0];
  const olumsuz = notlar.filter((n) => n.etki < -0.05 && n.kotu).sort((a, c) => a.etki - c.etki)[0];
  const y = Math.round(puan);
  // Yorumun yıldızı hem genel puana hem yorumun konusunun ne kadar etkili olduğuna bağlı (hep 3 yıldız olmasın)
  if (olumsuz && (puan < 3.5 || chance(w.rng, 0.5))) yorumlar.push({ yildiz: Math.max(1, Math.min(y, 3) - (olumsuz.etki < -0.4 ? 1 : 0) - (olumsuz.etki < -0.8 ? 1 : 0)), metin: olumsuz.kotu });
  if (olumlu && (puan >= 3 || yorumlar.length === 0)) yorumlar.push({ yildiz: Math.min(5, Math.max(y, 3) + (olumlu.etki >= 0.3 && y >= 3 ? 1 : 0)), metin: olumlu.iyi });
  if (yorumlar.length === 0) yorumlar.push({ yildiz: y, metin: y >= 4 ? "Her şey yolundaydı, teşekkürler" : y <= 2 ? "Bir daha binmem" : "Fena değildi" });
  return { puan, yorumlar };
}

/** Sefer bitince firma puanını ve yorumları günceller. */
export function puanIsle(w: World, f: Company, t: Trip, b: Bus): void {
  const yolcu = t.biletler.filter((x) => !x.gelmeyecek).length;
  if (yolcu === 0) return;
  const m = memnuniyet(w, t, b);
  t.memnuniyet = Math.round(m.puan * 10) / 10;
  const alfa = Math.min(balance.puan.maxAlfa, yolcu / balance.puan.yolcuOlcek);
  f.puan = Math.round((f.puan * (1 - alfa) + m.puan * alfa) * 1000) / 1000;
  for (const y of m.yorumlar) f.yorumlar.unshift({ dakika: w.dakika, seferId: t.id, ...y });
  if (f.yorumlar.length > 30) f.yorumlar.length = 30;
}
