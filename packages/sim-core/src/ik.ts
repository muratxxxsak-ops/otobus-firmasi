/**
 * Otomatik insan kaynakları: oyuncu açarsa firma, şoförü ya da hostesi olmayan otobüslere kendiliğinden
 * personel alır ve yerleştirir, yorgun çalışanı yedekle değiştirir, zayıf çalışanı ilandaki daha iyisiyle
 * değiştirir, fazla boşta bekleyeni çıkarır. Her oyun saatinde bir kez çalışır.
 */
import type { PersonelRol } from "@otobus/data";
import { haberEkle, personeliBirak } from "./ekonomi.js";
import type { Bus, Company, IkAyar, Personel, World } from "./types.js";

export const IK_VARSAYILAN: IkAyar = { acik: true, minYildiz: 2, hostes: true, yedek: true, iyilestir: true };

/** Yorgunluk sınırı: bu moralin altındaki çalışan, boşta dinlenmiş bir yedekle değiştirilir. */
const YORGUN = 35;
const DINLENMIS = 70;
/** Günde en fazla bu kadar zayıf çalışan daha iyisiyle değiştirilir (sürekli değişim olmasın). */
const GUNLUK_DEGISIM = 3;

function yolda(w: World, b: Bus): boolean {
  return w.seferler.some((t) => t.otobusId === b.id && t.durum === "yolda");
}

function koltuk(b: Bus, rol: PersonelRol): string | undefined {
  return rol === "sofor" ? b.soforId : b.hostesId;
}

function yerlestir(w: World, p: Personel, b: Bus): void {
  const rol = p.rol;
  const eskiId = koltuk(b, rol);
  const eski = eskiId ? w.personel.find((x) => x.id === eskiId) : undefined;
  if (eski) eski.otobusId = undefined;
  if (p.otobusId) {
    const o = w.otobusler.find((x) => x.id === p.otobusId);
    if (o?.soforId === p.id) o.soforId = undefined;
    if (o?.hostesId === p.id) o.hostesId = undefined;
  }
  p.bekledigiOtobusId = undefined;
  p.otobusId = b.id;
  if (rol === "sofor") b.soforId = p.id;
  else b.hostesId = p.id;
}

/** Aday puanı: önce tecrübe, eşitse ucuz olan. */
const iyisiOnce = (a: Personel, b: Personel) => b.yildiz - a.yildiz || a.maas - b.maas;

interface Rapor { alinan: Record<string, number>; degisen: number; dinlenen: number; cikan: number }

/** Bütçe: işe alımdan sonra kasada en az 3 günlük maaş kalmalı. */
function butceVar(w: World, f: Company, ek: number): boolean {
  const gunluk = w.personel.reduce((s, p) => s + (p.firmaId === f.id ? p.maas : 0), 0);
  return f.kasa >= (gunluk + ek) * 3;
}

function al(w: World, f: Company, rol: PersonelRol, minYildiz: number, rapor: Rapor): Personel | undefined {
  const aday = w.personel.filter((p) => p.firmaId === null && p.rol === rol && p.yildiz >= minYildiz && butceVar(w, f, p.maas)).sort(iyisiOnce)[0];
  if (!aday) return undefined;
  aday.firmaId = f.id;
  rapor.alinan[rol] = (rapor.alinan[rol] ?? 0) + 1;
  return aday;
}

export function ikAdimi(w: World): void {
  if (w.dakika % 60 !== 30) return;
  const gunluk = w.dakika % 1440 === 6 * 60 + 30;
  for (const f of w.firmalar) {
    if (!f.insan || f.uyku || !f.ik?.acik) continue;
    const a = f.ik;
    const rapor: Rapor = { alinan: {}, degisen: 0, dinlenen: 0, cikan: 0 };
    const otobusler = w.otobusler.filter((b) => b.firmaId === f.id && !yolda(w, b));
    const roller: PersonelRol[] = a.hostes ? ["sofor", "hostes"] : ["sofor"];
    for (const rol of roller) {
      const bosta = () => w.personel.filter((p) => p.firmaId === f.id && p.rol === rol && !p.otobusId && !p.bekledigiOtobusId).sort((x, y) => y.moral - x.moral || y.yildiz - x.yildiz);
      // 1) Boş koltuk: önce boştaki (dinlenmiş) çalışan, yoksa ilandan en iyisi
      for (const b of otobusler) {
        if (koltuk(b, rol) || w.personel.some((x) => x.bekledigiOtobusId === b.id && x.rol === rol)) continue;
        const p = bosta()[0] ?? al(w, f, rol, a.minYildiz, rapor);
        if (p) yerlestir(w, p, b);
      }
      // 2) Yorgun çalışan, dinlenmiş yedekle değişir (yedek yoksa ve izin varsa bir yedek alınır)
      if (a.yedek) {
        for (const b of otobusler) {
          const p = w.personel.find((x) => x.id === koltuk(b, rol));
          if (!p || p.moral >= YORGUN) continue;
          let yedek = bosta().find((x) => x.moral >= DINLENMIS);
          if (!yedek && bosta().length === 0) yedek = al(w, f, rol, a.minYildiz, rapor);
          if (!yedek) continue;
          yerlestir(w, yedek, b);
          rapor.dinlenen++;
        }
      }
      if (!gunluk) continue;
      // 3) Günde bir: zayıf çalışan (en az 2 yıldız farkla) ilandaki daha iyisiyle değişir
      if (a.iyilestir) {
        let n = 0;
        const zayiflar = otobusler
          .map((b) => ({ b, p: w.personel.find((x) => x.id === koltuk(b, rol)) }))
          .filter((x): x is { b: Bus; p: Personel } => !!x.p)
          .sort((x, y) => x.p.yildiz - y.p.yildiz);
        for (const { b, p } of zayiflar) {
          if (n >= GUNLUK_DEGISIM) break;
          const iyi = w.personel.filter((x) => x.firmaId === null && x.rol === rol && x.yildiz >= p.yildiz + 2).sort(iyisiOnce)[0];
          if (!iyi || !butceVar(w, f, iyi.maas - p.maas)) continue;
          iyi.firmaId = f.id;
          yerlestir(w, iyi, b);
          personeliBirak(w, p);
          rapor.degisen++;
          n++;
        }
      }
      // 4) Günde bir: boşta bekleyen fazla çalışan çıkarılır (yedek açıksa her rolde 1 yedek kalır)
      const kalsin = a.yedek ? 1 : 0;
      const fazla = bosta().sort((x, y) => x.yildiz - y.yildiz);
      while (fazla.length > kalsin) { personeliBirak(w, fazla.shift()!); rapor.cikan++; }
    }
    const parca: string[] = [];
    if (rapor.alinan.sofor) parca.push(`${rapor.alinan.sofor} şoför`);
    if (rapor.alinan.hostes) parca.push(`${rapor.alinan.hostes} hostes`);
    const notlar: string[] = [];
    if (parca.length) notlar.push(`${parca.join(" ve ")} işe alındı`);
    if (rapor.degisen) notlar.push(`${rapor.degisen} zayıf çalışan daha tecrübelisiyle değişti`);
    if (rapor.dinlenen) notlar.push(`${rapor.dinlenen} yorgun çalışan dinlenmeye alındı`);
    if (rapor.cikan) notlar.push(`boşta bekleyen ${rapor.cikan} kişi çıkarıldı`);
    if (notlar.length) haberEkle(w, "personel", `${f.ad} İK: ${notlar.join(", ")}`);
  }
}
