import { balance } from "@otobus/data";
import { describe, expect, it } from "vitest";
import { adaylar, applyCommand, checkInvariants, firma, sefer, type World } from "../src/index.js";
import { ok, ornekDunya, runChecked } from "./helpers.js";

const sorunsuz = (w: World) => expect(checkInvariants(w)).toEqual([]);

/** Sınır kartı çıkana (ya da sefer bitene) kadar ilerler. */
function sinirKadar(w: World, seferId: string, sinir = 3000) {
  for (let i = 0; i < sinir; i++) {
    runChecked(w, 1);
    const t = sefer(w, seferId)!;
    if (t.sinirlar?.[0]?.gecildi) return t;
  }
  return sefer(w, seferId)!;
}

describe("yurt dışı seferleri", () => {
  it("izin olmadan yabancı şehre sefer açılmaz; izin ücreti kasadan düşer", () => {
    const { w, firmaId, otobusler } = ornekDunya(5, 500_000);
    const f = firma(w, firmaId)!;
    const r = applyCommand(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "SOF"], kalkisDk: 600, hiz: "normal" });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.hata).toMatch(/izni/);
    const kasa = f.kasa;
    ok(w, { tip: "izinAl", firmaId, ulke: "Bulgaristan" });
    expect(kasa - f.kasa).toBe(balance.yurtDisi.izinUcreti);
    expect(applyCommand(w, { tip: "izinAl", firmaId, ulke: "Bulgaristan" }).ok).toBe(false);
    expect(applyCommand(w, { tip: "izinAl", firmaId, ulke: "Türkiye" }).ok).toBe(false);
    const id = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "SOF"], kalkisDk: 600, hiz: "normal" });
    const t = sefer(w, id)!;
    expect(t.sinirlar).toHaveLength(1);
    expect(t.sinirlar![0]!.kapi).toBe("Kapıkule");
    sorunsuz(w);
  });

  it("Kazakistan'a karayolu yok: Bakü üzerinden feribotla gidilir", () => {
    const { w, firmaId, otobusler } = ornekDunya(6, 500_000);
    ok(w, { tip: "izinAl", firmaId, ulke: "Kazakistan" });
    ok(w, { tip: "izinAl", firmaId, ulke: "Azerbaycan" });
    const r = applyCommand(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "AKT"], kalkisDk: 600, hiz: "normal" });
    expect(!r.ok && r.hata).toMatch(/Bakü/);
    const id = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "BAK", "AKT"], kalkisDk: 600, hiz: "normal" });
    const t = sefer(w, id)!;
    expect(t.feribotSeg).toEqual([1]);
    // Bakü-Aktau arasında sınır kapısı yok, feribot süresi tahmine eklenir
    expect(t.sinirlar!.every((s) => s.seg === 0)).toBe(true);
    expect(t.planlananVarisDk - t.kalkisDk).toBeGreaterThan(balance.yurtDisi.feribotSuresiDk);
    runChecked(w, 6000);
    expect(t.durum).toBe("tamamlandi");
    expect(t.olaylar.some((o) => o.metin.includes("Hazar feribotu"))).toBe(true);
    sorunsuz(w);
  });

  it("evrak memuru yoksa sınırda kimlik kontrolü kartı çıkar; doğru karar hatasız sayılır", () => {
    const { w, firmaId, otobusler } = ornekDunya(7, 500_000);
    ok(w, { tip: "izinAl", firmaId, ulke: "Bulgaristan" });
    const id = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "SOF"], kalkisDk: 900, hiz: "normal" });
    const t = sinirKadar(w, id);
    const bekleme = t.beklemeDk;
    expect(bekleme).toBeGreaterThanOrEqual(balance.yurtDisi.kapiBeklemeMin);
    const kart = w.kartlar.find((k) => k.seferId === id && k.sinir);
    expect(kart).toBeDefined();
    const k = kart!.sinir!;
    expect(k.yolcular.length).toBeGreaterThan(0);
    expect(k.yolcular.length).toBeLessThanOrEqual(balance.yurtDisi.kontrolYolcu);
    const red = k.yolcular.map((p, i) => (p.sorun ? i : -1)).filter((i) => i >= 0);
    const f = firma(w, firmaId)!;
    const kasa = f.kasa;
    const r = applyCommand(w, { tip: "sinirKontrol", firmaId, kartId: kart!.id, reddedilen: red });
    expect(r.ok && r.id).toBe("hatasiz");
    expect(f.kasa).toBe(kasa);
    expect(w.kartlar.some((x) => x.id === kart!.id)).toBe(false);
    sorunsuz(w);
  });

  it("sorunlu yolcu kaçarsa ceza ve bekleme, gerçek yolcu reddedilirse iade ve puan kaybı", () => {
    for (let tohum = 10; tohum < 30; tohum++) {
      const { w, firmaId, otobusler } = ornekDunya(tohum, 500_000);
      ok(w, { tip: "izinAl", firmaId, ulke: "Bulgaristan" });
      const id = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "SOF"], kalkisDk: 900, hiz: "normal" });
      const t = sinirKadar(w, id);
      const kart = w.kartlar.find((k) => k.seferId === id && k.sinir);
      if (!kart) continue;
      const ys = kart.sinir!.yolcular;
      const sorunlu = ys.findIndex((p) => p.sorun);
      const temiz = ys.findIndex((p) => !p.sorun);
      if (sorunlu < 0 || temiz < 0) continue;
      const f = firma(w, firmaId)!;
      const kasa = f.kasa, puan = f.puan, bekle = t.beklemeDk;
      // sorunluyu geçir, temizi reddet
      const r = applyCommand(w, { tip: "sinirKontrol", firmaId, kartId: kart.id, reddedilen: [temiz] });
      expect(r.ok).toBe(true);
      expect(kasa - f.kasa).toBeGreaterThanOrEqual(balance.yurtDisi.kacirmaCeza);
      expect(t.beklemeDk - bekle).toBe(balance.yurtDisi.kacirmaBeklemeDk);
      expect(f.puan).toBeLessThan(puan);
      sorunsuz(w);
      return;
    }
    throw new Error("Hem sorunlu hem temiz yolculu kontrol bulunamadı");
  });

  it("evrak memuru olan firmada kontrolü memur yapar, kart çıkmaz", () => {
    const { w, firmaId, otobusler } = ornekDunya(8, 500_000);
    const aday = adaylar(w).find((p) => p.rol === "evrak")!;
    expect(aday).toBeDefined();
    ok(w, { tip: "personelAl", firmaId, personelId: aday.id });
    // Evrak memuru otobüse atanamaz
    expect(applyCommand(w, { tip: "personelAta", firmaId, personelId: aday.id, otobusId: otobusler[0]! }).ok).toBe(false);
    ok(w, { tip: "izinAl", firmaId, ulke: "Bulgaristan" });
    const id = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "SOF"], kalkisDk: 900, hiz: "normal" });
    const t = sinirKadar(w, id);
    expect(t.sinirlar![0]!.gecildi).toBe(true);
    expect(w.kartlar.some((k) => k.seferId === id && k.sinir)).toBe(false);
    if (t.biletler.length) expect(t.olaylar.some((o) => o.metin.includes("evrak memuru"))).toBe(true);
    runChecked(w, 3000);
    expect(t.durum).toBe("tamamlandi");
    sorunsuz(w);
  });

  it("ara duraklı Gürcistan seferi kurallara uyar ve tamamlanır", () => {
    const { w, firmaId, otobusler } = ornekDunya(9, 500_000);
    ok(w, { tip: "izinAl", firmaId, ulke: "Gürcistan" });
    const id = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[1]!, duraklar: ["34", "61", "BAT"], kalkisDk: 600, hiz: "normal" });
    runChecked(w, 3000);
    expect(sefer(w, id)!.durum).toBe("tamamlandi");
    sorunsuz(w);
  });
});
