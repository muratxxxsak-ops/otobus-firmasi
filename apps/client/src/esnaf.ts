import type { OtogarPlani, PeronYeri, PlanNokta } from "@otobus/sim-core";

/** Otogar kaldırımındaki esnaf ve taksi durağının yerleri: 2D ve 3D aynı yerleri kullanır. */
export interface EsnafYerleri {
  simit: { x: number; y: number; aci: number; satici: PlanNokta }[];
  cayci: { a: PlanNokta; b: PlanNokta; faz: number }[];
  bavul: { x: number; y: number; aci: number }[];
  taksi: { tabela: PlanNokta; arabalar: { x: number; y: number; aci: number }[]; surucu: PlanNokta[] }[];
  /** Turuncu yelekli temizlik görevlileri: kaldırımda ve meydanda yavaşça gidip gelir, ara ara süpürür. */
  temizlik: { yol: PlanNokta[]; s: number[]; faz: number }[];
}

function uzunluklar(y: PlanNokta[]): number[] {
  const s = [0];
  for (let i = 1; i < y.length; i++) s.push(s[i - 1]! + Math.hypot(y[i]!.x - y[i - 1]!.x, y[i]!.y - y[i - 1]!.y));
  return s;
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
  const y: EsnafYerleri = { simit: [], cayci: [], bavul: [], taksi: [], temizlik: [] };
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
  // Temizlikçi 1: kaldırımda birkaç peron boyunca (çaycıdan biraz daha binaya yakın)
  if (pr.length >= 3) {
    // Ortadaki perondan iki yana, kaldırım aynı yöne baktıkça (köşeyi dönmeden) en çok 7 peron
    const ayni = (p: PeronYeri, q: PeronYeri) => p.rota === q.rota && p.n.x * q.n.x + p.n.y * q.n.y > 0.95 && Math.hypot(p.c.x - q.c.x, p.c.y - q.c.y) < 30;
    let bas = Math.floor((pr.length - 1) / 2), son = bas;
    while (son - bas < 6) {
      if (son + 1 < pr.length && ayni(pr[son]!, pr[son + 1]!)) son++;
      else if (bas > 0 && ayni(pr[bas - 1]!, pr[bas]!)) bas--;
      else break;
    }
    const yol = pr.slice(bas, son + 1).map((p) => { const a = arada(p, 9); return { x: a.x, y: a.y }; });
    if (yol.length >= 2) y.temizlik.push({ yol, s: uzunluklar(yol), faz: 0 });
  }
  // Temizlikçi 2: meydanın ortasında enine
  const m = plan.meydanlar?.[0];
  if (m) {
    let a: PlanNokta, b: PlanNokta;
    const g = plan.meydanGirisleri;
    if (g && g.length >= 2) { a = { x: g[0]!.x, y: g[0]!.y - 14 }; b = { x: g[g.length - 1]!.x, y: g[g.length - 1]!.y - 14 }; }
    else {
      const xs = m.map((q) => q.x), ys = m.map((q) => q.y), yy = Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * 0.6;
      a = { x: Math.min(...xs) + 8, y: yy }; b = { x: Math.max(...xs) - 8, y: yy };
    }
    if (icinde(a, m) && icinde(b, m)) y.temizlik.push({ yol: [a, b], s: uzunluklar([a, b]), faz: 37 });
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
      // Taksi yolu varsa arkadaki taksiler de onun içinde kalır (çimene taşmaz)
      if (i > 0 && plan.taksiYollari?.length && !plan.taksiYollari.some((t) => icinde({ x: tx - dx * 7, y: ty - dy * 7 }, t))) break;
      arabalar.push({ x: tx, y: ty, aci });
    }
    // Tabela ve sürücüler taksilerin kaldırım tarafında; yol tarafına düşüyorsa öbür yana
    let yan = { x: -dy, y: dx };
    const meydanda = (v: { x: number; y: number }) => (plan.meydanlar ?? []).some((m) => icinde({ x: su.x + v.x * 17, y: su.y + v.y * 17 }, m));
    if (su.y + yan.y * 17 > plan.yol.y - plan.yol.genislik / 2 - 4 || (!meydanda(yan) && meydanda({ x: dy, y: -dx }))) yan = { x: dy, y: -dx };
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

/** Temizlikçinin o anki yeri: 6,5 sn yürür (saniyede 5 birim), 3,5 sn durup süpürür; yolun ucunda geri döner. */
export function temizlikciNoktasi(t: EsnafYerleri["temizlik"][number], zaman: number): { x: number; y: number; aci: number; supuruyor: boolean; adim: number } {
  const T = zaman / 1000 + t.faz, tur = 10, yuru = 6.5, v = 5;
  const tc = T % tur, supuruyor = tc >= yuru;
  const boy = t.s[t.s.length - 1]! || 1;
  const yol = (Math.floor(T / tur) * yuru + Math.min(tc, yuru)) * v;
  let m = yol % (2 * boy);
  const geri = m > boy;
  if (geri) m = 2 * boy - m;
  let i = 1;
  while (i < t.s.length - 1 && t.s[i]! < m) i++;
  const a = t.yol[i - 1]!, b = t.yol[i]!, k = (m - t.s[i - 1]!) / (t.s[i]! - t.s[i - 1]! || 1);
  const aci = Math.atan2(b.y - a.y, b.x - a.x) + (geri ? Math.PI : 0);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, aci, supuruyor, adim: yol * 1.6 };
}
