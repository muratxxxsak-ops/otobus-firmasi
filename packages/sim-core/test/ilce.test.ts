import { describe, expect, it } from "vitest";
import { balance } from "@otobus/data";
import { kayitGoc, subeFiyati, type World } from "../src/index.js";
import { ok, ornekDunya, runChecked } from "./helpers.js";

describe("ilçe durakları", () => {
  it("eski kayıtta olmayan ilçeler ve yeni yurt dışı şehirleri kayıt açılınca eklenir", () => {
    const { w } = ornekDunya(5);
    runChecked(w, 120);
    const eski = JSON.parse(JSON.stringify(w)) as World;
    for (const id of Object.keys(eski.sehirler)) if (eski.sehirler[id]!.il || ["ERB", "BEL", "TRN"].includes(id)) delete eski.sehirler[id];
    (eski as { surum: number }).surum = 9;
    const sayi = Object.keys(eski.sehirler).length;
    const yeni = kayitGoc(eski);
    expect(yeni.surum).toBe(11);
    expect(Object.keys(yeni.sehirler).length).toBeGreaterThan(sayi + 170);
    expect(yeni.sehirler["7-alanya"]?.il).toBe("7");
    expect(yeni.sehirler["ERB"]?.sinirKapisi).toBe("Habur");
    runChecked(yeni, 120);
  });

  it("ilçede şube ilin küçük şubesinden ucuz, plaka ilin koduyla verilir, ilçeye sefer tamamlanır", () => {
    const { w, firmaId, otobusler } = ornekDunya(7);
    const f = w.firmalar.find((x) => x.id === firmaId)!;
    const alanya = w.sehirler["7-alanya"]!;
    expect(subeFiyati(w, f, alanya)).toBe(balance.sube.ilce);
    expect(balance.sube.ilce).toBeLessThan(balance.sube.kucukIl);
    ok(w, { tip: "subeAc", firmaId, sehirId: "7-alanya" });
    const b = ok(w, { tip: "otobusAl", firmaId, otobusTipi: "2+2", yakit: "dizel", ikinciEl: true, sehirId: "7-alanya" });
    expect(w.otobusler.find((x) => x.id === b)!.plaka).toMatch(/^07 /);
    const t = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "6", "42", "42-eregli"], kalkisDk: 60, hiz: "normal" });
    runChecked(w, 2 * 1440);
    const s = w.seferler.find((x) => x.id === t)!;
    expect(s.durum).toBe("tamamlandi");
    expect(s.duraklar).toContain("42-eregli");
  });

  it("bölge ve 81 il koleksiyonları ilçeleri saymaz", () => {
    const { w, firmaId } = ornekDunya(8);
    const f = w.firmalar.find((x) => x.id === firmaId)!;
    const k81 = f.gorevler.find((g) => g.anahtar === "koleksiyon-81")!;
    expect(k81.hedef).toBe(81);
    expect(k81.sehirler).toHaveLength(81);
    const akdeniz = f.gorevler.find((g) => g.anahtar === "koleksiyon-Akdeniz")!;
    expect(akdeniz.sehirler!.every((id) => !id.includes("-"))).toBe(true);
  });
});
