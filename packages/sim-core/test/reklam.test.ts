import { balance } from "@otobus/data";
import { describe, expect, it } from "vitest";
import { applyCommand, beklenenSatis, bilinirlik, checkInvariants, firma, sefer } from "../src/index.js";
import { ok, ornekDunya, runChecked } from "./helpers.js";

describe("reklam ve sadakat", () => {
  it("billboard o şehirde bilinirliği artırır, satış payı yükselir, süre bitince söner", () => {
    const { w, firmaId, otobusler } = ornekDunya(4, 500_000);
    const f = firma(w, firmaId)!;
    const id = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "6"], kalkisDk: 600, hiz: "normal" });
    const once = beklenenSatis(w, sefer(w, id)!, 0, 1);
    const kasa = f.kasa;
    ok(w, { tip: "reklamVer", firmaId, tur: "billboard", sehirId: "34" });
    expect(kasa - f.kasa).toBe(balance.reklam.billboard.ucret);
    expect(bilinirlik(w, f, "34")).toBeCloseTo(0.15, 5);
    expect(bilinirlik(w, f, "6")).toBe(0);
    expect(beklenenSatis(w, sefer(w, id)!, 0, 1)).toBeGreaterThan(once * 1.1);
    // İkinci billboard azalan getirili
    ok(w, { tip: "reklamVer", firmaId, tur: "billboard", sehirId: "34" });
    expect(bilinirlik(w, f, "34")).toBeCloseTo(0.225, 5);
    expect(applyCommand(w, { tip: "reklamVer", firmaId, tur: "billboard" }).ok).toBe(false);
    runChecked(w, balance.reklam.billboard.sureDk + 1);
    expect(bilinirlik(w, f, "34")).toBe(0);
    expect(checkInvariants(w)).toEqual([]);
  });

  it("sadakat kartı payı artırır, puan 3'ün altına düşünce etkisi kalkar, maliyeti seferde kesilir", () => {
    const { w, firmaId, otobusler } = ornekDunya(5, 500_000);
    const f = firma(w, firmaId)!;
    const id = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "6"], kalkisDk: 600, hiz: "normal" });
    const once = beklenenSatis(w, sefer(w, id)!, 0, 1);
    ok(w, { tip: "sadakatKur", firmaId });
    expect(applyCommand(w, { tip: "sadakatKur", firmaId }).ok).toBe(false);
    expect(beklenenSatis(w, sefer(w, id)!, 0, 1)).toBeGreaterThan(once * 1.2);
    f.puan = 2.5;
    const kartli = beklenenSatis(w, sefer(w, id)!, 0, 1);
    f.sadakat = false;
    expect(beklenenSatis(w, sefer(w, id)!, 0, 1)).toBeCloseTo(kartli, 5);
    f.sadakat = true;
    f.puan = 3.5;
    runChecked(w, 1300);
    expect(sefer(w, id)!.durum).toBe("tamamlandi");
    expect(f.ledger.toplam.sadakat!).toBeLessThan(-balance.reklam.sadakatKurulus);
  });

  it("sponsor giydirmeli otobüs her gün gelir getirir", () => {
    const { w, firmaId, otobusler } = ornekDunya(6);
    ok(w, { tip: "sponsorAyarla", firmaId, otobusId: otobusler[0]!, acik: true });
    ok(w, { tip: "sponsorAyarla", firmaId, otobusId: otobusler[1]!, acik: true });
    runChecked(w, 1440);
    expect(firma(w, firmaId)!.ledger.toplam.sponsor).toBe(2 * balance.reklam.sponsorGunluk);
  });
});
