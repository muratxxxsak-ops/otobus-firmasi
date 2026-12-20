import { describe, expect, it } from "vitest";
import { adaylar, applyCommand, botlariKur, createWorld, firmaDegeri, run, type World } from "../src/index.js";
import { ok, ornekDunya, runChecked } from "./helpers.js";

function botDunyasi(tohum: number, sayi: number, zorluk: "kolay" | "orta" | "zor"): World {
  const w = createWorld(tohum);
  botlariKur(w, sayi, zorluk);
  return w;
}

describe("botlar", () => {
  it("8 bot 3 gün boyunca kurallara uyar, hiçbiri batmaz, hepsi sefer yapar ve büyür", () => {
    const w = botDunyasi(1, 8, "orta");
    runChecked(w, 3 * 1440);
    expect(w.firmalar).toHaveLength(8);
    for (const f of w.firmalar) {
      expect(f.kasa, f.ad).toBeGreaterThan(0);
      expect(w.seferler.some((t) => t.firmaId === f.id && t.durum === "tamamlandi"), f.ad).toBe(true);
      expect(firmaDegeri(w, f), f.ad).toBeGreaterThan(200_000);
    }
    expect(w.otobusler.length).toBeGreaterThan(8 * 2);
    expect(w.kartlar).toHaveLength(0); // botlar kart bekletmez
  }, 60_000);

  it("28 bota kadar kurulur, adlar benzersiz", () => {
    const w = botDunyasi(2, 40, "kolay");
    expect(w.firmalar).toHaveLength(28);
    expect(new Set(w.firmalar.map((f) => f.ad)).size).toBe(28);
  });

  it("zor botlar kolay botlardan belirgin şekilde daha çok büyür", () => {
    let zor = 0, kolay = 0;
    // Tek tek dünyalar şansa çok bağlı; altı dünyanın toplamı karşılaştırılır.
    for (const tohum of [3, 4, 5, 11, 12, 13]) {
      const wz = botDunyasi(tohum, 4, "zor"); run(wz, 3 * 1440);
      const wk = botDunyasi(tohum, 4, "kolay"); run(wk, 3 * 1440);
      zor += wz.firmalar.reduce((s, f) => s + firmaDegeri(wz, f), 0);
      kolay += wk.firmalar.reduce((s, f) => s + firmaDegeri(wk, f), 0);
    }
    expect(zor).toBeGreaterThan(kolay * 1.2);
  }, 120_000);

  it("fiyat savaşı: orta bot fiyat çarpanı sınırlar içinde kalır", () => {
    const w = botDunyasi(6, 6, "orta");
    run(w, 3 * 1440);
    for (const f of w.firmalar) for (const r of f.fiyatKurallari) {
      expect(r.deger).toBeGreaterThanOrEqual(0.75);
      expect(r.deger).toBeLessThanOrEqual(1.35);
    }
  }, 30_000);

  it("rakip aynı hatta sefer açınca oyuncunun beklenen satışı düşer", async () => {
    const { giseTahmini } = await import("../src/index.js");
    const { w, firmaId, otobusler } = ornekDunya(7);
    const once = giseTahmini(w, { firmaId, otobusId: otobusler[0]!, duraklar: ["34", "61"], kalkisDk: 600, hiz: "normal" })!.beklenen;
    // Aynı saatte aynı hatta rakip (2 sefer)
    const rakip = ok(w, { tip: "firmaKur", ad: "Rakip", insan: false, ilkSube: "34" });
    for (let i = 0; i < 2; i++) {
      const b = ok(w, { tip: "otobusAl", firmaId: rakip, otobusTipi: "2+2", yakit: "dizel", ikinciEl: true, sehirId: "34" });
      ok(w, { tip: "seferAc", firmaId: rakip, otobusId: b, duraklar: ["34", "61"], kalkisDk: 600 + i * 30, hiz: "normal" });
    }
    const sonra = giseTahmini(w, { firmaId, otobusId: otobusler[0]!, duraklar: ["34", "61"], kalkisDk: 600, hiz: "normal" })!.beklenen;
    expect(sonra).toBeLessThan(once * 0.8);
  });
});

describe("personel transferi ve zam", () => {
  it("morali düşük tecrübeli çalışanı zor bot kapar; zam morali yükseltir", () => {
    const { w, firmaId } = ornekDunya(8);
    botlariKur(w, 1, "zor");
    const aday = adaylar(w).find((p) => p.rol === "sofor")!;
    ok(w, { tip: "personelAl", firmaId, personelId: aday.id });
    const korunan = w.personel.find((p) => p.firmaId === firmaId && p.id !== aday.id)!;
    run(w, 1439);
    aday.yildiz = 5; aday.moral = 30;
    korunan.yildiz = 5; korunan.moral = 30;
    ok(w, { tip: "personelZam", firmaId, personelId: korunan.id });
    expect(korunan.moral).toBe(55);
    run(w, 1);
    expect(aday.firmaId).not.toBe(firmaId);
    expect(korunan.firmaId).toBe(firmaId);
    expect(w.haberler.some((h) => h.metin.includes("transfer etti"))).toBe(true);
    // Zammın sınırı var
    for (let i = 0; i < 10; i++) applyCommand(w, { tip: "personelZam", firmaId, personelId: korunan.id });
    expect(korunan.maas).toBeLessThanOrEqual(2 * 3400);
  });
});
