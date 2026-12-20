import { describe, expect, it } from "vitest";
import { loadIller, loadIlceler, loadYurtDisi, loadAllCities, balance } from "../src/index.js";

const SINIR_KAPILARI = ["Kapıkule", "Hamzabeyli", "İpsala", "Pazarkule", "Sarp", "Türkgözü", "Gürbulak", "Dilucu", "Kapıköy", "Esendere", "Habur"];

describe("81 il verisi", () => {
  const iller = loadIller();
  it("tam 81 il var, plakalar 1-81 eksiksiz ve tekil", () => {
    expect(iller).toHaveLength(81);
    const plakalar = iller.map((c) => Number(c.id)).sort((a, b) => a - b);
    expect(plakalar).toEqual(Array.from({ length: 81 }, (_, i) => i + 1));
  });
  it("il adları tekil", () => {
    expect(new Set(iller.map((c) => c.ad)).size).toBe(81);
  });
  it("koordinatlar Türkiye sınırları içinde", () => {
    for (const c of iller) {
      expect(c.lat, c.ad).toBeGreaterThan(35.8);
      expect(c.lat, c.ad).toBeLessThan(42.2);
      expect(c.lon, c.ad).toBeGreaterThan(25.6);
      expect(c.lon, c.ad).toBeLessThan(44.9);
    }
  });
  it("bölge dağılımı resmî 7 bölgeyle uyumlu", () => {
    const say = (b: string) => iller.filter((c) => c.bolge === b).length;
    expect(say("Marmara")).toBe(11);
    expect(say("Ege")).toBe(8);
    expect(say("Akdeniz")).toBe(8);
    expect(say("İç Anadolu")).toBe(13);
    expect(say("Karadeniz")).toBe(18);
    expect(say("Doğu Anadolu")).toBe(14);
    expect(say("Güneydoğu Anadolu")).toBe(9);
  });
  it("nüfuslar pozitif, en kalabalık İstanbul, sonra Ankara", () => {
    const sirali = [...iller].sort((a, b) => b.nufusBin - a.nufusBin);
    expect(sirali[0]?.ad).toBe("İstanbul");
    expect(sirali[1]?.ad).toBe("Ankara");
    expect(iller.every((c) => c.nufusBin > 50)).toBe(true);
    const toplam = iller.reduce((s, c) => s + c.nufusBin, 0);
    expect(toplam).toBeGreaterThan(83_000);
    expect(toplam).toBeLessThan(88_000);
  });
});

describe("yurt dışı şehirleri", () => {
  const dis = loadYurtDisi();
  it("58 şehir, kodlar tekil, sınır kapıları bilinen kapılar", () => {
    expect(dis).toHaveLength(58);
    expect(new Set(dis.map((c) => c.id)).size).toBe(58);
    for (const c of dis) expect(SINIR_KAPILARI, c.ad).toContain(c.sinirKapisi);
  });
  it("Kazakistan şehirleri feribot gerektirir, diğerleri gerektirmez", () => {
    for (const c of dis) expect(Boolean(c.feribot), c.ad).toBe(c.ulke === "Kazakistan");
  });
  it("hiçbir yurt dışı kimliği il plakasıyla çakışmaz", () => {
    const all = loadAllCities();
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
  });
});

describe("ilçeler", () => {
  const ilceler = loadIlceler();
  const iller = new Map(loadIller().map((c) => [c.id, c]));
  it("175 ilçe, kimlikler tekil ve bağlı oldukları ilin bölgesinde", () => {
    expect(ilceler).toHaveLength(175);
    expect(new Set(ilceler.map((c) => c.id)).size).toBe(175);
    for (const c of ilceler) {
      const il = iller.get(c.il!)!;
      expect(il, c.ad).toBeDefined();
      expect(c.id.startsWith(`${il.id}-`), c.id).toBe(true);
      expect(c.bolge).toBe(il.bolge);
      expect(c.ilAdi).toBe(il.ad);
      // ilçe, ilinin merkezine en çok ~260 km uzakta (Türkiye'nin en geniş illeri dahil)
      const km = Math.hypot((c.lat - il.lat) * 111, (c.lon - il.lon) * 111 * Math.cos((c.lat * Math.PI) / 180));
      expect(km, c.ad).toBeLessThan(260);
      expect(c.nufusBin, c.ad).toBeGreaterThan(10);
      expect(c.nufusBin, c.ad).toBeLessThan(il.nufusBin);
    }
  });
});

describe("otogarlar", () => {
  const all = loadAllCities();
  it("her şehrin otogarı var ve şehir merkezine 12 km'den yakın", () => {
    for (const c of all) {
      const km = Math.hypot((c.lat - c.merkez.lat) * 111, (c.lon - c.merkez.lon) * 111 * Math.cos((c.lat * Math.PI) / 180));
      expect(km, `${c.ad}: ${c.otogarAdi}`).toBeLessThan(12);
      expect(c.otogarAdi.length).toBeGreaterThan(2);
    }
  });
  it("İstanbul'un ana otogarı Esenler", () => {
    expect(all.find((c) => c.id === "34")!.otogarAdi).toMatch(/Esenler/);
  });
});

describe("denge ayarları", () => {
  it("otobüs tipleri tekil ve mantıklı", () => {
    const t = balance.filo.tipler;
    expect(new Set(t.map((x) => x.id)).size).toBe(t.length);
    for (const x of t) {
      expect(x.koltuk).toBeGreaterThan(0);
      expect(x.fiyatYeni).toBeGreaterThan(0);
    }
  });
  it("başlangıç parası en az 2 ikinci el ekonomi otobüse yeter (tasarım: 2-3 otobüs)", () => {
    const ikinciEl = 140_000 * balance.filo.ikinciElFiyatOrani.max;
    expect(balance.baslangic.para / ikinciEl).toBeGreaterThanOrEqual(2.9);
  });
});

describe("şehir kartları", async () => {
  const { SEHIR_KARTLARI } = await import("../src/index.js");
  it("139 il ve yurt dışı şehrinin her birinin eksiksiz kartı var", () => {
    const sehirler = loadAllCities().filter((c) => !c.il);
    expect(sehirler).toHaveLength(139);
    for (const c of sehirler) {
      const k = SEHIR_KARTLARI[c.id];
      expect(k, c.ad).toBeDefined();
      expect(k!.tanitim.length, c.ad).toBeGreaterThan(20);
      expect(k!.yemek.length, c.ad).toBeGreaterThanOrEqual(2);
      expect(k!.yer.length, c.ad).toBeGreaterThanOrEqual(2);
      expect(k!.bilgi.length, c.ad).toBeGreaterThan(15);
      expect(k!.simge.length, c.ad).toBeGreaterThan(0);
    }
    expect(Object.keys(SEHIR_KARTLARI)).toHaveLength(139);
  });
});
