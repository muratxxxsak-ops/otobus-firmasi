import { balance, busType, type Bolge } from "@otobus/data";
import { gun } from "./calendar.js";
import { haberEkle } from "./ekonomi.js";
import { post } from "./ledger.js";
import { int, next } from "./rng.js";
import type { Company, Gorev, GorevOlcut, GunOzeti, Trip, World } from "./types.js";

export const bosGun = (): GunOzeti => ({ bilet: 0, net: 0, ceza: 0, odul: 0, sefer: 0 });

const G = {
  /** Günlük görev ödülü: dünkü net kârın %4'ü, en az 5.000 ₺. */
  gunlukOran: 0.04, gunlukEnAz: 5_000,
  hatOran: 0.08, hatEnAz: 10_000,
  /** Bir günde görevlerden gelen para, o günün bilet gelirinin %15'ini geçemez. */
  ustSinir: 0.15,
  rotarEsikDk: 15,
};

export const ODUL_UST_SINIR = G.ustSinir;

/** Kalıcı başarımlar (bir kez). */
const BASARIMLAR: { anahtar: string; baslik: string; olcut: GorevOlcut; hedef: number; odul: number; ekOdul?: string }[] = [
  { anahtar: "ilk-sefer", baslik: "İlk seferini tamamla", olcut: "sefer", hedef: 1, odul: 5_000, ekOdul: "Rozet: Yola çıktık" },
  { anahtar: "yolcu-1000", baslik: "Toplam 1.000 yolcu taşı", olcut: "toplamYolcu", hedef: 1_000, odul: 20_000, ekOdul: "Rozet: Bin yolcu" },
  { anahtar: "yolcu-10000", baslik: "Toplam 10.000 yolcu taşı", olcut: "toplamYolcu", hedef: 10_000, odul: 100_000, ekOdul: "Rozet: On bin yolcu" },
  { anahtar: "otobus-10", baslik: "Filonda 10 otobüs olsun", olcut: "otobusSayisi", hedef: 10, odul: 30_000, ekOdul: "Rozet: Filo sahibi" },
  { anahtar: "otobus-40", baslik: "Filonda 40 otobüs olsun", olcut: "otobusSayisi", hedef: 40, odul: 120_000, ekOdul: "Rozet: Otobüs imparatoru" },
  { anahtar: "sube-5", baslik: "5 şehirde şuben olsun", olcut: "subeSayisi", hedef: 5, odul: 30_000, ekOdul: "Rozet: Yazıhaneler zinciri" },
  { anahtar: "cezasiz-gun", baslik: "En az 3 seferli bir günü hiç ceza yemeden bitir", olcut: "cezasizGun", hedef: 1, odul: 10_000, ekOdul: "Rozet: Kuralcı" },
  { anahtar: "puan-4", baslik: "Firma puanını 4 yıldıza çıkar", olcut: "puan", hedef: 4, odul: 25_000, ekOdul: "Rozet: Yolcunun gözdesi" },
  { anahtar: "yurtdisi-1", baslik: "İlk yurt dışı seferini tamamla", olcut: "yurtDisiSefer", hedef: 1, odul: 20_000, ekOdul: "Rozet: Sınır ötesi" },
];

const BOLGELER: Bolge[] = ["Marmara", "Ege", "Akdeniz", "İç Anadolu", "Karadeniz", "Doğu Anadolu", "Güneydoğu Anadolu"];
const UNVAN: Record<Bolge, string> = {
  "Marmara": "Marmara'nın Kaptanı", "Ege": "Ege'nin Efesi", "Akdeniz": "Akdeniz'in Yıldızı", "İç Anadolu": "Bozkırın Kervancısı",
  "Karadeniz": "Karadeniz'in Reisi", "Doğu Anadolu": "Doğunun Kartalı", "Güneydoğu Anadolu": "Mezopotamya'nın Sultanı",
};

function odulOlcek(f: Company, oran: number, enAz: number): number {
  return Math.max(enAz, Math.round((f.dun.net * oran) / 500) * 500);
}

function gorevEkle(w: World, f: Company, g: Omit<Gorev, "id" | "ilerleme" | "durum">): Gorev {
  const x: Gorev = { ...g, id: `G${w.sonrakiId++}`, ilerleme: 0, durum: "aktif" };
  f.gorevler.push(x);
  return x;
}

/** Yeni oyuncu firmasına kalıcı görevleri (başarım ve koleksiyon) ekler. */
export function kaliciGorevler(w: World, f: Company): void {
  for (const b of BASARIMLAR) {
    if (f.gorevler.some((g) => g.anahtar === b.anahtar)) continue;
    gorevEkle(w, f, { tur: "basarim", ...b });
  }
  const tr = Object.values(w.sehirler).filter((c) => !c.yurtDisi && !c.il);
  for (const bolge of BOLGELER) {
    const anahtar = `koleksiyon-${bolge}`;
    if (f.gorevler.some((g) => g.anahtar === anahtar)) continue;
    const sehirler = tr.filter((c) => c.bolge === bolge).map((c) => c.id);
    gorevEkle(w, f, { tur: "koleksiyon", anahtar, baslik: `${bolge} bölgesinin ${sehirler.length} iline sefer ulaştır`, olcut: "ziyaret", hedef: sehirler.length, sehirler, odul: 15_000 * sehirler.length, ekOdul: `Unvan: ${UNVAN[bolge]}` });
  }
  if (!f.gorevler.some((g) => g.anahtar === "koleksiyon-81")) {
    gorevEkle(w, f, { tur: "koleksiyon", anahtar: "koleksiyon-81", baslik: "81 ilin hepsine sefer ulaştır", olcut: "ziyaret", hedef: 81, sehirler: tr.map((c) => c.id), odul: 500_000, ekOdul: "Unvan: Anadolu'nun Efendisi" });
  }
  const balkan = Object.values(w.sehirler).filter((c) => c.yurtDisi && ["Bulgaristan", "Yunanistan", "Romanya", "Sırbistan", "Makedonya", "Kuzey Makedonya", "Arnavutluk", "Bosna-Hersek", "Kosova", "Karadağ"].includes(c.ulke)).map((c) => c.id);
  if (balkan.length && !f.gorevler.some((g) => g.anahtar === "koleksiyon-balkan")) {
    gorevEkle(w, f, { tur: "koleksiyon", anahtar: "koleksiyon-balkan", baslik: `Balkan koleksiyonu: ${balkan.length} şehre sefer ulaştır`, olcut: "ziyaret", hedef: balkan.length, sehirler: balkan, odul: 80_000, ekOdul: "Unvan: Balkan Seyyahı" });
  }
  gorevleriGuncelle(w, f);
}

/** Günlük görev şablonları; hedefler filonun büyüklüğüne göre ölçeklenir ki her görev yapılabilir olsun. */
function gunlukSablon(w: World, f: Company, k: number): Omit<Gorev, "id" | "ilerleme" | "durum"> {
  const filo = Math.max(1, w.otobusler.filter((b) => b.firmaId === f.id).length);
  const odul = odulOlcek(f, G.gunlukOran, G.gunlukEnAz);
  const bitisDk = gun(w.dakika) * 1440;
  switch (k) {
    case 0: return { tur: "gunluk", anahtar: "g-yolcu", baslik: `Bugün ${filo * 40} yolcu taşı`, olcut: "yolcu", hedef: filo * 40, odul, bitisDk };
    case 1: return { tur: "gunluk", anahtar: "g-rotar", baslik: `Bugün ${Math.min(3, filo + 1)} seferi rötarsız tamamla`, olcut: "rotarsizSefer", hedef: Math.min(3, filo + 1), odul, bitisDk };
    case 2: return { tur: "gunluk", anahtar: "g-dolu", baslik: "Bir seferde %90 doluluk yakala", olcut: "doluSefer", hedef: 1, odul, bitisDk };
    case 3: return { tur: "gunluk", anahtar: "g-cezasiz", baslik: `Bugün ${Math.min(4, filo + 1)} seferi cezasız tamamla`, olcut: "cezasizSefer", hedef: Math.min(4, filo + 1), odul, bitisDk };
    default: {
      const sube = f.subeler[int(w.rng, 0, f.subeler.length - 1)]!;
      return { tur: "gunluk", anahtar: "g-sehir", baslik: `Bugün ${w.sehirler[sube]!.ad} şehrine 2 sefer ulaştır`, olcut: "sehreSefer", hedef: 2, sehirId: sube, odul, bitisDk };
    }
  }
}

/** Yeni oyuncu firması: kalıcı görevler ve ilk günün görevleri. */
export function ilkGorevler(w: World, f: Company): void {
  kaliciGorevler(w, f);
  gunlukUret(w, f);
}

/** k. günlük görev şablonunu ekler (0-4). Testler ve otomatik oyuncu için. */
export function gunlukGorevEkle(w: World, f: Company, k: number): Gorev {
  return gorevEkle(w, f, gunlukSablon(w, f, k));
}
export const GUNLUK_SABLON_SAYISI = 5;

function gunlukUret(w: World, f: Company): void {
  const secilen = new Set<number>();
  while (secilen.size < 3) secilen.add(Math.floor(next(w.rng) * 5));
  for (const k of secilen) gorevEkle(w, f, gunlukSablon(w, f, k));
}

/** Günde bir kez günlük görevlerden biri değiştirilebilir. */
export function gorevDegistir(w: World, f: Company, gorevId: string): string | null {
  const g = f.gorevler.find((x) => x.id === gorevId);
  if (!g || g.tur !== "gunluk" || g.durum !== "aktif") return "Sadece aktif günlük görev değiştirilebilir";
  if (f.gorevDegisti) return "Bugünkü değiştirme hakkını kullandın";
  const mevcut = new Set(f.gorevler.filter((x) => x.tur === "gunluk" && x.durum !== "bitti").map((x) => x.anahtar));
  const adaylar = [0, 1, 2, 3, 4].filter((k) => !mevcut.has(gunlukSablon(w, f, k).anahtar));
  if (adaylar.length === 0) return "Değiştirilecek başka görev yok";
  g.durum = "bitti";
  gorevEkle(w, f, gunlukSablon(w, f, adaylar[Math.floor(next(w.rng) * adaylar.length)]!));
  f.gorevDegisti = true;
  return null;
}

/** Bugün kasaya geçebilecek görev ödülü (bilet gelirinin %15'i, bugün ya da dün hangisi büyükse). */
export function bugunkuOdulHakki(f: Company): number {
  return Math.max(0, Math.floor(G.ustSinir * Math.max(f.gunluk.bilet, f.dun.bilet)) - f.gunluk.odul);
}

/** Sınıra takılıp bekleyen ödülden, hak açıldıkça kasaya geçirir. */
export function bekleyenOdulOde(w: World, f: Company): void {
  const kalan = f.bekleyenOdul ?? 0;
  if (kalan <= 0) return;
  const ode = Math.min(kalan, bugunkuOdulHakki(f));
  if (ode <= 0) return;
  post(f, w.dakika, "odul", ode, "Bekleyen görev ödülü kasaya geçti");
  f.bekleyenOdul = kalan - ode;
}

/** Tamamlanan görevin ödülünü toplar. Rozet, unvan ve yıldız hemen verilir. Para günlük sınır kadar
 *  hemen kasaya geçer; sınırı aşan kısım kaybolmaz, sonraki günlerde hak açıldıkça kendiliğinden ödenir. */
export function gorevTopla(w: World, f: Company, gorevId: string): string | null {
  const g = f.gorevler.find((x) => x.id === gorevId);
  if (!g || g.durum !== "tamam") return "Görev tamamlanmadı";
  const odenecek = Math.min(g.odul, bugunkuOdulHakki(f));
  if (odenecek > 0) post(f, w.dakika, "odul", odenecek, `Görev ödülü: ${g.baslik}`);
  if (g.odul > odenecek) f.bekleyenOdul = (f.bekleyenOdul ?? 0) + (g.odul - odenecek);
  if (g.ekOdul?.startsWith("Rozet: ")) f.rozetler.push(g.ekOdul.slice(7));
  if (g.ekOdul?.startsWith("Unvan: ")) f.unvan = g.ekOdul.slice(7);
  if (g.tur === "personel" && g.personelId) {
    const p = w.personel.find((x) => x.id === g.personelId && x.firmaId === f.id);
    if (p && p.yildiz < 5) {
      p.yildiz++;
      p.maas = Math.max(p.maas, balance.personel.maas[p.rol][p.yildiz]!);
    }
  }
  g.durum = "toplandi";
  return null;
}

/** Anlık ölçütler (filo, şube, puan, ziyaret) her çağrıda yeniden hesaplanır. */
export function gorevleriGuncelle(w: World, f: Company): void {
  for (const g of f.gorevler) {
    if (g.durum !== "aktif") continue;
    switch (g.olcut) {
      case "otobusSayisi": g.ilerleme = w.otobusler.filter((b) => b.firmaId === f.id).length; break;
      case "subeSayisi": g.ilerleme = f.subeler.length; break;
      case "puan": g.ilerleme = Math.floor(f.puan * 10) / 10; break;
      case "toplamYolcu": g.ilerleme = f.tasinanYolcu; break;
      case "ziyaret": g.ilerleme = (g.sehirler ?? []).filter((id) => f.ziyaret.includes(id)).length; break;
    }
    if (g.ilerleme >= g.hedef) g.durum = "tamam";
  }
}

/** Sefer bitince ilgili görevler ilerler. */
export function seferGorevleri(w: World, f: Company, t: Trip): void {
  if (!f.insan) return;
  // Bilet geliri arttıkça bugünkü ödül hakkı da artar: bekleyen ödül varsa öde
  bekleyenOdulOde(w, f);
  f.gunluk.sefer++;
  for (const d of t.duraklar) if (!f.ziyaret.includes(d)) f.ziyaret.push(d);
  const yolcu = t.biletler.filter((x) => !x.gelmeyecek).length;
  const kap = busType(w.otobusler.find((b) => b.id === t.otobusId)?.tip ?? "2+2").koltuk;
  const rotarsiz = (t.varisDk ?? w.dakika) - t.planlananVarisDk <= G.rotarEsikDk;
  const cezasiz = !t.olaylar.some((o) => o.metin.includes("ceza") && !o.metin.includes("her şey yolunda"));
  const varis = t.duraklar[t.duraklar.length - 1]!;
  for (const g of f.gorevler) {
    if (g.durum !== "aktif") continue;
    if (g.tur === "personel") {
      if (g.personelId === t.soforId) g.ilerleme = cezasiz ? g.ilerleme + 1 : 0; // ceza yerse sayaç sıfırlanır
      if (g.ilerleme >= g.hedef) g.durum = "tamam";
      continue;
    }
    switch (g.olcut) {
      case "yolcu": g.ilerleme += yolcu; break;
      case "sefer": g.ilerleme++; break;
      case "rotarsizSefer": if (rotarsiz) g.ilerleme++; break;
      case "doluSefer": if (Math.max(...t.dolu) >= kap * 0.9) g.ilerleme++; break;
      case "sehreSefer": if (t.duraklar.slice(1).includes(g.sehirId!)) g.ilerleme++; break;
      case "cezasizSefer": if (cezasiz) g.ilerleme++; break;
      case "yurtDisiSefer": if (w.sehirler[varis]?.yurtDisi) g.ilerleme++; break;
    }
    if (g.ilerleme >= g.hedef) g.durum = "tamam";
  }
  gorevleriGuncelle(w, f);
}

/** Gün başı: dünün özetini sakla, süresi dolan görevleri kapat, yeni günlük/hat/personel görevleri üret. */
export function gorevGunBasi(w: World): void {
  for (const f of w.firmalar) {
    const dun = f.gunluk;
    if (f.insan) {
      if (dun.sefer >= 3 && dun.ceza === 0) {
        for (const g of f.gorevler) if (g.durum === "aktif" && g.olcut === "cezasizGun") { g.ilerleme = 1; g.durum = "tamam"; }
      }
      for (const g of f.gorevler) if (g.durum === "aktif" && g.bitisDk !== undefined && w.dakika >= g.bitisDk) g.durum = "bitti";
      // Toplanmamış eski günlükler 1 gün daha bekler, sonra silinir; listeyi kısa tut
      f.gorevler = f.gorevler.filter((g) => !(g.durum === "bitti" || (g.durum === "toplandi" && (g.tur === "gunluk" || g.tur === "hat" || g.tur === "personel"))));
    }
    f.dun = dun;
    f.gunluk = bosGun();
    f.gorevDegisti = false;
    if (!f.insan) continue;
    bekleyenOdulOde(w, f);
    gunlukUret(w, f);
    // Hat görevi: yarınki etkinliklerden biri için
    const g = gun(w.dakika);
    const e = w.etkinlikler.find((x) => x.gun === g + 1);
    if (e && !f.gorevler.some((x) => x.tur === "hat" && x.durum === "aktif")) {
      gorevEkle(w, f, { tur: "hat", anahtar: `hat-${e.sehirId}-${e.gun}`, baslik: `${e.ad} için ${w.sehirler[e.sehirId]!.ad} şehrine 2 sefer ulaştır (yarın akşama kadar)`, olcut: "sehreSefer", hedef: 2, sehirId: e.sehirId, odul: odulOlcek(f, G.hatOran, G.hatEnAz), bitisDk: (g + 1) * 1440 });
      haberEkle(w, "firma", `Yeni hat görevi: ${e.ad} için ${w.sehirler[e.sehirId]!.ad} seferleri`);
    }
    // Personel görevi: 5 yıldızın altında bir şoför 5 seferi cezasız tamamlasın
    if (!f.gorevler.some((x) => x.tur === "personel" && x.durum !== "toplandi")) {
      const s = w.personel.find((p) => p.firmaId === f.id && p.rol === "sofor" && p.yildiz < 5 && p.otobusId);
      if (s) gorevEkle(w, f, { tur: "personel", anahtar: `p-${s.id}`, baslik: `Şoför ${s.ad} 5 seferi cezasız tamamlasın`, olcut: "cezasizSefer", hedef: 5, odul: 0, ekOdul: `${s.ad.split(" ")[0]} +1 yıldız tecrübe`, personelId: s.id });
    }
  }
}
