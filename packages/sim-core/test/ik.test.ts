import { describe, expect, it } from "vitest";
import { applyCommand, calisanlar, createWorld, type World } from "../src/index.js";
import { ok, runChecked } from "./helpers.js";

function dunya(tohum: number, ik = true): { w: World; firmaId: string } {
  const w = createWorld(tohum);
  const firmaId = ok(w, { tip: "firmaKur", ad: "İK Turizm", insan: true, ilkSube: "34", ik });
  const f = w.firmalar.find((x) => x.id === firmaId)!;
  f.kasa += 600_000;
  f.ledger.acilis += 600_000;
  return { w, firmaId };
}
const otobusleri = (w: World, firmaId: string) => w.otobusler.filter((b) => b.firmaId === firmaId);

describe("otomatik İK", () => {
  it("yeni alınan otobüslere bir saat içinde şoför ve hostes alınıp yerleştirilir", () => {
    const { w, firmaId } = dunya(21);
    for (let i = 0; i < 6; i++) ok(w, { tip: "otobusAl", firmaId, otobusTipi: "2+2", yakit: "dizel", ikinciEl: true, sehirId: "34" });
    runChecked(w, 90);
    for (const b of otobusleri(w, firmaId)) {
      expect(b.soforId, b.plaka).toBeDefined();
      expect(b.hostesId, b.plaka).toBeDefined();
    }
    for (const p of calisanlar(w, firmaId)) expect(p.yildiz).toBeGreaterThanOrEqual(2);
    expect(w.haberler.some((h) => h.metin.includes("İK:"))).toBe(true);
  });

  it("kapalıyken hiçbir şey yapmaz; hostes kapatılınca sadece şoför alır; en az yıldız uyulur", () => {
    const { w, firmaId } = dunya(22, false);
    for (let i = 0; i < 5; i++) ok(w, { tip: "otobusAl", firmaId, otobusTipi: "2+2", yakit: "dizel", ikinciEl: true, sehirId: "34" });
    runChecked(w, 90);
    expect(otobusleri(w, firmaId).filter((b) => !b.soforId).length).toBeGreaterThan(0);
    ok(w, { tip: "ikAyar", firmaId, ayar: { acik: true, hostes: false, minYildiz: 3 } });
    runChecked(w, 60);
    const yeniler = calisanlar(w, firmaId).filter((p) => p.yildiz !== 2 || p.rol !== "sofor");
    expect(calisanlar(w, firmaId).some((p) => p.rol === "hostes")).toBe(false);
    for (const p of yeniler) expect(p.yildiz).toBeGreaterThanOrEqual(3);
    expect(applyCommand(w, { tip: "ikAyar", firmaId, ayar: { minYildiz: 7 } }).ok).toBe(false);
  });

  it("yorgun şoför dinlenmiş yedekle değişir; fazla boştakiler çıkarılır; para yoksa işe alım olmaz", () => {
    const { w, firmaId } = dunya(23);
    for (let i = 0; i < 3; i++) ok(w, { tip: "otobusAl", firmaId, otobusTipi: "2+2", yakit: "dizel", ikinciEl: true, sehirId: "34" });
    runChecked(w, 90);
    const b = otobusleri(w, firmaId)[0]!;
    const yorgun = w.personel.find((p) => p.id === b.soforId)!;
    yorgun.moral = 10;
    runChecked(w, 60);
    expect(b.soforId).not.toBe(yorgun.id);
    expect(yorgun.otobusId).toBeUndefined();
    // Gün sonunda boşta en çok 1 yedek şoför kalır
    runChecked(w, 1440);
    const bostaSofor = calisanlar(w, firmaId).filter((p) => p.rol === "sofor" && !p.otobusId);
    expect(bostaSofor.length).toBeLessThanOrEqual(1);
    // Parasız firma işe alamaz
    const f = w.firmalar.find((x) => x.id === firmaId)!;
    f.ledger.acilis -= f.kasa - 1000; f.kasa = 1000;
    const b2 = otobusleri(w, firmaId).find((x) => !w.seferler.some((t) => t.otobusId === x.id && t.durum === "yolda"))!;
    ok(w, { tip: "personelCikar", firmaId, personelId: b2.soforId! });
    for (const p of calisanlar(w, firmaId).filter((x) => x.rol === "sofor" && !x.otobusId)) ok(w, { tip: "personelCikar", firmaId, personelId: p.id });
    runChecked(w, 60);
    expect(b2.soforId).toBeUndefined();
  });

  it("ilanda her rolden yeterli aday var (hostes de)", () => {
    const { w } = dunya(24);
    runChecked(w, 60);
    const ilan = w.personel.filter((p) => p.firmaId === null);
    expect(ilan.filter((p) => p.rol === "hostes").length).toBeGreaterThanOrEqual(4);
    expect(ilan.filter((p) => p.rol === "sofor").length).toBeGreaterThanOrEqual(6);
  });
});
