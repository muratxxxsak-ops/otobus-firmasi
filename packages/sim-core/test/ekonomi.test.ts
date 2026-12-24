import { balance } from "@otobus/data";
import { describe, expect, it } from "vitest";
import {
  adayHedefi,
  adaylar, applyCommand, bakimBilgisi, biletFiyati, calisanlar, createWorld, firma, giseTahmini, kayitGoc, memnuniyet, otobus,
  sefer, step, tabanFiyat, type World,
} from "../src/index.js";
import { ok, ornekDunya, runChecked } from "./helpers.js";

const hostesAl = (w: World, firmaId: string) => {
  const h = adaylar(w).find((p) => p.rol === "hostes")!;
  ok(w, { tip: "personelAl", firmaId, personelId: h.id });
  return h;
};

describe("personel", () => {
  it("yeni firma 3 şoförle başlar, alınan otobüse boştaki şoför atanır", () => {
    const { w, firmaId, otobusler } = ornekDunya(1);
    const c = calisanlar(w, firmaId);
    expect(c.filter((p) => p.rol === "sofor")).toHaveLength(3);
    for (const id of otobusler) expect(otobus(w, id)!.soforId).toBeDefined();
    // 4. otobüsün şoförü yok
    const b4 = ok(w, { tip: "otobusAl", firmaId, otobusTipi: "2+2", yakit: "dizel", ikinciEl: true, sehirId: "34" });
    expect(otobus(w, b4)!.soforId).toBeUndefined();
    const r = applyCommand(w, { tip: "seferAc", firmaId, otobusId: b4, duraklar: ["34", "6"], kalkisDk: 300, hiz: "normal" });
    expect(r.ok).toBe(false);
    // Şoför alınca otomatik atanır ve sefer açılır
    const s = adaylar(w).find((p) => p.rol === "sofor")!;
    ok(w, { tip: "personelAl", firmaId, personelId: s.id });
    expect(otobus(w, b4)!.soforId).toBe(s.id);
    ok(w, { tip: "seferAc", firmaId, otobusId: b4, duraklar: ["34", "6"], kalkisDk: 300, hiz: "normal" });
  });

  it("maaşlar her gün başında ödenir ve iş ilanı yenilenir", () => {
    const { w, firmaId } = ornekDunya(2);
    const h = hostesAl(w, firmaId);
    const beklenen = calisanlar(w, firmaId).reduce((s, p) => s + p.maas, 0);
    expect(h.maas).toBe(balance.personel.maas.hostes[h.yildiz]);
    const onceki = adaylar(w).map((p) => p.id).join();
    runChecked(w, 1440);
    expect(-(firma(w, firmaId)!.ledger.toplam.personel ?? 0)).toBe(beklenen);
    expect(adaylar(w)).toHaveLength(adayHedefi(w));
    expect(adaylar(w).map((p) => p.id).join()).not.toBe(onceki);
  });

  it("yoldaki otobüsün şoförü çıkarılamaz; çıkarılan kişi ilana döner", () => {
    const { w, firmaId, otobusler } = ornekDunya(3);
    const b = otobus(w, otobusler[0]!)!;
    ok(w, { tip: "seferAc", firmaId, otobusId: b.id, duraklar: ["34", "6"], kalkisDk: 300, hiz: "normal" });
    runChecked(w, 310);
    expect(applyCommand(w, { tip: "personelCikar", firmaId, personelId: b.soforId! }).ok).toBe(false);
    const diger = otobus(w, otobusler[1]!)!;
    const sid = diger.soforId!;
    ok(w, { tip: "personelCikar", firmaId, personelId: sid });
    expect(diger.soforId).toBeUndefined();
    expect(adaylar(w).some((p) => p.id === sid)).toBe(true);
  });

  it("yolda moral düşer, dinlenince toparlanır", () => {
    const { w, firmaId, otobusler } = ornekDunya(4);
    const b = otobus(w, otobusler[0]!)!;
    const p = w.personel.find((x) => x.id === b.soforId)!;
    p.moral = 80;
    ok(w, { tip: "seferAc", firmaId, otobusId: b.id, duraklar: ["34", "42"], kalkisDk: 10, hiz: "normal" });
    runChecked(w, 300);
    expect(p.moral).toBeLessThan(80);
    const yolda = p.moral;
    runChecked(w, 900);
    expect(p.moral).toBeGreaterThan(yolda);
  });
});

describe("yakıt haber bandı", () => {
  it("tek haber en fazla ±%6, toplam sapma hiçbir zaman ±%15'i aşmaz", () => {
    for (let tohum = 1; tohum <= 8; tohum++) {
      const w = createWorld(tohum);
      let onceki = { ...w.yakitCarpani };
      const goruldu = new Set<string>();
      for (let dk = 0; dk < 15 * 1440; dk++) {
        step(w);
        for (const y of ["dizel", "lpg", "benzin"] as const) {
          const c = w.yakitCarpani[y];
          expect(c).toBeGreaterThanOrEqual(1 - balance.yakit.maxSapma - 1e-9);
          expect(c).toBeLessThanOrEqual(1 + balance.yakit.maxSapma + 1e-9);
          expect(Math.abs(c - onceki[y])).toBeLessThanOrEqual(balance.yakit.tekHaberMaxEtki + 1e-9);
        }
        for (const h of w.haberler) if (h.tur === "yakit" && h.dakika === w.dakika) goruldu.add(h.dakika + h.metin);
        onceki = { ...w.yakitCarpani };
      }
      // 15 günde ortalama 15 haber; çok az ya da çok fazla olmamalı
      const haber = goruldu.size;
      expect(haber).toBeGreaterThan(3);
      expect(haber).toBeLessThan(35);
    }
  });

  it("her gün etkinlik ilan edilir, bayram öncesi duyuru çıkar", () => {
    const w = createWorld(7);
    for (let i = 0; i < 4 * 1440; i++) step(w);
    expect(w.haberler.some((h) => h.tur === "etkinlik")).toBe(true);
    expect(w.haberler.some((h) => h.tur === "bayram")).toBe(true);
    expect(w.etkinlikler.length).toBeGreaterThan(0);
  });
});

describe("bakım ve eklentiler", () => {
  it("bakım ücretlidir, otobüsü bir süre seferden çıkarır ve durumu 100 yapar", () => {
    const { w, firmaId, otobusler } = ornekDunya(5);
    const b = otobus(w, otobusler[0]!)!;
    b.durum = 50;
    const bilgi = bakimBilgisi(b);
    expect(bilgi.ucret).toBe(Math.round(50 * balance.bakim.puanBasinaTl));
    expect(bilgi.sureDk).toBeLessThanOrEqual(balance.bakim.maxDk);
    const kasa = firma(w, firmaId)!.kasa;
    ok(w, { tip: "bakimYap", firmaId, otobusId: b.id });
    expect(firma(w, firmaId)!.kasa).toBe(kasa - bilgi.ucret);
    expect(applyCommand(w, { tip: "seferAc", firmaId, otobusId: b.id, duraklar: ["34", "6"], kalkisDk: w.dakika + 30, hiz: "normal" }).ok).toBe(false);
    runChecked(w, bilgi.sureDk);
    expect(b.durum).toBe(100);
    ok(w, { tip: "seferAc", firmaId, otobusId: b.id, duraklar: ["34", "6"], kalkisDk: w.dakika + 30, hiz: "normal" });
  });

  it("bakım sadece şubeli şehirde ve boştaki otobüse yapılır", () => {
    const { w, firmaId, otobusler } = ornekDunya(6);
    const b = otobus(w, otobusler[0]!)!;
    b.durum = 70;
    b.sehirId = "6";
    expect(applyCommand(w, { tip: "bakimYap", firmaId, otobusId: b.id }).ok).toBe(false);
  });

  it("eklenti yolcu çeker ama bakım gideri ekler", () => {
    const a = ornekDunya(7), z = ornekDunya(7);
    for (const e of ["klima", "ekran", "wifi", "diz"] as const) ok(z.w, { tip: "eklentiTak", firmaId: z.firmaId, otobusId: z.otobusler[0]!, eklenti: e });
    expect(applyCommand(z.w, { tip: "eklentiTak", firmaId: z.firmaId, otobusId: z.otobusler[0]!, eklenti: "klima" }).ok).toBe(false);
    const ta = giseTahmini(a.w, { firmaId: a.firmaId, otobusId: a.otobusler[0]!, duraklar: ["34", "61"], kalkisDk: 1440, hiz: "normal" })!;
    const tz = giseTahmini(z.w, { firmaId: z.firmaId, otobusId: z.otobusler[0]!, duraklar: ["34", "61"], kalkisDk: 1440, hiz: "normal" })!;
    expect(tz.beklenen).toBeGreaterThan(ta.beklenen * 1.1);
  });
});

describe("ikram ve puan", () => {
  it("ikram hostes ister ve kalkışta yolcu başına ödenir", () => {
    const { w, firmaId, otobusler } = ornekDunya(8);
    const b = otobusler[0]!;
    expect(applyCommand(w, { tip: "seferAc", firmaId, otobusId: b, duraklar: ["34", "6"], kalkisDk: 600, hiz: "normal", ikram: "yemek" }).ok).toBe(false);
    hostesAl(w, firmaId);
    const id = ok(w, { tip: "seferAc", firmaId, otobusId: b, duraklar: ["34", "6"], kalkisDk: 600, hiz: "normal", ikram: "yemek" });
    runChecked(w, 601);
    const t = sefer(w, id)!;
    const yolcu = t.biletler.filter((x) => !x.gelmeyecek).length;
    expect(yolcu).toBeGreaterThan(0);
    expect(-(firma(w, firmaId)!.ledger.toplam.ikram ?? 0)).toBe(yolcu * balance.ikram.yemek.yolcuBasiTl);
  });

  it("iyi hizmet puanı yükseltir, fırsatçı fiyat ve hızlı sürüş düşürür", () => {
    const iyi = ornekDunya(9);
    hostesAl(iyi.w, iyi.firmaId);
    for (const e of ["klima", "ekran", "diz"] as const) ok(iyi.w, { tip: "eklentiTak", firmaId: iyi.firmaId, otobusId: iyi.otobusler[0]!, eklenti: e });
    ok(iyi.w, { tip: "seferAc", firmaId: iyi.firmaId, otobusId: iyi.otobusler[0]!, duraklar: ["34", "6"], kalkisDk: 600, hiz: "normal", ikram: "yemek" });
    runChecked(iyi.w, 1200);

    const kotu = ornekDunya(9);
    ok(kotu.w, { tip: "fiyatKuraliEkle", firmaId: kotu.firmaId, kural: { kademe: "genel", deger: 1.6, kapsam: {} } });
    ok(kotu.w, { tip: "seferAc", firmaId: kotu.firmaId, otobusId: kotu.otobusler[0]!, duraklar: ["34", "6"], kalkisDk: 600, hiz: "hizli" });
    runChecked(kotu.w, 1200);

    const fi = firma(iyi.w, iyi.firmaId)!, fk = firma(kotu.w, kotu.firmaId)!;
    expect(fi.puan).toBeGreaterThan(3);
    expect(fk.puan).toBeLessThan(3);
    expect(fk.yorumlar.some((y) => /Fırsatçı|hızlı/.test(y.metin))).toBe(true);
    expect(fi.yorumlar.length).toBeGreaterThan(0);
    expect(iyi.w.seferler[0]!.memnuniyet!).toBeGreaterThan(kotu.w.seferler[0]!.memnuniyet!);
  });

  it("memnuniyet her zaman 1-5 arasında", () => {
    const { w, firmaId, otobusler } = ornekDunya(10);
    const id = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "6"], kalkisDk: 600, hiz: "hizli" });
    runChecked(w, 700);
    const t = sefer(w, id)!;
    const b = otobus(w, t.otobusId)!;
    for (const durum of [0, 30, 100]) {
      b.durum = durum;
      const m = memnuniyet(w, t, b);
      expect(m.puan).toBeGreaterThanOrEqual(1);
      expect(m.puan).toBeLessThanOrEqual(5);
      expect(m.yorumlar.length).toBeGreaterThan(0);
    }
  });
});

describe("fiyat ve gişe tahmini", () => {
  it("fiyat tavanı ve tabanı: kurallar ne derse desin taban fiyatın 0,5-2,5 katı", () => {
    const ctx = { nereden: "34", nereye: "6", km: 450, tur: "direkt" as const, koltukCarpani: 1, yurtDisi: false, bayram: true, haftaSonu: true, etkinlikVarista: true };
    const taban = tabanFiyat(ctx);
    const k = (kademe: "etkinlik" | "takvim" | "genel", deger: number, i: number) => ({ id: `k${i}`, kademe, deger, kapsam: {}, eklenmeSirasi: i });
    expect(biletFiyati(ctx, [k("etkinlik", 3, 1), k("takvim", 3, 2), k("genel", 3, 3)])).toBe(Math.round(taban * 2.5));
    expect(biletFiyati(ctx, [k("genel", 0.3, 1), k("takvim", 0.3, 2)])).toBe(Math.round(taban * 0.5));
  });

  it("gerçekleşen satış %90'dan fazla seferde tahmin aralığının içinde kalır", () => {
    let icinde = 0, toplam = 0;
    const hatlar: [string, string][] = [["34", "6"], ["34", "16"], ["6", "42"], ["35", "7"], ["34", "61"]];
    for (let tohum = 1; tohum <= 30; tohum++) {
      for (const [a, b] of hatlar) {
        const w = createWorld(tohum * 100 + Number(b));
        const firmaId = ok(w, { tip: "firmaKur", ad: "Tahmin Turizm", insan: true, ilkSube: a });
        const otobusId = ok(w, { tip: "otobusAl", firmaId, otobusTipi: "2+2", yakit: "dizel", ikinciEl: true, sehirId: a });
        const kalkisDk = 240 + (tohum % 5) * 60;
        const t = giseTahmini(w, { firmaId, otobusId, duraklar: [a, b], kalkisDk, hiz: "normal" })!;
        const id = ok(w, { tip: "seferAc", firmaId, otobusId, duraklar: [a, b], kalkisDk, hiz: "normal" });
        while (w.dakika < kalkisDk - 1) step(w);
        const satilan = sefer(w, id)!.biletler.length;
        toplam++;
        if (satilan >= t.min && satilan <= t.max) icinde++;
      }
    }
    expect(icinde / toplam).toBeGreaterThanOrEqual(0.9);
  });
});

describe("kayıt göçü", () => {
  it("eski sürüm kayıt yeni alanlarla açılır ve oyun devam eder", () => {
    const { w } = ornekDunya(12);
    const eski = JSON.parse(JSON.stringify(w));
    eski.surum = 1;
    delete eski.personel;
    delete eski.haberler;
    for (const f of eski.firmalar) delete f.yorumlar;
    for (const b of eski.otobusler) { delete b.eklentiler; delete b.soforId; }
    const yeni = kayitGoc(eski);
    expect(yeni.surum).toBe(14);
    expect(yeni.otobusler.every((b) => b.soforId)).toBe(true);
    expect(adaylar(yeni).length).toBeGreaterThan(0);
    runChecked(yeni, 100);
  });
});

describe("yoldaki otobüse ekip ataması", () => {
  it("otobüs yoldayken atanan şoför bekler, otobüs varınca biner; sefer iptal olmaz", () => {
    const { w, firmaId, otobusler } = ornekDunya(11);
    const [b1, b2] = [otobus(w, otobusler[0]!)!, otobus(w, otobusler[1]!)!];
    const seferId = ok(w, { tip: "seferAc", firmaId, otobusId: b1.id, duraklar: ["34", "16"], kalkisDk: 60, hiz: "normal" });
    runChecked(w, 70);
    expect(sefer(w, seferId)!.durum).toBe("yolda");
    // b2'nin şoförü yoldaki b1'e atanmak istenir: bekler
    const sofor2 = b2.soforId!;
    const sofor1 = b1.soforId!;
    expect(applyCommand(w, { tip: "personelAta", firmaId, personelId: sofor2, otobusId: b1.id })).toEqual({ ok: true, id: "bekliyor" });
    expect(b1.soforId).toBe(sofor1);
    expect(sefer(w, seferId)!.durum).toBe("yolda");
    runChecked(w, 600);
    expect(sefer(w, seferId)!.durum).toBe("tamamlandi");
    expect(b1.soforId).toBe(sofor2);
    expect(b2.soforId).toBeUndefined();
    expect(w.personel.find((p) => p.id === sofor1)!.otobusId).toBeUndefined();
    expect(w.personel.find((p) => p.id === sofor2)!.bekledigiOtobusId).toBeUndefined();
  });

  it("satışta (henüz kalkmamış) seferi olan otobüsün ekibi hemen değişir", () => {
    const { w, firmaId, otobusler } = ornekDunya(12);
    const [b1, b2] = [otobus(w, otobusler[0]!)!, otobus(w, otobusler[1]!)!];
    ok(w, { tip: "seferAc", firmaId, otobusId: b1.id, duraklar: ["34", "16"], kalkisDk: 300, hiz: "normal" });
    const s2 = b2.soforId!;
    expect(applyCommand(w, { tip: "personelAta", firmaId, personelId: s2, otobusId: b1.id })).toEqual({ ok: true });
    expect(b1.soforId).toBe(s2);
  });
});

describe("iş ilanı", () => {
  it("işe alınan adayın yerine bir saat içinde yenisi gelir", () => {
    const w = createWorld(11);
    const id = applyCommand(w, { tip: "firmaKur", ad: "İlan Turizm", insan: true, ilkSube: "34" });
    if (!id.ok) throw new Error(id.hata);
    const n = adaylar(w).length;
    for (const p of adaylar(w).slice(0, 3)) applyCommand(w, { tip: "personelAl", firmaId: id.id!, personelId: p.id });
    expect(adaylar(w).length).toBe(n - 3);
    for (let i = 0; i < 60; i++) step(w);
    expect(adaylar(w).length).toBe(adayHedefi(w));
    expect(adayHedefi(w)).toBeGreaterThanOrEqual(n);
  });
});

describe("yoldaki otobüse eklenti", () => {
  it("yoldayken seçilen eklenti sıraya girer, otobüs varınca takılır ve parası o zaman ödenir", () => {
    const { w, firmaId, otobusler } = ornekDunya(12, 300_000);
    const b = otobus(w, otobusler[0]!)!;
    const id = ok(w, { tip: "seferAc", firmaId, otobusId: b.id, duraklar: ["34", "41"], kalkisDk: 60, hiz: "normal" });
    runChecked(w, 70);
    expect(sefer(w, id)!.durum).toBe("yolda");
    const kasa = firma(w, firmaId)!.kasa;
    const r = applyCommand(w, { tip: "eklentiTak", firmaId, otobusId: b.id, eklenti: "klima" });
    expect(r.ok && r.id).toBe("bekliyor");
    ok(w, { tip: "eklentiTak", firmaId, otobusId: b.id, eklenti: "usb" });
    expect(applyCommand(w, { tip: "eklentiTak", firmaId, otobusId: b.id, eklenti: "klima" }).ok).toBe(false);
    ok(w, { tip: "eklentiIptal", firmaId, otobusId: b.id, eklenti: "usb" });
    expect(b.eklentiler).not.toContain("klima");
    expect(b.bekleyenEklentiler).toEqual(["klima"]);
    for (let i = 0; i < 600 && sefer(w, id)!.durum === "yolda"; i++) runChecked(w, 1);
    runChecked(w, 1);
    expect(b.eklentiler).toContain("klima");
    expect(b.eklentiler).not.toContain("usb");
    expect(b.bekleyenEklentiler).toBeUndefined();
    expect(firma(w, firmaId)!.ledger.toplam.eklenti).toBe(-balance.eklentiler.find((e) => e.id === "klima")!.fiyat);
    expect(firma(w, firmaId)!.kasa).toBeLessThan(kasa);
  });
});
