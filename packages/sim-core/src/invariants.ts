import { balance, busType } from "@otobus/data";
import { ledgerBalance } from "./ledger.js";
import type { World } from "./types.js";

/** Oyunun asla bozulmaması gereken kuralları. Boş liste = her şey yolunda. Testler her adımda çağırır. */
export function checkInvariants(w: World): string[] {
  const v: string[] = [];
  for (const f of w.firmalar) {
    if (ledgerBalance(f) !== f.kasa) v.push(`${f.ad}: kasa ${f.kasa} ama defter ${ledgerBalance(f)}`);
    if (!Number.isInteger(f.kasa)) v.push(`${f.ad}: kasa tam sayı değil`);
    const n = w.otobusler.filter((b) => b.firmaId === f.id).length;
    if (n > balance.filo.maxOtobus) v.push(`${f.ad}: ${n} otobüs (sınır ${balance.filo.maxOtobus})`);
    if (f.subeler.length !== new Set(f.subeler).size) v.push(`${f.ad}: aynı şehirde iki şube`);
    const hisse = Object.values(f.hisse.sahipler).reduce((s, x) => s + x, 0);
    if (hisse !== balance.borsa.hisseSayisi) v.push(`${f.ad}: hisse toplamı ${hisse}`);
    if (Object.values(f.hisse.sahipler).some((x) => x < 0 || !Number.isInteger(x))) v.push(`${f.ad}: geçersiz hisse adedi`);
    if (f.borc < 0) v.push(`${f.ad}: eksi borç`);
  }
  // Ekip tutarlılığı: otobüsteki şoför/hostes o firmanın çalışanıdır ve aynı otobüse bağlıdır.
  for (const b of w.otobusler) {
    for (const [rol, id] of [["sofor", b.soforId], ["hostes", b.hostesId]] as const) {
      if (!id) continue;
      const p = w.personel.find((x) => x.id === id);
      if (!p || p.firmaId !== b.firmaId || p.rol !== rol || p.otobusId !== b.id) v.push(`${b.id}: ${rol} kaydı tutarsız`);
    }
  }
  for (const p of w.personel) {
    if (p.otobusId && p.firmaId === null) v.push(`${p.id}: işsiz ama otobüse atanmış`);
    if (p.yildiz < 1 || p.yildiz > 5 || p.moral < 0 || p.moral > 100) v.push(`${p.id}: değer aralık dışı`);
  }
  const yoldaOtobus = new Map<string, string>();
  for (const t of w.seferler) {
    const b = w.otobusler.find((x) => x.id === t.otobusId);
    if (!b) {
      // Satılan otobüsün eski (biten/iptal) seferleri arşivde kalabilir; açık seferin otobüsü olmalı
      if (t.durum === "satista" || t.durum === "yolda") v.push(`${t.id}: otobüsü yok`);
      continue;
    }
    const kap = busType(b.tip).koltuk;
    t.dolu.forEach((d, k) => {
      if (d > kap) v.push(`${t.id}: segment ${k} doluluk ${d} > kapasite ${kap}`);
      if (d < 0) v.push(`${t.id}: segment ${k} eksi doluluk`);
    });
    const say = t.dolu.map(() => 0);
    for (const x of t.biletler) {
      if (!(x.binis < x.inis) || x.inis >= t.duraklar.length) v.push(`${t.id}: geçersiz bilet durakları`);
      for (let k = x.binis; k < x.inis; k++) say[k]!++;
    }
    if (!t.ozet && say.some((s, k) => s !== t.dolu[k])) v.push(`${t.id}: bilet sayısı ile doluluk tutmuyor`);
    if (t.kartId && !w.kartlar.some((k) => k.id === t.kartId)) v.push(`${t.id}: olmayan karta bağlı`);
    if (t.durum === "yolda") {
      const onceki = yoldaOtobus.get(b.id);
      if (onceki) v.push(`${b.id}: aynı anda iki seferde (${onceki}, ${t.id})`);
      yoldaOtobus.set(b.id, t.id);
    }
  }
  return v;
}
