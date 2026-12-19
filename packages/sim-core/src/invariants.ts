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
  }
  const yoldaOtobus = new Map<string, string>();
  for (const t of w.seferler) {
    const b = w.otobusler.find((x) => x.id === t.otobusId);
    if (!b) {
      v.push(`${t.id}: otobüsü yok`);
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
    if (say.some((s, k) => s !== t.dolu[k])) v.push(`${t.id}: bilet sayısı ile doluluk tutmuyor`);
    if (t.durum === "yolda") {
      const onceki = yoldaOtobus.get(b.id);
      if (onceki) v.push(`${b.id}: aynı anda iki seferde (${onceki}, ${t.id})`);
      yoldaOtobus.set(b.id, t.id);
    }
  }
  return v;
}
