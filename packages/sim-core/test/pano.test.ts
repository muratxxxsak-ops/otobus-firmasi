import { describe, expect, it } from "vitest";
import { kalkisTablosu, otobusMusaitlik, otogarDurumu, panoDurumu, sefer, TABLO_GECIKME_DK, type World } from "../src/index.js";
import { ok, ornekDunya, runChecked } from "./helpers.js";

/** İki sefer: otobüs 34-41 gider, sonra 41-34 döner. Olay çıkmaz, süreler tahmin edilebilir. */
function gidisDonus(): { w: World; gidis: string; donus: string } {
  const { w, firmaId, otobusler } = ornekDunya(3);
  w.olaylarKapali = true;
  const gidis = ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: ["34", "41"], kalkisDk: 60, hiz: "normal" });
  const b = w.otobusler.find((x) => x.id === otobusler[0])!;
  const donus = ok(w, { tip: "seferAc", firmaId, otobusId: b.id, duraklar: ["41", "34"], kalkisDk: otobusMusaitlik(w, b).enErkenDk, hiz: "normal" });
  return { w, gidis, donus };
}
const git = (w: World, dakika: number) => runChecked(w, dakika - w.dakika);

describe("pano durumu", () => {
  it("eşikler: 11 dk zamanında, 10 dk biniş, 3 dk biniş, 2 dk ve kalkış anı son çağrı", () => {
    const { w, gidis } = gidisDonus();
    const bak = (kalan: number) => { w.dakika = 60 - kalan; return panoDurumu(w, gidis); };
    expect(bak(60)).toEqual({ tur: "zamaninda", metin: "Zamanında" });
    expect(bak(11).tur).toBe("zamaninda");
    expect(bak(10)).toEqual({ tur: "binis", metin: "Biniş" });
    expect(bak(3).tur).toBe("binis");
    expect(bak(2)).toEqual({ tur: "sonCagri", metin: "Son çağrı" });
    expect(bak(0).tur).toBe("sonCagri");
  });

  it("planlanan saat geçtiyse gecikme 5'in katına yukarı yuvarlanır", () => {
    const { w, gidis } = gidisDonus();
    for (const [gec, metin] of [[1, "Rötar 5 dk"], [5, "Rötar 5 dk"], [6, "Rötar 10 dk"], [25, "Rötar 25 dk"]] as const) {
      w.dakika = 60 + gec;
      expect(panoDurumu(w, gidis)).toEqual({ tur: "rotar", metin });
    }
  });

  it("otobüs yolda ama yetişecekse zamanında; vaktinde gelince biniş başlar", () => {
    const { w, gidis, donus } = gidisDonus();
    expect(panoDurumu(w, donus).tur).toBe("zamaninda");
    git(w, 80);
    expect(sefer(w, gidis)!.durum).toBe("yolda");
    expect(panoDurumu(w, donus).tur).toBe("zamaninda");
    git(w, sefer(w, donus)!.kalkisDk - 5);
    expect(sefer(w, gidis)!.durum).toBe("tamamlandi");
    expect(panoDurumu(w, donus).tur).toBe("binis");
  });

  it("otobüs biniş saatinde hâlâ yoldaysa biniş yazmaz, en az 5 dk rötar yazar", () => {
    const { w, gidis, donus } = gidisDonus();
    git(w, 80);
    const g = sefer(w, gidis)!, d = sefer(w, donus)!;
    g.segmentIlerlemeKm = g.segmentKm[0]! - 1;
    w.dakika = d.kalkisDk - 8;
    expect(panoDurumu(w, donus)).toEqual({ tur: "rotar", metin: "Rötar 5 dk" });
  });

  it("yolda gecikme çıkınca rötar önceden görünür ve gerçek gecikmeye yakındır", () => {
    const { w, gidis, donus } = gidisDonus();
    git(w, 80);
    sefer(w, gidis)!.beklemeDk = 90;
    const d = sefer(w, donus)!;
    const p = panoDurumu(w, donus);
    expect(p.tur).toBe("rotar");
    const tahmin = Number(p.metin.match(/^Rötar (\d+) dk$/)![1]);
    expect(tahmin % 5).toBe(0);
    while (d.durum === "satista") runChecked(w, 1);
    expect(Math.abs(w.dakika - d.kalkisDk - tahmin)).toBeLessThanOrEqual(10);
  });

  it("gecikme aynı otobüsün sonraki seferlerine de taşınır", () => {
    const { w, gidis, donus } = gidisDonus();
    const d = sefer(w, donus)!;
    const b = w.otobusler.find((x) => x.id === d.otobusId)!;
    const ucuncu = ok(w, { tip: "seferAc", firmaId: d.firmaId, otobusId: b.id, duraklar: ["34", "41"], kalkisDk: otobusMusaitlik(w, b).enErkenDk, hiz: "normal" });
    git(w, 80);
    expect(panoDurumu(w, ucuncu).tur).toBe("zamaninda");
    sefer(w, gidis)!.beklemeDk = 120;
    expect(panoDurumu(w, ucuncu).tur).toBe("rotar");
  });

  it("dünyayı değiştirmez; bilinmeyen ve kalkmış seferde hata vermez", () => {
    const { w, gidis, donus } = gidisDonus();
    git(w, 80);
    const once = JSON.stringify(w);
    for (const id of [gidis, donus, "yok"]) panoDurumu(w, id);
    expect(JSON.stringify(w)).toBe(once);
    expect(panoDurumu(w, "yok").tur).toBe("zamaninda");
    expect(panoDurumu(w, gidis).tur).toBe("zamaninda");
  });
});

describe("kalkış tablosunda rötar", () => {
  it("saati geçen ama kalkmamış sefer kalkana kadar listede kalır, kalkınca düşer", () => {
    const { w, gidis, donus } = gidisDonus();
    git(w, 80);
    sefer(w, gidis)!.beklemeDk = 120;
    const d = sefer(w, donus)!;
    let gecikmeliDk = 0;
    while (d.durum === "satista") {
      expect(kalkisTablosu(w, "41").map((k) => k.seferId)).toEqual([donus]);
      if (w.dakika > d.kalkisDk) {
        gecikmeliDk++;
        expect(kalkisTablosu(w, "41")[0]!.saat).toBe(d.kalkisDk);
        expect(panoDurumu(w, donus).tur).toBe("rotar");
      }
      runChecked(w, 1);
    }
    expect(gecikmeliDk).toBeGreaterThan(30);
    expect(kalkisTablosu(w, "41")).toEqual([]);
  });

  it("otobüsü gelmemiş sefer peronda sayılmaz: anons kaynağında hiç kalkacak görünmez", () => {
    const { w, gidis, donus } = gidisDonus();
    git(w, 80);
    sefer(w, gidis)!.beklemeDk = 120;
    while (sefer(w, gidis)!.durum === "yolda") {
      expect(otogarDurumu(w, "41").some((o) => o.seferId === donus)).toBe(false);
      runChecked(w, 1);
    }
  });

  it("önceki seferi henüz başlamamış otobüs de sonraki şehrin peronunda görünmez; zamanında gelince görünür", () => {
    const { w, gidis, donus } = gidisDonus();
    w.dakika = 50;
    sefer(w, donus)!.kalkisDk = 85;
    expect(otogarDurumu(w, "41")).toEqual([]);
    expect(otogarDurumu(w, "34").map((o) => o.seferId)).toEqual([gidis]);
    const b = gidisDonus();
    const d = sefer(b.w, b.donus)!;
    git(b.w, d.kalkisDk - 1);
    expect(otogarDurumu(b.w, "41").filter((o) => o.hal === "kalkacak").map((o) => [o.seferId, o.dk])).toEqual([[b.donus, 1]]);
  });

  it("çok eski kalıntı görünmez; rötarlılar listenin yarısını geçmez, en eskiler düşer", () => {
    const { w, gidis } = gidisDonus();
    const ornek = sefer(w, gidis)!;
    w.dakika = 5000;
    const kur = (saatler: number[]) => { w.seferler = saatler.map((x) => ({ ...structuredClone(ornek), id: `S${x}`, kalkisDk: 5000 + x })); };
    const saatler = (adet?: number) => kalkisTablosu(w, "34", adet).map((k) => k.saat - 5000);
    kur([-TABLO_GECIKME_DK - 1, -TABLO_GECIKME_DK, 10]);
    expect(saatler()).toEqual([-TABLO_GECIKME_DK, 10]);
    kur([-50, -40, -30, -20, -10, 0, 10, 20, 30, 40]);
    expect(saatler(6)).toEqual([-30, -20, -10, 0, 10, 20]);
    // Sırada az kalkış varsa boş yeri rötarlılar doldurur
    kur([-50, -40, -30, -20, -10, 5]);
    expect(saatler(6)).toEqual([-50, -40, -30, -20, -10, 5]);
    expect(saatler(4)).toEqual([-30, -20, -10, 5]);
  });
});
