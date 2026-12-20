// Tek kişilik oyunun kaydı.
// Asıl kayıt IndexedDB'de tutulur: localStorage'ın 5 MB sınırı aynı adresteki (github.io) başka
// sayfalarla paylaşılır ve dolunca kayıt sessizce yazılamıyordu. localStorage ikinci kopya olarak
// denenir; açılışta hangisi daha yeniyse o yüklenir.
import { KAYIT_SURUMU, kayitGoc, type World } from "@otobus/sim-core";

const KEY = "otobus-firmasi-kayit-v1";
const KEY_ZAMAN = "otobus-firmasi-kayit-zaman";
const ESKI_YEDEK_LISTE = "otobus-yedekler";
const YEDEK_SAYISI = 3;
/** İki yedek arası en az bu kadar gerçek süre (ms). */
const YEDEK_ARALIK_MS = 5 * 60_000;
const DB_AD = "otobus-firmasi";
const DEPO = "kv";

export interface YedekBilgisi { anahtar: string; zaman: number; dakika: number; firma: string; otobus: number; kasa: number }
export interface KayitDurumu { zaman: number; dakika: number; yer: "idb" | "ls" | "" }

interface AnaKayit { zaman: number; dakika?: number; veri: string }

let db: IDBDatabase | null = null;
let anaVeri: string | null = null;
let yedekListe: YedekBilgisi[] = [];
let sonYedekZamani = 0;
/** Son başarılı kaydın bilgisi (menüde gösterilir). */
export let kayitDurumu: KayitDurumu = { zaman: 0, dakika: 0, yer: "" };
let idbHatasi = false;

function istek<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, hata) => { r.onsuccess = () => ok(r.result); r.onerror = () => hata(r.error); });
}
function ac(): Promise<IDBDatabase | null> {
  return new Promise((ok) => {
    try {
      const r = indexedDB.open(DB_AD, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(DEPO);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
      r.onblocked = () => ok(null);
    } catch { ok(null); }
  });
}
async function oku<T>(anahtar: string): Promise<T | undefined> {
  if (!db) return undefined;
  return istek(db.transaction(DEPO, "readonly").objectStore(DEPO).get(anahtar)) as Promise<T | undefined>;
}
function yaz(anahtar: string, deger: unknown): Promise<void> {
  if (!db) return Promise.reject(new Error("idb yok"));
  return new Promise((ok, hata) => {
    const t = db!.transaction(DEPO, "readwrite");
    t.objectStore(DEPO).put(deger, anahtar);
    t.oncomplete = () => ok();
    t.onerror = () => hata(t.error);
    t.onabort = () => hata(t.error);
  });
}
function silIdb(anahtar: string): void {
  try { db?.transaction(DEPO, "readwrite").objectStore(DEPO).delete(anahtar); } catch { /* geç */ }
}

/** Uygulama açılmadan önce bir kez çağrılır: kayıtları belleğe alır. */
export async function kayitHazirla(): Promise<void> {
  db = await ac();
  let idb: AnaKayit | undefined;
  try {
    idb = await oku<AnaKayit>("ana");
    yedekListe = (await oku<YedekBilgisi[]>("yedek-liste")) ?? [];
  } catch { idb = undefined; }
  let ls: AnaKayit | null = null;
  try {
    const veri = localStorage.getItem(KEY);
    if (veri) ls = { zaman: Number(localStorage.getItem(KEY_ZAMAN) ?? 0), veri };
    // Önceki sürümün localStorage'taki sıkıştırılmış yedekleri yer kaplamasın
    const eski = JSON.parse(localStorage.getItem(ESKI_YEDEK_LISTE) ?? "[]") as { anahtar: string }[];
    for (const y of eski) localStorage.removeItem(y.anahtar);
    localStorage.removeItem(ESKI_YEDEK_LISTE);
  } catch { /* localStorage kapalı olabilir */ }
  const sec = idb && (!ls || idb.zaman >= ls.zaman) ? idb : ls;
  anaVeri = sec?.veri ?? null;
  if (sec) {
    let dakika = sec.dakika ?? 0;
    if (sec.dakika === undefined) try { dakika = (JSON.parse(sec.veri) as World).dakika; } catch { /* bozuk */ }
    kayitDurumu = { zaman: sec.zaman, dakika, yer: sec === idb ? "idb" : "ls" };
  }
  sonYedekZamani = yedekListe[0]?.zaman ?? 0;
  // Safari'nin depoyu kendiliğinden temizlememesi için kalıcı depolama istenir
  try { void navigator.storage?.persist?.(); } catch { /* desteklenmiyor */ }
}

/** Son kayıt denemesi hiçbir yere yazılamadıysa true. */
export let kayitHatasi = false;

function ozet(w: World): Omit<YedekBilgisi, "anahtar" | "zaman"> {
  const f = w.firmalar.find((x) => x.insan);
  return { dakika: w.dakika, firma: f?.ad ?? "", otobus: f ? w.otobusler.filter((b) => b.firmaId === f.id).length : 0, kasa: Math.round(f?.kasa ?? 0) };
}

let yedekDinleyici: (() => void) | null = null;
/** Yeni yedek yazılınca çağrılır (arayüzdeki liste yenilensin). */
export function yedekDinle(f: () => void): void { yedekDinleyici = f; }

export function yedekler(): YedekBilgisi[] { return [...yedekListe].sort((a, b) => b.zaman - a.zaman); }

// IndexedDB yazımı sırayla: yazılırken gelen yeni kayıt beklemeye alınır, en sonuncusu yazılır.
let yaziliyor = false;
let bekleyen: AnaKayit | null = null;
async function idbAnaYaz(k: AnaKayit): Promise<void> {
  if (yaziliyor) { bekleyen = k; return; }
  yaziliyor = true;
  try {
    await yaz("ana", k);
    idbHatasi = false;
    if (kayitDurumu.zaman <= k.zaman) kayitDurumu = { zaman: k.zaman, dakika: k.dakika ?? 0, yer: "idb" };
  } catch { idbHatasi = true; } finally { yaziliyor = false; }
  if (bekleyen) { const b = bekleyen; bekleyen = null; await idbAnaYaz(b); }
}

export function kaydet(w: World): boolean {
  const veri = JSON.stringify(w);
  const zaman = Date.now();
  anaVeri = veri;
  if (db) void idbAnaYaz({ zaman, dakika: w.dakika, veri });
  let lsOk = false;
  try {
    localStorage.setItem(KEY, veri);
    localStorage.setItem(KEY_ZAMAN, String(zaman));
    lsOk = true;
    if (!db) kayitDurumu = { zaman, dakika: w.dakika, yer: "ls" };
  } catch {
    // Yer yok: eski kopya kalırsa açılışta onu yükleyip geri dönüyormuş gibi görünürdü, silinir
    try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_ZAMAN); } catch { /* geç */ }
  }
  kayitHatasi = !lsOk && (!db || idbHatasi);
  if (db && zaman - sonYedekZamani >= YEDEK_ARALIK_MS) void yedekle(w, veri, zaman);
  return !kayitHatasi;
}

/** Yedek: en çok 5 dakikada bir, son 3 tanesi IndexedDB'de tutulur. */
async function yedekle(w: World, veri: string, zaman: number): Promise<void> {
  sonYedekZamani = zaman;
  const liste = yedekler();
  const eski = liste.length >= YEDEK_SAYISI ? liste[liste.length - 1]! : undefined;
  let anahtar = eski?.anahtar;
  for (let i = 0; !anahtar; i++) if (!liste.some((y) => y.anahtar === `yedek-${i}`)) anahtar = `yedek-${i}`;
  const yeni: YedekBilgisi = { anahtar, zaman, ...ozet(w) };
  const yeniListe = [yeni, ...liste.filter((y) => y.anahtar !== anahtar)].slice(0, YEDEK_SAYISI);
  try {
    await yaz(anahtar, veri);
    await yaz("yedek-liste", yeniListe);
    yedekListe = yeniListe;
    yedekDinleyici?.();
  } catch { /* yedek yazılamadı: ana kayıt yeter */ }
}

function kayittanAc(veri: string): World | null {
  const w = JSON.parse(veri) as World & { surum: number };
  if (w.surum >= 1 && w.surum <= KAYIT_SURUMU) return kayitGoc(w);
  return null;
}

export async function yedekYukle(anahtar: string): Promise<World | null> {
  try {
    const veri = await oku<string>(anahtar);
    return veri ? kayittanAc(veri) : null;
  } catch { return null; }
}

export function yukle(): World | null {
  try { return anaVeri ? kayittanAc(anaVeri) : null; } catch { return null; }
}

/** Oyunu sonlandırınca ana kayıt silinir; yedekler kalır (yanlışlıkla silmeye karşı). */
export function sil(): void {
  anaVeri = null;
  bekleyen = null;
  kayitDurumu = { zaman: 0, dakika: 0, yer: "" };
  try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_ZAMAN); } catch { /* geç */ }
  silIdb("ana");
}
