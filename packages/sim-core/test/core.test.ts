import { describe, expect, it } from "vitest";
import {
  applyCommand, beklenenSatis, biletFiyati, checkInvariants, cizgiNoktasi, createRng, firma, haversineKm, next, paylar, rota,
  poisson, roadKm, satisOrani, sefer, sehir, tabanFiyat, type PriceContext, type PriceRule,
} from "../src/index.js";
import { ok, ornekDunya, runChecked } from "./helpers.js";
import { bayram, gun, haftaSonuMu } from "../src/calendar.js";

describe("rastgelelik", () => {
  it("aynı tohum aynı diziyi verir, farklı tohum farklı", () => {
    const a = createRng(7), b = createRng(7), c = createRng(8);
    const sa = Array.from({ length: 20 }, () => next(a));
    expect(Array.from({ length: 20 }, () => next(b))).toEqual(sa);
    expect(Array.from({ length: 20 }, () => next(c))).not.toEqual(sa);
    expect(sa.every((x) => x >= 0 && x < 1)).toBe(true);
  });
  it("Poisson ortalaması doğru", () => {
    const r = createRng(1);
    for (const m of [0.3, 4, 50]) {
      let s = 0;
      for (let i = 0; i < 20000; i++) s += poisson(r, m);
      expect(s / 20000).toBeCloseTo(m, m < 1 ? 1 : 0);
    }
  });
});

const DENIZ_ASIRI: [RegExp, RegExp][] = [
  [/^(10-bandirma|10-gonen|16-karacabey|16-mustafakemalpasa)$/, /^(59|59-.*|34-silivri|39-luleburgaz)$/],
  [/^48-datca$/, /^(48-bodrum|9-didim)$/],
  [/^35-cesme$/, /^ATI$/],
];

describe("mesafe ve yol ağı", () => {
  const w = ornekDunya().w;
  it("gerçek karayolu mesafelerine ±%5 yakın", () => {
    const gercek: [string, string, number][] = [
      ["34", "6", 450], ["34", "42", 660], ["34", "35", 480], ["6", "35", 580], ["6", "42", 260], ["34", "61", 1070],
      ["6", "65", 1220], ["35", "7", 450], ["34", "SOF", 550], ["34", "16", 150], ["53", "61", 77],
      ["7", "7-alanya", 135], ["42", "42-eregli", 150], ["35", "35-cesme", 90],
    ];
    for (const [a, b, km] of gercek) {
      const k = roadKm(sehir(w, a), sehir(w, b));
      expect(Math.abs(k - km) / km, `${a}-${b}: ${k.toFixed(0)}`).toBeLessThan(0.05);
    }
  });
  it("feribot dışındaki bütün şehirler yol ağıyla birbirine bağlı", { timeout: 120_000 }, () => {
    const karayolu = Object.values(w.sehirler).filter((c) => !c.feribot);
    for (const a of karayolu) for (const b of karayolu) {
      if (a.id >= b.id) continue;
      const r = rota(a, b);
      expect(r.karayolu, `${a.ad}-${b.ad}`).toBe(true);
      // yol, kuş uçuşundan kısa olamaz ve saçma derecede uzun olmamalı (yurt dışında deniz/kapalı sınır dolanılır)
      const kus = haversineKm(a, b);
      expect(r.km).toBeGreaterThanOrEqual(kus);
      // Körfez ya da deniz karşısındaki çiftler karadan dolanır (Marmara'nın güneyi ile Trakya, Datça yarımadası, Ege adaları karşısı)
      const deniz = DENIZ_ASIRI.some(([x, y]) => (x.test(a.id) && y.test(b.id)) || (x.test(b.id) && y.test(a.id)));
      const sinir = deniz ? 6 : a.yurtDisi || b.yurtDisi ? 4.5 : 2.6;
      expect(r.km, `${a.ad}-${b.ad}`).toBeLessThan(kus * sinir + 30);
    }
  });
  it("rota otogardan başlar, otogarda biter, gidiş-dönüş neredeyse aynı", () => {
    const [a, b] = [sehir(w, "34"), sehir(w, "61")];
    const r = rota(a, b), d = rota(b, a);
    expect(r.cizgi[0]).toEqual([a.lon, a.lat]);
    expect(r.cizgi[r.cizgi.length - 1]).toEqual([b.lon, b.lat]);
    expect(Math.abs(r.km - d.km) / r.km).toBeLessThan(0.03);
    expect(r.cizgi.length).toBeGreaterThan(100);
  });
  it("rota çizgisinin uzunluğu rota mesafesiyle tutarlı", () => {
    const r = rota(sehir(w, "6"), sehir(w, "35"));
    let L = 0;
    for (let i = 1; i < r.cizgi.length; i++) {
      const p = r.cizgi[i - 1]!, q = r.cizgi[i]!;
      L += haversineKm({ lon: p[0], lat: p[1] }, { lon: q[0], lat: q[1] });
    }
    expect(Math.abs(L - r.km) / r.km).toBeLessThan(0.04);
  });
  it("çizgi üzerinde konum: uçlar ve orta", () => {
    const c: [number, number][] = [[0, 0], [1, 0], [1, 1]];
    expect(cizgiNoktasi(c, 0)).toEqual([0, 0]);
    expect(cizgiNoktasi(c, 1)).toEqual([1, 1]);
    const m = cizgiNoktasi(c, 0.5);
    expect(m[0]).toBeCloseTo(1, 2);
    expect(m[1]).toBeCloseTo(0, 2);
  });
  it("feribotlu şehre kuş uçuşu tahmini kullanılır", () => {
    const r = rota(sehir(w, "34"), sehir(w, "AKT"));
    expect(r.karayolu).toBe(false);
    expect(r.km).toBeGreaterThan(haversineKm(sehir(w, "34"), sehir(w, "AKT")));
  });
  it("simetrik ve üçgen eşitsizliğine uyar", () => {
    const [a, b, c] = ["34", "6", "42"].map((id) => sehir(w, id));
    expect(haversineKm(a!, b!)).toBeCloseTo(haversineKm(b!, a!));
    expect(haversineKm(a!, c!)).toBeLessThanOrEqual(haversineKm(a!, b!) + haversineKm(b!, c!));
  });
});

describe("takvim", () => {
  it("bayramlar ve hafta sonları sezon planına uygun", () => {
    expect([4, 5, 11, 12].map((g) => bayram(g) !== null)).toEqual([true, true, true, true]);
    expect([1, 3, 6, 10, 13].some((g) => bayram(g) !== null)).toBe(false);
    expect([6, 7, 13, 14].every(haftaSonuMu)).toBe(true);
    expect(gun(0)).toBe(1);
    expect(gun(1440)).toBe(2);
  });
});

describe("bilet fiyatı kuralları", () => {
  const ctx: PriceContext = {
    nereden: "34", nereye: "42", km: 660, tur: "normal", koltukCarpani: 1,
    yurtDisi: false, bayram: true, haftaSonu: false, etkinlikVarista: true,
  };
  let sira = 0;
  const kural = (k: Partial<PriceRule> & Pick<PriceRule, "kademe" | "deger">): PriceRule =>
    ({ id: `k${sira}`, kapsam: {}, eklenmeSirasi: sira++, ...k });
  const taban = tabanFiyat(ctx);

  it("taban fiyat: İstanbul-Konya 2+2 normal ≈ 924 ₺", () => {
    expect(Math.round(taban)).toBe(924);
  });
  it("kademeler çarpılır: etkinlik +%30 ve bayram +%50", () => {
    const f = biletFiyati(ctx, [kural({ kademe: "etkinlik", deger: 1.3 }), kural({ kademe: "takvim", deger: 1.5, kapsam: { bayram: true } })]);
    expect(f).toBe(Math.round(taban * 1.3 * 1.5));
  });
  it("aynı kademede tek kural: en özgül kazanır, eşitlikte en son eklenen", () => {
    const genel = kural({ kademe: "genel", deger: 1.2 });
    const ozgul = kural({ kademe: "genel", deger: 0.9, kapsam: { nereye: "42" } });
    expect(biletFiyati(ctx, [ozgul, genel])).toBe(Math.round(taban * 0.9));
    const sonra = kural({ kademe: "genel", deger: 1.1 });
    expect(biletFiyati({ ...ctx, nereye: "6" }, [genel, sonra])).toBe(Math.round(tabanFiyat(ctx) * 1.1));
  });
  it("elle hat fiyatı her şeyin önüne geçer", () => {
    const f = biletFiyati(ctx, [kural({ kademe: "etkinlik", deger: 2 }), kural({ kademe: "hat", deger: 1000, kapsam: { nereden: "34", nereye: "42" } })]);
    expect(f).toBe(1000);
  });
  it("tavan 2,5 kat, taban %50 indirim", () => {
    expect(biletFiyati(ctx, [kural({ kademe: "etkinlik", deger: 3 }), kural({ kademe: "takvim", deger: 3 })])).toBe(Math.round(taban * 2.5));
    expect(biletFiyati(ctx, [kural({ kademe: "hat", deger: 1, kapsam: { nereden: "34", nereye: "42" } })])).toBe(Math.round(taban * 0.5));
  });
  it("etkinlik kuralı etkinlik yoksa uygulanmaz; gişe memuru ±%10", () => {
    expect(biletFiyati({ ...ctx, etkinlikVarista: false }, [kural({ kademe: "etkinlik", deger: 1.3 })])).toBe(Math.round(taban));
    expect(biletFiyati({ ...ctx, memurAyari: 5 }, [])).toBe(Math.round(taban * 1.1));
  });
});

describe("talep modeli", () => {
  it("satış eğrisi: toplam 1, son 6 saatte satışların yarıdan fazlası", () => {
    const T = 1440;
    expect(satisOrani(T, 0, T)).toBeCloseTo(1);
    expect(satisOrani(T, T - 360, T)).toBeGreaterThan(0.5);
  });
  it("pahalı teklif daha az pay alır, tek teklif havuzun tamamını alamaz", () => {
    const base = { referansFiyat: 900, puan: 3, koltukCarpani: 1, sureOrani: 1 };
    const [ucuz, pahali] = paylar([{ ...base, fiyat: 800 }, { ...base, fiyat: 1200 }]);
    expect(ucuz!).toBeGreaterThan(pahali!);
    expect(paylar([{ ...base, fiyat: 900 }])[0]!).toBeLessThan(1);
  });
  it("İstanbul-Konya seferine makul talep, küçük iller arası az talep", () => {
    const { w, firmaId, otobusler } = ornekDunya();
    const t1 = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "42"], kalkisDk: 600, hiz: "normal" });
    const s = beklenenSatis(w, sefer(w, t1)!, 0, 1);
    expect(s).toBeGreaterThan(20);
    expect(s).toBeLessThan(150);
  });
});

describe("komut doğrulama", () => {
  it("ilk şube ücretsiz, ikincisi ücretli", () => {
    const { w, firmaId } = ornekDunya();
    const f = firma(w, firmaId)!;
    expect(f.ledger.toplam["sube-acilis"]).toBeUndefined();
    const once = f.kasa;
    ok(w, { tip: "subeAc", firmaId, sehirId: "42" });
    expect(f.kasa).toBe(once - 90_000);
  });
  it("81 otobüs sınırı aşılamaz", () => {
    const { w, firmaId } = ornekDunya();
    const f = firma(w, firmaId)!;
    f.kasa += 1e9;
    f.ledger.acilis += 1e9;
    for (let i = 3; i < 81; i++) ok(w, { tip: "otobusAl", firmaId, otobusTipi: "2+2", yakit: "dizel", ikinciEl: false, sehirId: "34" });
    const r = applyCommand(w, { tip: "otobusAl", firmaId, otobusTipi: "2+2", yakit: "dizel", ikinciEl: false, sehirId: "34" });
    expect(r.ok).toBe(false);
    expect(checkInvariants(w)).toEqual([]);
  });
  it("para yetmezse otobüs alınamaz ve kasa değişmez", () => {
    const { w, firmaId } = ornekDunya();
    const f = firma(w, firmaId)!;
    const once = f.kasa;
    const r = applyCommand(w, { tip: "otobusAl", firmaId, otobusTipi: "cift-katli", yakit: "dizel", ikinciEl: false, sehirId: "34" });
    expect(r.ok).toBe(false);
    expect(f.kasa).toBe(once);
  });
  it("otobüs başka şehirdeyken ya da başka seferdeyken sefer açılamaz", () => {
    const { w, firmaId, otobusler } = ornekDunya();
    const b = otobusler[0]!;
    expect(applyCommand(w, { tip: "seferAc", firmaId, otobusId: b, duraklar: ["6", "42"], kalkisDk: 60, hiz: "normal" }).ok).toBe(false);
    ok(w, { tip: "seferAc", firmaId, otobusId: b, duraklar: ["34", "42"], kalkisDk: 60, hiz: "normal" });
    expect(applyCommand(w, { tip: "seferAc", firmaId, otobusId: b, duraklar: ["34", "6"], kalkisDk: 120, hiz: "normal" }).ok).toBe(false);
    // Dönüş seferi Konya'dan, varıştan sonra açılabilir
    expect(applyCommand(w, { tip: "seferAc", firmaId, otobusId: b, duraklar: ["42", "34"], kalkisDk: 60 + 700, hiz: "normal" }).ok).toBe(true);
  });
  it("sefer türü duraklardan çıkar", () => {
    const { w, firmaId, otobusler } = ornekDunya();
    const t = (d: string[], i: number) => sefer(w, ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[i]!, duraklar: d, kalkisDk: 100, hiz: "normal" }))!.tur;
    expect(t(["34", "42"], 0)).toBe("direkt");
    expect(t(["34", "41", "26", "42"], 1)).toBe("ekspres");
    expect(t(["34", "11", "26", "42"], 2)).toBe("normal");
  });
  it("iptal edilen seferin bütün biletleri iade edilir", () => {
    const { w, firmaId, otobusler } = ornekDunya();
    const id = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "6"], kalkisDk: 1000, hiz: "normal" });
    runChecked(w, 900);
    const t = sefer(w, id)!;
    expect(t.biletler.length).toBeGreaterThan(0);
    ok(w, { tip: "seferIptal", firmaId, seferId: id });
    const f = firma(w, firmaId)!;
    expect((f.ledger.toplam.bilet ?? 0) + (f.ledger.toplam.iade ?? 0)).toBe(0);
    expect(checkInvariants(w)).toEqual([]);
  });
});
