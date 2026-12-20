// Çok oyunculu bağlantı: depo seçimi (Firestore ya da test için tarayıcı içi), kimlik ve oda kodu.
import type { OdaDepo } from "@otobus/sim-core";

export interface OdaBilgisi { kod: string }

/** ?yerel=1 ile açılırsa oda Firebase yerine bu tarayıcının içinde kurulur (testler için). */
export const yerelMod = (): boolean => typeof location !== "undefined" && new URLSearchParams(location.search).has("yerel");
const depolama = (): Storage => (yerelMod() ? sessionStorage : localStorage);
const ANAHTAR = "otobus-oda";

export function odaBilgisi(): OdaBilgisi | null {
  try { const s = depolama().getItem(ANAHTAR); return s ? (JSON.parse(s) as OdaBilgisi) : null; } catch { return null; }
}
export function odaBilgisiYaz(b: OdaBilgisi | null): void {
  if (b) depolama().setItem(ANAHTAR, JSON.stringify(b));
  else depolama().removeItem(ANAHTAR);
}

/** Son oynanan tür: sayfa yenilenince (güncellemede) oyun buna göre açılır. Oda varken eski tek kişilik kayıt öne çıkmasın. */
export type SonMod = "oda" | "tek";
export function sonMod(): SonMod | null {
  try { const s = depolama().getItem("otobus-son-mod"); return s === "oda" || s === "tek" ? s : null; } catch { return null; }
}
export function sonModYaz(m: SonMod): void {
  try { depolama().setItem("otobus-son-mod", m); } catch { /* yok say */ }
}

const HARFLER = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function yeniKod(): string {
  const r = crypto.getRandomValues(new Uint32Array(6));
  return Array.from(r, (x) => HARFLER[x % HARFLER.length]).join("");
}
export const kodDuzelt = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").slice(0, 6);

export async function baglan(kod: string): Promise<{ depo: OdaDepo; oid: string; ad: string }> {
  if (yerelMod()) {
    const { yerelDepo } = await import("./yerel");
    let oid = sessionStorage.getItem("otobus-oyuncu");
    if (!oid) { oid = `y${Math.random().toString(36).slice(2, 10)}`; sessionStorage.setItem("otobus-oyuncu", oid); }
    return { depo: yerelDepo(kod), oid, ad: new URLSearchParams(location.search).get("ad") ?? "Oyuncu" };
  }
  const fs = await import("./firestore");
  const { uid, ad } = await fs.girisYap();
  return { depo: fs.firestoreDepo(kod), oid: uid, ad };
}

/** Hata mesajını oyuncunun anlayacağı dile çevirir. */
export function baglantiHatasi(e: unknown): string {
  const kod = (e as { code?: string }).code ?? "";
  if (kod.includes("permission-denied")) return "Firebase izin vermedi: Firestore kurallarına oyun odaları eklenmeli (ayrıntı menüde).";
  if (kod.includes("giris-gerekli")) return "Önce Google ile giriş yap.";
  if (kod.includes("popup-blocked")) return "Safari giriş penceresini engelledi. Tekrar dokun; olmazsa Ayarlar > Safari > Açılır Pencereleri Engelle'yi kapat.";
  if (kod.includes("popup-closed") || kod.includes("cancelled-popup")) return "Google girişi kapatıldı. Tekrar dene.";
  if (kod.includes("unauthorized-domain")) return "Bu adres Firebase girişine izinli değil: Firebase konsolunda yetkili alan adlarına eklenmeli.";
  if (kod.includes("unavailable") || kod.includes("network")) return "İnternet bağlantısı yok gibi görünüyor.";
  return `Bağlantı kurulamadı (${kod || (e as Error)?.message || "bilinmeyen hata"})`;
}

/** Yönlendirmeyle girişe gidilirse yarım kalan işi (oda kur / katıl) dönüşte sürdürmek için. */
export interface BekleyenIs { tur: "kur" | "katil"; firmaAdi?: string; ilkSube?: string; botSayisi?: number; botZorluk?: "kolay" | "orta" | "zor"; kod?: string }
export function bekleyenIs(): BekleyenIs | null {
  try { const s = localStorage.getItem("otobus-bekleyen"); return s ? (JSON.parse(s) as BekleyenIs) : null; } catch { return null; }
}
export function bekleyenIsYaz(b: BekleyenIs | null): void {
  if (b) localStorage.setItem("otobus-bekleyen", JSON.stringify(b)); else localStorage.removeItem("otobus-bekleyen");
}
