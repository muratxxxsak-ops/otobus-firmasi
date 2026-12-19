import { describe, expect, it } from "vitest";
import { beklenenSatis, checkInvariants, firma, otobus, sefer, type World } from "../src/index.js";
import { ok, ornekDunya, runChecked } from "./helpers.js";

function senaryo(tohum: number): World {
  const { w, firmaId, otobusler } = ornekDunya(tohum);
  ok(w, { tip: "subeAc", firmaId, sehirId: "6" });
  // Ekspres, duraklı ve direkt seferler; 2 gün gidiş-dönüş
  const planlar: [string, string[], number][] = [
    [otobusler[0]!, ["34", "6"], 8 * 60],
    [otobusler[0]!, ["6", "34"], 20 * 60],
    [otobusler[1]!, ["34", "41", "26", "42"], 9 * 60],
    [otobusler[2]!, ["34", "35"], 22 * 60],
  ];
  for (const [b, d, k] of planlar) ok(w, { tip: "seferAc", firmaId, otobusId: b, duraklar: d, kalkisDk: k, hiz: "normal" });
  ok(w, { tip: "fiyatKuraliEkle", firmaId, kural: { kademe: "genel", deger: 1.1, kapsam: { nereye: "6" } } });
  runChecked(w, 2 * 24 * 60);
  return w;
}

describe("tam simülasyon", () => {
  it("2 oyun günü boyunca hiçbir değişmez kural bozulmaz ve bütün seferler tamamlanır", () => {
    const w = senaryo(1);
    expect(checkInvariants(w)).toEqual([]);
    expect(w.seferler.every((t) => t.durum === "tamamlandi")).toBe(true);
  });

  it("aynı tohum ve aynı komutlar birebir aynı dünyayı üretir", () => {
    expect(JSON.stringify(senaryo(5))).toBe(JSON.stringify(senaryo(5)));
    expect(JSON.stringify(senaryo(5))).not.toBe(JSON.stringify(senaryo(6)));
  });

  it("iyi doldurulmuş seferler kâr eder, otobüsler varış şehrinde durur", () => {
    const w = senaryo(3);
    const f = w.firmalar[0]!;
    const gelir = f.ledger.toplam.bilet ?? 0;
    const gider = -((f.ledger.toplam.yakit ?? 0) + (f.ledger.toplam.personel ?? 0));
    expect(gelir).toBeGreaterThan(gider);
    expect(f.tasinanYolcu).toBeGreaterThan(50);
    const t = w.seferler[1]!;
    expect(otobus(w, t.otobusId)!.sehirId).toBe("34");
    expect(otobus(w, w.seferler[2]!.otobusId)!.sehirId).toBe("42");
  });

  it("İstanbul-Konya ~650 km normal hızla, bir mola dahil, yaklaşık 9,5 saat sürer", () => {
    const { w, firmaId, otobusler } = ornekDunya(9);
    w.olaylarKapali = true;
    const id = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "42"], kalkisDk: 60, hiz: "normal" });
    runChecked(w, 1000);
    const t = sefer(w, id)!;
    const sure = (t.varisDk ?? 0) - t.kalkisDk;
    expect(sure).toBeGreaterThan(7.5 * 60);
    expect(sure).toBeLessThan(10.5 * 60);
  });

  it("hızlı sürüş daha erken varır ama daha çok yakar", () => {
    const sonuc = (hiz: "normal" | "hizli") => {
      const { w, firmaId, otobusler } = ornekDunya(11);
      w.olaylarKapali = true;
      const id = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "6"], kalkisDk: 30, hiz });
      runChecked(w, 700);
      const t = sefer(w, id)!;
      return { sure: t.varisDk! - t.kalkisDk, yakit: -(firma(w, firmaId)!.ledger.toplam.yakit ?? 0) };
    };
    const n = sonuc("normal"), h = sonuc("hizli");
    expect(h.sure).toBeLessThan(n.sure);
    expect(h.yakit).toBeGreaterThan(n.yakit);
  });

  it("bayram günü talep normal günden belirgin yüksek", () => {
    const { w, firmaId, otobusler } = ornekDunya(100);
    const ac = (gun: number, b: string) =>
      sefer(w, ok(w, { tip: "seferAc", firmaId, otobusId: b, duraklar: ["34", "6"], kalkisDk: (gun - 1) * 1440 + 12 * 60, hiz: "normal" }))!;
    const normal = beklenenSatis(w, ac(2, otobusler[0]!), 0, 1);
    const bayramGunu = beklenenSatis(w, ac(4, otobusler[1]!), 0, 1);
    expect(bayramGunu / normal).toBeCloseTo(2.0, 1);
  });
});
