import { describe, expect, it } from "vitest";
import { applyCommand, botlariKur, firma, GUNLUK_SABLON_SAYISI, gunlukGorevEkle, ODUL_UST_SINIR, step, type World } from "../src/index.js";
import { ok, ornekDunya } from "./helpers.js";

/** Otomatik oyuncu: 3 otobüs İstanbul-Bursa arasında sürekli gidip gelir, görev bitince ödülü toplar. */
function otomatikOyuncu(tohum: number) {
  const d = ornekDunya(tohum);
  const { w, firmaId, otobusler } = d;
  w.olaylarKapali = true;
  ok(w, { tip: "subeAc", firmaId, sehirId: "16" });
  otobusler.forEach((b, i) => ok(w, { tip: "hatAc", firmaId, otobusId: b, duraklar: ["34", "16"], kalkisDk: 60 + i * 50, hiz: "normal", donusBeklemeDk: 30, tekrarBeklemeDk: 30 }));
  return d;
}

function topla(w: World, firmaId: string): void {
  for (const g of firma(w, firmaId)!.gorevler) if (g.durum === "tamam") applyCommand(w, { tip: "gorevTopla", firmaId, gorevId: g.id });
}

describe("görevler", () => {
  it("oyuncu firması 3 günlük görev, başarımlar ve koleksiyonlarla başlar; botların görevi yok", () => {
    const { w, firmaId } = ornekDunya(1);
    botlariKur(w, 2, "orta");
    const f = firma(w, firmaId)!;
    expect(f.gorevler.filter((g) => g.tur === "gunluk")).toHaveLength(3);
    expect(f.gorevler.filter((g) => g.tur === "basarim").length).toBeGreaterThan(5);
    expect(f.gorevler.filter((g) => g.tur === "koleksiyon").length).toBeGreaterThanOrEqual(8);
    for (const b of w.firmalar.filter((x) => !x.insan)) expect(b.gorevler).toHaveLength(0);
  });

  it("her günlük görev türü otomatik oyuncuyla bir günde tamamlanabilir", () => {
    for (let k = 0; k < GUNLUK_SABLON_SAYISI; k++) {
      const { w, firmaId } = otomatikOyuncu(10 + k);
      const f = firma(w, firmaId)!;
      const g = gunlukGorevEkle(w, f, k);
      for (let dk = 0; dk < 1430 && g.durum === "aktif"; dk++) step(w);
      expect(g.durum, `${g.baslik}: ${g.ilerleme}/${g.hedef}`).toBe("tamam");
    }
  }, 60_000);

  it("görev ödülleri hiçbir gün o günün bilet gelirinin %15'ini geçmez", () => {
    const { w, firmaId } = otomatikOyuncu(20);
    const f = firma(w, firmaId)!;
    for (let dk = 0; dk < 6 * 1440; dk++) {
      step(w);
      topla(w, firmaId);
      expect(f.gunluk.odul).toBeLessThanOrEqual(ODUL_UST_SINIR * Math.max(f.gunluk.bilet, f.dun.bilet) + 1);
    }
    expect(f.ledger.toplam.odul ?? 0).toBeGreaterThan(0);
    // Toplam ödül toplam bilet gelirinin küçük bir parçası
    expect((f.ledger.toplam.odul ?? 0) / (f.ledger.toplam.bilet ?? 1)).toBeLessThan(ODUL_UST_SINIR);
  }, 60_000);

  it("başarımlar ve koleksiyon ilerler, rozet ve unvan verir", () => {
    const { w, firmaId } = otomatikOyuncu(21);
    const f = firma(w, firmaId)!;
    for (let dk = 0; dk < 2 * 1440; dk++) { step(w); topla(w, firmaId); }
    expect(f.gorevler.find((g) => g.anahtar === "ilk-sefer")!.durum).toBe("toplandi");
    expect(f.rozetler).toContain("Yola çıktık");
    const marmara = f.gorevler.find((g) => g.anahtar === "koleksiyon-Marmara")!;
    expect(marmara.ilerleme).toBe(2); // İstanbul ve Bursa
    // Marmara'nın bütün illerini ziyaret etmiş gibi yap
    f.ziyaret.push(...marmara.sehirler!);
    for (let dk = 0; dk < 20; dk++) step(w);
    expect(marmara.durum).toBe("tamam");
    // Ödül büyük olduğu için günlük sınıra takılabilir; sınır kadarı verilir ve unvan gelir
    applyCommand(w, { tip: "gorevTopla", firmaId, gorevId: marmara.id });
    expect(f.unvan).toBe("Marmara'nın Kaptanı");
  }, 30_000);

  it("günlük görev günde bir kez değiştirilebilir", () => {
    const { w, firmaId } = ornekDunya(3);
    const f = firma(w, firmaId)!;
    const g = f.gorevler.find((x) => x.tur === "gunluk")!;
    ok(w, { tip: "gorevDegistir", firmaId, gorevId: g.id });
    expect(f.gorevler.filter((x) => x.tur === "gunluk" && x.durum === "aktif")).toHaveLength(3);
    const g2 = f.gorevler.find((x) => x.tur === "gunluk" && x.durum === "aktif")!;
    expect(applyCommand(w, { tip: "gorevDegistir", firmaId, gorevId: g2.id }).ok).toBe(false);
  });

  it("personel görevi tamamlanınca şoför bir yıldız kazanır", () => {
    const { w, firmaId } = otomatikOyuncu(22);
    const f = firma(w, firmaId)!;
    let pg = undefined;
    for (let dk = 0; dk < 5 * 1440 && !pg; dk++) {
      step(w);
      pg = f.gorevler.find((g) => g.tur === "personel" && g.durum === "tamam");
    }
    expect(pg).toBeDefined();
    const p = w.personel.find((x) => x.id === pg!.personelId)!;
    const y = p.yildiz;
    ok(w, { tip: "gorevTopla", firmaId, gorevId: pg!.id });
    expect(p.yildiz).toBe(y + 1);
  }, 60_000);
});
