import { balance } from "@otobus/data";
import { describe, expect, it } from "vitest";
import { applyCommand, beklenenSatis, firma, sefer, satisKanali } from "../src/index.js";
import { ok, ornekDunya, runChecked } from "./helpers.js";

describe("gidiş-dönüş seferi", () => {
  it("dönüş, aynı otobüsle ters yönde varıştan sonra açılır ve hemen bilet satmaya başlar", () => {
    const { w, firmaId, otobusler } = ornekDunya(1);
    const r = applyCommand(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "41", "42"], kalkisDk: 360, hiz: "normal", donus: { beklemeDk: 30 } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const git = sefer(w, r.id!)!, don = sefer(w, r.donusId!)!;
    expect(don.duraklar).toEqual(["42", "41", "34"]);
    expect(don.otobusId).toBe(git.otobusId);
    expect(don.kalkisDk).toBe(git.planlananVarisDk + 30);
    expect(git.esSeferId).toBe(don.id);
    // Gidiş daha kalkmadan dönüş biletleri satılıyor (Konya'da şube yok: internetten)
    runChecked(w, 350);
    expect(don.biletler.length).toBeGreaterThan(0);
    runChecked(w, 2 * 1440);
    expect(git.durum).toBe("tamamlandi");
    expect(don.durum).toBe("tamamlandi");
  });

  it("bekleme 30 dakikadan kısa verilemez; dönüş açılamazsa gidiş de açılmaz", () => {
    const { w, firmaId, otobusler } = ornekDunya(2);
    const r = applyCommand(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "6"], kalkisDk: 120, hiz: "normal", donus: { beklemeDk: 0 } });
    expect(r.ok && sefer(w, r.donusId!)!.kalkisDk - sefer(w, r.id!)!.planlananVarisDk).toBe(balance.donusEnAzBeklemeDk);
    const n = w.seferler.length;
    // Feribotlu şehre dönüş: ilk durak kontrolü geçse bile dönüş hatası tümünü geri alır
    const b = otobusler[1]!;
    w.otobusler.find((x) => x.id === b)!.soforId = undefined;
    expect(applyCommand(w, { tip: "seferAc", firmaId, otobusId: b, duraklar: ["34", "6"], kalkisDk: 120, hiz: "normal", donus: { beklemeDk: 60 } }).ok).toBe(false);
    expect(w.seferler.length).toBe(n);
  });
});

describe("acente", () => {
  it("şubesiz şehirde internetten az, acenteyle daha çok satılır; acente komisyon alır", () => {
    const { w, firmaId, otobusler } = ornekDunya(3);
    const f = firma(w, firmaId)!;
    const id = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "42"], kalkisDk: 300, hiz: "normal", donus: { beklemeDk: 60 } });
    const don = sefer(w, sefer(w, id)!.esSeferId!)!;
    expect(satisKanali(f, "42")).toBe("internet");
    const internet = beklenenSatis(w, don, 0, 1);
    ok(w, { tip: "acenteAc", firmaId, sehirId: "42" });
    expect(satisKanali(f, "42")).toBe("acente");
    const acente = beklenenSatis(w, don, 0, 1);
    expect(acente / internet).toBeCloseTo(balance.acente.talepCarpani / balance.sube.subesizTalepCarpani, 5);
    expect(applyCommand(w, { tip: "acenteAc", firmaId, sehirId: "34" }).ok).toBe(false);
    runChecked(w, 1000);
    const satis = don.biletler.reduce((s, x) => s + x.fiyat, 0);
    expect(satis).toBeGreaterThan(0);
    expect(-(f.ledger.toplam.acente ?? 0)).toBeGreaterThan(balance.acente.kurulus);
  });
});

describe("tekrarlı hat", () => {
  it("otobüs kapatılana kadar sürekli gidip gelir; kapatınca yeni tur açılmaz", () => {
    const { w, firmaId, otobusler } = ornekDunya(4);
    const hatId = ok(w, { tip: "hatAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "16"], kalkisDk: 120, hiz: "normal", donusBeklemeDk: 30, tekrarBeklemeDk: 60 });
    runChecked(w, 2 * 1440);
    const hatSeferleri = () => w.seferler.filter((t) => t.hatId === hatId);
    const bitenGidis = hatSeferleri().filter((t) => t.hatYon === "gidis" && t.durum === "tamamlandi").length;
    expect(bitenGidis).toBeGreaterThanOrEqual(4);
    // Her zaman en fazla bir sonraki tur açık
    expect(hatSeferleri().filter((t) => t.durum === "satista").length).toBeLessThanOrEqual(4);
    ok(w, { tip: "hatKapat", firmaId, hatId });
    runChecked(w, 1440);
    expect(hatSeferleri().every((t) => t.durum === "tamamlandi" || t.durum === "iptal")).toBe(true);
    const onceki = new Set(hatSeferleri().map((t) => t.id));
    runChecked(w, 1440);
    expect(hatSeferleri().every((t) => onceki.has(t.id))).toBe(true);
  });

  it("hattaki otobüs yıpranınca durakta kendiliğinden bakım alır; rötar sonraki turlara taşınmaz", () => {
    const { w, firmaId, otobusler } = ornekDunya(4);
    const b = w.otobusler.find((x) => x.id === otobusler[0])!;
    const hatId = ok(w, { tip: "hatAc", firmaId, otobusId: b.id, duraklar: ["34", "16"], kalkisDk: 120, hiz: "normal", donusBeklemeDk: 30, tekrarBeklemeDk: 60 });
    b.durum = 30;
    // İlk gidişe 5 saat rötar
    runChecked(w, 121 - w.dakika);
    const ilk = w.seferler.find((t) => t.hatId === hatId && t.durum === "yolda")!;
    ilk.beklemeDk = 300;
    runChecked(w, 3 * 1440);
    expect(b.durum).toBeGreaterThan(60);
    expect(firma(w, firmaId)!.ledger.toplam.bakim ?? 0).toBeLessThan(0);
    // Sonraki turların kalkışı rötarı hesaba katar: hiçbir sefer kalkış saatinden 3 saatten fazla geç kalkmaz
    const gec = w.seferler.filter((t) => t.hatId === hatId && t !== ilk && t.durum === "satista" && w.dakika - t.kalkisDk > 180);
    expect(gec).toEqual([]);
  });

  it("aynı otobüs iki tekrarlı hatta olamaz", () => {
    const { w, firmaId, otobusler } = ornekDunya(5);
    ok(w, { tip: "hatAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "16"], kalkisDk: 120, hiz: "normal", donusBeklemeDk: 30, tekrarBeklemeDk: 60 });
    expect(applyCommand(w, { tip: "hatAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "41"], kalkisDk: 2000, hiz: "normal", donusBeklemeDk: 30, tekrarBeklemeDk: 60 }).ok).toBe(false);
  });
});

describe("durak saatleri", () => {
  it("her durağa varış saati verilir, son varış tahmini süreyle aynı", async () => {
    const { durakSaatleri, segmentler, tahminiSureDk } = await import("../src/index.js");
    const { w } = ornekDunya(6);
    const seg = segmentler(w, ["34", "41", "6", "61"]);
    const s = durakSaatleri(seg, "normal", 360);
    expect(s).toHaveLength(4);
    expect(s[0]!.kalkisDk).toBe(360);
    for (let i = 1; i < s.length; i++) expect(s[i]!.varisDk).toBeGreaterThan(s[i - 1]!.kalkisDk!);
    expect(s[3]!.kalkisDk).toBeUndefined();
    expect(Math.abs(s[3]!.varisDk - (360 + tahminiSureDk(seg, "normal")))).toBeLessThanOrEqual(2);
  });
});
