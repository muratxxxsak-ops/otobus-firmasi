import { describe, expect, it } from "vitest";
import { applyCommand, botlariKur, firma, kalkisTablosu, otogarDurumu, peronSayisi, sefer } from "../src/index.js";
import { ok, ornekDunya, runChecked } from "./helpers.js";

describe("firma kimliği", () => {
  it("her firma farklı renkle başlar, kimlik değiştirilebilir, hatalı değer reddedilir", () => {
    const { w, firmaId } = ornekDunya(1);
    botlariKur(w, 6, "orta");
    const renkler = w.firmalar.map((f) => f.kimlik.renk);
    expect(new Set(renkler).size).toBe(renkler.length);
    ok(w, { tip: "firmaKimlik", firmaId, kimlik: { renk: "#123456", sekil: "yildiz", slogan: "  Yolunuz açık olsun " } });
    expect(firma(w, firmaId)!.kimlik).toMatchObject({ renk: "#123456", sekil: "yildiz", slogan: "Yolunuz açık olsun" });
    expect(applyCommand(w, { tip: "firmaKimlik", firmaId, kimlik: { renk: "kırmızı" } }).ok).toBe(false);
    expect(applyCommand(w, { tip: "firmaKimlik", firmaId, kimlik: { slogan: "x".repeat(41) } }).ok).toBe(false);
    expect(applyCommand(w, { tip: "firmaKimlik", firmaId, kimlik: { sekil: "kalp" as never } }).ok).toBe(false);
  });
});

describe("otogar", () => {
  it("peron sayısı şehir büyüklüğüne göre; kalkacak otobüs perona yanaşır, kalkınca ayrılır, varınca gelir", () => {
    const { w, firmaId, otobusler } = ornekDunya(2);
    expect(peronSayisi(w.sehirler["34"]!)).toBeGreaterThan(peronSayisi(w.sehirler["74"]!));
    const id = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "41", "54"], kalkisDk: 300, hiz: "normal" });
    ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[1]!, duraklar: ["34", "6"], kalkisDk: 300, hiz: "normal" });
    expect(otogarDurumu(w, "34")).toHaveLength(0);
    runChecked(w, 270);
    const p = otogarDurumu(w, "34");
    expect(p).toHaveLength(2);
    expect(new Set(p.map((x) => x.peron)).size).toBe(2);
    expect(p.every((x) => x.hal === "kalkacak" && x.peron >= 1 && x.peron <= peronSayisi(w.sehirler["34"]!))).toBe(true);
    const peron = p.find((x) => x.seferId === id)!.peron;
    expect(kalkisTablosu(w, "34").find((k) => k.seferId === id)!.peron).toBe(peron);
    // Peron sabit kalır
    runChecked(w, 20);
    expect(otogarDurumu(w, "34").find((x) => x.seferId === id)!.peron).toBe(peron);
    runChecked(w, 20);
    expect(otogarDurumu(w, "34").some((x) => x.seferId === id)).toBe(false);
    // Ara durakta (Kocaeli) görünür
    let araGoruldu = false;
    for (let i = 0; i < 300 && sefer(w, id)!.durum !== "tamamlandi"; i++) {
      runChecked(w, 1);
      if (otogarDurumu(w, "41").some((x) => x.seferId === id && x.hal === "ara")) araGoruldu = true;
    }
    expect(araGoruldu).toBe(true);
    expect(otogarDurumu(w, "54").find((x) => x.seferId === id)?.hal).toBe("geldi");
  });
});
