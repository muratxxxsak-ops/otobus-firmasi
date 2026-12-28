import { describe, expect, it } from "vitest";
import { beklemedenGelisYolu, beklemeyeGidisYolu, createWorld, cikisYolu, gelisYolu, geriManevra, kapiNoktalari, OTOBUS_BOY, OTOBUS_EN, otogarPlani, otogarTipi, parkYeri, peronSayisi, yolNoktasi, type PlanNokta, type OtogarTipi } from "../src/index.js";

function icinde(p: PlanNokta, poly: PlanNokta[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
/** Park etmiş otobüsün dört köşesi. */
function koseler(m: PlanNokta, aci: number): PlanNokta[] {
  const fx = Math.cos(aci), fy = Math.sin(aci), sx = -fy, sy = fx;
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => ({ x: m.x + (fx * a! * OTOBUS_BOY) / 2 + (sx * b! * OTOBUS_EN) / 2, y: m.y + (fy * a! * OTOBUS_BOY) / 2 + (sy * b! * OTOBUS_EN) / 2 }));
}
function cakisir(a: PlanNokta[], b: PlanNokta[]): boolean {
  for (const poly of [a, b]) for (let i = 0; i < 4; i++) {
    const p1 = poly[i]!, p2 = poly[(i + 1) % 4]!;
    const ax = -(p2.y - p1.y), ay = p2.x - p1.x;
    const pa = a.map((p) => p.x * ax + p.y * ay), pb = b.map((p) => p.x * ax + p.y * ay);
    if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
  }
  return true;
}

describe("otogar planı", () => {
  const w = createWorld(1);
  const sehirler = Object.values(w.sehirler);
  it("tanınmış otogarlar kendi biçiminde: Konya yarım halka, Ankara iki yanlı, İstanbul avlulu halka", () => {
    expect(otogarTipi(w.sehirler["42"]!)).toBe("yarimhalka");
    expect(otogarTipi((w.sehirler["6"] ?? w.sehirler["06"])!)).toBe("cift");
    expect(otogarTipi(w.sehirler["34"]!)).toBe("halka");
    expect(new Set(sehirler.map((c) => otogarTipi(c))).size).toBe(6);
  });

  for (const tip of ["duz", "cift", "u", "halka", "yay", "yarimhalka"] as OtogarTipi[]) {
    it(`${tip}: her peron sayısında otobüsler sığar, çakışmaz, yollar ekrandan gelip perona varır`, () => {
      const ornekler = new Map<number, (typeof sehirler)[number]>();
      for (const c of sehirler) ornekler.set(peronSayisi(c), c);
      for (const [k, c] of ornekler) {
        const p = otogarPlani(c, tip);
        expect(p.peronlar).toHaveLength(k);
        expect(p.bekleme.yerler.length).toBeGreaterThanOrEqual(4);
        // Her otogarın en az bir girişi ve bir çıkışı (gişe) var, avlunun yol tarafında
        expect(p.giseler.some((g) => g.tur === "giris"), `${tip} ${k}: giriş gişesi yok`).toBe(true);
        expect(p.giseler.some((g) => g.tur === "cikis"), `${tip} ${k}: çıkış gişesi yok`).toBe(true);
        for (const g of p.giseler) expect(g.x > -40 && g.x < p.W + 40 && g.y < p.yol.y).toBe(true);
        for (const y of p.bekleme.yerler) {
          expect(y.x > OTOBUS_EN && y.x < p.W - OTOBUS_EN && y.y - OTOBUS_BOY / 2 > 0).toBe(true);
          for (const q of koseler(y, y.aci)) expect(p.binalar.some((b) => icinde(q, b)), `${tip} ${k}: bekleme yeri binada`).toBe(false);
        }
        const govdeler = p.peronlar.map((x) => { const pk = parkYeri(x); return koseler(pk.merkez, pk.aci); });
        // Yolcu gözüyle: caddeden binaya yürüyerek gidilir, taksi kendi yolunda bekler
        expect(p.meydanlar?.length, `${tip} ${k}: cadde tarafında meydan yok`).toBeGreaterThan(0);
        const taksiler = p.susler.filter((x) => x.tur === "taksi");
        expect(taksiler.length, `${tip} ${k}: taksi durağı yok`).toBeGreaterThan(0);
        for (const t of taksiler) expect((p.taksiYollari ?? []).some((y) => icinde(t, y)), `${tip} ${k}: taksi yolsuz (çimende)`).toBe(true);
        const yolUst = p.yol.y - p.yol.genislik / 2;
        expect((p.taksiYollari ?? []).some((y) => Math.max(...y.map((q) => q.y)) > yolUst - 1), `${tip} ${k}: taksi yolu caddeye bağlanmıyor`).toBe(true);
        if (tip !== "yarimhalka") expect(p.yayaYollari?.length, `${tip} ${k}: yaya yolu yok`).toBeGreaterThan(0);
        for (const yy of p.yayaYollari ?? []) {
          expect(p.meydanlar!.some((m) => icinde(yy[0]!, m)), `${tip} ${k}: yaya yolu meydandan başlamıyor`).toBe(true);
          const son = yy[yy.length - 1]!;
          for (let i = 1; i < yy.length; i++) {
            const a = yy[i - 1]!, b = yy[i]!, d = Math.hypot(b.x - a.x, b.y - a.y);
            for (let t = 0; t <= d; t += 2) {
              const q = { x: a.x + ((b.x - a.x) * t) / d, y: a.y + ((b.y - a.y) * t) / d };
              if (Math.hypot(q.x - son.x, q.y - son.y) > 3) expect(p.binalar.some((bb) => icinde(q, bb)), `${tip} ${k}: yaya yolu binadan geçiyor (${q.x.toFixed(0)},${q.y.toFixed(0)})`).toBe(false);
              expect(govdeler.some((g) => icinde(q, g)), `${tip} ${k}: yaya yolu peronda duran otobüsün içinden geçiyor (${q.x.toFixed(0)},${q.y.toFixed(0)})`).toBe(false);
            }
          }
        }
        for (let i = 0; i < k; i++) {
          const ad = `${tip} ${k} peron ${i + 1}`;
          for (const q of govdeler[i]!) {
            expect(q.x > 0 && q.x < p.W && q.y > 0 && q.y < p.yol.y - p.yol.genislik / 2, `${ad} dışarı taşıyor`).toBe(true);
            expect(p.binalar.some((b) => icinde(q, b)), `${ad} binaya giriyor`).toBe(false);
          }
          for (let j = i + 1; j < k; j++) expect(cakisir(govdeler[i]!, govdeler[j]!), `${tip} ${k}: peron ${i + 1} ve ${j + 1} çakışıyor`).toBe(false);
          const pr = p.peronlar[i]!;
          const pk = parkYeri(pr);
          const g = gelisYolu(p, pr);
          const bas = yolNoktasi(g, 0), son = yolNoktasi(g, g.boy);
          expect(bas.x < 0 || bas.x > p.W, `${ad} ekran dışından gelmiyor`).toBe(true);
          expect(Math.hypot(son.x - pk.merkez.x, son.y - pk.merkez.y)).toBeLessThan(1);
          expect(Math.cos(son.aci - pk.aci), `${ad} burnu kaldırıma bakmıyor`).toBeGreaterThan(0.98);
          const gm = geriManevra(p, pr), cy = cikisYolu(p, pr);
          expect(Math.cos(yolNoktasi(gm, 0).aci - pk.aci)).toBeGreaterThan(0.98);
          const cs = yolNoktasi(cy, cy.boy);
          expect(cs.x < 0 || cs.x > p.W, `${ad} ekrandan çıkmıyor`).toBe(true);
          for (const yol of [g, gm, cy]) for (let m = 0; m < yol.boy; m += 8) {
            const q = yolNoktasi(yol, m);
            expect(p.binalar.some((b) => icinde(q, b)), `${ad}: yol binadan geçiyor (${q.x.toFixed(0)},${q.y.toFixed(0)})`).toBe(false);
          }
          // Bekleme alanı (en üst şerit) gelen/giden otobüs yollarına ve binalara değmez
          for (const yol of [g, gm, cy]) for (let m = 0; m < yol.boy; m += 8) {
            const q = yolNoktasi(yol, m);
            if (q.x > 0 && q.x < p.W) expect(q.y, `${ad}: yol bekleme alanından geçiyor`).toBeGreaterThan(p.bekleme.alan[2]!.y + OTOBUS_EN / 2);
          }
          // Bekleme alanından perona ve perondan bekleme alanına giden yollar
          const yer = i % p.bekleme.yerler.length, yy = p.bekleme.yerler[yer]!;
          const bg = beklemedenGelisYolu(p, yer, pr), bc = beklemeyeGidisYolu(p, pr, yer);
          const bgBas = yolNoktasi(bg, 0), bgSon = yolNoktasi(bg, bg.boy), bcSon = yolNoktasi(bc, bc.boy);
          expect(Math.hypot(bgBas.x - yy.x, bgBas.y - yy.y)).toBeLessThan(1);
          expect(Math.cos(bgBas.aci - yy.aci), `${ad}: park yerinden burnuyla çıkmıyor`).toBeGreaterThan(0.98);
          expect(Math.hypot(bgSon.x - pk.merkez.x, bgSon.y - pk.merkez.y)).toBeLessThan(1);
          expect(Math.hypot(bcSon.x - yy.x, bcSon.y - yy.y)).toBeLessThan(1);
          expect(Math.cos(bcSon.aci - yy.aci), `${ad}: park yerine burnuyla girmiyor`).toBeGreaterThan(0.98);
          for (const yol of [bg, bc]) for (let m = 0; m < yol.boy; m += 8) {
            const q = yolNoktasi(yol, m);
            expect(p.binalar.some((b) => icinde(q, b)), `${ad}: bekleme yolu binadan geçiyor (${q.x.toFixed(0)},${q.y.toFixed(0)})`).toBe(false);
          }
          // Otobüs hep asfalttan gider: avlu, bekleme alanı, servis yolu ya da şehir yolu (çimenden, kaldırımdan değil)
          const asfalt = (q: PlanNokta) => q.x < 0 || q.x > p.W || p.avlular.some((a) => icinde(q, a)) || icinde(q, p.bekleme.alan) ||
            Math.abs(q.y - p.yol.y) <= p.yol.genislik / 2 + 16;
          for (const yol of [g, gm, cy, bg, bc]) for (let m = 0; m < yol.boy; m += 6) {
            const q = yolNoktasi(yol, m);
            expect(asfalt(q), `${ad}: otobüs asfalt dışından geçiyor (${q.x.toFixed(0)},${q.y.toFixed(0)})`).toBe(true);
            // Otobüs yaya meydanına ve taksi yoluna girmez
            for (const m2 of [...(p.meydanlar ?? []), ...(p.taksiYollari ?? [])]) expect(icinde(q, m2), `${ad}: otobüs meydandan ya da taksi yolundan geçiyor (${q.x.toFixed(0)},${q.y.toFixed(0)})`).toBe(false);
          }
          for (const q of [yolNoktasi(bg, 0), yolNoktasi(bc, bc.boy)]) expect(q.x > 0 && q.x < p.W && q.y > 0, `${ad}: bekleme yolu ekran dışına taşıyor`).toBe(true);
          for (const yol of [bg, bc]) for (let m = 0; m < yol.boy; m += 6) {
            const q = yolNoktasi(yol, m);
            if (q.y < p.yol.y - p.yol.genislik) expect(q.x > 0 && q.x < p.W && q.y > 0, `${ad}: bekleme yolu ekran dışından geçiyor`).toBe(true);
          }
          const { kapi } = kapiNoktalari(pr);
          expect(Number.isFinite(kapi.x + kapi.y)).toBe(true);
        }
      }
    });
  }
});
