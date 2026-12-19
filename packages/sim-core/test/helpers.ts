import { applyCommand, checkInvariants, createWorld, step, type Command, type World } from "../src/index.js";

export function ok(w: World, c: Command): string {
  const r = applyCommand(w, c);
  if (!r.ok) throw new Error(`Komut reddedildi (${c.tip}): ${r.hata}`);
  return r.id ?? "";
}

/** Her adımda değişmez kuralları kontrol ederek ilerletir. */
export function runChecked(w: World, dakika: number): void {
  for (let i = 0; i < dakika; i++) {
    step(w);
    const v = checkInvariants(w);
    if (v.length) throw new Error(`Dakika ${w.dakika}: ${v.join("; ")}`);
  }
}

/** İstanbul merkezli, 3 ikinci el otobüslü örnek firma. */
export function ornekDunya(tohum = 42, ekPara = 200_000): { w: World; firmaId: string; otobusler: string[] } {
  const w = createWorld(tohum);
  const firmaId = ok(w, { tip: "firmaKur", ad: "Deneme Turizm", insan: true, ilkSube: "34" });
  // Testlerde şube açabilmek için ek sermaye (defterin açılış bakiyesine eklenir, kasa-defter eşitliği korunur).
  const f = w.firmalar.find((x) => x.id === firmaId)!;
  f.kasa += ekPara;
  f.ledger.acilis += ekPara;
  const otobusler = [0, 1, 2].map(() =>
    ok(w, { tip: "otobusAl", firmaId, otobusTipi: "2+2", yakit: "dizel", ikinciEl: true, sehirId: "34" }),
  );
  return { w, firmaId, otobusler };
}
