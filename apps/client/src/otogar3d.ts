// Otogar sahnesinin 3D çizimi (Three.js). Plan ve hareket mantığı OtogarSahnesi'nde kalır;
// burası her karede gelen anlık durumu (otobüs, yolcu, araba konumları) üç boyutlu çizer.
// Plan birimi: otobüs boyu 48 ≈ 12 m, yani 1 birim ≈ 25 cm. Plan (x, y) → sahne (x, z).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { OtogarPlani, PlanNokta } from "@otobus/sim-core";
import { esnafYerleri } from "./esnaf";
import { bayrakCiz, kaldirimAcikliklari, zeminBilgisi, zeminCiz } from "./zemin";

const BX = 10, BY = 7;

export interface Otobus3D { id: string; x: number; y: number; aci: number; renk: string; serit: string; harf: string; benim: boolean; fren: boolean; geri: boolean; bagaj: boolean }
export interface Kisi3D { x: number; y: number; aci: number; renk: string; yuruyor: boolean; adim: number }
export interface Araba3D { x: number; y: number; aci: number; renk: string }
/** Peron LED tabelası: kalkacak otobüsün istikameti ve saati. */
export interface Tabela3D { peron: number; ust: string; alt: string; kirmizi: boolean }
export interface Kare { otobusler: Otobus3D[]; kisiler: Kisi3D[]; arabalar: Araba3D[]; saat: number; /** Gişe bariyerlerinin açıklığı 0-1. */ giseler?: number[]; tabelalar?: Tabela3D[] }

const BOY = 48, EN = 12, YUK = 14;

/** Hazır araba modelleri (Kenney Car Kit, CC0): yoldaki ve otoparktaki arabalar. */
const ARABA_MODELLERI = ["sedan", "suv", "van", "hatchback_sports", "delivery_van", "truck", "police_car"] as const;
type ModelAdi = (typeof ARABA_MODELLERI)[number] | "taxi";
let modellerSoz: Promise<Map<ModelAdi, THREE.Object3D>> | null = null;
/** Modelleri bir kez yükler; boyu 15 birim, burnu +x yönünde, tabanı yerde olacak biçimde düzenler. */
function modelleriYukle(): Promise<Map<ModelAdi, THREE.Object3D>> {
  if (modellerSoz) return modellerSoz;
  const y = new GLTFLoader();
  y.setMeshoptDecoder(MeshoptDecoder);
  const taban = (import.meta.env.BASE_URL ?? "/") + "modeller/";
  const adlar: ModelAdi[] = [...ARABA_MODELLERI, "taxi"];
  modellerSoz = Promise.all(adlar.map((ad) => y.loadAsync(taban + ad + ".glb").then((g) => {
    const m = g.scene;
    const kutu = new THREE.Box3().setFromObject(m), boy = new THREE.Vector3();
    kutu.getSize(boy);
    const sar = new THREE.Group();
    // Uzun yatay eksen x olsun (Kenney arabaları z boyunca uzanır, burnu +z)
    if (boy.z > boy.x) m.rotation.y = Math.PI / 2;
    const k2 = new THREE.Box3().setFromObject(m), mer = new THREE.Vector3(); k2.getCenter(mer);
    const olcek = 15 / Math.max(boy.x, boy.z);
    m.position.set(-mer.x, -k2.min.y, -mer.z);
    const ic = new THREE.Group(); ic.add(m); ic.scale.setScalar(olcek);
    sar.add(ic);
    sar.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; } });
    return [ad, sar] as const;
  }))).then((l) => new Map(l));
  return modellerSoz;
}

/** Otobüsün yan kesiti (x boyuna, y yükseklik): yerden yüksek taban, yuvarlak arka, eğik ön cam. */
function govdeKesiti(): THREE.Shape {
  const a = BOY / 2, alt = 1.7, ust = YUK - 0.4, r = 2.2;
  const s = new THREE.Shape();
  s.moveTo(-a + r, alt);
  s.lineTo(a - 1.6, alt);
  s.quadraticCurveTo(a, alt, a, alt + 1.8);           // ön tampon
  s.lineTo(a, 7.2);
  s.lineTo(a - 1.4, ust - 1.2);                         // eğik ön cam
  s.quadraticCurveTo(a - 1.9, ust, a - 3.6, ust);
  s.lineTo(-a + r, ust);
  s.quadraticCurveTo(-a, ust, -a, ust - r);             // yuvarlak arka tavan
  s.lineTo(-a, alt + r);
  s.quadraticCurveTo(-a, alt, -a + r, alt);
  return s;
}
let govdeGeo: THREE.BufferGeometry | null = null;
function govdeGeometrisi(): THREE.BufferGeometry {
  if (govdeGeo) return govdeGeo;
  const kal = EN - 1.4;
  const g = new THREE.ExtrudeGeometry(govdeKesiti(), { depth: kal, bevelEnabled: true, bevelThickness: 0.7, bevelSize: 0.6, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -kal / 2);
  g.computeVertexNormals();
  return (govdeGeo = g);
}

function sekil(p: PlanNokta[]): THREE.Shape {
  const s = new THREE.Shape();
  p.forEach((q, i) => (i ? s.lineTo(q.x, q.y) : s.moveTo(q.x, q.y)));
  return s;
}
/** Plan çokgenini yerden h yükseklikte kalınlık d olan bir parçaya çevirir. */
function zemin(p: PlanNokta[], h: number, d: number, renk: string | THREE.Material): THREE.Mesh {
  const g = new THREE.ExtrudeGeometry(sekil(p), { depth: d, bevelEnabled: false });
  g.rotateX(Math.PI / 2); // şekil x-y → x-z, kalınlık aşağı
  g.translate(0, h + d, 0);
  const m = new THREE.Mesh(g, typeof renk === "string" ? new THREE.MeshLambertMaterial({ color: renk }) : renk);
  m.receiveShadow = true; m.castShadow = h > 1;
  return m;
}
function yaziDokusu(metin: string, gen: number, yuk: number, renk: string, zemin_: string, font: string): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = gen; c.height = yuk;
  const x = c.getContext("2d")!;
  x.fillStyle = zemin_; x.fillRect(0, 0, gen, yuk);
  x.fillStyle = renk; x.font = font; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(metin, gen / 2, yuk / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

let lekeD: THREE.CanvasTexture | null = null;
function lekeDokusu(): THREE.CanvasTexture {
  if (lekeD) return lekeD;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d")!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return (lekeD = new THREE.CanvasTexture(c));
}
/** Peron LED tabelası dokusu: siyah zemin, amber yazı. */
function ledDokusu(ust: string, alt: string, kirmizi: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 256; c.height = 96;
  const x = c.getContext("2d")!;
  x.fillStyle = "#0b0f19"; x.fillRect(0, 0, 256, 96); x.strokeStyle = "#475569"; x.lineWidth = 6; x.strokeRect(3, 3, 250, 90);
  x.fillStyle = kirmizi ? "#f87171" : "#fbbf24"; x.font = "700 34px ui-monospace, monospace"; x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText(ust, 128, 30); x.fillText(alt, 128, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Otogar3D {
  private r: THREE.WebGLRenderer;
  private sahne = new THREE.Scene();
  private kam = new THREE.PerspectiveCamera(40, 1, 5, 6000);
  private gunes = new THREE.DirectionalLight(0xffffff, 2.2);
  private gok = new THREE.HemisphereLight(0xdbeafe, 0x4b5320, 1.1);
  private otobusler = new Map<string, { g: THREE.Group; fren: THREE.MeshBasicMaterial[]; bagaj: THREE.Mesh }>();
  private kisiGovde: THREE.InstancedMesh;
  private kisiBas: THREE.InstancedMesh;
  private arabaM: THREE.InstancedMesh;
  private ortak = {
    teker: new THREE.CylinderGeometry(2.1, 2.1, 1.6, 18).rotateX(Math.PI / 2),
    jant: new THREE.CylinderGeometry(1.2, 1.2, 1.7, 12).rotateX(Math.PI / 2),
    metal: new THREE.MeshPhongMaterial({ color: 0xcbd5e1, shininess: 100, specular: 0xffffff }),
    kapiCam: new THREE.MeshPhongMaterial({ color: 0x1e293b, shininess: 90, specular: 0x88aacc }),
    tabela: new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    siyah: new THREE.MeshLambertMaterial({ color: 0x111827 }),
    cam: new THREE.MeshPhongMaterial({ color: 0x0f172a, shininess: 90, specular: 0x88aacc }),
    gri: new THREE.MeshLambertMaterial({ color: 0xd1d5db }),
  };
  private renkler = new Map<string, THREE.Material>();
  private cephe = new THREE.MeshPhongMaterial({ color: 0x7fa9c4, shininess: 80, specular: 0xffffff, emissive: 0xfde68a, emissiveIntensity: 0 });
  private bariyerler: THREE.Group[] = [];
  private modeller: Map<ModelAdi, THREE.Object3D> | null = null;
  private modelIstendi = false;
  private yolArabalari: { ad: ModelAdi; o: THREE.Object3D }[] = [];
  private parkKutulari: { m: THREE.Mesh; ad: ModelAdi; aci: number }[] = [];
  private lambalar: THREE.MeshBasicMaterial = new THREE.MeshBasicMaterial({ color: 0x475569 });
  /** Gece lamba altındaki puslu ışık konisi ve yerdeki ışık lekesi (gündüz görünmez). */
  private isikKonisi = new THREE.MeshBasicMaterial({ color: 0xffe3a3, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  private isikLekesi = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: lekeDokusu() });
  private ledler = new Map<number, { s: THREE.Sprite; metin: string }>();
  /** Bayraklar: Verlet ile rüzgârda dalgalanan kumaş (sol sütun direğe bağlı). */
  private bayraklar: { geo: THREE.PlaneGeometry; p: Float32Array; o: Float32Array; ust: THREE.Vector3; w: number; h: number }[] = [];
  /** Test ve tanıtım için saat zorlanabilir (dakika). */
  saatZorla: number | null = null;
  /** Kamera: hedef nokta, uzaklık, yön ve eğim. */
  hedef = new THREE.Vector3();
  sigdi = false;
  /** Bütün otogarın ekrana sığdığı uzaklık. */
  sigdir(): number {
    const v = (this.kam.fov * Math.PI) / 360, h = Math.atan(Math.tan(v) * this.kam.aspect);
    const { W, H } = this.plan;
    return Math.min(this.enUzak, Math.max(W / 2 / Math.tan(h), (H * 0.8) / 2 / Math.tan(v)) * 1.05);
  }
  uzak = 600; yon = 0.5; egim = 0.95;
  private enUzak = 1500;

  constructor(private tuval: HTMLCanvasElement, private plan: OtogarPlani, ad: string) {
    this.r = new THREE.WebGLRenderer({ canvas: tuval, antialias: true });
    this.r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.sahne.background = new THREE.Color(0x9cc3e6);
    this.sahne.fog = new THREE.Fog(0x9cc3e6, 1800, 4200);
    this.sahne.add(this.gok, this.gunes, this.gunes.target);
    const { W, H } = plan;
    const m = Math.max(W, H);
    this.gunes.position.set(W / 2 - m * 0.5, m * 0.9, H / 2 - m * 0.4);
    this.gunes.target.position.set(W / 2, 0, H / 2);
    this.gunes.castShadow = true;
    this.gunes.shadow.mapSize.set(2048, 2048);
    const sc = this.gunes.shadow.camera;
    sc.left = -m * 0.8; sc.right = m * 0.8; sc.top = m * 0.8; sc.bottom = -m * 0.8; sc.near = 10; sc.far = m * 3;
    this.gunes.shadow.bias = -0.0008;
    this.hedef.set(W / 2, 0, H / 2);
    this.enUzak = m * 3;
    this.uzak = m * 1.05;
    this.statik(ad);
    // Yolcular ve arabalar: tek çizimde yüzlerce kopya
    this.kisiGovde = new THREE.InstancedMesh(new THREE.CapsuleGeometry(1.2, 3, 3, 8), new THREE.MeshLambertMaterial(), 400);
    this.kisiBas = new THREE.InstancedMesh(new THREE.SphereGeometry(1.05, 10, 8), new THREE.MeshLambertMaterial({ color: 0xe0b48a }), 400);
    this.arabaM = new THREE.InstancedMesh(new THREE.BoxGeometry(16, 5.5, 7), new THREE.MeshLambertMaterial(), 30);
    for (const x of [this.kisiGovde, this.kisiBas, this.arabaM]) { x.castShadow = true; x.frustumCulled = false; for (let i = 0; i < x.count; i++) x.setColorAt(i, new THREE.Color(0xffffff)); x.count = 0; x.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.sahne.add(x); }
  }

  private statik(ad: string) {
    const p = this.plan, s = this.sahne;
    const D = 3000;
    s.add(zemin([{ x: -D, y: -D }, { x: p.W + D, y: -D }, { x: p.W + D, y: p.H + D }, { x: -D, y: p.H + D }], -1, 1, "#6b7a55"));
    s.add(zemin([{ x: -40, y: -40 }, { x: p.W + 40, y: -40 }, { x: p.W + 40, y: p.yol.y - p.yol.genislik / 2 }, { x: -40, y: p.yol.y - p.yol.genislik / 2 }], 0, 0.5, "#8b8d84"));
    const y0 = p.yol.y - p.yol.genislik / 2, y1 = p.yol.y + p.yol.genislik / 2;
    s.add(zemin([{ x: -D, y: y0 }, { x: p.W + D, y: y0 }, { x: p.W + D, y: y1 }, { x: -D, y: y1 }], 0, 0.6, "#2b2d31"));
    const cizgi = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    for (let x = -400; x < p.W + 400; x += 18) { const c = new THREE.Mesh(new THREE.PlaneGeometry(10, 0.9).rotateX(-Math.PI / 2), cizgi); c.position.set(x, 0.75, p.yol.y); s.add(c); }
    // Avlu zemini: 2D ile aynı çizim (çimen, bordürlü asfalt yollar, şerit çizgileri, meydan) doku olarak
    {
      const yolUst = p.yol.y - p.yol.genislik / 2, olcek = 2;
      const zc = document.createElement("canvas"); zc.width = Math.ceil(p.W * olcek); zc.height = Math.ceil(yolUst * olcek);
      const x = zc.getContext("2d")!; x.scale(olcek, olcek); zeminCiz(x, p);
      const t = new THREE.CanvasTexture(zc); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const g = new THREE.PlaneGeometry(p.W, yolUst).rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: t, transparent: true }));
      m.position.set(p.W / 2, 0.66, yolUst / 2); m.receiveShadow = true; s.add(m);
    }
    // Bekleme (park) alanı ve çizgileri
    s.add(zemin(p.bekleme.alan, 0.6, 0.12, "#34373d"));
    {
      const ad = (EN + 7) / 2, boy = BOY + 6;
      const cz = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
      const xs = p.bekleme.yerler.map((y) => y.x - ad);
      const son = p.bekleme.yerler[p.bekleme.yerler.length - 1];
      if (son) xs.push(son.x + ad);
      for (const x of xs) { const c = new THREE.Mesh(new THREE.PlaneGeometry(0.9, boy).rotateX(-Math.PI / 2), cz); c.position.set(x, 0.8, p.bekleme.yerler[0]!.y); s.add(c); }
    }
    // Peron çizgileri ve numaraları
    const beyaz = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
    for (const q of p.peronlar) {
      const u = BOY + 8, tx = -q.n.y, ty = q.n.x;
      for (const sg of [-1, 1]) {
        const c = new THREE.Mesh(new THREE.PlaneGeometry(u, 0.9).rotateX(-Math.PI / 2), beyaz);
        c.position.set(q.c.x + tx * 10.5 * sg + q.n.x * u / 2, 0.8, q.c.y + ty * 10.5 * sg + q.n.y * u / 2);
        c.rotation.y = -Math.atan2(q.n.y, q.n.x);
        s.add(c);
      }
      const no = new THREE.Sprite(new THREE.SpriteMaterial({ map: yaziDokusu(String(q.no), 64, 64, "#facc15", "rgba(0,0,0,0)", "800 44px system-ui"), transparent: true }));
      no.scale.set(10, 10, 1);
      no.position.set(q.c.x + q.n.x * (u + 7), 3, q.c.y + q.n.y * (u + 7));
      s.add(no);
    }
    // Kaldırım (yüksek bordür) ve üstünde direkli saçak
    const sacak = new THREE.MeshLambertMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide });
    const direk = new THREE.CylinderGeometry(0.6, 0.6, 22, 8);
    const direkM = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
    for (const k of p.kaldirimlar) {
      s.add(zemin(k, 0, 1.6, "#c8c3b8"));
      const ust = zemin(k, 22, 0.8, sacak); ust.castShadow = true; s.add(ust);
      // Direkler: kaldırımın avluya bakan kenarı boyunca
      for (let i = 0; i < k.length; i++) {
        const a = k[i]!, b = k[(i + 1) % k.length]!, L = Math.hypot(b.x - a.x, b.y - a.y);
        for (let t = 20; t < L - 10; t += 42) {
          const d = new THREE.Mesh(direk, direkM); d.position.set(a.x + (b.x - a.x) * t / L, 11, a.y + (b.y - a.y) * t / L); d.castShadow = true; s.add(d);
        }
      }
    }
    // Bina: cam cepheli gövde, beyaz çatı
    const cephe = this.cephe;
    for (const b of p.binalar) {
      s.add(zemin(b, 0, 34, cephe));
      s.add(zemin(b, 34, 3, p.catiRenk ?? "#e7e5e4"));
      // Çatı saçağının altında açık renk alın bandı
      s.add(zemin(b, 26, 8, "#f1ede4"));
    }
    // Çatıda kırmızı yazılı tabela
    const t = p.tabela;
    const gen = ad.length * t.boy * 0.75 + 20;
    const tab = new THREE.Mesh(new THREE.BoxGeometry(gen, t.boy * 1.6, 1.5), [direkM, direkM, direkM, direkM,
      new THREE.MeshBasicMaterial({ map: yaziDokusu(ad, 1024, 96, "#b91c1c", "#f8fafc", "900 70px system-ui") }), direkM]);
    tab.position.set(t.x, 37 + t.boy, t.y);
    tab.rotation.y = -t.aci;
    tab.castShadow = true;
    s.add(tab);
    // Süsler
    const yaprak = new THREE.MeshLambertMaterial({ color: 0x3f7a45 }), govde = new THREE.MeshLambertMaterial({ color: 0x6b4f2a });
    const agac = (x: number, y: number, r: number) => {
      const g = new THREE.Group();
      const k = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1, r * 1.2, 6), govde); k.position.y = r * 0.6;
      const t2 = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), yaprak); t2.position.y = r * 1.7;
      k.castShadow = t2.castShadow = true;
      g.add(k, t2); g.position.set(x, 0, y); s.add(g);
    };
    const direk2 = new THREE.CylinderGeometry(0.5, 0.7, 30, 6), ampul = new THREE.BoxGeometry(5, 1, 2.4);
    for (let x = 33; x < p.W; x += 92) {
      const d = new THREE.Mesh(direk2, direkM); d.position.set(x, 15, y0 - 3); d.castShadow = true;
      const a = new THREE.Mesh(ampul, this.lambalar); a.position.set(x, 30, y0 - 1); s.add(d, a);
    }
    for (let x = 10; x < p.W; x += 46) agac(x, p.yol.y + p.yol.genislik / 2 + 9, 6);
    // Çiçek tarhları: yeşil yuva + renkli çiçek tanecikleri (tek InstancedMesh)
    const tarhlar: { x: number; y: number; en: number; boy: number; h: number }[] = [];
    for (let x = 33; x < p.W; x += 46) tarhlar.push({ x, y: p.yol.y + p.yol.genislik / 2 + 10, en: 9, boy: 4, h: 0 });
    // Yolun üst kenarında bordürlü kaldırım (gişe ağızlarında açık)
    {
      const acik = kaldirimAcikliklari(p);
      const kaldirimM = new THREE.MeshLambertMaterial({ color: 0xd6d3cb });
      let bas = -400;
      const parca = (x0: number, x1: number) => {
        if (x1 <= x0) return;
        s.add(zemin([{ x: x0, y: y0 - 8 }, { x: x1, y: y0 - 8 }, { x: x1, y: y0 }, { x: x0, y: y0 }], 0.6, 1.4, kaldirimM));
        for (let x = Math.ceil((x0 + 20) / 60) * 60; x < x1 - 16; x += 60) tarhlar.push({ x, y: y0 - 4, en: 7, boy: 2.6, h: 2 });
      };
      for (const x of acik) { parca(bas, x - 22); bas = x + 22; }
      parca(bas, p.W + 400);
    }
    // Gişeler: kulübe, çiçeklikler ve kalkan bariyer kolu
    for (const gs of p.giseler) {
      const dx = Math.cos(gs.aci), dy = Math.sin(gs.aci), rx = -dy, ry = dx;
      const kx = gs.x + rx * 17, ky = gs.y + ry * 17;
      const kulube = new THREE.Group();
      const govdeK = new THREE.Mesh(new THREE.BoxGeometry(11, 14, 8), new THREE.MeshLambertMaterial({ color: 0xf1f5f9 })); govdeK.position.y = 7;
      const cam = new THREE.Mesh(new THREE.BoxGeometry(11.2, 5, 8.2), new THREE.MeshPhongMaterial({ color: 0x7dd3fc, shininess: 90 })); cam.position.y = 9;
      const catiK = new THREE.Mesh(new THREE.BoxGeometry(14, 1.6, 11), new THREE.MeshLambertMaterial({ color: 0x1d4ed8 })); catiK.position.y = 14.8;
      kulube.add(govdeK, cam, catiK); kulube.traverse((o) => (o.castShadow = true));
      kulube.position.set(kx, 0, ky); kulube.rotation.y = -gs.aci; s.add(kulube);
      tarhlar.push({ x: kx + dx * 12, y: ky + dy * 12, en: 5, boy: 3, h: 0.5 }, { x: gs.x - rx * 17, y: gs.y - ry * 17, en: 5, boy: 3, h: 0.5 });
      // Bariyer: direk ve kırmızı-beyaz kol; kol direğin üstünden döner
      const px = gs.x + rx * 11, py = gs.y + ry * 11;
      const direkB = new THREE.Mesh(new THREE.BoxGeometry(2, 7, 2), new THREE.MeshLambertMaterial({ color: 0x334155 })); direkB.position.set(px, 3.5, py); direkB.castShadow = true; s.add(direkB);
      const pivot = new THREE.Group(); pivot.position.set(px, 6.5, py); pivot.rotation.y = -Math.atan2(-ry, -rx);
      for (let i = 0; i < 6; i++) {
        const parcaK = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 0.9), new THREE.MeshLambertMaterial({ color: i % 2 ? 0xf8fafc : 0xef4444 }));
        parcaK.position.x = 1.8 + i * 3.6; parcaK.castShadow = true; pivot.add(parcaK);
      }
      s.add(pivot); this.bariyerler.push(pivot);
    }
    {
      const yuva = new THREE.MeshLambertMaterial({ color: 0x3f6212 });
      for (const t of tarhlar) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.2, 16), yuva);
        m.scale.set(t.en, 1, t.boy); m.position.set(t.x, t.h + 0.6, t.y); m.receiveShadow = true; s.add(m);
      }
      const cicekG = new THREE.SphereGeometry(0.9, 6, 4);
      const adet = tarhlar.length * 9;
      const cicek = new THREE.InstancedMesh(cicekG, new THREE.MeshLambertMaterial({ color: 0xffffff }), adet);
      const renk = [0xf43f5e, 0xfacc15, 0xf8fafc, 0xa855f7, 0xfb923c].map((c) => new THREE.Color(c));
      const mt = new THREE.Matrix4();
      let j = 0;
      for (const t of tarhlar) for (let i = 0; i < 9; i++) {
        const a = ((t.x * 7 + i * 13) % 17) / 17, b = ((t.x * 3 + i * 11) % 13) / 13;
        mt.makeTranslation(t.x + (a - 0.5) * t.en * 1.5, t.h + 1.6, t.y + (b - 0.5) * t.boy * 1.3);
        cicek.setMatrixAt(j, mt); cicek.setColorAt(j, renk[(((i + Math.round(t.x)) % renk.length) + renk.length) % renk.length]!); j++;
      }
      cicek.frustumCulled = false; s.add(cicek);
    }
    // Avludaki ağaçlık: tek çizimde yüzlerce kopya (instancing)
    {
      const z = zeminBilgisi(p);
      const ag = z.agaclar;
      const govdeI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.8, 1, 1, 6), govde, ag.length);
      const tacI = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), ag.length);
      const mt = new THREE.Matrix4(), yesil = [0x3f7a45, 0x2f6b3a, 0x4d8a4a, 0x386f3f].map((c) => new THREE.Color(c));
      ag.forEach((a, i) => {
        mt.makeScale(1, a.r * 1.2, 1).setPosition(a.x, a.r * 0.6, a.y); govdeI.setMatrixAt(i, mt);
        mt.makeScale(a.r, a.r * 1.1, a.r).setPosition(a.x, a.r * 1.75, a.y); tacI.setMatrixAt(i, mt);
        tacI.setColorAt(i, yesil[i % yesil.length]!);
      });
      govdeI.castShadow = tacI.castShadow = true; s.add(govdeI, tacI);
      // Aydınlatma direkleri: gece başı yanar, altına puslu ışık konisi düşer
      const L = z.lambalar.length + Math.ceil(p.W / 92);
      const direkI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.6, 26, 6), direkM, z.lambalar.length);
      const basI = new THREE.InstancedMesh(new THREE.BoxGeometry(4.5, 1, 2.2), this.lambalar, z.lambalar.length);
      z.lambalar.forEach((l, i) => { mt.makeTranslation(l.x, 13, l.y); direkI.setMatrixAt(i, mt); mt.makeTranslation(l.x, 26, l.y); basI.setMatrixAt(i, mt); });
      direkI.castShadow = true; s.add(direkI, basI);
      const koni = new THREE.InstancedMesh(new THREE.ConeGeometry(13, 25, 20, 1, true), this.isikKonisi, L);
      const leke = new THREE.InstancedMesh(new THREE.CircleGeometry(16, 24).rotateX(-Math.PI / 2), this.isikLekesi, L);
      let j = 0;
      const ekle = (x: number, y: number) => { mt.makeTranslation(x, 13, y); koni.setMatrixAt(j, mt); mt.makeTranslation(x, 0.9, y); leke.setMatrixAt(j, mt); j++; };
      for (const l of z.lambalar) ekle(l.x, l.y);
      for (let x = 33; x < p.W; x += 92) ekle(x, y0 - 6);
      koni.count = leke.count = j; koni.renderOrder = leke.renderOrder = 5; s.add(koni, leke);
    }
    // Bayrak direkleri ve bayraklar
    {
      const bc = document.createElement("canvas"); bc.width = 240; bc.height = 160; bayrakCiz(bc.getContext("2d")!, 240, 160);
      const bt = new THREE.CanvasTexture(bc); bt.colorSpace = THREE.SRGBColorSpace;
      const bm = new THREE.MeshLambertMaterial({ map: bt, side: THREE.DoubleSide });
      const pm = new THREE.MeshPhongMaterial({ color: 0xe5e7eb, shininess: 90 });
      for (const b of zeminBilgisi(p).bayraklar) {
        const d = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, b.boy, 8), pm); d.position.set(b.x, b.boy / 2, b.y); d.castShadow = true; s.add(d);
        const top = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), pm); top.position.set(b.x, b.boy + 0.5, b.y); s.add(top);
        const w = b.boy * 0.42, h = w / 1.5;
        const geo = new THREE.PlaneGeometry(w, h, BX - 1, BY - 1);
        const ust = new THREE.Vector3(b.x, b.boy - 0.5, b.y);
        const pa = new Float32Array(BX * BY * 3);
        for (let j = 0; j < BY; j++) for (let i = 0; i < BX; i++) { const k = (j * BX + i) * 3; pa[k] = ust.x + (i / (BX - 1)) * w; pa[k + 1] = ust.y - (j / (BY - 1)) * h; pa[k + 2] = ust.z; }
        const mesh = new THREE.Mesh(geo, bm); mesh.castShadow = true; mesh.frustumCulled = false; s.add(mesh);
        this.bayraklar.push({ geo, p: pa, o: pa.slice(), ust, w, h });
      }
    }
    // Esnaf: simit arabaları, bavul arabaları, taksi durağı
    {
      const e = esnafYerleri(p);
      const kirmizi = new THREE.MeshLambertMaterial({ color: 0xb91c1c }), beyazM = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
      const simitM = new THREE.MeshLambertMaterial({ color: 0xc2853d }), camM = new THREE.MeshPhongMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.5, shininess: 100 });
      for (const sm of e.simit) {
        const g = new THREE.Group();
        const kasa = new THREE.Mesh(new THREE.BoxGeometry(7, 3.2, 4), kirmizi); kasa.position.y = 3.2;
        const vitrin = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.6, 3.6), camM); vitrin.position.y = 6.1;
        const tente = new THREE.Mesh(new THREE.BoxGeometry(8, 0.4, 5), beyazM); tente.position.y = 8.6;
        g.add(kasa, vitrin, tente);
        for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.35, 6, 12).rotateX(Math.PI / 2), simitM); t.position.set(-2.2 + i * 1.5, 5.4, 0); g.add(t); }
        for (const dx of [-2.6, 2.6]) { const t = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.6, 10).rotateX(Math.PI / 2), this.ortak.siyah); t.position.set(dx, 1, 2.1); g.add(t); }
        g.traverse((o) => (o.castShadow = true));
        g.position.set(sm.x, 1.6, sm.y); g.rotation.y = -sm.aci; s.add(g);
      }
      for (const b of e.bavul) {
        const g = new THREE.Group();
        const taban = new THREE.Mesh(new THREE.BoxGeometry(6, 0.5, 3.5), this.ortak.metal); taban.position.y = 1.2;
        const sap = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5, 3.5), this.ortak.metal); sap.position.set(-3, 3.5, 0);
        const v1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3, 2.4), new THREE.MeshLambertMaterial({ color: 0x1e3a8a })); v1.position.set(-0.8, 3, 0);
        const v2 = new THREE.Mesh(new THREE.BoxGeometry(2, 2.2, 2), new THREE.MeshLambertMaterial({ color: 0x7c2d12 })); v2.position.set(1.6, 2.6, 0);
        g.add(taban, sap, v1, v2); g.traverse((o) => (o.castShadow = true));
        g.position.set(b.x, 1.6, b.y); g.rotation.y = -b.aci; s.add(g);
      }
      for (const tk of e.taksi) {
        for (const a of tk.arabalar) {
          const k = new THREE.Mesh(new THREE.BoxGeometry(14, 5, 6.5), new THREE.MeshLambertMaterial({ color: 0xfacc15 }));
          k.position.set(a.x, 3, a.y); k.rotation.y = -a.aci; k.castShadow = true; s.add(k);
          this.parkKutulari.push({ m: k, ad: "taxi", aci: -a.aci });
        }
        const d = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 14, 6), direkM); d.position.set(tk.tabela.x, 7, tk.tabela.y); s.add(d);
        const lv = new THREE.Sprite(new THREE.SpriteMaterial({ map: yaziDokusu("TAKSİ", 256, 96, "#111827", "#facc15", "900 64px system-ui") }));
        lv.scale.set(13, 5, 1); lv.position.set(tk.tabela.x, 16, tk.tabela.y); s.add(lv);
      }
    }
    for (const su of p.susler) {
      if (su.tur === "agac") agac(su.x, su.y, su.r);
      else if (su.tur === "havuz") {
        const h = new THREE.Mesh(new THREE.CylinderGeometry(su.r, su.r, 1.2, 32), new THREE.MeshPhongMaterial({ color: 0x7dd3fc, shininess: 120 }));
        h.position.set(su.x, 0.8, su.y); s.add(h);
      } else if (su.tur === "otopark") {
        s.add(zemin([{ x: su.x - su.r, y: su.y - su.r * 0.55 }, { x: su.x + su.r, y: su.y - su.r * 0.55 }, { x: su.x + su.r, y: su.y + su.r * 0.55 }, { x: su.x - su.r, y: su.y + su.r * 0.55 }], 0.5, 0.2, "#4b4e55"));
        const renk = [0xe5e7eb, 0x111827, 0xdc2626, 0x2563eb, 0x9ca3af, 0xfacc15];
        let i = 0;
        for (let x = su.x - su.r + 12; x < su.x + su.r; x += 8) for (const yy of [su.y - su.r * 0.3, su.y + su.r * 0.3]) {
          if ((i++ * 7) % 5 >= 3) continue;
          const a = new THREE.Mesh(new THREE.BoxGeometry(6, 5, 13), new THREE.MeshLambertMaterial({ color: renk[i % renk.length] }));
          a.position.set(x, 3, yy); a.castShadow = true; s.add(a);
          this.parkKutulari.push({ m: a, ad: renk[i % renk.length] === 0xfacc15 ? "taxi" : ARABA_MODELLERI[(i * 5) % 4]!, aci: yy < su.y ? Math.PI / 2 : -Math.PI / 2 });
        }
      } else if (su.tur === "kubbe") {
        // Camlı kubbeli rotunda (Konya terminalinin ortası)
        const r = su.r, g = new THREE.Group();
        const govde = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.2, r * 1.25, 26, 40), new THREE.MeshLambertMaterial({ color: 0xd6d3cb }));
        govde.position.y = 13;
        const bant = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.21, r * 1.21, 6, 40), new THREE.MeshPhongMaterial({ color: 0x334155, shininess: 90 }));
        bant.position.y = 18;
        const kubbe = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhongMaterial({ color: 0x94a3b8, shininess: 120, specular: 0xffffff, transparent: true, opacity: 0.85 }));
        kubbe.position.y = 26;
        const kaburga = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
        for (let i = 0; i < 12; i++) {
          const k = new THREE.Mesh(new THREE.TorusGeometry(r * 1.002, 0.35, 4, 24, Math.PI / 2), kaburga);
          k.rotation.set(0, (i / 12) * Math.PI * 2, Math.PI / 2); k.position.y = 26; g.add(k);
        }
        const tepe = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 8, 12), new THREE.MeshLambertMaterial({ color: 0xe2e8f0 })); tepe.position.y = 26 + r + 2;
        g.add(govde, bant, kubbe, tepe);
        g.traverse((o) => (o.castShadow = true));
        g.position.set(su.x, 0, su.y); s.add(g);
      } else if (su.tur === "cami") {
        const r = su.r, tas = new THREE.MeshLambertMaterial({ color: 0xd6d3cb }), kursun = new THREE.MeshLambertMaterial({ color: 0x8aa0ad });
        const g = new THREE.Group();
        const k = new THREE.Mesh(new THREE.BoxGeometry(r * 2.2, r * 0.9, r * 2.2), tas); k.position.y = r * 0.45;
        const kub = new THREE.Mesh(new THREE.SphereGeometry(r * 0.8, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), kursun); kub.position.y = r * 0.9;
        g.add(k, kub);
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) { const y = new THREE.Mesh(new THREE.SphereGeometry(r * 0.28, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), kursun); y.position.set(a * r * 0.75, r * 0.9, b * r * 0.75); g.add(y); }
        const min = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.12, r * 0.14, r * 3.2, 10), tas); min.position.set(r * 1.35, r * 1.6, -r * 1.35);
        const kulah = new THREE.Mesh(new THREE.ConeGeometry(r * 0.14, r * 0.7, 10), kursun); kulah.position.set(r * 1.35, r * 3.55, -r * 1.35);
        g.add(min, kulah);
        g.traverse((o) => (o.castShadow = true));
        g.position.set(su.x, 0, su.y); s.add(g);
      }
    }
  }

  private boyalar = new Map<string, THREE.MeshPhongMaterial>();
  /** Yan boya: alt kenardan öne doğru yükselen iki kavisli şerit ve firmanın baş harfleri. */
  private boyaDokusu(renk: string, serit: string, harf: string): THREE.MeshPhongMaterial {
    const anahtar = renk + serit + harf;
    let m = this.boyalar.get(anahtar);
    if (m) return m;
    const W = 512, H = 80, c = document.createElement("canvas");
    c.width = W; c.height = H;
    const x = c.getContext("2d")!;
    const dalga = (y0: number, y1: number, kal: number, stil: string) => {
      x.fillStyle = stil; x.beginPath();
      x.moveTo(0, y0); x.bezierCurveTo(W * 0.35, y0, W * 0.55, y1, W, y1);
      x.lineTo(W, y1 + kal); x.bezierCurveTo(W * 0.55, y1 + kal, W * 0.35, y0 + kal * 1.6, 0, y0 + kal * 1.6);
      x.closePath(); x.fill();
    };
    dalga(H * 0.62, H * 0.2, 9, serit);
    dalga(H * 0.82, H * 0.48, 5, "rgba(255,255,255,.85)");
    x.font = "900 40px system-ui"; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillStyle = "rgba(0,0,0,.25)"; x.fillText(harf, W * 0.3 + 2, H * 0.46 + 2);
    x.fillStyle = "#ffffff"; x.fillText(harf, W * 0.3, H * 0.46);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    m = new THREE.MeshPhongMaterial({ map: t, transparent: true, shininess: 60, polygonOffset: true, polygonOffsetFactor: -2 });
    this.boyalar.set(anahtar, m);
    return m;
  }
  private renk(r: string): THREE.Material {
    let m = this.renkler.get(r);
    if (!m) { m = new THREE.MeshPhongMaterial({ color: r, shininess: 60, specular: 0x555555 }); this.renkler.set(r, m); }
    return m;
  }

  private otobusYap(o: Otobus3D) {
    const g = new THREE.Group();
    const a = BOY / 2;
    // Gövde: yuvarlatılmış kenarlı, eğik ön camlı tek parça
    const govde = new THREE.Mesh(govdeGeometrisi(), this.renk(o.renk));
    g.add(govde);
    // Yan cam bandı ve araları gövde renginde dikmeler
    const cam = new THREE.Mesh(new THREE.BoxGeometry(BOY - 9, 4.3, EN + 0.25), this.ortak.cam); cam.position.set(-1.5, YUK - 3.9, 0);
    g.add(cam);
    for (let x = -a + 6; x < a - 7; x += 6.2) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.7, 4.4, EN + 0.35), this.renk(o.renk)); d.position.set(x, YUK - 3.9, 0); g.add(d); }
    // Ön cam (eğik) ve üstünde güzergâh tabelası
    const onCam = new THREE.Mesh(new THREE.BoxGeometry(0.3, 5.6, EN - 0.8), this.ortak.cam);
    onCam.position.set(a - 0.75, 9.9, 0); onCam.rotation.z = Math.atan2(1.4, 6.0); g.add(onCam);
    const tab = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, EN - 3), this.ortak.tabela); tab.position.set(a - 2.0, YUK - 1.3, 0); tab.rotation.z = onCam.rotation.z; g.add(tab);
    // Arka cam ve motor ızgarası
    const arkaCam = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.2, EN - 3), this.ortak.cam); arkaCam.position.set(-a - 0.55, YUK - 4.2, 0); g.add(arkaCam);
    const izgara = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.2, EN - 4), this.ortak.siyah); izgara.position.set(-a - 0.55, 4.6, 0); g.add(izgara);
    // Sağ ön kapı (camlı, iki kanat çizgisi) ve orta kapı
    for (const [x, gen] of [[a - 4.6, 3.6], [-1, 3.2]] as const) {
      const k = new THREE.Mesh(new THREE.BoxGeometry(gen, 9.6, 0.3), this.ortak.kapiCam); k.position.set(x, 6.9, EN / 2 + 0.02); g.add(k);
      const ara = new THREE.Mesh(new THREE.BoxGeometry(0.25, 9.6, 0.35), this.renk(o.renk)); ara.position.set(x, 6.9, EN / 2 + 0.05); g.add(ara);
    }
    // Firma boyası: yanlarda kavisli şerit ve baş harfler (tek doku, gövdeye yapışık)
    const boya = this.boyaDokusu(o.renk, o.serit, o.harf);
    for (const sg of [-1, 1]) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(BOY - 2, 7.4), boya);
      d.position.set(0, 5.6, sg * (EN / 2 + 0.03)); d.rotation.y = sg > 0 ? 0 : Math.PI;
      if (sg < 0) d.scale.x = -1; // sol yanda da şerit arkadan öne aksın
      g.add(d);
    }
    // Tavan: klima kutusu ve kaçış kapakları
    const klima = new THREE.Mesh(new THREE.BoxGeometry(BOY * 0.24, 1.3, EN - 4), this.ortak.gri); klima.position.set(-3, YUK + 0.55, 0);
    const kapak = new THREE.Mesh(new THREE.BoxGeometry(3, 0.4, 3), this.ortak.gri); kapak.position.set(10, YUK + 0.35, 0);
    g.add(klima, kapak);
    // Kulak tipi aynalar (önde iki yanda, öne sarkık)
    for (const sg of [-1, 1]) {
      const kol = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.4, 0.4), this.ortak.siyah); kol.position.set(a + 0.6, YUK - 2.2, sg * (EN / 2 - 0.4)); kol.rotation.y = sg * -0.5;
      const ayna = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.4, 1.1), this.ortak.siyah); ayna.position.set(a + 1.6, YUK - 3.4, sg * (EN / 2 + 0.3));
      g.add(kol, ayna);
    }
    // Tekerlekler (ön tek, arka çift dingil) ve jantlar
    for (const x of [a - 9, -a + 13, -a + 6.5]) for (const z of [-EN / 2 + 0.3, EN / 2 - 0.3]) {
      const t = new THREE.Mesh(this.ortak.teker, this.ortak.siyah); t.position.set(x, 2.1, z);
      const j = new THREE.Mesh(this.ortak.jant, this.ortak.metal); j.position.set(x, 2.1, z);
      g.add(t, j);
    }
    const far = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    for (const z of [-EN / 2 + 1.6, EN / 2 - 1.6]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.9, 2.4), far); f.position.set(BOY / 2 + 0.75, 4.2, z); g.add(f); }
    const fren = [0, 1].map(() => new THREE.MeshBasicMaterial({ color: 0x7f1d1d }));
    [-EN / 2 + 1.5, EN / 2 - 1.5].forEach((z, i) => { const f = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.5, 1.6), fren[i]); f.position.set(-BOY / 2 - 0.8, 6, z); g.add(f); });
    // Bagaj kapağı (sağ yanda, açılınca yukarı kalkar)
    const bagaj = new THREE.Mesh(new THREE.BoxGeometry(BOY * 0.3, 3.5, 0.4), this.renk(o.renk)); bagaj.position.set(-BOY * 0.03, 4.2, EN / 2 + 0.25); bagaj.visible = false; g.add(bagaj);
    if (o.benim) {
      // Kendi otobüsün: yerde sarı çerçeve
      const sari = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
      for (const [w, d, x, z] of [[BOY + 4, 0.9, 0, EN / 2 + 1.6], [BOY + 4, 0.9, 0, -EN / 2 - 1.6], [0.9, EN + 4, BOY / 2 + 1.6, 0], [0.9, EN + 4, -BOY / 2 - 1.6, 0]] as const) {
        const h = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), sari); h.position.set(x, 0.9, z); g.add(h);
      }
    }
    g.traverse((x) => { if ((x as THREE.Mesh).isMesh) x.castShadow = true; });
    this.sahne.add(g);
    const kayit = { g, fren, bagaj };
    this.otobusler.set(o.id, kayit);
    return kayit;
  }

  kare(k: Kare) {
    const W = this.tuval.clientWidth, H = this.tuval.clientHeight;
    if (this.tuval.width !== Math.round(W * this.r.getPixelRatio()) || this.tuval.height !== Math.round(H * this.r.getPixelRatio())) {
      this.r.setSize(W, H, false); this.kam.aspect = W / Math.max(1, H); this.kam.updateProjectionMatrix();
      // İlk görünüş: otogarın kendisine (bekleme alanı ile cadde arasına) yakından bakar
      if (!this.sigdi) { this.sigdi = true; this.uzak = this.sigdir() * (this.kam.aspect < 1 ? 0.5 : 0.72); this.hedef.set(this.plan.W / 2, 0, (this.plan.bekleme.alan[2]!.y + this.plan.yol.y) / 2 + 20); }
    }
    // Gün ışığı: gece kararır
    const saat = ((this.saatZorla ?? k.saat) / 60) % 24;
    const gun = Math.max(0, Math.min(1, (Math.sin(((saat - 6) / 12) * Math.PI) + 0.25) / 0.6));
    this.gunes.intensity = 0.5 + 1.7 * gun;
    this.gunes.color.setHSL(0.11, 0.35 * (1 - gun), 0.75 + 0.25 * gun);
    this.gok.intensity = 0.9 + 0.3 * gun;
    this.gok.color.set(gun > 0.2 ? 0xdbeafe : 0x93a4c8);
    this.cephe.emissiveIntensity = 0.55 * (1 - gun);
    this.lambalar.color.set(gun < 0.35 ? 0xfff3c4 : 0x475569);
    this.isikKonisi.opacity = 0.09 * Math.max(0, 1 - gun * 1.6);
    this.isikLekesi.opacity = 0.5 * Math.max(0, 1 - gun * 1.6);
    const gokRenk = new THREE.Color(0x1e293b).lerp(new THREE.Color(0x9cc3e6), gun);
    (this.sahne.background as THREE.Color).copy(gokRenk); this.sahne.fog!.color.copy(gokRenk);
    // Hazır araba modelleri yüklenince otoparktaki kutuların yerine geçer
    if (!this.modelIstendi) {
      this.modelIstendi = true;
      modelleriYukle().then((m) => {
        this.modeller = m;
        for (const p of this.parkKutulari) {
          const o = m.get(p.ad)!.clone(); o.scale.setScalar(11 / 15);
          o.position.set(p.m.position.x, 0.7, p.m.position.z); o.rotation.y = p.aci;
          p.m.visible = false; this.sahne.add(o);
        }
      }).catch(() => { /* modeller yüklenemezse kutular kalır */ });
    }
    // Gişe bariyerleri: otobüs yaklaşınca kalkar
    this.bariyerler.forEach((b, i) => { b.rotation.z = (k.giseler?.[i] ?? 0) * Math.PI * 0.47; });
    // Otobüsler
    const var_ = new Set<string>();
    for (const o of k.otobusler) {
      var_.add(o.id);
      const b = this.otobusler.get(o.id) ?? this.otobusYap(o);
      b.g.position.set(o.x, 0, o.y);
      b.g.rotation.y = -o.aci;
      for (const f of b.fren) f.color.setHex(o.geri ? 0xffffff : o.fren ? 0xef4444 : 0x7f1d1d);
      b.bagaj.visible = o.bagaj;
    }
    for (const [id, b] of this.otobusler) if (!var_.has(id)) { this.sahne.remove(b.g); this.otobusler.delete(id); }
    this.bayrakAdim();
    // Peron LED tabelaları: kaldırımda, peronun önünde direk üstünde
    const ledVar = new Set<number>();
    for (const t of k.tabelalar ?? []) {
      const q = this.plan.peronlar[t.peron];
      if (!q) continue;
      ledVar.add(t.peron);
      const metin = t.ust + "|" + t.alt + "|" + t.kirmizi;
      let l = this.ledler.get(t.peron);
      if (!l) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ledDokusu(t.ust, t.alt, t.kirmizi) }));
        sp.scale.set(16, 6, 1); sp.position.set(q.c.x - q.n.x * 4, 20, q.c.y - q.n.y * 4);
        this.sahne.add(sp); l = { s: sp, metin }; this.ledler.set(t.peron, l);
      } else if (l.metin !== metin) {
        const mm = l.s.material as THREE.SpriteMaterial; mm.map?.dispose(); mm.map = ledDokusu(t.ust, t.alt, t.kirmizi); mm.needsUpdate = true; l.metin = metin;
      }
    }
    for (const [no, l] of this.ledler) if (!ledVar.has(no)) { this.sahne.remove(l.s); (l.s.material as THREE.SpriteMaterial).map?.dispose(); this.ledler.delete(no); }
    // Yolcular
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), bir = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
    const n = Math.min(400, k.kisiler.length);
    for (let i = 0; i < n; i++) {
      const x = k.kisiler[i]!;
      const zip = x.yuruyor ? Math.abs(Math.sin(x.adim)) * 0.6 : 0;
      q.setFromEuler(e.set(0, -x.aci, 0));
      m.compose(v.set(x.x, 1.6 + 1.5 + zip, x.y), q, bir); this.kisiGovde.setMatrixAt(i, m);
      this.kisiGovde.setColorAt(i, c.set(x.renk));
      m.compose(v.set(x.x, 6.4 + zip, x.y), q, bir); this.kisiBas.setMatrixAt(i, m);
    }
    this.kisiGovde.count = this.kisiBas.count = n;
    this.kisiGovde.instanceMatrix.needsUpdate = this.kisiBas.instanceMatrix.needsUpdate = true;
    if (this.kisiGovde.instanceColor) this.kisiGovde.instanceColor.needsUpdate = true;
    const na = Math.min(30, k.arabalar.length);
    if (this.modeller) {
      // Hazır modellerle: her araba kendi modelini alır (taksi sarı taksi, diğerleri renge göre)
      for (let i = 0; i < na; i++) {
        const a = k.arabalar[i]!;
        const ad: ModelAdi = a.renk.toLowerCase() === "#facc15" ? "taxi" : ARABA_MODELLERI[parseInt(a.renk.slice(1, 3), 16) % ARABA_MODELLERI.length]!;
        let y = this.yolArabalari[i];
        if (!y || y.ad !== ad) { if (y) this.sahne.remove(y.o); y = { ad, o: this.modeller.get(ad)!.clone() }; this.yolArabalari[i] = y; this.sahne.add(y.o); }
        y.o.visible = true; y.o.position.set(a.x, 0.7, a.y); y.o.rotation.y = -a.aci;
      }
      for (let i = na; i < this.yolArabalari.length; i++) this.yolArabalari[i]!.o.visible = false;
      this.arabaM.count = 0;
    } else for (let i = 0; i < na; i++) {
      const a = k.arabalar[i]!;
      m.compose(v.set(a.x, 3.6, a.y), q.setFromEuler(e.set(0, -a.aci, 0)), bir); this.arabaM.setMatrixAt(i, m);
      this.arabaM.setColorAt(i, c.set(a.renk));
    }
    if (!this.modeller) this.arabaM.count = na;
    this.arabaM.instanceMatrix.needsUpdate = true;
    if (this.arabaM.instanceColor) this.arabaM.instanceColor.needsUpdate = true;
    // Kamera
    this.uzak = Math.max(70, Math.min(this.enUzak, this.uzak));
    this.egim = Math.max(0.35, Math.min(1.35, this.egim));
    const yatay = Math.cos(this.egim) * this.uzak;
    this.kam.position.set(this.hedef.x + Math.sin(this.yon) * yatay, Math.sin(this.egim) * this.uzak, this.hedef.z + Math.cos(this.yon) * yatay);
    this.kam.lookAt(this.hedef);
    this.r.render(this.sahne, this.kam);
  }

  /** Bayrak kumaşı: Verlet tümlemesi (konum - önceki konum = hız), rüzgâr + yerçekimi, mesafe kısıtları. */
  private bayrakAdim() {
    const t = performance.now() / 1000;
    const dx = 1 / (BX - 1), dy = 1 / (BY - 1);
    for (const b of this.bayraklar) {
      const { p, o } = b, sx = b.w * dx, sy = b.h * dy;
      for (let k = 0; k < p.length; k += 3) {
        const i = (k / 3) % BX, j = Math.floor(k / 3 / BX);
        if (i === 0) continue;
        const ruzgar = 0.05 + 0.03 * Math.sin(t * 1.3 + j * 0.4) + 0.02 * Math.sin(t * 3.1 + i);
        for (let a = 0; a < 3; a++) {
          const v = (p[k + a]! - o[k + a]!) * 0.97;
          o[k + a] = p[k + a]!;
          p[k + a] = p[k + a]! + v + (a === 0 ? ruzgar : a === 1 ? -0.035 : 0.025 * Math.sin(t * 2.3 + i * 0.7 + j));
        }
      }
      for (let it = 0; it < 4; it++) {
        const kisit = (k1: number, k2: number, L: number) => {
          const ex = p[k2]! - p[k1]!, ey = p[k2 + 1]! - p[k1 + 1]!, ez = p[k2 + 2]! - p[k1 + 2]!;
          const d = Math.hypot(ex, ey, ez) || 1, f = (d - L) / d / 2;
          const i1 = (k1 / 3) % BX === 0, i2 = (k2 / 3) % BX === 0;
          const w1 = i1 ? 0 : i2 ? 2 : 1, w2 = i2 ? 0 : i1 ? 2 : 1;
          p[k1] = p[k1]! + ex * f * w1; p[k1 + 1] = p[k1 + 1]! + ey * f * w1; p[k1 + 2] = p[k1 + 2]! + ez * f * w1;
          p[k2] = p[k2]! - ex * f * w2; p[k2 + 1] = p[k2 + 1]! - ey * f * w2; p[k2 + 2] = p[k2 + 2]! - ez * f * w2;
        };
        for (let j = 0; j < BY; j++) for (let i = 0; i < BX; i++) {
          const k = (j * BX + i) * 3;
          if (i + 1 < BX) kisit(k, k + 3, sx);
          if (j + 1 < BY) kisit(k, k + BX * 3, sy);
        }
        // Direğe bağlı sütun yerinde kalır
        for (let j = 0; j < BY; j++) { const k = j * BX * 3; p[k] = b.ust.x; p[k + 1] = b.ust.y - j * sy; p[k + 2] = b.ust.z; }
      }
      const pos = b.geo.attributes.position as THREE.BufferAttribute;
      (pos.array as Float32Array).set(p); pos.needsUpdate = true; b.geo.computeVertexNormals();
    }
  }

  /** Ekrandaki kaydırmayı yere göre çevirip hedefi taşır. */
  kaydir(dx: number, dy: number) {
    const o = this.uzak / Math.max(1, this.tuval.clientHeight) * 0.9;
    const s = Math.sin(this.yon), c = Math.cos(this.yon);
    this.hedef.x -= (dx * c - dy * s * 0) * o + dy * s * o;
    this.hedef.z -= (-dx * s) * o + dy * c * o;
    const p = this.plan;
    this.hedef.x = Math.max(-100, Math.min(p.W + 100, this.hedef.x));
    this.hedef.z = Math.max(-100, Math.min(p.H + 100, this.hedef.z));
  }

  birak() {
    this.r.dispose();
    this.sahne.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
  }
}

export function webglVar(): boolean {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}
