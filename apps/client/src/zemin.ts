import {
  beklemedenGelisYolu, beklemeyeGidisYolu, cikisYolu, gelisYolu, geriManevra, OTOBUS_BOY, OTOBUS_EN, yolNoktasi, yolYap,
  type OtogarPlani, type PlanNokta, type Yol,
} from "@otobus/sim-core";

/**
 * Otogar zemini: avlu çimen; asfalt yalnız otobüslerin gerçekten gittiği yerlerde (şeritler, peron önleri,
 * bekleme bağlantıları), kenarında bordür. Şeritlerde kesik kenar çizgisi ve yön okları; boş yerlerde ağaçlar.
 * 2D sahne bunu doğrudan çizer, 3D aynı çizimi zemin dokusu olarak kullanır.
 */
export interface ZeminBilgisi {
  /** Otobüslerin geçtiği bütün yollar (sık noktalı). */
  asfalt: PlanNokta[][];
  /** Otobüs gövdesinin köşelerinin izi: virajda gövde şeritten taşar, asfalt orada genişler. */
  iz: PlanNokta[][];
  /** Şeritlerin gövde izine göre pürüzsüzce genişlemiş kenarı (çokgen): iz tek tek çizilince kenar testere dişi oluyordu. */
  kenarlar: { asfalt: PlanNokta[]; bordur: PlanNokta[] }[];
  /** Şeride yakın olmayan, ayrıca çizilen iz parçaları. */
  izKalan: PlanNokta[][];
  /** Ana şerit (giriş + avlu şeridi + çıkış): kenar çizgisi ve oklar. */
  anaSerit: PlanNokta[];
  /** Bekleme alanına gidip gelen yollar: yalnız oklar. */
  servis: PlanNokta[][];
  agaclar: { x: number; y: number; r: number }[];
  /** Aydınlatma direkleri: şerit kenarında, aralıklı. */
  lambalar: PlanNokta[];
  /** Bayrak direkleri: bina önünde (meydan varsa meydanda) ve girişte. */
  bayraklar: (PlanNokta & { boy: number })[];
  /** Yaya yollarının otobüs asfaltını kestiği parçalar: yaya geçidi (zebra) çizilir. */
  gecitler: PlanNokta[][];
}

/** Yaya yolu genişliği. */
export const YAYA_GEN = 8;

/** Noktanın kırık çizgiye uzaklığı. */
function cizgiyeUzaklik(q: PlanNokta, y: PlanNokta[]): number {
  let en = Infinity;
  for (let i = 1; i < y.length; i++) {
    const a = y[i - 1]!, b = y[i]!, dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2));
    en = Math.min(en, Math.hypot(a.x + dx * t - q.x, a.y + dy * t - q.y));
  }
  return en;
}

export const ASFALT_GEN = 26;
export const IZ_GEN = 6;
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

/**
 * Gövde izini en yakın şeride bağla: her şerit noktasında iki yana gereken genişlik bulunur,
 * kayan en büyük + kayan ortalama ile yumuşatılır (ortalama penceresi en büyük penceresinden küçük: iz hep içte kalır).
 */
function kenarHesapla(seritler: PlanNokta[][], iz: PlanNokta[][], izMerkez: PlanNokta[][], onler: PlanNokta[][], bekleme: PlanNokta[]) {
  const HUC = 24, MAKS = 50, yari = ASFALT_GEN / 2;
  const g = new Map<string, [number, number][]>();
  seritler.forEach((s, si) => s.forEach((q, i) => { const k = `${Math.floor(q.x / HUC)},${Math.floor(q.y / HUC)}`; (g.get(k) ?? g.set(k, []).get(k)!).push([si, i]); }));
  const sol = seritler.map((s) => new Float64Array(s.length).fill(yari));
  const sag = seritler.map((s) => new Float64Array(s.length).fill(yari));
  const izKalan: PlanNokta[][] = [];
  const disarida = (q: PlanNokta) => !icinde(q, bekleme) && !onler.some((o) => icinde(q, o));
  const enYakin = (q: PlanNokta, sinir: number) => {
    let en: [number, number] | null = null, ed = sinir;
    const i0 = Math.floor(q.x / HUC), j0 = Math.floor(q.y / HUC);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const h of g.get(`${i0 + a},${j0 + b}`) ?? []) {
      const p = seritler[h[0]]![h[1]]!, d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < ed) { ed = d; en = h; }
    }
    return en;
  };
  iz.forEach((y, yi) => {
    let parca: PlanNokta[] = [];
    y.forEach((q, qi) => {
      // Yalnız gövdesi şeritte olan otobüsün taşan köşesi şeridi genişletir (kesişen yolun izi şişirmesin)
      const merkezSeritte = enYakin(izMerkez[yi]![qi]!, yari + 2) !== null;
      let en: [number, number] | null = null, ed = MAKS;
      const i0 = Math.floor(q.x / HUC), j0 = Math.floor(q.y / HUC);
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const h of g.get(`${i0 + a},${j0 + b}`) ?? []) {
        const p = seritler[h[0]]![h[1]]!, d = Math.hypot(p.x - q.x, p.y - q.y);
        if (d < ed) { ed = d; en = h; }
      }
      const gerek = ed + IZ_GEN / 2;
      if (en && (gerek <= yari || (merkezSeritte && disarida(q)))) {
        if (gerek > yari) {
          const s = seritler[en[0]]!, i = en[1], a = s[Math.max(0, i - 1)]!, b = s[Math.min(s.length - 1, i + 1)]!, p = s[i]!;
          const yan = (b.x - a.x) * (q.y - p.y) - (b.y - a.y) * (q.x - p.x);
          const arr = (yan > 0 ? sol : sag)[en[0]]!;
          arr[i] = Math.max(arr[i]!, gerek);
        }
        if (parca.length > 1) izKalan.push(parca);
        parca = [];
      } else parca.push(q);
    });
    if (parca.length > 1) izKalan.push(parca);
  });
  const yumusat = (v: Float64Array) => {
    const n = v.length, M = 7, O = 6, m = new Float64Array(n), o = new Float64Array(n);
    for (let i = 0; i < n; i++) { let x = 0; for (let j = Math.max(0, i - M); j <= Math.min(n - 1, i + M); j++) x = Math.max(x, v[j]!); m[i] = x; }
    for (let i = 0; i < n; i++) { let t = 0, c = 0; for (let j = i - O; j <= i + O; j++) { t += m[Math.max(0, Math.min(n - 1, j))]!; c++; } o[i] = Math.max(t / c, v[i]!); }
    return o;
  };
  const kenarlar: { asfalt: PlanNokta[]; bordur: PlanNokta[] }[] = [];
  seritler.forEach((s, si) => {
    const L = yumusat(sol[si]!), R = yumusat(sag[si]!);
    // Yalnız genişleyen parçalar çokgen olur
    let i = 0;
    while (i < s.length) {
      if (L[i]! <= yari + 0.5 && R[i]! <= yari + 0.5) { i++; continue; }
      let j = i;
      while (j < s.length && (L[j]! > yari + 0.5 || R[j]! > yari + 0.5)) j++;
      const a0 = Math.max(0, i - 1), a1 = Math.min(s.length - 1, j);
      const yap = (ek: number) => {
        const ust: PlanNokta[] = [], alt: PlanNokta[] = [];
        for (let k = a0; k <= a1; k++) {
          const a = s[Math.max(0, k - 1)]!, b = s[Math.min(s.length - 1, k + 1)]!, p = s[k]!;
          const u = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / u, ny = (b.x - a.x) / u;
          ust.push({ x: p.x + nx * (L[k]! + ek), y: p.y + ny * (L[k]! + ek) });
          alt.push({ x: p.x - nx * (R[k]! + ek), y: p.y - ny * (R[k]! + ek) });
        }
        return [...ust, ...alt.reverse()];
      };
      kenarlar.push({ asfalt: yap(0), bordur: yap(2) });
      i = j;
    }
  });
  return { kenarlar, izKalan };
}

export function zeminBilgisi(plan: OtogarPlani): ZeminBilgisi {
  const var_ = onbellek.get(plan);
  if (var_) return var_;
  const asfalt: PlanNokta[][] = [];
  const servis: PlanNokta[][] = [];
  const orta = Math.floor(plan.bekleme.yerler.length / 2);
  const parkY = plan.bekleme.alan[2]!.y;
  const iz: PlanNokta[][] = [], izMerkez: PlanNokta[][] = [];
  const izEkle = (y: Yol) => {
    const k: PlanNokta[][] = [[], [], [], []], m: PlanNokta[] = [];
    for (let u = 0; u <= y.boy; u += 4) {
      const n = yolNoktasi(y, u); m.push({ x: n.x, y: n.y });
      const dx = Math.cos(n.aci), dy = Math.sin(n.aci);
      ([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const).forEach(([a, b], i) => k[i]!.push({ x: n.x + dx * (OTOBUS_BOY / 2) * a - dy * (OTOBUS_EN / 2) * b, y: n.y + dy * (OTOBUS_BOY / 2) * a + dx * (OTOBUS_EN / 2) * b }));
    }
    for (const x of k) {
      const ki: PlanNokta[] = [], mi: PlanNokta[] = [];
      x.forEach((q, i) => { const l = ki[ki.length - 1]; if (!l || i === x.length - 1 || Math.hypot(q.x - l.x, q.y - l.y) >= 4) { ki.push(q); mi.push(m[i]!); } });
      iz.push(ki); izMerkez.push(mi);
    }
  };
  for (const p of plan.peronlar) {
    const g = gelisYolu(plan, p), gm = geriManevra(plan, p), cy = cikisYolu(plan, p);
    asfalt.push(seyrelt(g.p), seyrelt(gm.p), seyrelt(cy.p));
    izEkle(g); izEkle(gm); izEkle(cy);
    const bg = beklemedenGelisYolu(plan, orta, p), bc = beklemeyeGidisYolu(plan, p, orta);
    izEkle(bg); izEkle(bc);
    for (const y of [bg.p, bc.p]) {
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
  const { kenarlar, izKalan } = kenarHesapla([anaSerit, ...asfalt.slice(asfalt.length - r.length, -1)], iz, izMerkez, peronOnleri(plan), plan.bekleme.alan);

  // Yakınlık sorgusu için ızgara
  const HUC = 24;
  const izgara = new Map<string, PlanNokta[]>();
  for (const y of asfalt) for (const q of y) {
    const k = `${Math.floor(q.x / HUC)},${Math.floor(q.y / HUC)}`;
    (izgara.get(k) ?? izgara.set(k, []).get(k)!).push(q);
  }
  const izIzgara = new Map<string, PlanNokta[]>();
  for (const y of [...iz, ...kenarlar.map((k) => k.asfalt)]) for (const q of y) {
    const k = `${Math.floor(q.x / HUC)},${Math.floor(q.y / HUC)}`;
    (izIzgara.get(k) ?? izIzgara.set(k, []).get(k)!).push(q);
  }
  const yakin = (g: Map<string, PlanNokta[]>, x: number, y: number, d: number) => {
    const i0 = Math.floor((x - d) / HUC), i1 = Math.floor((x + d) / HUC), j0 = Math.floor((y - d) / HUC), j1 = Math.floor((y + d) / HUC);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const q of g.get(`${i},${j}`) ?? []) if (Math.hypot(q.x - x, q.y - y) < d) return true;
    return false;
  };
  /** d: asfalt şerit ortasından istenen uzaklık; gövde izinden de (d - şerit yarısı + iz yarısı) kadar uzak olmalı. */
  const asfaltaUzak = (x: number, y: number, d: number) => !yakin(izgara, x, y, d) && !yakin(izIzgara, x, y, Math.max(1, d - ASFALT_GEN / 2 + IZ_GEN / 2));
  const yolUst = plan.yol.y - plan.yol.genislik / 2;
  const onler = peronOnleri(plan);
  const yayalar = plan.yayaYollari ?? [];
  const engel0 = (x: number, y: number) => {
    const q = { x, y };
    if (y > yolUst - 16 || y < parkY + 6 || x < 4 || x > plan.W - 4) return true;
    for (const yy of yayalar) if (cizgiyeUzaklik(q, yy) < YAYA_GEN / 2 + 3) return true;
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
    return false;
  };
  /** Bütün avlu çimen: nesnenin kendisi de (yarıçapı kadar) binaya, kaldırıma, yola taşmamalı. */
  const engel = (x: number, y: number, r = 0) => engel0(x, y) || (r > 0 && (engel0(x + r, y) || engel0(x - r, y) || engel0(x, y + r) || engel0(x, y - r)));
  // Ağaçlar: çimenin üstünde, asfalttan ve her şeyden uzak, hafif kaydırılmış ızgarada
  const agaclar: ZeminBilgisi["agaclar"] = [];
  const A = 21;
  for (let y = A / 2; y < plan.H; y += A) for (let x = A / 2; x < plan.W; x += A) {
    const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453, f = h - Math.floor(h);
    const tx = x + (f - 0.5) * 8, ty = y + (((f * 7) % 1) - 0.5) * 8, rr = 6 + f * 3;
    if (engel(tx, ty, rr) || !asfaltaUzak(tx, ty, ASFALT_GEN / 2 + rr + 3)) continue;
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
      if (!engel(x, y, 2) && asfaltaUzak(x, y, ASFALT_GEN / 2 + 3)) { lambalar.push({ x, y }); top = 0; break; }
    }
  }
  // Yaya yollarında da her ~60 birimde bir lamba (yolun kenarında, çimende)
  for (const yy of yayalar) {
    let t = 30;
    for (let i = 1; i < yy.length; i++) {
      const a = yy[i - 1]!, b = yy[i]!, d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      for (; t < d; t += 60) {
        const x = a.x + ((b.x - a.x) * t) / d - ((b.y - a.y) / d) * (YAYA_GEN / 2 + 3), y = a.y + ((b.y - a.y) * t) / d + ((b.x - a.x) / d) * (YAYA_GEN / 2 + 3);
        const q = { x, y };
        if (y < yolUst - 10 && asfaltaUzak(x, y, ASFALT_GEN / 2 + 3) && ![...plan.binalar, ...plan.kaldirimlar, ...onler].some((bb) => icinde(q, bb)) &&
          !lambalar.some((l) => Math.hypot(l.x - x, l.y - y) < 25)) lambalar.push(q);
      }
      t -= d;
    }
  }
  // Yaya geçitleri: yaya yolunun asfalt üstünde kalan parçaları
  const gecitler: PlanNokta[][] = [];
  for (const yy of yayalar) {
    let parca: PlanNokta[] = [];
    for (let i = 1; i < yy.length; i++) {
      const a = yy[i - 1]!, b = yy[i]!, d = Math.hypot(b.x - a.x, b.y - a.y);
      for (let t = 0; t <= d; t += 1) {
        const q = { x: a.x + ((b.x - a.x) * t) / d, y: a.y + ((b.y - a.y) * t) / d };
        if (!asfaltaUzak(q.x, q.y, ASFALT_GEN / 2)) parca.push(q);
        else if (parca.length) { if (parca.length > 3) gecitler.push(parca); parca = []; }
      }
    }
    if (parca.length > 3) gecitler.push(parca);
  }
  // Bayraklar: meydanın caddeye bakan kenarında üçlü (ortadaki yüksek), meydan yoksa binanın önünde; girişte bir tane
  const bayraklar: ZeminBilgisi["bayraklar"] = [];
  const m = plan.meydanlar?.[0];
  if (m) {
    // Eğri büyük meydanda (Konya) caddeye bakan kenarda; caddedeki küçük meydanda taksi durağından uzakta, bina tarafındaki kenarda
    const xs = m.map((q) => q.x), ys = m.map((q) => q.y), ox = (Math.min(...xs) + Math.max(...xs)) / 2;
    const kucuk = m.length <= 6, uy = kucuk ? Math.min(...ys) + 5 : Math.max(...ys) - 9, b = kucuk ? 0.8 : 1;
    bayraklar.push({ x: ox - 18 * b, y: uy, boy: 34 * b }, { x: ox, y: uy, boy: 42 * b }, { x: ox + 18 * b, y: uy, boy: 34 * b });
  } else {
    const t = plan.tabela;
    for (const d of [-16, 0, 16]) {
      for (let r = 20; r < 120; r += 6) {
        const x = t.x + d, y = t.y + r;
        if (!engel(x, y, 2) && asfaltaUzak(x, y, ASFALT_GEN / 2 + 3)) { bayraklar.push({ x, y, boy: d ? 32 : 40 }); break; }
      }
    }
  }
  const gr = plan.giseler.find((g) => g.tur === "giris");
  if (gr) {
    for (const d of [40, -40, 55, -55]) {
      const x = gr.x + d, y = gr.y - 14;
      if (!engel(x, y, 2) && asfaltaUzak(x, y, ASFALT_GEN / 2 + 3)) { bayraklar.push({ x, y, boy: 34 }); break; }
    }
  }
  const z = { asfalt, iz, kenarlar, izKalan, anaSerit, servis, agaclar, lambalar, bayraklar, gecitler };
  onbellek.set(plan, z);
  return z;
}

function yolYolu(yollar: PlanNokta[][]): Path2D {
  const p = new Path2D();
  for (const y of yollar) y.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y)));
  return p;
}
const yolOnbellek = new WeakMap<OtogarPlani, Path2D>();
const izOnbellek = new WeakMap<OtogarPlani, Path2D>();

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
  // Avlu cadde kenarında biter: otobüs yollarının cadde üstündeki kısmı çizilmez (caddede bordür, ok kalmasın; 3D doku da burada biter)
  c.save();
  c.beginPath(); c.rect(-400, -400, plan.W + 800, plan.yol.y - plan.yol.genislik / 2 + 400); c.clip();
  zeminIc(c, plan);
  c.restore();
}

function zeminIc(c: CanvasRenderingContext2D, plan: OtogarPlani): void {
  const z = zeminBilgisi(plan);
  // Çimen (procedural: ince açık-koyu benekler)
  // Avlunun bütünü (bina, kaldırım ve asfalt dışında kalan her yer) çimen: boş beton arsa kalmaz
  c.save();
  const yolUst0 = plan.yol.y - plan.yol.genislik / 2;
  c.fillStyle = "#5f7347"; c.fillRect(0, 0, plan.W, yolUst0);
  c.beginPath(); c.rect(0, 0, plan.W, yolUst0); c.clip();
  for (let i = 0; i < 900; i++) {
    const h = Math.sin(i * 91.7) * 43758.5453, f = h - Math.floor(h), g = (f * 131) % 1;
    c.fillStyle = i % 2 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.07)";
    c.beginPath(); c.arc(f * plan.W, g * plan.H, 3 + ((f * 17) % 1) * 7, 0, Math.PI * 2); c.fill();
  }
  c.restore();
  // Yaya yolları (taş döşeme, kenarı bordürlü): asfaltın altında kalır, kesiştiği yerde yaya geçidi çizilir
  for (const yy of plan.yayaYollari ?? []) {
    c.lineJoin = "round"; c.lineCap = "round";
    c.beginPath(); yy.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
    c.strokeStyle = "#a8a29e"; c.lineWidth = YAYA_GEN + 2; c.stroke();
    c.strokeStyle = "#d9d3c4"; c.lineWidth = YAYA_GEN; c.stroke();
  }
  // Bordür ve asfalt: otobüs yollarının birleşimi
  let yp = yolOnbellek.get(plan);
  if (!yp) { yp = yolYolu(z.asfalt); yolOnbellek.set(plan, yp); }
  let ip = izOnbellek.get(plan);
  if (!ip) { ip = yolYolu(z.izKalan); izOnbellek.set(plan, ip); }
  c.lineJoin = "round"; c.lineCap = "round";
  c.strokeStyle = "#b8b4a8"; c.lineWidth = ASFALT_GEN + 4; c.stroke(yp); c.lineWidth = IZ_GEN + 4; c.stroke(ip);
  c.fillStyle = "#b8b4a8"; for (const k of z.kenarlar) { cokgen(c, k.bordur); c.fill(); }
  const onler = peronOnleri(plan);
  for (const o of onler) { cokgen(c, o); c.strokeStyle = "#b8b4a8"; c.lineWidth = 4; c.stroke(); }
  c.strokeStyle = "#3b3e44"; c.lineWidth = ASFALT_GEN; c.stroke(yp); c.lineWidth = IZ_GEN; c.stroke(ip);
  c.fillStyle = "#3b3e44"; for (const k of z.kenarlar) { cokgen(c, k.asfalt); c.fill(); } c.strokeStyle = "#3b3e44"; c.lineWidth = 1;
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
    const xs = t.map((q) => q.x), ys = t.map((q) => q.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (y1 >= yolUst0 - 1 && x1 - x0 > 2.2 * (y1 - y0)) {
      // Caddedeki taksi cebi: iç kenarda sarı bekleme çizgisi, cadde tarafında kesik kenar çizgisi
      c.strokeStyle = "rgba(250,204,21,.8)"; c.lineWidth = 0.8; c.beginPath(); c.moveTo(x0 + 3, y0 + 2); c.lineTo(x1 - 3, y0 + 2); c.stroke();
      c.strokeStyle = "rgba(241,245,249,.7)"; c.lineWidth = 0.8; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(x0, y1 - 0.8); c.lineTo(x1, y1 - 0.8); c.stroke(); c.setLineDash([]);
      continue;
    }
    // İki yönlü: ortada sarı kesik çizgi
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
  // Yaya geçitleri (zebra): yaya yolu boyunca kesik kalın beyaz çizgi = yola paralel şeritler
  c.strokeStyle = "rgba(248,250,252,.9)"; c.lineWidth = YAYA_GEN; c.setLineDash([1.6, 1.6]);
  for (const g of z.gecitler) { c.beginPath(); g.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); c.stroke(); }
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
  for (const t of plan.taksiYollari ?? []) {
    if (Math.max(...t.map((q) => q.y)) < yolUst - 1) continue;
    // Her açıklık ±22 genişliğinde: geniş taksi cebini örtecek kadar açıklık noktası
    const x0 = Math.min(...t.map((q) => q.x)), x1 = Math.max(...t.map((q) => q.x));
    if (x1 - x0 <= 44) { xs.push((x0 + x1) / 2); continue; }
    for (let x = x0 + 22; x < x1 - 22; x += 40) xs.push(x);
    xs.push(x1 - 22);
  }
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
