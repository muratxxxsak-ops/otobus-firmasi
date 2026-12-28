import { describe, expect, it } from "vitest";
import { createWorld } from "@otobus/sim-core";
import {
  beklemedenGelisYolu, beklemeyeGidisYolu, cikisYolu, gelisYolu, geriManevra, OTOBUS_BOY, OTOBUS_EN, otogarPlani, peronSayisi, yolNoktasi,
  type OtogarTipi, type PlanNokta, type Yol,
} from "@otobus/sim-core";
import { ASFALT_GEN, peronOnleri, zeminBilgisi } from "../src/zemin";

function icinde(p: PlanNokta, poly: PlanNokta[]): boolean {
  let ic = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) ic = !ic;
  }
  return ic;
}

describe("otogar zemini", () => {
  const w = createWorld(1);
  const sehirler = Object.values(w.sehirler);
  for (const tip of ["duz", "cift", "u", "halka", "yay", "yarimhalka"] as OtogarTipi[]) {
    it(`${tip}: otobüs gövdesi asfalttan taşmaz, ağaca değmez`, () => {
      const ornek = new Map<number, (typeof sehirler)[number]>();
      for (const c of sehirler) ornek.set(peronSayisi(c), c);
      for (const [k, c] of [...ornek].filter((_, i, a) => i === 0 || i === a.length - 1 || i % 3 === 0)) {
        const p = otogarPlani(c, tip);
        const z = zeminBilgisi(p), onler = peronOnleri(p);
        const pts = z.asfalt.flat(), izp = z.iz.flat();
        const yolUst = p.yol.y - p.yol.genislik / 2;
        const G = 16, izg = new Map<string, (PlanNokta & { r: number })[]>(), ag = new Map<string, typeof z.agaclar>();
        const ekle = <T extends PlanNokta>(m: Map<string, T[]>, q: T) => { const k = `${Math.floor(q.x / G)},${Math.floor(q.y / G)}`; (m.get(k) ?? m.set(k, []).get(k)!).push(q); };
        const kom = <T,>(m: Map<string, T[]>, q: PlanNokta) => { const out: T[] = []; const i = Math.floor(q.x / G), j = Math.floor(q.y / G); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) out.push(...(m.get(`${i + a},${j + b}`) ?? [])); return out; };
        for (const q of pts) ekle(izg as never, { ...q, r: ASFALT_GEN / 2 + 3 });
        for (const q of izp) ekle(izg as never, { ...q, r: 5 });
        for (const t of z.agaclar) ekle(ag, t);
        const asfalttaMi = (q: PlanNokta) => q.x < 0 || q.x > p.W || q.y > yolUst - 18 || icinde(q, p.bekleme.alan) || onler.some((o) => icinde(q, o)) ||
          kom<PlanNokta & { r: number }>(izg as never, q).some((r) => Math.hypot(r.x - q.x, r.y - q.y) <= r.r);
        const orta = Math.floor(p.bekleme.yerler.length / 2);
        for (const pr of p.peronlar) {
          const yollar: Yol[] = [gelisYolu(p, pr), geriManevra(p, pr), cikisYolu(p, pr), beklemedenGelisYolu(p, orta, pr), beklemeyeGidisYolu(p, pr, orta)];
          for (const y of yollar) for (let m = 0; m <= y.boy; m += 12) {
            const n = yolNoktasi(y, m), dx = Math.cos(n.aci), dy = Math.sin(n.aci);
            for (const [a, b] of [[0.5, 0.5], [0.5, -0.5], [-0.5, 0.5], [-0.5, -0.5], [0, 0.5], [0, -0.5]] as const) {
              const q = { x: n.x + dx * OTOBUS_BOY * a - dy * OTOBUS_EN * b, y: n.y + dy * OTOBUS_BOY * a + dx * OTOBUS_EN * b };
              for (const t of kom<(typeof z.agaclar)[number]>(ag, q)) expect(Math.hypot(t.x - q.x, t.y - q.y) > t.r * 0.8, `${tip} ${k} peron ${pr.no}: otobüs ağaca değiyor (${q.x.toFixed(0)},${q.y.toFixed(0)})`).toBe(true);
              for (const su of p.susler) {
                // Caminin yeşil adası (kare, yarı kenar 1.6r), havuz ve kubbe (daire)
                const ic = su.tur === "cami" ? Math.abs(q.x - su.x) < su.r * 1.6 && Math.abs(q.y - su.y) < su.r * 1.6 : (su.tur === "havuz" || su.tur === "kubbe") && Math.hypot(q.x - su.x, q.y - su.y) < su.r;
                expect(ic, `${tip} ${k} peron ${pr.no}: otobüs ${su.tur} adasına giriyor (${q.x.toFixed(0)},${q.y.toFixed(0)})`).toBe(false);
              }
              expect(asfalttaMi(q), `${tip} ${k} peron ${pr.no}: gövde çimene taşıyor (${q.x.toFixed(0)},${q.y.toFixed(0)})`).toBe(true);
            }
          }
        }
      }
    }, 60_000);
  }
});
