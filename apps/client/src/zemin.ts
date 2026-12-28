import {
  beklemedenGelisYolu, beklemeyeGidisYolu, cikisYolu, gelisYolu, geriManevra, yolYap,
  type OtogarPlani, type PlanNokta,
} from "@otobus/sim-core";

/**
 * Otogar zemini: avlu çimen; asfalt yalnız otobüslerin gerçekten gittiği yerlerde (şeritler, peron önleri,
 * bekleme bağlantıları), kenarında bordür. Şeritlerde kesik kenar çizgisi ve yön okları; boş yerlerde ağaçlar.
 * 2D sahne bunu doğrudan çizer, 3D aynı çizimi zemin dokusu olarak kullanır.
 */
export interface ZeminBilgisi {
  /** Otobüslerin geçtiği bütün yollar (sık noktalı). */
  asfalt: PlanNokta[][];
  /** Ana şerit (giriş + avlu şeridi + çıkış): kenar çizgisi ve oklar. */
  anaSerit: PlanNokta[];
  /** Bekleme alanına gidip gelen yollar: yalnız oklar. */
  servis: PlanNokta[][];
  agaclar: { x: number; y: number; r: number }[];
  /** Aydınlatma direkleri: şerit kenarında, aralıklı. */
  lambalar: PlanNokta[];
  /** Bayrak direkleri: bina önünde (meydan varsa meydanda) ve girişte. */
  bayraklar: (PlanNokta & { boy: number })[];
}

export const ASFALT_GEN = 26;
const PERON_DERIN = 80;

/** Peronların önündeki park cepleri: her peronun iki çizgisi arası ve yan yana peronların arası tek asfalt. */
export function peronOnleri(plan: OtogarPlani): PlanNokta[][] {
  const out: PlanNokta[][] = [];
  const ucl = (p: OtogarPlani["peronlar"][number], s: number, d: number) => ({ x: p.c.x - p.n.y * 10.5 * s + p.n.x * d, y: p.c.y + p.n.x * 10.5 * s + p.n.y * d });
  plan.peronlar.forEach((p, i) => {
    out.push([ucl(p, -1, 0), ucl(p, 1, 0), ucl(p, 1, PERON_DERIN), ucl(p, -1, PERON_DERIN)]);
    const q = plan.peronlar[i + 1];
    if (q && q.rota === p.rota && Math.hypot(q.c.x - p.c.x, q.c.y - p.c.y) < 30) {
      // Komşu peronla arasındaki boşluk (hangi yanı yakınsa)
      const a = Math.hypot(ucl(p, 1, 0).x - q.c.x, ucl(p, 1, 0).y - q.c.y) < Math.hypot(ucl(p, -1, 0).x - q.c.x, ucl(p, -1, 0).y - q.c.y) ? 1 : -1;
      const b = Math.hypot(ucl(q, 1, 0).x - p.c.x, ucl(q, 1, 0).y - p.c.y) < Math.hypot(ucl(q, -1, 0).x - p.c.x, ucl(q, -1, 0).y - p.c.y) ? 1 : -1;
      out.push([ucl(p, a, 0), ucl(q, b, 0), ucl(q, b, PERON_DERIN), ucl(p, a, PERON_DERIN)]);
    }
  });
  return out;
}
const onbellek = new WeakMap<OtogarPlani, ZeminBilgisi>();

function icinde(p: PlanNokta, poly: PlanNokta[]): boolean {
  let ic = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) ic = !ic;
  }
  return ic;
}

/** Yolu kabaca seyrelt (her ~5 birimde bir nokta). */
function seyrelt(p: PlanNokta[], adim = 5): PlanNokta[] {
  const out: PlanNokta[] = [];
  let son: PlanNokta | undefined;
  for (const q of p) if (!son || Math.hypot(q.x - son.x, q.y - son.y) >= adim) { out.push(q); son = q; }
  const z = p[p.length - 1];
  if (z && out[out.length - 1] !== z) out.push(z);
  return out;
}

export function zeminBilgisi(plan: OtogarPlani): ZeminBilgisi {
  const var_ = onbellek.get(plan);
  if (var_) return var_;
  const asfalt: PlanNokta[][] = [];
  const servis: PlanNokta[][] = [];
  const orta = Math.floor(plan.bekleme.yerler.length / 2);
  const parkY = plan.bekleme.alan[2]!.y;
  for (const p of plan.peronlar) {
    asfalt.push(seyrelt(gelisYolu(plan, p).p), seyrelt(geriManevra(plan, p).p), seyrelt(cikisYolu(plan, p).p));
    for (const y of [beklemedenGelisYolu(plan, orta, p).p, beklemeyeGidisYolu(plan, p, orta).p]) {
      const s = seyrelt(y);
      asfalt.push(s);
      // Ok için bekleme alanının dışında kalan parça
      servis.push(s.filter((q) => q.y > parkY + 4));
    }
  }
  const r = plan.rotalar;
  const anaSerit = seyrelt(r.length ? yolYap([...r[0]!.giris, ...r[0]!.serit, ...r[0]!.cikis], false, 30).p : [], 4);
  for (const x of r.slice(1)) asfalt.push(seyrelt(yolYap([...x.giris, ...x.serit, ...x.cikis], false, 30).p));
  asfalt.push(anaSerit);

  // Yakınlık sorgusu için ızgara
  const HUC = 24;
  const izgara = new Map<string, PlanNokta[]>();
  for (const y of asfalt) for (const q of y) {
    const k = `${Math.floor(q.x / HUC)},${Math.floor(q.y / HUC)}`;
    (izgara.get(k) ?? izgara.set(k, []).get(k)!).push(q);
  }
  const asfaltaUzak = (x: number, y: number, d: number) => {
    const i0 = Math.floor((x - d) / HUC), i1 = Math.floor((x + d) / HUC), j0 = Math.floor((y - d) / HUC), j1 = Math.floor((y + d) / HUC);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const q of izgara.get(`${i},${j}`) ?? []) if (Math.hypot(q.x - x, q.y - y) < d) return false;
    return true;
  };
  const yolUst = plan.yol.y - plan.yol.genislik / 2;
  const onler = peronOnleri(plan);
  const engel = (x: number, y: number) => {
    const q = { x, y };
    if (y > yolUst - 16 || y < parkY + 10) return true;
    for (const b of plan.binalar) if (icinde(q, b)) return true;
    for (const k of plan.kaldirimlar) if (icinde(q, k)) return true;
    for (const m of plan.meydanlar ?? []) if (icinde(q, m)) return true;
    for (const t of plan.taksiYollari ?? []) {
      const xs = t.map((z) => z.x), ys = t.map((z) => z.y);
      if (x > Math.min(...xs) - 10 && x < Math.max(...xs) + 10 && y > Math.min(...ys) - 10 && y < Math.max(...ys) + 10) return true;
    }
    for (const s of plan.susler) {
      if (s.tur === "otopark") { if (Math.abs(x - s.x) < s.r + 8 && Math.abs(y - s.y) < s.r * 0.55 + 8) return true; }
      else if (Math.hypot(x - s.x, y - s.y) < s.r * (s.tur === "kubbe" ? 1.35 : 1) + 12) return true;
    }
    for (const g of plan.giseler) if (Math.hypot(x - g.x, y - g.y) < 30) return true;
    for (const o of onler) if (icinde(q, o)) return true;
    return !plan.avlular.some((a) => icinde(q, a));
  };
  // Ağaçlar: çimenin üstünde, asfalttan ve her şeyden uzak, hafif kaydırılmış ızgarada
  const agaclar: ZeminBilgisi["agaclar"] = [];
  const A = 21;
  for (let y = A / 2; y < plan.H; y += A) for (let x = A / 2; x < plan.W; x += A) {
    const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453, f = h - Math.floor(h);
    const tx = x + (f - 0.5) * 8, ty = y + (((f * 7) % 1) - 0.5) * 8, rr = 6 + f * 3;
    if (engel(tx, ty) || !asfaltaUzak(tx, ty, ASFALT_GEN / 2 + rr + 3)) continue;
    agaclar.push({ x: tx, y: ty, r: rr });
  }
  // Lambalar: ana şeridin dış kenarında her ~70 birimde bir (çimenin üstünde kalanlar)
  const lambalar: PlanNokta[] = [];
  let top = 0;
  for (let i = 1; i < anaSerit.length; i++) {
    const a = anaSerit[i - 1]!, b = anaSerit[i]!, d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    top += d;
    if (top < 70) continue;
    for (const yan of [1, -1]) {
      const x = b.x - ((b.y - a.y) / d) * (ASFALT_GEN / 2 + 5) * yan, y = b.y + ((b.x - a.x) / d) * (ASFALT_GEN / 2 + 5) * yan;
      if (!engel(x, y) && asfaltaUzak(x, y, ASFALT_GEN / 2 + 3)) { lambalar.push({ x, y }); top = 0; break; }
    }
  }
  // Bayraklar: meydanın caddeye bakan kenarında üçlü (ortadaki yüksek), meydan yoksa binanın önünde; girişte bir tane
  const bayraklar: ZeminBilgisi["bayraklar"] = [];
  const m = plan.meydanlar?.[0];
  if (m) {
    const xs = m.map((q) => q.x), ys = m.map((q) => q.y), ox = (Math.min(...xs) + Math.max(...xs)) / 2, uy = Math.max(...ys) - 9;
    bayraklar.push({ x: ox - 18, y: uy, boy: 34 }, { x: ox, y: uy, boy: 42 }, { x: ox + 18, y: uy, boy: 34 });
  } else {
    const t = plan.tabela;
    for (const d of [-16, 0, 16]) {
      for (let r = 20; r < 120; r += 6) {
        const x = t.x + d, y = t.y + r;
        if (!engel(x, y) && asfaltaUzak(x, y, ASFALT_GEN / 2 + 3)) { bayraklar.push({ x, y, boy: d ? 32 : 40 }); break; }
      }
    }
  }
  const gr = plan.giseler.find((g) => g.tur === "giris");
  if (gr) {
    for (const d of [40, -40, 55, -55]) {
      const x = gr.x + d, y = gr.y - 14;
      if (!engel(x, y) && asfaltaUzak(x, y, ASFALT_GEN / 2 + 3)) { bayraklar.push({ x, y, boy: 34 }); break; }
    }
  }
  const z = { asfalt, anaSerit, servis, agaclar, lambalar, bayraklar };
  onbellek.set(plan, z);
  return z;
}

function yolYolu(yollar: PlanNokta[][]): Path2D {
  const p = new Path2D();
  for (const y of yollar) y.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y)));
  return p;
}
const yolOnbellek = new WeakMap<OtogarPlani, Path2D>();

function oklar(c: CanvasRenderingContext2D, y: PlanNokta[], aralik: number) {
  let top = aralik / 2;
  for (let i = 1; i < y.length; i++) {
    const a = y[i - 1]!, b = y[i]!;
    top += Math.hypot(b.x - a.x, b.y - a.y);
    if (top < aralik) continue;
    top = 0;
    c.save(); c.translate(b.x, b.y); c.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    c.beginPath(); c.moveTo(7, 0); c.lineTo(1, -4); c.lineTo(1, -1.4); c.lineTo(-7, -1.4); c.lineTo(-7, 1.4); c.lineTo(1, 1.4); c.lineTo(1, 4); c.closePath(); c.fill();
    c.restore();
  }
}

function cokgen(c: CanvasRenderingContext2D, p: PlanNokta[]) { c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); c.closePath(); }

/** Avlu zemini: çimen, bordürlü asfalt yollar, meydan, taksi yolu, şerit çizgileri (plan koordinatlarında). */
export function zeminCiz(c: CanvasRenderingContext2D, plan: OtogarPlani): void {
  const z = zeminBilgisi(plan);
  // Çimen (procedural: ince açık-koyu benekler)
  c.save();
  for (const a of plan.avlular) { cokgen(c, a); c.fillStyle = "#5f7347"; c.fill(); }
  c.beginPath(); for (const a of plan.avlular) a.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); c.clip();
  for (let i = 0; i < 900; i++) {
    const h = Math.sin(i * 91.7) * 43758.5453, f = h - Math.floor(h), g = (f * 131) % 1;
    c.fillStyle = i % 2 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.07)";
    c.beginPath(); c.arc(f * plan.W, g * plan.H, 3 + ((f * 17) % 1) * 7, 0, Math.PI * 2); c.fill();
  }
  c.restore();
  // Bordür ve asfalt: otobüs yollarının birleşimi
  let yp = yolOnbellek.get(plan);
  if (!yp) { yp = yolYolu(z.asfalt); yolOnbellek.set(plan, yp); }
  c.lineJoin = "round"; c.lineCap = "round";
  c.strokeStyle = "#b8b4a8"; c.lineWidth = ASFALT_GEN + 4; c.stroke(yp);
  const onler = peronOnleri(plan);
  for (const o of onler) { cokgen(c, o); c.strokeStyle = "#b8b4a8"; c.lineWidth = 4; c.stroke(); }
  c.strokeStyle = "#3b3e44"; c.lineWidth = ASFALT_GEN; c.stroke(yp);
  c.fillStyle = "#3b3e44"; c.strokeStyle = "#3b3e44"; c.lineWidth = 1;
  for (const o of onler) { cokgen(c, o); c.fill(); c.stroke(); }
  // Yaya meydanı (taş döşeme) ve taksi yolu
  for (const m of plan.meydanlar ?? []) {
    cokgen(c, m); c.fillStyle = "#d9d3c4"; c.fill();
    c.save(); cokgen(c, m); c.clip();
    c.strokeStyle = "rgba(120,110,95,.22)"; c.lineWidth = 0.5; c.beginPath();
    const xs = m.map((q) => q.x), ys = m.map((q) => q.y);
    for (let x = Math.floor(Math.min(...xs) / 8) * 8; x < Math.max(...xs); x += 8) { c.moveTo(x, Math.min(...ys)); c.lineTo(x, Math.max(...ys)); }
    for (let y = Math.floor(Math.min(...ys) / 8) * 8; y < Math.max(...ys); y += 8) { c.moveTo(Math.min(...xs), y); c.lineTo(Math.max(...xs), y); }
    c.stroke(); c.restore();
    cokgen(c, m); c.strokeStyle = "#a8a29e"; c.lineWidth = 1.4; c.stroke();
  }
  for (const t of plan.taksiYollari ?? []) { cokgen(c, t); c.strokeStyle = "#b8b4a8"; c.lineWidth = 3; c.stroke(); }
  for (const t of plan.taksiYollari ?? []) { cokgen(c, t); c.fillStyle = "#3f4249"; c.fill(); }
  for (const t of plan.taksiYollari ?? []) {
    // İki yönlü: ortada sarı kesik çizgi
    const xs = t.map((q) => q.x), ys = t.map((q) => q.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    c.strokeStyle = "rgba(250,204,21,.75)"; c.lineWidth = 0.8; c.setLineDash([5, 4]); c.beginPath();
    if (x1 - x0 > y1 - y0) { c.moveTo(x0 + 4, (y0 + y1) / 2); c.lineTo(x1 - 4, (y0 + y1) / 2); } else { c.moveTo((x0 + x1) / 2, y0 + 4); c.lineTo((x0 + x1) / 2, y1 - 4); }
    c.stroke(); c.setLineDash([]);
  }
  // Ana şeridin iki kenarında kesik beyaz çizgi ve yön okları
  const yolUst = plan.yol.y - plan.yol.genislik / 2;
  const y = z.anaSerit.filter((q) => q.y < yolUst - 6), yarim = ASFALT_GEN / 2 - 2;
  c.strokeStyle = "rgba(241,245,249,.8)"; c.lineWidth = 0.9; c.setLineDash([7, 5]); c.lineCap = "butt";
  for (const yan of [-1, 1]) {
    c.beginPath();
    for (let i = 0; i < y.length; i++) {
      const a = y[Math.max(0, i - 1)]!, b = y[Math.min(y.length - 1, i + 1)]!;
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const x = y[i]!.x - ((b.y - a.y) / d) * yarim * yan, yy = y[i]!.y + ((b.x - a.x) / d) * yarim * yan;
      if (i) c.lineTo(x, yy); else c.moveTo(x, yy);
    }
    c.stroke();
  }
  c.setLineDash([]);
  c.fillStyle = "rgba(248,250,252,.85)";
  oklar(c, y, 80);
  c.fillStyle = "rgba(248,250,252,.55)";
  for (const s of z.servis.slice(0, 2)) oklar(c, s, 90);
}

/** Cadde kaldırımının açık olduğu yerler: gişe ağızları ve caddeye inen araba yolları. */
export function kaldirimAcikliklari(plan: OtogarPlani): number[] {
  const yolUst = plan.yol.y - plan.yol.genislik / 2;
  const xs = plan.giseler.map((g) => g.x);
  for (const t of plan.taksiYollari ?? []) if (Math.max(...t.map((q) => q.y)) >= yolUst - 1) xs.push(t.reduce((s, q) => s + q.x, 0) / t.length);
  return xs.sort((a, b) => a - b);
}

/** Türk bayrağı (oranlar TS 2487'ye yakın): kırmızı zemin, ay ve yıldız. Genişlik = yükseklik × 1.5. */
export function bayrakCiz(c: CanvasRenderingContext2D, w: number, h: number): void {
  const G = h;
  c.fillStyle = "#e30a17"; c.fillRect(0, 0, w, h);
  c.fillStyle = "#ffffff"; c.beginPath(); c.arc(0.5 * G, 0.5 * G, 0.25 * G, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#e30a17"; c.beginPath(); c.arc(0.5625 * G, 0.5 * G, 0.2 * G, 0, Math.PI * 2); c.fill();
  const sx = 0.5625 * G + 0.2 * G + 0.0333 * G + 0.125 * G, sy = 0.5 * G, R = 0.125 * G, r = R * 0.382;
  c.fillStyle = "#ffffff"; c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI + (i * Math.PI) / 5, rr = i % 2 ? r : R;
    const x = sx + Math.cos(a) * rr, y = sy + Math.sin(a) * rr;
    if (i) c.lineTo(x, y); else c.moveTo(x, y);
  }
  c.closePath(); c.fill();
}
