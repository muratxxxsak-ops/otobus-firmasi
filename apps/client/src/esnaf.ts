import type { OtogarPlani, PeronYeri, PlanNokta } from "@otobus/sim-core";

/** Otogar kaldırımındaki esnaf ve taksi durağının yerleri: 2D ve 3D aynı yerleri kullanır. */
export interface EsnafYerleri {
  simit: { x: number; y: number; aci: number; satici: PlanNokta }[];
  cayci: { a: PlanNokta; b: PlanNokta; faz: number }[];
  bavul: { x: number; y: number; aci: number }[];
  taksi: { tabela: PlanNokta; arabalar: { x: number; y: number; aci: number }[]; surucu: PlanNokta[] }[];
}

function icinde(p: PlanNokta, poly: PlanNokta[]): boolean {
  let ic = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) ic = !ic;
  }
  return ic;
}

/** İki peronun arasında, kaldırımın üstünde bir nokta. */
function arada(p: PeronYeri, geri: number) {
  const tx = -p.n.y, ty = p.n.x;
  return { x: p.c.x + tx * 10.5 - p.n.x * geri, y: p.c.y + ty * 10.5 - p.n.y * geri, aci: Math.atan2(ty, tx) };
}

export function esnafYerleri(plan: OtogarPlani): EsnafYerleri {
  const pr = plan.peronlar;
  const y: EsnafYerleri = { simit: [], cayci: [], bavul: [], taksi: [] };
  if (pr.length >= 2) {
    // Simitçi arabası her 5 peronda bir, satıcı arkasında
    for (let i = 1; i < pr.length; i += 5) {
      const a = arada(pr[i]!, 4);
      y.simit.push({ ...a, satici: { x: a.x - pr[i]!.n.x * 5, y: a.y - pr[i]!.n.y * 5 } });
    }
    // Çaycı: üç peron arasında gidip gelir
    for (let i = 3; i + 3 < pr.length; i += 7) y.cayci.push({ a: arada(pr[i]!, 7), b: arada(pr[i + 3]!, 7), faz: i });
    if (y.cayci.length === 0) y.cayci.push({ a: arada(pr[0]!, 7), b: arada(pr[pr.length - 1]!, 7), faz: 0 });
    // Bavul arabaları
    for (let i = 3; i < pr.length; i += 6) y.bavul.push(arada(pr[i]!, 2));
  }
  // Taksi durağı: plandaki her taksi yerinde arka arkaya üç taksi, başta tabela ve sürücüler
  for (const su of plan.susler) {
    if (su.tur !== "taksi") continue;
    const aci = su.aci ?? 0, dx = Math.cos(aci), dy = Math.sin(aci);
    const arabalar: EsnafYerleri["taksi"][number]["arabalar"] = [];
    for (let i = 0; i < 3; i++) {
      const tx = su.x - dx * 16 * i, ty = su.y - dy * 16 * i;
      if (i > 0 && plan.susler.some((x) => x !== su && x.tur === "taksi" && Math.hypot(x.x - tx, x.y - ty) < 30)) break;
      if (i > 0 && plan.binalar.some((b) => icinde({ x: tx, y: ty }, b))) break;
      arabalar.push({ x: tx, y: ty, aci });
    }
    // Tabela ve sürücüler taksilerin kaldırım tarafında; yol tarafına düşüyorsa öbür yana
    let yan = { x: -dy, y: dx };
    if (su.y + yan.y * 17 > plan.yol.y - plan.yol.genislik / 2 - 4) yan = { x: dy, y: -dx };
    y.taksi.push({
      tabela: { x: su.x + dx * 12 + yan.x * 17, y: su.y + dy * 12 + yan.y * 17 },
      arabalar,
      surucu: [{ x: su.x - dx * 4 + yan.x * 15, y: su.y - dy * 4 + yan.y * 15 }, { x: su.x + dx * 3 + yan.x * 16, y: su.y + dy * 3 + yan.y * 16 }],
    });
  }
  return y;
}

/** Çaycının o anki yeri ve yönü. */
export function cayciNoktasi(c: EsnafYerleri["cayci"][number], zaman: number): { x: number; y: number; aci: number } {
  const t = zaman / 4000 + c.faz;
  const u = (Math.sin(t) + 1) / 2;
  const aci = Math.atan2(c.b.y - c.a.y, c.b.x - c.a.x) + (Math.cos(t) < 0 ? Math.PI : 0);
  return { x: c.a.x + (c.b.x - c.a.x) * u, y: c.a.y + (c.b.y - c.a.y) * u, aci };
}
