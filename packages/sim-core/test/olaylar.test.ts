import { balance } from "@otobus/data";
import { describe, expect, it } from "vitest";
import {
  applyCommand, createRng, createWorld, dakikaOlayi, firma, memnuniyet, olayBaslat, olayOlasiliklari, otobus, sefer, step,
  type SurusBaglami, type World,
} from "../src/index.js";
import { ok, ornekDunya, runChecked } from "./helpers.js";

const NORMAL: SurusBaglami = { hiz: "normal", soforYildiz: 3, takograf: false, gps: false, havaKaza: 1, yorgun: false, durum: 80 };

/** 10.000 sefer x 450 km: her dakika 1,25 km. Olay sıklığını sayar. */
function say(c: SurusBaglami, sefer = 10_000, km = 450) {
  const r = createRng(99);
  const adim = balance.filo.seyirHiziKmSa / 60;
  const n = Math.round(km / adim);
  const sayac: Record<string, number> = {};
  for (let s = 0; s < sefer; s++) for (let d = 0; d < n; d++) {
    const o = dakikaOlayi(r, c, adim);
    if (o) sayac[o] = (sayac[o] ?? 0) + 1;
  }
  return { sayac, beklenen: (t: keyof ReturnType<typeof olayOlasiliklari>) => olayOlasiliklari(c, adim)[t] * n * sefer };
}

describe("olay olasılıkları (10.000 seferde beklenen sıklık)", () => {
  it("her olay beklenen sıklıkta çıkar", () => {
    const { sayac, beklenen } = say({ ...NORMAL, hiz: "hizli", durum: 40 });
    for (const t of ["radar", "polis", "kaza", "kapanma", "ariza", "yolcu"] as const) {
      const e = beklenen(t);
      expect(e, t).toBeGreaterThan(50);
      expect(Math.abs((sayac[t] ?? 0) - e) / e, `${t}: ${sayac[t]} / ${e.toFixed(0)}`).toBeLessThan(0.15);
    }
  });

  it("hızlı sürüş radar ve kaza riskini artırır; takograf, GPS ve tecrübeli şoför azaltır", () => {
    const km = 1.25;
    const n = olayOlasiliklari(NORMAL, km), h = olayOlasiliklari({ ...NORMAL, hiz: "hizli" }, km);
    expect(h.radar).toBeGreaterThan(n.radar * 5);
    expect(h.kaza).toBeGreaterThan(n.kaza * 2);
    expect(olayOlasiliklari({ ...NORMAL, hiz: "yavas" }, km).radar).toBe(0);
    const donanim = olayOlasiliklari({ ...NORMAL, hiz: "hizli", takograf: true, gps: true }, km);
    expect(donanim.radar).toBeLessThan(h.radar * 0.25);
    expect(olayOlasiliklari({ ...NORMAL, soforYildiz: 5 }, km).kaza).toBeLessThan(n.kaza);
    expect(olayOlasiliklari({ ...NORMAL, yorgun: true }, km).kaza).toBeGreaterThan(n.kaza * 2);
  });

  it("bakımsız otobüs çok daha sık arızalanır", () => {
    const iyi = olayOlasiliklari({ ...NORMAL, durum: 95 }, 1.25).ariza;
    const kotu = olayOlasiliklari({ ...NORMAL, durum: 20 }, 1.25).ariza;
    expect(kotu).toBeGreaterThan(iyi * 50);
    // Normal bir seferde (450 km, durum 80) arıza binde birkaç
    const s = say({ ...NORMAL, durum: 80 }, 2000);
    expect((s.sayac.ariza ?? 0) / 2000).toBeLessThan(0.01);
  });
});

function yoldaSefer(tohum = 1, duraklar = ["34", "6"]) {
  const d = ornekDunya(tohum);
  const id = ok(d.w, { tip: "seferAc", firmaId: d.firmaId, otobusId: d.otobusler[0]!, duraklar, kalkisDk: 30, hiz: "normal" });
  runChecked(d.w, 40);
  const t = sefer(d.w, id)!;
  expect(t.durum).toBe("yolda");
  return { ...d, t };
}

const yeniId = (w: World) => (o: string) => `${o}${w.sonrakiId++}`;

describe("karar kartları", () => {
  it("cevaplanmayan kart süresi dolunca varsayılanla kapanır, sefer devam eder", () => {
    const { w, t } = yoldaSefer(2);
    olayBaslat(w, t, "kaza", yeniId(w));
    expect(w.kartlar).toHaveLength(1);
    expect(t.kartId).toBe(w.kartlar[0]!.id);
    const km = t.segmentIlerlemeKm;
    runChecked(w, 5);
    expect(t.segmentIlerlemeKm).toBe(km); // karar beklenirken otobüs durur
    runChecked(w, balance.olay.kartSuresiDk);
    expect(w.kartlar).toHaveLength(0);
    expect(t.kartId).toBeUndefined();
    expect(t.olaylar.some((o) => o.metin.includes("Özür ve ikram"))).toBe(true);
    runChecked(w, 1000);
    expect(t.durum).toBe("tamamlandi");
  });

  it("oyuncunun seçimi uygulanır: yol kapanınca sapmak yolu uzatır", () => {
    const { w, t, firmaId } = yoldaSefer(3);
    const sofor = w.personel.find((p) => p.id === t.soforId)!;
    sofor.yildiz = 4;
    const km = t.segmentKm[0]!;
    olayBaslat(w, t, "kapanma", yeniId(w));
    const kart = w.kartlar[0]!;
    expect(kart.secenekler.map((s) => s.id)).toEqual(["bekle", "sap"]);
    expect(applyCommand(w, { tip: "kartSec", firmaId, kartId: kart.id, secenek: "uc" }).ok).toBe(false);
    ok(w, { tip: "kartSec", firmaId, kartId: kart.id, secenek: "sap" });
    expect(t.segmentKm[0]!).toBeGreaterThan(km + 14);
    expect(t.beklemeDk).toBe(0);
  });

  it("acemi şoför alternatif yola sapamaz", () => {
    const { w, t } = yoldaSefer(4);
    w.personel.find((p) => p.id === t.soforId)!.yildiz = 2;
    olayBaslat(w, t, "kapanma", yeniId(w));
    // Tek seçenek kalınca sorulmaz: bekleme hemen uygulanır
    expect(w.kartlar).toHaveLength(0);
    expect(t.beklemeDk).toBeGreaterThan(0);
    expect(t.olaylar.at(-1)?.metin).toBeTruthy();
  });

  it("şoför mola vermeden yeni sefere çıkarsa direksiyon süresi sürer, dinlenirse sıfırlanır", () => {
    for (const [ara, beklenen] of [[10, 200], [balance.olay.molaDk + 5, 0]] as const) {
      const d = ornekDunya(5);
      const id = ok(d.w, { tip: "seferAc", firmaId: d.firmaId, otobusId: d.otobusler[0]!, duraklar: ["34", "6"], kalkisDk: 30, hiz: "normal" });
      const sofor = d.w.personel.find((p) => p.id === otobus(d.w, d.otobusler[0]!)!.soforId)!;
      sofor.surus = { dk: 200, bitisDk: 30 - ara };
      runChecked(d.w, 31);
      const t = sefer(d.w, id)!;
      expect(t.durum).toBe("yolda");
      expect(t.surusDk, `ara ${ara} dk`).toBeGreaterThanOrEqual(beklenen);
      expect(t.surusDk, `ara ${ara} dk`).toBeLessThan(beklenen + 5);
    }
  });

  it("bot firmaların kartı beklemez, hemen varsayılanla çözülür", () => {
    const { w, t, firmaId } = yoldaSefer(5);
    firma(w, firmaId)!.insan = false;
    olayBaslat(w, t, "ariza", yeniId(w));
    expect(w.kartlar).toHaveLength(0);
    expect(t.beklemeDk).toBe(balance.olay.yolYardimiDk);
  });

  it("uzun yolda 4,5 saat sonra mola kartı çıkar; atlanan mola yorgunluk ve polis cezası getirir", () => {
    const { w, t, firmaId } = yoldaSefer(6, ["34", "61"]);
    while (w.kartlar.every((k) => k.tur !== "mola") && t.durum === "yolda") {
      step(w);
      for (const k of [...w.kartlar]) if (k.tur !== "mola") ok(w, { tip: "kartSec", firmaId, kartId: k.id, secenek: k.varsayilan });
    }
    const k = w.kartlar.find((x) => x.tur === "mola")!;
    expect(t.surusDk).toBeGreaterThanOrEqual(balance.olay.molaSurusDk);
    ok(w, { tip: "kartSec", firmaId, kartId: k.id, secenek: "atla" });
    expect(t.yorgun).toBe(true);
    const ceza = firma(w, firmaId)!.ledger.toplam.ceza ?? 0;
    olayBaslat(w, t, "polis", yeniId(w));
    expect(firma(w, firmaId)!.ledger.toplam.ceza).toBe(ceza - balance.olay.molaIhlaliCezaTl);
  });
});

describe("otomatik kararlar", () => {
  it("mola otomatik verilir, kart açılmaz; yeni oyuncu firmasında varsayılan budur", () => {
    const { w, t, firmaId } = yoldaSefer(6, ["34", "61"]);
    ok(w, { tip: "otoKarar", firmaId, tur: "mola", secim: "ver" });
    let surdu = false;
    for (let i = 0; i < 900 && t.durum === "yolda"; i++) {
      step(w);
      for (const k of [...w.kartlar]) ok(w, { tip: "kartSec", firmaId, kartId: k.id, secenek: k.varsayilan });
      expect(w.kartlar.some((k) => k.tur === "mola")).toBe(false);
      if (t.olaylar.some((o) => o.tur === "mola" && o.metin.includes("Mola ver"))) surdu = true;
    }
    expect(surdu).toBe(true);
    const y = createWorld(3);
    const id = ok(y, { tip: "firmaKur", ad: "Oto Turizm", insan: true, ilkSube: "34", ik: true });
    expect(firma(y, id)!.otoKarar).toEqual({ mola: "ver" });
  });

  it("otomatik karar seçilince bekleyen aynı kartlar kapanır, kaldırılınca yine sorulur; geçersiz seçim reddedilir", () => {
    const { w, t, firmaId } = yoldaSefer(5);
    olayBaslat(w, t, "ariza", yeniId(w));
    expect(w.kartlar).toHaveLength(1);
    expect(applyCommand(w, { tip: "otoKarar", firmaId, tur: "ariza", secim: "uc" }).ok).toBe(false);
    ok(w, { tip: "otoKarar", firmaId, tur: "ariza", secim: "yardim" });
    expect(w.kartlar).toHaveLength(0);
    expect(t.beklemeDk).toBe(balance.olay.yolYardimiDk);
    ok(w, { tip: "otoKarar", firmaId, tur: "ariza", secim: null });
    olayBaslat(w, t, "ariza", yeniId(w));
    expect(w.kartlar).toHaveLength(1);
  });
});

describe("sonuçlar", () => {
  it("kaskolu firmanın kaza masrafı zorunlu sigortalıdan az; prim her gün ödenir", () => {
    const masraf = (sigorta: "zorunlu" | "kasko") => {
      let toplam = 0;
      for (let i = 0; i < 40; i++) {
        const { w, t, firmaId } = yoldaSefer(100 + i);
        ok(w, { tip: "sigortaSec", firmaId, sigorta });
        olayBaslat(w, t, "kaza", yeniId(w));
        toplam += -(firma(w, firmaId)!.ledger.toplam.tamir ?? 0);
      }
      return toplam;
    };
    expect(masraf("kasko")).toBeLessThan(masraf("zorunlu") * 0.3);
    const { w, firmaId } = ornekDunya(7);
    ok(w, { tip: "sigortaSec", firmaId, sigorta: "kasko" });
    runChecked(w, 1440);
    expect(firma(w, firmaId)!.ledger.toplam.sigorta).toBe(-3 * balance.sigorta.kasko.gunlukPrimOtobus);
  });

  it("rötar ve kötü olay yönetimi memnuniyeti düşürür", () => {
    const { w, t } = yoldaSefer(8);
    runChecked(w, 600);
    expect(t.durum).toBe("tamamlandi");
    const b = otobus(w, t.otobusId)!;
    const zamaninda = memnuniyet(w, { ...t, varisDk: t.planlananVarisDk, olayEtkisi: 0 }, b).puan;
    const gec = memnuniyet(w, { ...t, varisDk: t.planlananVarisDk + 180, olayEtkisi: -0.8 }, b).puan;
    expect(gec).toBeLessThan(zamaninda - 1);
  });

  it("kar yağan yolda otobüs yavaşlar", () => {
    const sure = (kar: boolean) => {
      const { w, t } = yoldaSefer(9);
      if (kar) w.hava.push({ sehirId: "6", gun: 1, tur: "kar" });
      const km = t.segmentIlerlemeKm;
      // olayları kapat: sadece hız ölçülüyor
      for (let i = 0; i < 30; i++) { step(w); for (const k of [...w.kartlar]) applyCommand(w, { tip: "kartSec", firmaId: k.firmaId, kartId: k.id, secenek: k.varsayilan }); }
      return t.segmentIlerlemeKm - km;
    };
    expect(sure(true)).toBeLessThan(sure(false) * 0.75);
  });

  it("uzun simülasyonda değişmez kurallar bozulmaz, her sefer biter (olaylar dahil)", () => {
    const { w, firmaId, otobusler } = ornekDunya(10);
    ok(w, { tip: "subeAc", firmaId, sehirId: "6" });
    for (let gun = 0; gun < 3; gun++) {
      ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[0]!, duraklar: gun % 2 ? ["6", "34"] : ["34", "6"], kalkisDk: gun * 1440 + 480, hiz: "hizli" });
      ok(w, { tip: "seferAc", firmaId, otobusId: otobusler[1]!, duraklar: gun % 2 ? ["61", "34"] : ["34", "61"], kalkisDk: gun * 1440 * 1 + 600 + gun * 600, hiz: "normal" });
    }
    runChecked(w, 6 * 1440);
    expect(w.seferler.every((t) => t.durum === "tamamlandi")).toBe(true);
    expect(w.kartlar).toHaveLength(0);
  });
});
