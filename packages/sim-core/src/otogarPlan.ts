/**
 * Otogar sahnesinin kuş bakışı planı: bina, kaldırım, avlu, peronlar ve otobüslerin izlediği yollar.
 * Saf geometri (çizim yok); arayüz bu planı tuvale çizer ve otobüsleri yollarda yürütür.
 * Birimler: otobüs boyu 48, eni 12 (≈ 12 m × 3 m).
 */
import type { City } from "@otobus/data";
import { otogarBoyu, peronSayisi } from "./kimlik.js";

export type OtogarTipi = "duz" | "cift" | "u" | "halka" | "yay" | "yarimhalka";
export interface PlanNokta { x: number; y: number }
export interface PeronYeri {
  no: number;
  /** Otobüsün burnunun dayandığı kaldırım noktası. */
  c: PlanNokta;
  /** Kaldırımdan avluya doğru birim yön (otobüs park edince burnu -n yönüne bakar). */
  n: PlanNokta;
  /** Hangi rotadan girip çıkılır. */
  rota: number;
}
export interface PlanRota {
  /** Ekran dışından avluya giriş. */
  giris: PlanNokta[];
  /** Avlu içindeki tek yönlü şerit. */
  serit: PlanNokta[];
  /** Avludan ekran dışına çıkış. */
  cikis: PlanNokta[];
}
export interface Sus { tur: "agac" | "cami" | "havuz" | "taksi" | "otopark" | "kubbe"; x: number; y: number; r: number; aci?: number }
export interface OtogarPlani {
  tip: OtogarTipi;
  W: number;
  H: number;
  /** Bina çatıları (çokgen). */
  binalar: PlanNokta[][];
  /** Peron önü yaya kaldırımı ve saçak (çokgen). */
  kaldirimlar: PlanNokta[][];
  /** Otobüs avlusu asfaltı (çokgen). */
  avlular: PlanNokta[][];
  /** Şehir yolu: alt kenarı boyunca, iki şerit. */
  yol: { y: number; genislik: number };
  rotalar: PlanRota[];
  peronlar: PeronYeri[];
  /** Yolcuların girip çıktığı bina kapıları. */
  kapilar: PlanNokta[];
  susler: Sus[];
  /** Boştaki otobüslerin beklediği park alanı (en üstte) ve yerleri (burun aşağı, avluya bakar). */
  bekleme: {
    alan: PlanNokta[]; yerler: (PlanNokta & { aci: number })[];
    /** Alanın üstündeki (girişte) ve altındaki (çıkışta) sürüş koridorları. */
    ustY: number; altY: number;
    /** Alanı avluya ve yola bağlayan iki kenar servis yolunun orta çizgisi. */
    solX: number; sagX: number;
  };
  /** Avlunun yola açıldığı giriş/çıkış gişeleri (bariyerli); aci gidiş yönü. */
  giseler: (PlanNokta & { aci: number; tur: "giris" | "cikis" })[];
  /** Yolcuların yürüdüğü meydan (taş döşeme) ve taksilerin beklediği taksi yolu (asfalt); bina önündeki boşluk. */
  meydanlar?: PlanNokta[][];
  taksiYollari?: PlanNokta[][];
  /** Binanın meydana açılan kapıları ve meydana gelinen yerler (taksi, otopark): yolcular aralarında yürür. */
  icKapilar?: PlanNokta[];
  meydanGirisleri?: PlanNokta[];
  /** Caddeden (taksi cebinden) bina kapısına giden yaya yolları (taş döşeme); otobüs yolunu kestiği yerde yaya geçidi. */
  yayaYollari?: PlanNokta[][];
  /** Bekleme alanına bağlantı (verilmezse kenar servis yollarından aranır): gelis yolu altY koridorundan şeridin j.
   *  noktasına, gidis yolu şeridin j. noktasından üst koridora çıkan servis yoluna. */
  servis?: { gelis: { yol: PlanNokta[]; j: number }; gidis: { yol: PlanNokta[]; j: number } };
  /** Çatı rengi (ör. Konya'nın kırmızı çatısı); yoksa açık gri. */
  catiRenk?: string;
  /** Çatıdaki otogar adı yazısı. */
  tabela: PlanNokta & { aci: number; boy: number };
}

export const OTOBUS_BOY = 48;
export const OTOBUS_EN = 12;
const P = 21; // peron aralığı
const L = OTOBUS_BOY;
const SERIT = L * 1.9; // kaldırımdan şeride uzaklık
const KALDIRIM = 12;
const YOL_GEN = 34;

const ONCELIK: Record<string, OtogarTipi> = { "34": "halka", "06": "cift", "42": "yarimhalka", "35": "yay", "16": "u", "01": "cift", "07": "yay", "27": "u" };

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Şehrin otogar tipi: tanınmış otogarlar kendi biçiminde (Konya U, Ankara AŞTİ iki yanlı, İstanbul Esenler avlulu), diğerleri boyuna göre. */
export function otogarTipi(c: City): OtogarTipi {
  const o = ONCELIK[c.id] ?? ONCELIK[c.id.padStart(2, "0")];
  if (o) return o;
  const b = otogarBoyu(c);
  const h = hash(c.id);
  if (b === "kucuk") return h % 3 === 0 ? "yay" : "duz";
  if (b === "orta") return (["duz", "yay", "u"] as const)[h % 3]!;
  // Konya için yapılan yarım halka düzeni de büyük şehirlerde çıkar (hiçbir düzen tek şehre özel kalmaz)
  if (b === "buyuk") return (["u", "cift", "yay", "yarimhalka"] as const)[h % 4]!;
  return (["halka", "cift", "yarimhalka"] as const)[h % 3]!;
}

const n = (x: number, y: number): PlanNokta => ({ x, y });
const dikdortgen = (x1: number, y1: number, x2: number, y2: number): PlanNokta[] => [n(x1, y1), n(x2, y1), n(x2, y2), n(x1, y2)];

/** Kaldırım boyunca `k` peron dizer. */
function sirala(out: PeronYeri[], k: number, bas: PlanNokta, t: PlanNokta, yon: PlanNokta, rota: number): void {
  for (let i = 0; i < k; i++) out.push({ no: 0, c: n(bas.x + t.x * P * (i + 0.5), bas.y + t.y * P * (i + 0.5)), n: yon, rota });
}

function yolEkle(H: number) { return { y: H - YOL_GEN / 2 - 6, genislik: YOL_GEN }; }

/** Cadde kenarında yaya meydanı (x1..x2, yUst'ten cebe kadar) ve önünde caddeden girilen taksi cebi. */
function caddeMeydani(x1: number, x2: number, yUst: number, yolUst: number) {
  const cep = yolUst - 22;
  return {
    meydan: dikdortgen(x1, yUst, x2, cep),
    taksiYolu: dikdortgen(x1 + 6, cep, x2 - 6, yolUst),
    // Caddenin üst şeridi batıya akar: taksiler cebe doğudan girip batıya bakarak sıralanır
    taksi: { tur: "taksi" as const, x: x1 + 28, y: cep + 11, r: 0, aci: Math.PI },
    /** Taksiden inen yolcunun meydana çıktığı yer. */
    giris: n(x1 + 40, cep - 5),
  };
}

function duz(k: number): HamPlan {
  const W = Math.max(320, k * P + 140), H = 300;
  const yol = yolEkle(H);
  const binaY = 84, curb = binaY + KALDIRIM, serit = curb + SERIT;
  const x0 = (W - k * P) / 2;
  const peronlar: PeronYeri[] = [];
  sirala(peronlar, k, n(x0, curb), n(1, 0), n(0, 1), 0);
  const alt = yol.y + 8;
  // Yolcular caddedeki meydandan (taksi cebi önünde) binanın iki ucundaki kaldırıma yürür, şeridi yaya geçidinden geçer
  const yolUst = yol.y - YOL_GEN / 2;
  const cm = caddeMeydani(W / 2 - 50, W / 2 + 50, serit + 26, yolUst);
  const kapilar = [n(x0 + k * P * 0.25, binaY), n(x0 + k * P * 0.75, binaY)];
  const yy = (serit + 26 + yolUst - 22) / 2;
  return {
    tip: "duz", W, H, yol, peronlar,
    binalar: [dikdortgen(x0 - 20, 22, x0 + k * P + 20, binaY)],
    kaldirimlar: [dikdortgen(x0 - 26, binaY, x0 + k * P + 26, curb)],
    avlular: [dikdortgen(18, curb, W - 18, yol.y - YOL_GEN / 2)],
    rotalar: [{ giris: [n(-70, alt), n(30, alt)], serit: [n(30, serit + 22), n(30, serit), n(W - 30, serit), n(W - 30, serit + 22)], cikis: [n(W - 30, alt), n(W + 70, alt)] }],
    kapilar,
    susler: [
      ...[0, 1, 2, 3].map((i) => ({ tur: "agac" as const, x: 14 + i * 2, y: 30 + i * 16, r: 9 })),
      ...[0, 1, 2, 3].map((i) => ({ tur: "agac" as const, x: W - 14 - i * 2, y: 30 + i * 16, r: 9 })),
      cm.taksi,
    ],
    tabela: { x: W / 2, y: (22 + binaY) / 2, aci: 0, boy: 14 },
    meydanlar: [cm.meydan], taksiYollari: [cm.taksiYolu],
    yayaYollari: [-1, 1].map((s) => {
      const xk = W / 2 + s * (k * P / 2 + 14);
      return [cm.giris, n(W / 2 + s * 46, yy), n(xk, yy), n(xk, curb - 6), n(kapilar[s < 0 ? 0 : 1]!.x, curb - 6), kapilar[s < 0 ? 0 : 1]!];
    }),
  };
}

function cift(k: number): HamPlan {
  const kUst = Math.ceil(k / 2), kAlt = k - kUst;
  const uz = Math.max(kUst, kAlt) * P;
  const W = Math.max(360, uz + 170);
  const binaUst = 30 + SERIT + KALDIRIM + 20, binaAlt = binaUst + 58;
  // Alttaki şeritle cadde arasında yaya meydanı ve taksi cebi için pay
  const H = binaAlt + KALDIRIM + SERIT + 74 + 50;
  const yol = yolEkle(H);
  const x0 = (W - uz) / 2;
  const curbU = binaUst - KALDIRIM, curbA = binaAlt + KALDIRIM;
  const peronlar: PeronYeri[] = [];
  // Ankara AŞTİ gibi: uzun binanın bir yanı kalkış, öbür yanı varış katı; burada iki yanda da peron var
  sirala(peronlar, kUst, n(x0, curbU), n(1, 0), n(0, -1), 1);
  sirala(peronlar, kAlt, n(x0, curbA), n(1, 0), n(0, 1), 0);
  const alt = yol.y + 8;
  const sU = curbU - SERIT, sA = curbA + SERIT;
  const yolUst = yol.y - YOL_GEN / 2;
  const cm = caddeMeydani(W / 2 - 60, W / 2 + 60, sA + 26, yolUst);
  const kapilar = [n(x0 + uz * 0.2, binaUst), n(x0 + uz * 0.6, binaUst), n(x0 + uz * 0.4, binaAlt), n(x0 + uz * 0.8, binaAlt)];
  const yy = (sA + 26 + yolUst - 22) / 2;
  return {
    tip: "cift", W, H, yol, peronlar,
    binalar: [dikdortgen(x0 - 24, binaUst, x0 + uz + 24, binaAlt)],
    kaldirimlar: [dikdortgen(x0 - 30, curbU, x0 + uz + 30, binaUst), dikdortgen(x0 - 30, binaAlt, x0 + uz + 30, curbA)],
    avlular: [dikdortgen(14, 14, W - 14, yol.y - YOL_GEN / 2)],
    rotalar: [
      { giris: [n(-70, alt), n(30, alt)], serit: [n(30, sA + 24), n(30, sA), n(W - 30, sA), n(W - 30, sA + 24)], cikis: [n(W - 30, alt), n(W + 70, alt)] },
      { giris: [n(-70, alt), n(24, alt)], serit: [n(24, sA), n(24, sU), n(W - 24, sU), n(W - 24, sA)], cikis: [n(W - 24, alt), n(W + 70, alt)] },
    ],
    kapilar,
    susler: [cm.taksi],
    tabela: { x: W / 2, y: (binaUst + binaAlt) / 2, aci: 0, boy: 16 },
    meydanlar: [cm.meydan], taksiYollari: [cm.taksiYolu],
    // Meydandan alt şeridi yaya geçidinden geçip binanın alt kaldırımına, oradan kapıya
    yayaYollari: [-1, 1].map((s) => {
      const xk = W / 2 + s * (uz / 2 + 15), kp = kapilar[s < 0 ? 2 : 3]!;
      return [cm.giris, n(W / 2 + s * 56, yy), n(xk, yy), n(xk, curbA - 6), n(kp.x, curbA - 6), kp];
    }),
  };
}

function u(k: number): HamPlan {
  // Konya otogarı gibi: U biçimli bina, peronlar U'nun iç kenarında, ortada otobüs avlusu ve bahçe
  let kTop = Math.max(2, Math.round(k * 0.36));
  let kYan = Math.ceil((k - kTop) / 2);
  kTop = k - 2 * kYan;
  if (kTop < 2) { kYan = Math.floor((k - 2) / 2); kTop = k - 2 * kYan; }
  const kanat = 56; // bina kalınlığı
  const ic = kanat + KALDIRIM; // kaldırım çizgisi
  const kose = L + 14;
  const W = Math.max(380, kTop * P + 2 * (ic + kose));
  const yanUz = kYan * P;
  const H = ic + kose + yanUz + 16 + 78 + YOL_GEN;
  const yol = yolEkle(H);
  const xs = ic + kose + (W - 2 * (ic + kose) - kTop * P) / 2;
  const ys = ic + kose;
  const peronlar: PeronYeri[] = [];
  sirala(peronlar, kYan, n(ic, ys), n(0, 1), n(1, 0), 0);
  sirala(peronlar, kTop, n(xs, ic), n(1, 0), n(0, 1), 0);
  sirala(peronlar, kYan, n(W - ic, ys + yanUz), n(0, -1), n(-1, 0), 0);
  const sx1 = ic + SERIT, sx2 = W - ic - SERIT, sy = ic + SERIT;
  const kanatAlt = ys + yanUz + 16;
  const alt = yol.y + 8;
  const gir = sx1 - 30, cik = sx2 + 30;
  // Kanatların caddeye bakan uçlarında giriş kapısı, önünde meydan ve taksi cebi (otobüs yolunu kesmeden)
  const yolUst = yol.y - YOL_GEN / 2;
  const cmS = caddeMeydani(10, gir - 28, kanatAlt, yolUst), cmD = caddeMeydani(cik + 28, W - 10, kanatAlt, yolUst);
  const kS = n(kanat / 2, kanatAlt), kD = n(W - kanat / 2, kanatAlt);
  return {
    tip: "u", W, H, yol, peronlar,
    binalar: [[n(0, 0), n(W, 0), n(W, kanatAlt), n(W - kanat, kanatAlt), n(W - kanat, kanat), n(kanat, kanat), n(kanat, kanatAlt), n(0, kanatAlt)]],
    kaldirimlar: [[n(kanat, kanat), n(W - kanat, kanat), n(W - kanat, kanatAlt), n(W - ic, kanatAlt), n(W - ic, ic), n(ic, ic), n(ic, kanatAlt), n(kanat, kanatAlt)]],
    avlular: [[n(ic, ic), n(W - ic, ic), n(W - ic, kanatAlt), n(W - 4, kanatAlt + 8), n(W - 4, yol.y - YOL_GEN / 2), n(4, yol.y - YOL_GEN / 2), n(4, kanatAlt + 8), n(ic, kanatAlt)]],
    rotalar: [{
      // Giriş ve çıkış gişesi ortada yan yana: giriş batıdaki kanada, çıkış doğudaki kanattan ortaya döner (yollar kesişmez)
      giris: [n(-70, alt), n(W / 2 - 14, alt), n(W / 2 - 14, kanatAlt + 32), n(gir, kanatAlt + 32)],
      serit: [n(gir, kanatAlt + 10), n(sx1, kanatAlt - 10), n(sx1, sy), n(sx2, sy), n(sx2, kanatAlt - 10), n(cik, kanatAlt + 10)],
      cikis: [n(cik, kanatAlt + 32), n(W / 2 + 14, kanatAlt + 32), n(W / 2 + 14, yol.y - 8), n(-70, yol.y - 8)],
    }],
    kapilar: [n(W / 2 - 40, kanat), n(W / 2 + 40, kanat), n(kanat, ys + yanUz / 2), n(W - kanat, ys + yanUz / 2)],
    susler: [
      { tur: "havuz", x: W / 2, y: (sy + kanatAlt) / 2 + 10, r: Math.min(26, (sx2 - sx1) / 6) },
      ...[0.3, 0.7].flatMap((fx) => [0.35, 0.75].map((fy) => ({ tur: "agac" as const, x: sx1 + (sx2 - sx1) * fx, y: sy + (kanatAlt - sy) * fy + 10, r: 10 }))),
      cmS.taksi, cmD.taksi,
    ],
    tabela: { x: W / 2, y: kanat / 2, aci: 0, boy: 15 },
    meydanlar: [cmS.meydan, cmD.meydan], taksiYollari: [cmS.taksiYolu, cmD.taksiYolu],
    icKapilar: [kS, kD],
    yayaYollari: [[cmS.giris, n(kS.x, kanatAlt + 12), kS], [cmD.giris, n(kD.x, kanatAlt + 12), kD]],
  };
}

function halka(k: number): HamPlan {
  // İstanbul Esenler gibi: dört yanı bina, içi otobüs avlusu, ortada cami ve bahçe; giriş-çıkış alt kanattaki kapıdan
  const kapiBos = 5; // alt kenarda kapı için boş bırakılan peron sayısı
  const yanK = Math.ceil((k + kapiBos) / 4);
  const kanat = 54, ic = kanat + KALDIRIM, kose = L + 12;
  const kenar = yanK * P + 2 * kose;
  const W = Math.max(400, kenar + 2 * ic), Hb = Math.max(400, kenar + 2 * ic);
  // Alt kanadın dış cephesi caddeye bakar: önünde meydan ve taksi cebi için pay
  const H = Hb + YOL_GEN + 26 + 44;
  const yol = yolEkle(H);
  const peronlar: PeronYeri[] = [];
  const x0 = ic + kose + (W - 2 * (ic + kose) - yanK * P) / 2;
  const y0 = ic + kose + (Hb - 2 * (ic + kose) - yanK * P) / 2;
  sirala(peronlar, yanK, n(x0, ic), n(1, 0), n(0, 1), 0); // üst
  sirala(peronlar, yanK, n(W - ic, y0), n(0, 1), n(-1, 0), 0); // sağ
  const altK = Math.max(0, k - 3 * yanK);
  // Alt kenar: ortada kapı; peronlar iki yana
  const altSag = Math.ceil(altK / 2), altSol = altK - altSag;
  const kapiX = W / 2;
  sirala(peronlar, altSag, n(x0 + yanK * P, Hb - ic), n(-1, 0), n(0, -1), 0);
  sirala(peronlar, altSol, n(kapiX - 2 * P, Hb - ic), n(-1, 0), n(0, -1), 0);
  sirala(peronlar, yanK, n(ic, y0 + yanK * P), n(0, -1), n(1, 0), 0); // sol
  while (peronlar.length > k) peronlar.pop();
  const s = ic + SERIT;
  const alt = yol.y + 8;
  const kp1 = kapiX - 16, kp2 = kapiX + 16;
  const yolUst = yol.y - YOL_GEN / 2;
  const cmS = caddeMeydani(14, kp1 - 40, Hb, yolUst), cmD = caddeMeydani(kp2 + 40, W - 14, Hb, yolUst);
  const kS = n(W * 0.25, Hb), kD = n(W * 0.75, Hb);
  return {
    tip: "halka", W, H, yol, peronlar,
    binalar: [
      [n(0, 0), n(W, 0), n(W, Hb), n(kp2 + 22, Hb), n(kp2 + 22, Hb - kanat), n(W - kanat, Hb - kanat), n(W - kanat, kanat), n(kanat, kanat), n(kanat, Hb - kanat), n(kp1 - 22, Hb - kanat), n(kp1 - 22, Hb), n(0, Hb)],
    ],
    kaldirimlar: [[n(kanat, kanat), n(W - kanat, kanat), n(W - kanat, Hb - kanat), n(kp2 + 22, Hb - kanat), n(kp2 + 22, Hb - ic), n(W - ic, Hb - ic), n(W - ic, ic), n(ic, ic), n(ic, Hb - ic), n(kp1 - 22, Hb - ic), n(kp1 - 22, Hb - kanat), n(kanat, Hb - kanat)]],
    avlular: [dikdortgen(ic, ic, W - ic, Hb - ic), dikdortgen(kp1 - 22, Hb - ic, kp2 + 22, yol.y - YOL_GEN / 2)],
    rotalar: [{
      giris: [n(-70, alt), n(kp1, alt)],
      serit: [n(kp1, Hb - s), n(s, Hb - s), n(s, s), n(W - s, s), n(W - s, Hb - s), n(kp2, Hb - s)],
      cikis: [n(kp2, alt), n(W + 70, alt)],
    }],
    kapilar: [n(W / 2, kanat), n(kanat, Hb / 2), n(W - kanat, Hb / 2), n(W * 0.25, Hb - kanat), n(W * 0.75, Hb - kanat)],
    susler: [
      { tur: "cami", x: W / 2, y: Hb / 2, r: Math.min(40, (W - 2 * s) / 5) },
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => ({ tur: "agac" as const, x: W / 2 + a! * (W - 2 * s) * 0.3, y: Hb / 2 + b! * (Hb - 2 * s) * 0.3, r: 11 })),
      cmS.taksi, cmD.taksi,
    ],
    tabela: { x: W / 2, y: kanat / 2, aci: 0, boy: 16 },
    meydanlar: [cmS.meydan, cmD.meydan], taksiYollari: [cmS.taksiYolu, cmD.taksiYolu],
    icKapilar: [kS, kD],
    yayaYollari: [[cmS.giris, n(kS.x, Hb + 10), kS], [cmD.giris, n(kD.x, Hb + 10), kD]],
  };
}

function yay(k: number): HamPlan {
  // Yay biçimli bina: peronlar içbükey yüzde yelpaze gibi açılır
  const aci0 = Math.PI * 1.12, aci1 = Math.PI * 1.88; // üst yay
  const R = Math.max(170, (k * P) / (aci1 - aci0) + 4);
  const W = 2 * (R + 70);
  const cx = W / 2, cy = R + 90;
  const Rd = R + KALDIRIM, Rb = Rd + 52;
  const H = cy + 60 + YOL_GEN;
  const yol = yolEkle(H);
  const peronlar: PeronYeri[] = [];
  const adim = P / R;
  const bas = (aci0 + aci1) / 2 - (adim * k) / 2;
  for (let i = 0; i < k; i++) {
    const a = bas + adim * (i + 0.5);
    peronlar.push({ no: 0, c: n(cx + Math.cos(a) * R, cy + Math.sin(a) * R), n: n(-Math.cos(a), -Math.sin(a)), rota: 0 });
  }
  const yayNoktalari = (r: number, a: number, b: number, adet = 24) => Array.from({ length: adet + 1 }, (_, i) => { const t = a + ((b - a) * i) / adet; return n(cx + Math.cos(t) * r, cy + Math.sin(t) * r); });
  const ba = bas - 0.08, bb = bas + adim * k + 0.08;
  const rs = R - SERIT;
  const alt = yol.y + 8;
  const serit = yayNoktalari(rs, aci0 - 0.05, aci1 + 0.05, 30);
  const ilk = serit[0]!, son = serit[serit.length - 1]!;
  // Binanın iki ucu caddeye bakar: uçtaki kapıdan meydana inen yaya yolu, meydanın önünde taksi cebi
  const yolUst = yol.y - YOL_GEN / 2, Rm = (Rd + Rb) / 2;
  const uclar = [ba - 0.012, bb + 0.012].map((a) => n(cx + Math.cos(a) * Rm, cy + Math.sin(a) * Rm));
  // Meydan en az 80 geniş (üç taksi sığsın): şeride yakınsa dışa doğru genişler
  const sS = Math.min(ilk.x - 30, uclar[0]!.x + 45), sD = Math.max(son.x + 30, uclar[1]!.x - 45);
  const cmS = caddeMeydani(Math.max(10, Math.min(uclar[0]!.x - 45, sS - 80)), sS, yolUst - 56, yolUst);
  const yatay = Math.min(ilk.y + 52, yolUst - 46);
  const cmD = caddeMeydani(sD, Math.min(W - 10, Math.max(uclar[1]!.x + 45, sD + 80)), yolUst - 56, yolUst);
  return {
    tip: "yay", W, H, yol, peronlar,
    binalar: [[...yayNoktalari(Rb, ba, bb), ...yayNoktalari(Rd, bb, ba)]],
    kaldirimlar: [[...yayNoktalari(Rd, ba, bb), ...yayNoktalari(R, bb, ba)]],
    avlular: [[...yayNoktalari(R, aci0 - 0.1, aci1 + 0.1), n(W - 6, yol.y - YOL_GEN / 2), n(6, yol.y - YOL_GEN / 2)]],
    // Giriş ve çıkış gişesi ortada yan yana (yay içinden ortaya dönülür, yollar kesişmez)
    rotalar: [{ giris: [n(-70, alt), n(cx - 14, alt), n(cx - 14, yatay), n(ilk.x, yatay)], serit: [n(ilk.x, ilk.y + 20), ...serit, n(son.x, son.y + 20)], cikis: [n(son.x, yatay), n(cx + 14, yatay), n(cx + 14, yol.y - 8), n(-70, yol.y - 8)] }],
    kapilar: [-0.3, 0, 0.3].map((d) => { const a = (aci0 + aci1) / 2 + d; return n(cx + Math.cos(a) * Rd, cy + Math.sin(a) * Rd); }),
    susler: [
      { tur: "havuz", x: cx, y: cy - rs * 0.35, r: 20 },
      { tur: "agac", x: cx - 50, y: cy - rs * 0.3, r: 10 }, { tur: "agac", x: cx + 50, y: cy - rs * 0.3, r: 10 },
      cmS.taksi, cmD.taksi,
    ],
    tabela: { x: cx, y: cy - (Rd + Rb) / 2, aci: 0, boy: 15 },
    meydanlar: [cmS.meydan, cmD.meydan], taksiYollari: [cmS.taksiYolu, cmD.taksiYolu],
    icKapilar: uclar,
    yayaYollari: [[cmS.giris, n(uclar[0]!.x, yolUst - 56 + 8), uclar[0]!], [cmD.giris, n(uclar[1]!.x, yolUst - 56 + 8), uclar[1]!]],
  };
}

function yarimhalka(k: number): HamPlan {
  // Konya Şehirlerarası Terminali: kırmızı çatılı yarım halka bina. Ön cephe (iç yüz) caddeye bakar: önünde camlı
  // kubbeli rotunda, havuzlu yaya meydanı, taksi yolu ve otopark; arabalar caddeden ayrı yoldan girer.
  // Peronlar arka (dış) yüzde yelpaze gibi dizilir. Otobüsler batıdaki yan yana iki gişeden girip çıkar:
  // giren otobüs dış halka şeritten (batı → kuzey → doğu) dolaşır, doğu ucunda dönüp iç şeritten peronlara yanaşır,
  // batı ucundan inip çıkış gişesine gider. İki şeridin arası ağaçlık.
  const a0 = Math.PI * 0.04, a1 = Math.PI * 0.96;
  const R = Math.max(150, (k * P) / (a1 - a0) + 4);
  const Rd = R - KALDIRIM, Ri = Rd - 46;
  const rs = R + SERIT, ro = rs + 66;
  const cx = ro + 60, cy = ro + 36;
  const W = 2 * cx;
  const yolUst = cy + 175;
  const H = yolUst + YOL_GEN + 6;
  const yol = yolEkle(H);
  const yayN = (r: number, a: number, b: number, adet = 28) => Array.from({ length: adet + 1 }, (_, i) => { const t = a + ((b - a) * i) / adet; return n(cx + Math.cos(t) * r, cy + Math.sin(t) * r); });
  const adim = P / R;
  const bas = Math.PI * 1.5 - (adim * k) / 2;
  const peronlar: PeronYeri[] = [];
  // Batıdan doğuya numaralanır
  for (let i = 0; i < k; i++) {
    const a = bas + adim * (i + 0.5);
    peronlar.push({ no: 0, c: n(cx + Math.cos(a) * R, cy + Math.sin(a) * R), n: n(Math.cos(a), Math.sin(a)), rota: 0 });
  }
  const ba = Math.min(Math.PI + a0, bas - 0.06), bb = Math.max(Math.PI * 2 - a0, bas + adim * k + 0.06);
  const kuzey = yol.y - 8;
  const dis = yayN(ro, Math.PI - 0.3, Math.PI * 2 + 0.3, 48);
  const ic = yayN(rs, Math.PI * 2 + 0.3, Math.PI - 0.25, 44);
  const donus = n(cx + Math.cos(0.45) * (rs + 33), cy + Math.sin(0.45) * (rs + 33));
  const serit = [...dis, donus, ...ic];
  const gxG = dis[0]!.x, icSon = ic[ic.length - 1]!, gxC = icSon.x;
  // Bekleme alanı bağlantıları (beklemeEkle kaydırmadan önceki koordinatlarla): doğu servis yolundan inip dış şeride
  // katılır; perondan dönen otobüs iç şeridin batı ucundan ayrılıp dış şeridi kavşakta keserek batı servis yoluna çıkar.
  const altY = 100 - BEKLEME_DERIN, solX = 20 - KENAR, sagX = W + KENAR - 20;
  const jGel = dis.length - 7;
  const jGit = dis.length + 1 + ic.length - 3;
  const sg = serit[jGit]!;
  const tY = cy + 26;
  return {
    tip: "yarimhalka", W, H, yol, peronlar, catiRenk: "#c8442f",
    binalar: [[...yayN(Rd, ba - 0.03, bb + 0.03), ...yayN(Ri, bb + 0.03, ba - 0.03)]],
    kaldirimlar: [[...yayN(R, ba, bb), ...yayN(Rd, bb, ba)]],
    avlular: [dikdortgen(8, -12, W - 8, yolUst)],
    rotalar: [{
      giris: [n(W + 70, kuzey), n(gxG + 12, kuzey), n(gxG, kuzey - 12), n(gxG, dis[0]!.y + 30)],
      serit,
      cikis: [n(gxC, icSon.y + 30), n(gxC, kuzey - 12), n(gxC - 12, kuzey), n(-70, kuzey)],
    }],
    servis: {
      gelis: { yol: [n(sagX, altY), n(sagX, serit[jGel]!.y - 70)], j: jGel },
      gidis: { yol: [n(sg.x - 40, tY), n(solX + 30, tY), n(solX, tY - 30)], j: jGit },
    },
    kapilar: [0.25, 0.4, 0.5, 0.6, 0.75].map((t) => { const a = ba + (bb - ba) * t; return n(cx + Math.cos(a) * Rd, cy + Math.sin(a) * Rd); }),
    susler: [
      { tur: "kubbe", x: cx, y: cy - Ri * 0.45, r: Math.min(44, Ri * 0.42) },
      { tur: "havuz", x: cx - 72, y: cy + 38, r: 15 }, { tur: "havuz", x: cx + 72, y: cy + 38, r: 15 },
      { tur: "otopark", x: cx - 67, y: cy + 124, r: 52 }, { tur: "otopark", x: cx + 67, y: cy + 124, r: 52 },
      ...[-1, 1].flatMap((s) => [{ tur: "agac" as const, x: cx + s * 118, y: cy + 18, r: 8 }, { tur: "agac" as const, x: cx + s * 132, y: cy + 52, r: 8 }, { tur: "agac" as const, x: cx + s * 30, y: cy + 56, r: 7 }]),
      { tur: "taksi", x: cx - 60, y: cy + 76, r: 0, aci: 0 }, { tur: "taksi", x: cx + 150, y: cy + 76, r: 0, aci: 0 },
    ],
    tabela: { x: cx, y: cy - (Rd + Ri) / 2, aci: 0, boy: 15 },
    meydanlar: [[...yayN(Ri - 1, Math.PI, Math.PI * 2, 24), n(cx + Ri + 44, cy), n(cx + Ri + 44, cy + 70), n(cx - Ri - 44, cy + 70), n(cx - Ri - 44, cy)]],
    icKapilar: [1.2, 1.35, 1.65, 1.8].map((t) => n(cx + Math.cos(Math.PI * t) * (Ri - 2), cy + Math.sin(Math.PI * t) * (Ri - 2))),
    meydanGirisleri: [-130, -70, -20, 20, 70, 130].map((d) => n(cx + d, cy + 68)),
    taksiYollari: [dikdortgen(cx - 172, cy + 70, cx + 172, cy + 92), dikdortgen(cx - 11, cy + 92, cx + 11, yolUst)],
  };
}

type HamPlan = Omit<OtogarPlani, "bekleme" | "giseler">;
const BEKLEME_DERIN = 124;
/** Kenar servis yolları için planın iki yanına eklenen pay. */
const KENAR = 34;
/** Bütün planı aşağı (ve yanlardan içeri) kaydırıp en üste boştaki otobüsler için bekleme (park) alanı,
 *  iki yana da alanı avluya ve yola bağlayan servis yolları ekler: otobüsler hep asfalttan gider. */
function beklemeEkle(p: HamPlan): OtogarPlani {
  const D = BEKLEME_DERIN, M = KENAR;
  // Aynı nokta nesnesi birden çok yerde kullanılabilir (kapı hem kapılarda hem yaya yolunda): bir kez kaydırılır
  const gorulen = new WeakSet<object>();
  const kay = (o: unknown, anahtar = ""): void => {
    if (Array.isArray(o)) { for (const x of o) kay(x); return; }
    if (!o || typeof o !== "object" || anahtar === "n" || gorulen.has(o)) return;
    gorulen.add(o);
    const r = o as Record<string, unknown>;
    if (typeof r.x === "number" && typeof r.y === "number") { r.y = (r.y as number) + D; r.x = (r.x as number) + M; }
    for (const [k, v] of Object.entries(r)) if (v && typeof v === "object") kay(v, k);
  };
  kay(p.binalar); kay(p.kaldirimlar); kay(p.avlular); kay(p.meydanlar); kay(p.taksiYollari); kay(p.icKapilar); kay(p.meydanGirisleri); kay(p.yayaYollari); kay(p.servis); kay(p.rotalar); kay(p.peronlar); kay(p.kapilar); kay(p.susler); kay(p.tabela);
  p.yol.y += D;
  p.H += D;
  p.W += 2 * M;
  const solX = 20, sagX = p.W - 20, ustY = 16, altY = 100, yerY = 60;
  const adim = OTOBUS_EN + 7;
  const x0 = solX + 64, x1 = sagX - 64;
  const adet = Math.max(4, Math.floor((x1 - x0) / adim) + 1);
  const bas = (p.W - (adet - 1) * adim) / 2;
  const yerler = Array.from({ length: adet }, (_, i) => ({ x: bas + i * adim, y: yerY, aci: Math.PI / 2 }));
  const alan = [n(4, 2), n(p.W - 4, 2), n(p.W - 4, altY + 16), n(4, altY + 16)];
  // Servis yolları: alanın altından yola kadar; avlunun kenarına değecek genişlikte
  const yolUst = p.yol.y - p.yol.genislik / 2;
  p.avlular.unshift(dikdortgen(4, altY, M + 22, yolUst), dikdortgen(p.W - M - 22, altY, p.W - 4, yolUst));
  const sinir = yolUst - 16;
  const plan: OtogarPlani = { ...p, bekleme: { alan, yerler, ustY, altY, solX, sagX }, giseler: [] };
  // Giriş ve çıkış gişesi yan yana (Konya'daki gibi): şeridin sonu sağ servis yoluna bağlanabiliyorsa otobüs
  // sağdan bekleme alanının alt koridoruna çıkar, batıya gidip sol servis yolundan girişin hemen yanındaki çıkış gişesine iner.
  // Sağ servis yolu hep yukarı, sol servis yolu hep aşağı akar: bekleme alanı yollarıyla yön çakışmaz.
  if (!p.servis) {
    for (const r of p.rotalar) {
      const bag = serviseBaglanti(plan, r, false);
      if (!bag || bag.x !== sagX || r.giris[r.giris.length - 1]!.x > p.W / 2) continue;
      r.serit = r.serit.slice(0, bag.j + 1);
      const sj = r.serit[bag.j]!, bati = p.yol.y - 8;
      if (!p.avlular.some((a) => a[2]!.y === altY + 52)) p.avlular.push(dikdortgen(4, altY, p.W - 4, altY + 52));
      r.cikis = [n(sagX, sj.y), n(sagX, altY + 34), n(solX, altY + 34), n(solX, bati), n(-70, bati)];
    }
  }
  const giseler = giseBul(plan);
  plan.giseler = giseler;
  // Servis yolu şeride içeriden bağlanamıyorsa (U, halka) bekleme alanına yoldan gidilir: o zaman servis yolunun
  // yola açıldığı yerde de gişe olur. İçeriden bağlanıyorsa fazladan gişe konmaz (giriş ve çıkış tek yerde kalır).
  if (!p.servis && p.rotalar.some((r) => !serviseBaglanti(plan, r, true) || !serviseBaglanti(plan, r, false))) {
    giseler.push({ x: solX, y: sinir, aci: Math.PI / 2, tur: "cikis" }, { x: sagX, y: sinir, aci: -Math.PI / 2, tur: "giris" });
  }
  return plan;
}

/** Yoldan avluya giriş ve avludan yola çıkış çizgisinin (yolun üst kenarından biraz içeride) geçildiği yerler. */
function giseBul(p: HamPlan): OtogarPlani["giseler"] {
  const sinir = p.yol.y - p.yol.genislik / 2 - 16;
  const kesis = (yol: PlanNokta[], yukari: boolean) => {
    for (let i = 0; i < yol.length - 1; i++) {
      const a = yol[i]!, b = yol[i + 1]!;
      if (yukari ? a.y > sinir && b.y <= sinir : a.y < sinir && b.y >= sinir) {
        const t = (sinir - a.y) / (b.y - a.y || 1);
        // Gişe avlu sınırına dik oturur (yol çapraz gelse de bariyer düz durur)
        return { x: a.x + (b.x - a.x) * t, y: sinir, aci: yukari ? -Math.PI / 2 : Math.PI / 2 };
      }
    }
  };
  const out: OtogarPlani["giseler"] = [];
  for (const r of p.rotalar) {
    const g = kesis([...r.giris, r.serit[0]!], true);
    if (g && !out.some((q) => Math.hypot(q.x - g.x, q.y - g.y) < 20)) out.push({ ...g, tur: "giris" });
    const c = kesis([r.serit[r.serit.length - 1]!, ...r.cikis], false);
    if (c && !out.some((q) => Math.hypot(q.x - c.x, q.y - c.y) < 20)) out.push({ ...c, tur: "cikis" });
  }
  return out;
}

/** Şehrin otogar planı (peron sayısı ve tipi şehre göre). */
export function otogarPlani(c: City, tip: OtogarTipi = otogarTipi(c)): OtogarPlani {
  const k = peronSayisi(c);
  const p = tip === "duz" ? duz(k) : tip === "cift" ? cift(k) : tip === "u" ? u(k) : tip === "halka" ? halka(k) : tip === "yarimhalka" ? yarimhalka(k) : yay(k);
  p.peronlar.forEach((x, i) => (x.no = i + 1));
  // Tanınmış otogarlar kendi çatı rengiyle; diğerlerinde çatı rengi şehre göre (Konya'nın kırmızısı başka şehirde de çıkabilir)
  if (!ONCELIK[c.id] && !ONCELIK[c.id.padStart(2, "0")]) {
    const renk = [undefined, "#c8442f", "#2f6f9f", "#3f7d4e", "#9a6b43", "#64748b", "#b45309"][hash(c.id + "cati") % 7];
    p.catiRenk = renk;
  }
  return susSigdir(beklemeEkle(p));
}

/** Cami adası, havuz ve kubbe otobüs gövdesinin geçtiği yere taşmasın: gerekirse küçültülür. */
function susSigdir(plan: OtogarPlani): OtogarPlani {
  const adalar = plan.susler.filter((s) => s.tur === "cami" || s.tur === "havuz" || s.tur === "kubbe");
  if (!adalar.length) return plan;
  const yollar: Yol[] = [];
  const orta = Math.floor(plan.bekleme.yerler.length / 2);
  for (const p of plan.peronlar) yollar.push(gelisYolu(plan, p), geriManevra(plan, p), cikisYolu(plan, p), beklemedenGelisYolu(plan, orta, p), beklemeyeGidisYolu(plan, p, orta));
  const a = OTOBUS_BOY / 2, b = OTOBUS_EN / 2;
  for (const su of adalar) {
    const kare = su.tur === "cami", kat = kare ? 1.6 : 1;
    let en = Infinity;
    for (const y of yollar) for (let m = 0; m <= y.boy; m += 6) {
      const q = yolNoktasi(y, m), c = Math.cos(q.aci), s = Math.sin(q.aci);
      for (const [u, v] of [[a, b], [a, -b], [-a, b], [-a, -b], [a, 0], [-a, 0], [0, b], [0, -b]] as const) {
        const x = q.x + c * u - s * v, yy = q.y + s * u + c * v;
        const d = kare ? Math.max(Math.abs(x - su.x), Math.abs(yy - su.y)) : Math.hypot(x - su.x, yy - su.y);
        if (d < en) en = d;
      }
    }
    su.r = Math.max(6, Math.min(su.r, (en - 5) / kat));
  }
  return plan;
}

// ---------------------------------------------------------------- yollar

export interface Yol {
  /** Yoğun örneklenmiş noktalar ve her noktaya kadarki uzunluk. */
  p: PlanNokta[];
  s: number[];
  boy: number;
  /** Geri geri gidiş (otobüsün burnu harekete ters bakar). */
  geri: boolean;
}

const uzaklik = (a: PlanNokta, b: PlanNokta) => Math.hypot(b.x - a.x, b.y - a.y);

/** Köşeleri `r` yarıçapıyla yumuşatılmış, sık örneklenmiş yol. */
export function yolYap(noktalar: PlanNokta[], geri = false, r = 26): Yol {
  const ham = noktalar.filter((q, i) => i === 0 || uzaklik(q, noktalar[i - 1]!) > 0.5);
  const p: PlanNokta[] = [ham[0]!];
  for (let i = 1; i < ham.length; i++) {
    const a = ham[i - 1]!, b = ham[i]!, c2 = ham[i + 1];
    if (!c2) { p.push(b); break; }
    const d1 = uzaklik(a, b), d2 = uzaklik(b, c2);
    const rr = Math.min(r, d1 / 2, d2 / 2);
    const g = n(b.x + ((a.x - b.x) / d1) * rr, b.y + ((a.y - b.y) / d1) * rr);
    const h = n(b.x + ((c2.x - b.x) / d2) * rr, b.y + ((c2.y - b.y) / d2) * rr);
    p.push(g);
    for (let k = 1; k <= 8; k++) {
      const t = k / 8, m = 1 - t;
      p.push(n(m * m * g.x + 2 * m * t * b.x + t * t * h.x, m * m * g.y + 2 * m * t * b.y + t * t * h.y));
    }
  }
  // Düz parçaları da sık örnekle (hareket düzgün olsun)
  const yo: PlanNokta[] = [p[0]!];
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1]!, b = p[i]!, d = uzaklik(a, b), adet = Math.max(1, Math.ceil(d / 6));
    for (let k = 1; k <= adet; k++) yo.push(n(a.x + ((b.x - a.x) * k) / adet, a.y + ((b.y - a.y) * k) / adet));
  }
  const s = [0];
  for (let i = 1; i < yo.length; i++) s.push(s[i - 1]! + uzaklik(yo[i - 1]!, yo[i]!));
  return { p: yo, s, boy: s[s.length - 1]!, geri };
}

/** Yol üzerinde `m` uzunluğundaki konum ve otobüsün baktığı açı. */
export function yolNoktasi(y: Yol, m: number): { x: number; y: number; aci: number } {
  const t = Math.max(0, Math.min(y.boy, m));
  let lo = 0, hi = y.s.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (y.s[mid]! <= t) lo = mid; else hi = mid; }
  const a = y.p[lo]!, b = y.p[hi]!;
  const seg = y.s[hi]! - y.s[lo]! || 1;
  const k = (t - y.s[lo]!) / seg;
  // Açı: biraz ileriye bakarak (dönüşler yumuşak görünsün)
  const i2 = Math.min(y.p.length - 1, hi + 2), i1 = Math.max(0, lo - 2);
  const d = n(y.p[i2]!.x - y.p[i1]!.x, y.p[i2]!.y - y.p[i1]!.y);
  let aci = Math.atan2(d.y, d.x);
  if (y.geri) aci += Math.PI;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, aci };
}

/** Şeritte bir noktaya en yakın yerin (parça sırası, nokta) bilgisi. */
function seritteEnYakin(serit: PlanNokta[], q: PlanNokta): { i: number; p: PlanNokta } {
  let en = { i: 0, p: serit[0]!, d: Infinity };
  for (let i = 0; i < serit.length - 1; i++) {
    const a = serit[i]!, b = serit[i + 1]!;
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2));
    const p = n(a.x + dx * t, a.y + dy * t);
    const d = uzaklik(p, q);
    if (d < en.d) en = { i, p, d };
  }
  return en;
}

/** Peron önünde park noktası (otobüs merkezi) ve yanaşma noktası. */
export function parkYeri(p: PeronYeri): { merkez: PlanNokta; on: PlanNokta; aci: number } {
  return {
    merkez: n(p.c.x + p.n.x * (L / 2 + 3), p.c.y + p.n.y * (L / 2 + 3)),
    on: n(p.c.x + p.n.x * (L + 18), p.c.y + p.n.y * (L + 18)),
    aci: Math.atan2(-p.n.y, -p.n.x),
  };
}

/** Otobüsün yoldan gelip perona burnuyla yanaştığı yol. */
export function gelisYolu(plan: OtogarPlani, p: PeronYeri): Yol {
  const r = plan.rotalar[p.rota]!;
  const pk = parkYeri(p);
  const { i, p: q } = seritteEnYakin(r.serit, pk.on);
  // Şeritte peronun biraz gerisinden kıvrılarak girer
  const a = r.serit[i]!, b = r.serit[i + 1]!;
  const d = uzaklik(a, b) || 1, tx = (b.x - a.x) / d, ty = (b.y - a.y) / d;
  const geri = Math.min(L * 0.9, uzaklik(a, q));
  const once = n(q.x - tx * geri, q.y - ty * geri);
  return yolYap([...r.giris, ...r.serit.slice(0, i + 1), once, pk.on, pk.merkez], false, 30);
}

/** Otobüsün perondan geri geri çıkışı (burnu şerit yönüne dönecek biçimde). */
export function geriManevra(plan: OtogarPlani, p: PeronYeri): Yol {
  const r = plan.rotalar[p.rota]!;
  const pk = parkYeri(p);
  const { i, p: q } = seritteEnYakin(r.serit, pk.on);
  const a = r.serit[i]!, b = r.serit[i + 1]!;
  const d = uzaklik(a, b) || 1, tx = (b.x - a.x) / d, ty = (b.y - a.y) / d;
  const son = n(q.x - tx * L * 0.55 + p.n.x * 6, q.y - ty * L * 0.55 + p.n.y * 6);
  return yolYap([pk.merkez, pk.on, son], true, 34);
}

/** Geri manevradan sonra ileri: şeridi izleyip ekrandan çıkar. */
export function cikisYolu(plan: OtogarPlani, p: PeronYeri): Yol {
  const r = plan.rotalar[p.rota]!;
  const g = geriManevra(plan, p);
  const bas = g.p[g.p.length - 1]!;
  const pk = parkYeri(p);
  const { i, p: q } = seritteEnYakin(r.serit, pk.on);
  const a = r.serit[i]!, b = r.serit[i + 1]!;
  const d = uzaklik(a, b) || 1, tx = (b.x - a.x) / d, ty = (b.y - a.y) / d;
  const ileri = Math.min(L * 0.8, uzaklik(q, b));
  return yolYap([bas, n(q.x + tx * ileri, q.y + ty * ileri), ...r.serit.slice(i + 1), ...r.cikis], false, 30);
}

/** Servis yolu ile şeridin buluştuğu nokta: şerit kenara yakın bir yerden en üstte geçiyorsa oradan doğrudan
 *  girilir (ilk = şeridin başı, yoksa sonu aranır); yoksa (U, halka: avlu binayla çevrili) yoldan dolaşılır. */
function serviseBaglanti(plan: OtogarPlani, r: PlanRota, bastan: boolean): { j: number; x: number } | undefined {
  const s = r.serit, b = plan.bekleme;
  const yarim = Math.max(1, Math.floor(s.length / 2));
  const adaylar = bastan ? s.slice(0, yarim).map((q, j) => ({ q, j })) : s.slice(s.length - yarim).map((q, i) => ({ q, j: s.length - yarim + i }));
  let en: { q: PlanNokta; j: number } | undefined;
  for (const a of adaylar) if (!en || a.q.y < en.q.y - 0.5) en = a;
  if (!en) return;
  const x = en.q.x < plan.W / 2 ? b.solX : b.sagX;
  if (Math.abs(en.q.x - x) > 110) return;
  // Kenarla şerit noktası arasında bina olmamalı
  for (let t = 0; t <= 1; t += 0.05) {
    const q = n(x + (en.q.x - x) * t, en.q.y);
    if (plan.binalar.some((bb) => icindeMi(q, bb))) return;
  }
  return { j: en.j, x };
}
function icindeMi(q: PlanNokta, c: PlanNokta[]): boolean {
  let ic = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const a = c[i]!, b = c[j]!;
    if (a.y > q.y !== b.y > q.y && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) ic = !ic;
  }
  return ic;
}

/** Bekleme alanındaki otobüsün park yerinden burnuyla çıkıp alt koridordan servis yoluna, oradan perona yanaştığı yol. */
export function beklemedenGelisYolu(plan: OtogarPlani, yer: number, p: PeronYeri): Yol {
  const y = plan.bekleme.yerler[yer] ?? plan.bekleme.yerler[0]!;
  const b = plan.bekleme;
  const r = plan.rotalar[p.rota]!;
  const bag = serviseBaglanti(plan, r, true);
  let rota: PlanRota;
  if (plan.servis) {
    const s = plan.servis.gelis;
    rota = { ...r, giris: [n(y.x, y.y), n(y.x, b.altY), ...s.yol], serit: r.serit.slice(s.j) };
  } else if (bag) {
    const sj = r.serit[bag.j]!;
    rota = { ...r, giris: [n(y.x, y.y), n(y.x, b.altY), n(bag.x, b.altY), n(bag.x, Math.max(b.altY + 40, sj.y - 36))], serit: r.serit.slice(bag.j) };
  } else {
    // Yoldan dolaş: otobüslerin geldiği yandaki servis yolundan yola in, trafik yönünde girişe sür
    const g1 = r.giris[1] ?? r.giris[0]!;
    const x = r.giris[0]!.x < plan.W / 2 ? b.solX : b.sagX;
    rota = { ...r, giris: [n(y.x, y.y), n(y.x, b.altY), n(x, b.altY), n(x, g1.y), ...r.giris.slice(1)] };
  }
  return gelisYolu({ ...plan, rotalar: plan.rotalar.map((q, j) => (j === p.rota ? rota : q)) }, p);
}

/** Seferi biten otobüsün perondan çıkıp servis yolundan bekleme alanına çıkarak üst koridordan yerine burnuyla girdiği yol. */
export function beklemeyeGidisYolu(plan: OtogarPlani, p: PeronYeri, yer: number): Yol {
  const y = plan.bekleme.yerler[yer] ?? plan.bekleme.yerler[0]!;
  const b = plan.bekleme;
  const r = plan.rotalar[p.rota]!;
  const pk = parkYeri(p);
  const i = seritteEnYakin(r.serit, pk.on).i;
  const bag = serviseBaglanti(plan, r, false);
  const park = (x: number) => [n(x, b.ustY + 30), n(x, b.ustY), n(y.x, b.ustY), n(y.x, y.y)];
  let rota: PlanRota;
  if (plan.servis && plan.servis.gidis.j > i) {
    const s = plan.servis.gidis;
    rota = { ...r, serit: r.serit.slice(0, s.j + 1), cikis: [...s.yol, ...park(s.yol[s.yol.length - 1]!.x)] };
  } else if (bag && bag.j > i) {
    const sj = r.serit[bag.j]!;
    rota = { ...r, serit: r.serit.slice(0, bag.j + 1), cikis: [n(bag.x, Math.max(b.altY + 40, sj.y - 36)), ...park(bag.x)] };
  } else {
    // Yoldan dolaş: çıkıştan yola in, yoldan servis yoluna sap
    // Bekleme alanına hep sağ servis yolundan çıkılır (sağ servis yolu yukarı, sol aşağı akar)
    const son = r.cikis[r.cikis.length - 2] ?? r.cikis[0]!, dogu = plan.yol.y + 8;
    rota = { ...r, cikis: [...r.cikis.slice(0, -2), n(son.x, dogu), n(b.sagX, dogu), ...park(b.sagX)] };
  }
  return cikisYolu({ ...plan, rotalar: plan.rotalar.map((q, j) => (j === p.rota ? rota : q)) }, p);
}

/** Otobüsün ön kapısı (sağ ön yan) ve bagaj kapağı (sağ orta yan) park hâlinde. */
export function kapiNoktalari(p: PeronYeri): { kapi: PlanNokta; bagaj: PlanNokta } {
  // Burun -n yönünde; sağ taraf burun yönüne göre saat yönünde 90°
  const fx = -p.n.x, fy = -p.n.y;
  const sx = -fy, sy = fx;
  const pk = parkYeri(p);
  return {
    kapi: n(pk.merkez.x + fx * (L * 0.36) + sx * (OTOBUS_EN / 2 + 4), pk.merkez.y + fy * (L * 0.36) + sy * (OTOBUS_EN / 2 + 4)),
    bagaj: n(pk.merkez.x + sx * (OTOBUS_EN / 2 + 5), pk.merkez.y + sy * (OTOBUS_EN / 2 + 5)),
  };
}
