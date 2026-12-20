/**
 * Borsa, banka kredisi, firma satın alma, iflas, şube satışı ve kardeşler arası teklifler.
 * Kurallar tasarım belgesindeki "Borsa, banka ve firma satın alma" bölümüne göredir.
 */
import { balance, busType } from "@otobus/data";
import { haberEkle, personeliBirak } from "./ekonomi.js";
import { post } from "./ledger.js";
import type { Bus, Company, World } from "./types.js";
import { firma, otobusFiyati, sehir, subeFiyati, yeniId, yeniPlaka, type Result } from "./world.js";

const B = () => balance.borsa;
const hata = (m: string): Result => ({ ok: false, hata: m });
const PIYASA = "piyasa";

export type BorsaKomutu =
  | { tip: "hisseAl"; firmaId: string; hedefId: string; adet: number }
  | { tip: "hisseSat"; firmaId: string; hedefId: string; adet: number }
  | { tip: "kurucuPayiAl"; firmaId: string; hedefId: string; adet: number; fiyat: number }
  | { tip: "firmaSatinAl"; firmaId: string; hedefId: string }
  | { tip: "krediCek"; firmaId: string; tutar: number }
  | { tip: "krediOde"; firmaId: string; tutar: number }
  | { tip: "subeKapat"; firmaId: string; sehirId: string }
  | { tip: "subeSat"; firmaId: string; sehirId: string; aliciId: string; fiyat: number }
  | { tip: "hisseTeklif"; firmaId: string; aliciId: string; adet: number; fiyat: number }
  | { tip: "teklifCevap"; firmaId: string; teklifId: string; kabul: boolean };

export const BORSA_KOMUTLARI = new Set<string>(["hisseAl", "hisseSat", "kurucuPayiAl", "firmaSatinAl", "krediCek", "krediOde", "subeKapat", "subeSat", "hisseTeklif", "teklifCevap"]);

/** Yeni firmanın hisse defteri: %60 kurucuda, %40 halka açık. */
export function yeniHisse(f: Pick<Company, "id">, fiyat = 0): Company["hisse"] {
  const n = B().hisseSayisi;
  const kurucu = Math.round(n * B().kurucuPayi);
  return { fiyat, gecmis: [], sahipler: { [f.id]: kurucu, [PIYASA]: n - kurucu } };
}

const otobusleri = (w: World, f: Company) => w.otobusler.filter((b) => b.firmaId === f.id);

/** Otobüsün bugünkü değeri (yıpranmaya göre). */
export function otobusDegeri(b: Bus): number {
  return Math.round(busType(b.tip).fiyatYeni * 0.6 * (0.5 + b.durum / 200));
}

/** Firma değeri = kasa + otobüsler + şubeler + elindeki başka hisseler + son günlerin kârı x 3 - borç. */
export function hisseDegeri(w: World, f: Company): number {
  const otobus = otobusleri(w, f).reduce((s, b) => s + otobusDegeri(b), 0);
  const sube = f.subeler.length * balance.sube.kucukIl * 0.4;
  let portfoy = 0;
  for (const g of w.firmalar) if (g !== f) portfoy += (g.hisse.sahipler[f.id] ?? 0) * g.hisse.fiyat;
  const ortKar = f.netGecmis.length ? f.netGecmis.reduce((s, x) => s + x, 0) / f.netGecmis.length : 0;
  return Math.max(0, f.kasa + otobus + sube + portfoy + ortKar * 3 - f.borc);
}

/** Piyasa havası: puan ve kâr eğilimiyle 0,7-1,3 arası. */
function hava(f: Company): number {
  const son = f.netGecmis[0] ?? 0;
  const egilim = son > 0 ? 0.1 : son < 0 ? -0.1 : 0;
  return Math.min(B().havaMax, Math.max(B().havaMin, 1 + (f.puan - 3) * 0.1 + egilim));
}

export function hisseFiyatiHesapla(w: World, f: Company): number {
  return Math.max(0.01, Math.round((hisseDegeri(w, f) / B().hisseSayisi) * hava(f) * 100) / 100);
}

/** Saatlik fiyat güncellemesi. */
export function borsaSaatlik(w: World): void {
  const yeni = w.firmalar.map((f) => hisseFiyatiHesapla(w, f));
  w.firmalar.forEach((f, i) => {
    f.hisse.fiyat = yeni[i]!;
    f.hisse.gecmis.push(f.hisse.fiyat);
    if (f.hisse.gecmis.length > B().gecmisSaat) f.hisse.gecmis.splice(0, f.hisse.gecmis.length - B().gecmisSaat);
  });
}

/** Gün başı: kâr geçmişi, temettü, faiz, süresi dolan teklifler. gorevGunBasi'ndan sonra çağrılır (f.dun dünü gösterir). */
export function borsaGunBasi(w: World): void {
  for (const f of w.firmalar) {
    f.netGecmis.unshift(f.dun.net);
    if (f.netGecmis.length > 3) f.netGecmis.length = 3;
    // Temettü: dünkü kârın %10'u, firmanın kendisi dışındaki hissedarlara
    if (f.dun.net > 0) {
      const dagitilan = f.dun.net * B().temettuOrani;
      for (const [sahip, adet] of Object.entries(f.hisse.sahipler)) {
        if (sahip === f.id || adet <= 0) continue;
        const pay = Math.round((dagitilan * adet) / B().hisseSayisi);
        if (pay <= 0) continue;
        post(f, w.dakika, "temettu", -pay, sahip === PIYASA ? "Halka temettü" : `Temettü: ${firma(w, sahip)?.ad ?? sahip}`);
        const g = sahip === PIYASA ? undefined : firma(w, sahip);
        if (g) post(g, w.dakika, "temettu", pay, `${f.ad} temettüsü`);
      }
    }
    if (f.borc > 0 && !f.uyku) {
      const faiz = Math.round(f.borc * balance.kredi.gunlukFaiz);
      post(f, w.dakika, "faiz", -faiz, "Kredi faizi");
    }
  }
  w.teklifler = w.teklifler.filter((t) => t.sonDk > w.dakika);
}

/** Her dakika: kasası eksiye düşen firmaya 1 gün süre; sonra banka otobüs satar; otobüs kalmazsa iflas. */
export function iflasKontrol(w: World): void {
  for (const f of [...w.firmalar]) {
    if (f.kasa >= 0) { f.eksiDk = undefined; continue; }
    // Uyuyan firmanın banka süresi işlemez (sahibi dönünce kaldığı yerden devam eder)
    if (f.uyku) { if (f.eksiDk !== undefined) f.eksiDk++; continue; }
    f.eksiDk ??= w.dakika;
    if (f.eksiDk === w.dakika && f.insan) haberEkle(w, "firma", `${f.ad}: kasa eksiye düştü! 1 gün içinde düzelmezse banka otobüs satar`);
    if (w.dakika - f.eksiDk < balance.iflas.sureDk || (w.dakika - f.eksiDk) % 60 !== 0) continue;
    // Önce banka, kredi limiti yettiği kadar otomatik kredi verir; yetmezse otobüs satar
    // Acil kredi teminatı: otobüsler ve şubeler (kâr eğilimine bakılmaz)
    const teminat = otobusleri(w, f).reduce((s, b) => s + otobusDegeri(b), 0) + f.subeler.length * balance.sube.kucukIl * 0.4;
    const lim = Math.max(0, Math.round(teminat * balance.kredi.limitOrani - f.borc));
    if (lim > 0) {
      const t = Math.min(lim, -f.kasa + 5_000);
      f.borc += t;
      post(f, w.dakika, "kredi", t, "Kasa eksideydi: banka otomatik kredi verdi");
      if (f.insan) haberEkle(w, "firma", `${f.ad}: kasa eksideydi, banka ${t.toLocaleString("tr-TR")} ₺ otomatik kredi verdi (günlük %2 faiz)`);
      if (f.kasa >= 0) { f.eksiDk = undefined; continue; }
    }
    // Banka en eski, yolda olmayan otobüsü satar
    const satilik = otobusleri(w, f).find((b) => !w.seferler.some((t) => t.otobusId === b.id && t.durum === "yolda"));
    if (satilik) {
      otobusuElden(w, satilik, f, "Banka otobüsü sattı");
      if (f.insan) haberEkle(w, "firma", `${f.ad}: banka ${satilik.plaka} plakalı otobüsü sattı`);
    } else if (otobusleri(w, f).length === 0) {
      iflas(w, f);
    }
  }
}

/** Otobüssüz kalan ve kasası en ucuz otobüse yetmeyen oyuncuya banka, kredisiyle ikinci el bir otobüs verir. */
export function bankaKurtarma(w: World): void {
  const fiyat = otobusFiyati("2+2", "dizel", true, 0.6);
  for (const f of w.firmalar) {
    if (!f.insan || f.uyku || f.kasa < 0 || otobusleri(w, f).length > 0 || f.kasa >= fiyat) continue;
    const sehir = f.subeler[0] ?? "06";
    post(f, w.dakika, "kredi", fiyat, "Banka kurtarma kredisi: ikinci el otobüs");
    post(f, w.dakika, "otobus-alim", -fiyat, "Kurtarma kredisiyle ikinci el otobüs");
    f.borc += fiyat;
    const b: Bus = {
      id: yeniId(w, "B"), plaka: yeniPlaka(w, f, sehir), firmaId: f.id, tip: "2+2", yakit: "dizel",
      durum: 60, sehirId: sehir, toplamKm: 0, eklentiler: [],
    };
    w.otobusler.push(b);
    haberEkle(w, "firma", `${f.ad}: otobüsün kalmadı, banka ${fiyat.toLocaleString("tr-TR")} ₺ krediyle ${b.plaka} plakalı ikinci el otobüsü verdi`);
  }
}

/** Otobüsü değerinden satar; açık seferleri iptal olur. */
function otobusuElden(w: World, b: Bus, f: Company, aciklama: string): void {
  for (const t of w.seferler) {
    if (t.otobusId !== b.id || t.durum !== "satista") continue;
    const iade = t.biletler.reduce((s, x) => s + x.fiyat, 0);
    post(f, w.dakika, "iade", -iade, `Otobüs satıldı, sefer ${t.id} iptal`);
    t.gelir -= iade;
    t.biletler = [];
    t.dolu = t.dolu.map(() => 0);
    t.durum = "iptal";
  }
  for (const h of f.hatlar) if (h.otobusId === b.id) h.aktif = false;
  for (const p of w.personel) {
    if (p.otobusId === b.id) p.otobusId = undefined;
    if (p.bekledigiOtobusId === b.id) p.bekledigiOtobusId = undefined;
  }
  post(f, w.dakika, "iflas", otobusDegeri(b), `${aciklama}: ${b.plaka}`);
  w.otobusler.splice(w.otobusler.indexOf(b), 1);
}

/** İflas: insan oyuncu ücretsiz yazıhane ve 1 ikinci el otobüsle yeniden başlar; bot oyundan çıkar. */
export function iflas(w: World, f: Company): void {
  haberEkle(w, "firma", `${f.ad} iflas etti`);
  if (!f.insan) { firmayiKaldir(w, f); return; }
  yenidenBaslat(w, f, f.subeler[0] ?? "06");
  // Borçlar silinir, kasa sıfırlanır, bir ikinci el otobüs verilir
  f.borc = 0;
  post(f, w.dakika, "iflas", -f.kasa, "İflas: kasa sıfırlandı");
  const b: Bus = {
    id: yeniId(w, "B"), plaka: yeniPlaka(w, f, f.subeler[0]!), firmaId: f.id, tip: "2+2", yakit: "dizel",
    durum: 60, sehirId: f.subeler[0]!, toplamKm: 0, eklentiler: [],
  };
  w.otobusler.push(b);
  f.eksiDk = undefined;
}

/** Firma her şeyini kaybeder ve tek yazıhaneyle yeniden başlar (elindeki başka hisseler kalır). */
function yenidenBaslat(w: World, f: Company, sehirId: string): void {
  for (const b of otobusleri(w, f)) {
    for (const t of w.seferler) if (t.otobusId === b.id && (t.durum === "satista" || t.durum === "yolda")) t.durum = "iptal";
    w.otobusler.splice(w.otobusler.indexOf(b), 1);
  }
  for (const p of w.personel) if (p.firmaId === f.id) personeliBirak(w, p);
  f.subeler = [sehirId];
  f.acenteler = [];
  f.hatlar = [];
  w.kartlar = w.kartlar.filter((k) => k.firmaId !== f.id);
  // Hisse defteri baştan: başkalarının elindeki eski hisseler değersiz kalır
  for (const g of w.firmalar) if (g.alislar) delete g.alislar[f.id];
  f.hisse = yeniHisse(f, f.hisse.fiyat);
}

/** Bot firmayı dünyadan kaldırır. */
function firmayiKaldir(w: World, f: Company): void {
  for (const p of w.personel) if (p.firmaId === f.id) personeliBirak(w, p);
  w.otobusler = w.otobusler.filter((b) => b.firmaId !== f.id);
  w.seferler = w.seferler.filter((t) => t.firmaId !== f.id);
  w.kartlar = w.kartlar.filter((k) => k.firmaId !== f.id);
  w.teklifler = w.teklifler.filter((t) => t.gonderen !== f.id && t.alici !== f.id);
  for (const g of w.firmalar) {
    delete g.hisse.sahipler[f.id];
    // Kaldırılan firmanın elindeki hisseler piyasaya döner
    delete g.alislar[f.id];
  }
  for (const g of w.firmalar) {
    const n = Object.values(g.hisse.sahipler).reduce((s, x) => s + x, 0);
    if (n < B().hisseSayisi) g.hisse.sahipler[PIYASA] = (g.hisse.sahipler[PIYASA] ?? 0) + B().hisseSayisi - n;
  }
  w.firmalar.splice(w.firmalar.indexOf(f), 1);
}

export function krediLimiti(w: World, f: Company): number {
  const deger = hisseDegeri(w, f) + f.borc;
  return Math.max(0, Math.round(deger * balance.kredi.limitOrani - f.borc));
}

/** Satın alma için gereken pay (adet). */
export const kontrolAdedi = () => Math.ceil(B().hisseSayisi * B().kontrolPayi);

export function borsaKomutu(w: World, cmd: BorsaKomutu): Result {
  const f = firma(w, cmd.firmaId);
  if (!f) return hata("Firma bulunamadı");
  switch (cmd.tip) {
    case "hisseAl": {
      const h = firma(w, cmd.hedefId);
      if (!h) return hata("Firma bulunamadı");
      const adet = Math.floor(cmd.adet);
      if (!(adet > 0)) return hata("Adet geçersiz");
      const piyasada = h.hisse.sahipler[PIYASA] ?? 0;
      if (adet > piyasada) return hata(`Piyasada ${piyasada.toLocaleString("tr-TR")} hisse var`);
      const tutar = Math.round(adet * h.hisse.fiyat * (1 + B().komisyon));
      if (f.kasa < tutar) return hata("Kasada yeterli para yok");
      post(f, w.dakika, "hisse", -tutar, `${h.ad}: ${adet} hisse alındı`);
      h.hisse.sahipler[PIYASA] = piyasada - adet;
      h.hisse.sahipler[f.id] = (h.hisse.sahipler[f.id] ?? 0) + adet;
      f.alislar[h.id] = w.dakika;
      return { ok: true };
    }
    case "hisseSat": {
      const h = firma(w, cmd.hedefId);
      if (!h) return hata("Firma bulunamadı");
      const adet = Math.floor(cmd.adet);
      const elde = h.hisse.sahipler[f.id] ?? 0;
      if (!(adet > 0) || adet > elde) return hata("Elinde o kadar hisse yok");
      const son = f.alislar[h.id];
      if (son !== undefined && w.dakika - son < B().satisBeklemeDk) return hata("Aldığın hisseyi 1 oyun saati dolmadan satamazsın");
      const tutar = Math.round(adet * h.hisse.fiyat * (1 - B().komisyon));
      post(f, w.dakika, "hisse", tutar, `${h.ad}: ${adet} hisse satıldı`);
      h.hisse.sahipler[f.id] = elde - adet;
      h.hisse.sahipler[PIYASA] = (h.hisse.sahipler[PIYASA] ?? 0) + adet;
      if (h.id === f.id && elde - adet < kontrolAdedi() && f.insan) haberEkle(w, "firma", `${f.ad}: kurucu payı %51'in altına indi, firma satın alınmaya açık`);
      return { ok: true };
    }
    case "kurucuPayiAl": {
      const h = firma(w, cmd.hedefId);
      if (!h || h === f) return hata("Firma bulunamadı");
      if (h.insan) return hata("Kardeşinin kurucu payı ancak onun teklifiyle alınır");
      const adet = Math.floor(cmd.adet);
      const kurucu = h.hisse.sahipler[h.id] ?? 0;
      if (!(adet > 0) || adet > kurucu) return hata("Kurucunun o kadar hissesi yok");
      if ((h.netGecmis[0] ?? 0) >= 0) return hata(`${h.ad} kâr ediyor, kurucu payından satmıyor`);
      if (cmd.fiyat < h.hisse.fiyat * (1 + B().botSatisPrimi)) return hata(`${h.ad} en az piyasa fiyatının %20 üstünü istiyor`);
      const tutar = Math.round(adet * cmd.fiyat);
      if (f.kasa < tutar) return hata("Kasada yeterli para yok");
      post(f, w.dakika, "hisse", -tutar, `${h.ad} kurucusundan ${adet} hisse`);
      post(h, w.dakika, "hisse", tutar, `Kurucu payından ${adet} hisse ${f.ad}'a satıldı`);
      h.hisse.sahipler[h.id] = kurucu - adet;
      h.hisse.sahipler[f.id] = (h.hisse.sahipler[f.id] ?? 0) + adet;
      f.alislar[h.id] = w.dakika;
      return { ok: true };
    }
    case "firmaSatinAl": return firmaSatinAl(w, f, cmd.hedefId);
    case "krediCek": {
      const t = Math.round(cmd.tutar);
      if (!(t > 0)) return hata("Tutar geçersiz");
      if (t > krediLimiti(w, f)) return hata(`Kredi limitin ${krediLimiti(w, f).toLocaleString("tr-TR")} ₺`);
      f.borc += t;
      post(f, w.dakika, "kredi", t, "Banka kredisi");
      return { ok: true };
    }
    case "krediOde": {
      const t = Math.min(Math.round(cmd.tutar), f.borc);
      if (!(t > 0)) return hata("Ödenecek borç yok");
      if (f.kasa < t) return hata("Kasada yeterli para yok");
      f.borc -= t;
      post(f, w.dakika, "kredi", -t, "Kredi geri ödemesi");
      return { ok: true };
    }
    case "subeKapat": {
      const i = f.subeler.indexOf(cmd.sehirId);
      if (i < 0) return hata("Orada şuben yok");
      if (f.subeler.length === 1) return hata("Son şube kapatılamaz");
      f.subeler.splice(i, 1);
      const iade = Math.round(subeFiyatiAcilis(w, f, cmd.sehirId) * balance.sube.kapatmaIade);
      post(f, w.dakika, "sube-satis", iade, `${sehir(w, cmd.sehirId).ad} şubesi kapatıldı`);
      return { ok: true };
    }
    case "subeSat": {
      if (!f.subeler.includes(cmd.sehirId)) return hata("Orada şuben yok");
      if (f.subeler.length === 1) return hata("Son şube satılamaz");
      const a = firma(w, cmd.aliciId);
      if (!a || a === f) return hata("Alıcı bulunamadı");
      if (a.subeler.includes(cmd.sehirId)) return hata(`${a.ad} orada zaten şube sahibi`);
      const fiyat = Math.round(cmd.fiyat);
      if (!(fiyat > 0)) return hata("Fiyat geçersiz");
      if (a.insan) {
        const id = yeniId(w, "T");
        w.teklifler.push({ id, tur: "sube", gonderen: f.id, alici: a.id, sehirId: cmd.sehirId, fiyat, sonDk: w.dakika + 1440 });
        return { ok: true, id };
      }
      // Bot: yeni şube açmaktan en fazla %20 pahalıysa ve parası varsa alır
      const deger = subeFiyatiAcilis(w, a, cmd.sehirId);
      if (fiyat > deger * 1.2) return hata(`${a.ad} bu fiyatı fazla buldu (en fazla ${Math.round(deger * 1.2).toLocaleString("tr-TR")} ₺ verir)`);
      if (a.kasa < fiyat * 2) return hata(`${a.ad}'ın şu an parası yetmiyor`);
      subeDevret(w, f, a, cmd.sehirId, fiyat);
      return { ok: true };
    }
    case "hisseTeklif": {
      const a = firma(w, cmd.aliciId);
      if (!a || !a.insan || a === f) return hata("Teklif sadece kardeşine yapılır");
      const adet = Math.floor(cmd.adet);
      if (!(adet > 0) || adet > (f.hisse.sahipler[f.id] ?? 0)) return hata("Kurucu payında o kadar hisse yok");
      const id = yeniId(w, "T");
      w.teklifler.push({ id, tur: "hisse", gonderen: f.id, alici: a.id, adet, fiyat: Math.round(cmd.fiyat), sonDk: w.dakika + 1440 });
      return { ok: true, id };
    }
    case "teklifCevap": {
      const t = w.teklifler.find((x) => x.id === cmd.teklifId);
      if (!t || t.alici !== f.id) return hata("Teklif bulunamadı");
      w.teklifler.splice(w.teklifler.indexOf(t), 1);
      if (!cmd.kabul) return { ok: true };
      const g = firma(w, t.gonderen);
      if (!g) return hata("Teklif eden firma artık yok");
      if (f.kasa < t.fiyat) return hata("Kasada yeterli para yok");
      if (t.tur === "sube") {
        if (!g.subeler.includes(t.sehirId!) || g.subeler.length === 1) return hata("Şube artık satılamaz");
        if (f.subeler.includes(t.sehirId!)) return hata("Orada zaten şuben var");
        subeDevret(w, g, f, t.sehirId!, t.fiyat);
      } else {
        const elde = g.hisse.sahipler[g.id] ?? 0;
        if (t.adet! > elde) return hata("Kardeşinin o kadar hissesi kalmamış");
        post(f, w.dakika, "hisse", -t.fiyat, `${g.ad} kurucusundan ${t.adet} hisse`);
        post(g, w.dakika, "hisse", t.fiyat, `Kurucu payından ${t.adet} hisse ${f.ad}'a satıldı`);
        g.hisse.sahipler[g.id] = elde - t.adet!;
        g.hisse.sahipler[f.id] = (g.hisse.sahipler[f.id] ?? 0) + t.adet!;
        f.alislar[g.id] = w.dakika;
      }
      return { ok: true };
    }
  }
}

/** Şube açılış bedeli (ilk şube ücretsizliği hesaba katılmadan). */
function subeFiyatiAcilis(w: World, f: Company, sehirId: string): number {
  return subeFiyati(w, { ...f, subeler: f.subeler.length ? f.subeler : ["x"] }, sehir(w, sehirId));
}

function subeDevret(w: World, satici: Company, alici: Company, sehirId: string, fiyat: number): void {
  post(alici, w.dakika, "sube-satis", -fiyat, `${sehir(w, sehirId).ad} şubesi ${satici.ad}'dan alındı`);
  post(satici, w.dakika, "sube-satis", fiyat, `${sehir(w, sehirId).ad} şubesi ${alici.ad}'a satıldı`);
  satici.subeler.splice(satici.subeler.indexOf(sehirId), 1);
  satici.acenteler = satici.acenteler.filter((x) => x !== sehirId);
  alici.subeler.push(sehirId);
  alici.acenteler = alici.acenteler.filter((x) => x !== sehirId);
  haberEkle(w, "firma", `${satici.ad}, ${sehir(w, sehirId).ad} şubesini ${alici.ad}'a sattı`);
}

/** Payın %51'ini toplayan firma hedefi satın alır: otobüsler, şubeler, personel ve seferler alıcıya geçer. */
function firmaSatinAl(w: World, f: Company, hedefId: string): Result {
  const h = firma(w, hedefId);
  if (!h || h === f) return hata("Firma bulunamadı");
  const pay = h.hisse.sahipler[f.id] ?? 0;
  if (pay < kontrolAdedi()) return hata(`Satın almak için ${h.ad} hisselerinin %51'i gerekir (sende %${Math.floor(pay / B().hisseSayisi * 100)})`);
  // Kalan hissedarlar piyasa fiyatından ödenir
  const kalan = B().hisseSayisi - pay;
  const odeme = Math.round(kalan * h.hisse.fiyat);
  if (f.kasa < odeme) return hata(`Kalan hisseleri almak için ${odeme.toLocaleString("tr-TR")} ₺ gerekir`);
  post(f, w.dakika, "satin-alma", -odeme, `${h.ad}: kalan hisseler`);
  for (const [sahip, adet] of Object.entries(h.hisse.sahipler)) {
    if (sahip === f.id || sahip === PIYASA || sahip === h.id) continue;
    const g = firma(w, sahip);
    if (g) post(g, w.dakika, "hisse", Math.round(adet * h.hisse.fiyat), `${h.ad} satın alındı, hisseler ödendi`);
  }
  // Varlıklar
  const yer = balance.filo.maxOtobus - otobusleri(w, f).length;
  const hOtobus = otobusleri(w, h);
  hOtobus.forEach((b, i) => {
    if (i < yer) b.firmaId = f.id;
    else { b.firmaId = f.id; otobusuElden(w, b, f, "Filo sınırı: devralınan otobüs satıldı"); }
  });
  for (const t of w.seferler) if (t.firmaId === h.id) t.firmaId = f.id;
  for (const p of w.personel) if (p.firmaId === h.id) p.firmaId = f.id;
  for (const k of w.kartlar) if (k.firmaId === h.id) k.firmaId = f.id;
  for (const s of h.subeler) if (!f.subeler.includes(s)) f.subeler.push(s);
  for (const s of h.acenteler) if (!f.acenteler.includes(s) && !f.subeler.includes(s)) f.acenteler.push(s);
  f.hatlar.push(...h.hatlar);
  h.hatlar = [];
  // Kasa ve borç
  const kasaPayi = h.insan ? Math.round(h.kasa * (1 - balance.iflas.satinAlinanKasaPayi)) : h.kasa;
  if (kasaPayi !== 0) {
    post(h, w.dakika, "satin-alma", -kasaPayi, `${f.ad} firmayı satın aldı`);
    post(f, w.dakika, "satin-alma", kasaPayi, `${h.ad} kasası devralındı`);
  }
  f.borc += h.borc;
  h.borc = 0;
  haberEkle(w, "firma", `${f.ad}, ${h.ad} firmasını satın aldı!`);
  if (h.insan) {
    const ilk = h.subeler[0] ?? "06";
    h.subeler = [];
    h.acenteler = [];
    yenidenBaslat(w, h, ilk);
  } else {
    h.subeler = [];
    firmayiKaldir(w, h);
  }
  return { ok: true };
}

