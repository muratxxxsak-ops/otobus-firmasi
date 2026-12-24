// Otogar sahnesinin 3D çizimi (Three.js). Plan ve hareket mantığı OtogarSahnesi'nde kalır;
// burası her karede gelen anlık durumu (otobüs, yolcu, araba konumları) üç boyutlu çizer.
// Plan birimi: otobüs boyu 48 ≈ 12 m, yani 1 birim ≈ 25 cm. Plan (x, y) → sahne (x, z).
import * as THREE from "three";
import type { OtogarPlani, PlanNokta } from "@otobus/sim-core";

export interface Otobus3D { id: string; x: number; y: number; aci: number; renk: string; serit: string; harf: string; benim: boolean; fren: boolean; geri: boolean; bagaj: boolean }
export interface Kisi3D { x: number; y: number; aci: number; renk: string; yuruyor: boolean; adim: number }
export interface Araba3D { x: number; y: number; aci: number; renk: string }
export interface Kare { otobusler: Otobus3D[]; kisiler: Kisi3D[]; arabalar: Araba3D[]; saat: number; /** Gişe bariyerlerinin açıklığı 0-1. */ giseler?: number[] }

const BOY = 48, EN = 12, YUK = 14;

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
    teker: new THREE.CylinderGeometry(2.1, 2.1, 1.6, 14).rotateX(Math.PI / 2),
    siyah: new THREE.MeshLambertMaterial({ color: 0x111827 }),
    cam: new THREE.MeshPhongMaterial({ color: 0x0f172a, shininess: 90, specular: 0x88aacc }),
    gri: new THREE.MeshLambertMaterial({ color: 0xd1d5db }),
  };
  private renkler = new Map<string, THREE.Material>();
  private cephe = new THREE.MeshPhongMaterial({ color: 0x7fa9c4, shininess: 80, specular: 0xffffff, emissive: 0xfde68a, emissiveIntensity: 0 });
  private bariyerler: THREE.Group[] = [];
  private lambalar: THREE.MeshBasicMaterial = new THREE.MeshBasicMaterial({ color: 0x475569 });
  /** Test ve tanıtım için saat zorlanabilir (dakika). */
  saatZorla: number | null = null;
  /** Kamera: hedef nokta, uzaklık, yön ve eğim. */
  hedef = new THREE.Vector3();
  private sigdi = false;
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
    for (const a of p.avlular) s.add(zemin(a, 0.6, 0.1, "#3a3d43"));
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
      const acik = p.giseler.map((g) => g.x).sort((a, b) => a - b);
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

  private renk(r: string): THREE.Material {
    let m = this.renkler.get(r);
    if (!m) { m = new THREE.MeshPhongMaterial({ color: r, shininess: 60, specular: 0x555555 }); this.renkler.set(r, m); }
    return m;
  }

  private otobusYap(o: Otobus3D) {
    const g = new THREE.Group();
    const govde = new THREE.Mesh(new THREE.BoxGeometry(BOY, YUK - 3, EN), this.renk(o.renk));
    govde.position.y = (YUK - 3) / 2 + 2.2;
    // Yan ve ön camlar: gövdenin üst bandı boyunca koyu cam
    const cam = new THREE.Mesh(new THREE.BoxGeometry(BOY - 6, 4.2, EN + 0.2), this.ortak.cam); cam.position.set(1, YUK - 3.6, 0);
    const on = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, EN - 1.4), this.ortak.cam); on.position.set(BOY / 2 + 0.05, YUK - 5.5, 0);
    const serit = new THREE.Mesh(new THREE.BoxGeometry(BOY - 10, 1.2, EN + 0.25), this.renk(o.serit)); serit.position.set(-1, 5.5, 0);
    const klima = new THREE.Mesh(new THREE.BoxGeometry(BOY * 0.26, 1.4, EN - 4), this.ortak.gri); klima.position.set(-2, YUK - 0.1, 0);
    g.add(govde, cam, on, serit, klima);
    // Yan yazı: firmanın baş harfleri
    const yazi = new THREE.MeshBasicMaterial({ map: yaziDokusu(o.harf, 128, 64, "#ffffff", "rgba(0,0,0,0)", "900 46px system-ui"), transparent: true });
    for (const sg of [-1, 1]) { const y = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), yazi); y.position.set(-BOY * 0.25, 8, sg * (EN / 2 + 0.15)); y.rotation.y = sg > 0 ? 0 : Math.PI; g.add(y); }
    for (const x of [BOY * 0.32, -BOY * 0.2, -BOY * 0.34]) for (const z of [-EN / 2 + 0.5, EN / 2 - 0.5]) { const t = new THREE.Mesh(this.ortak.teker, this.ortak.siyah); t.position.set(x, 2.1, z); g.add(t); }
    const far = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    for (const z of [-EN / 2 + 1.8, EN / 2 - 1.8]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, 2), far); f.position.set(BOY / 2 + 0.1, 4, z); g.add(f); }
    const fren = [0, 1].map(() => new THREE.MeshBasicMaterial({ color: 0x7f1d1d }));
    [-EN / 2 + 1.5, EN / 2 - 1.5].forEach((z, i) => { const f = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.5, 1.6), fren[i]); f.position.set(-BOY / 2 - 0.1, 6, z); g.add(f); });
    // Bagaj kapağı (sağ yanda, açılınca yukarı kalkar)
    const bagaj = new THREE.Mesh(new THREE.BoxGeometry(BOY * 0.3, 3.5, 0.4), this.renk(o.renk)); bagaj.position.set(-BOY * 0.03, 5, EN / 2 + 0.3); bagaj.visible = false; g.add(bagaj);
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
      if (!this.sigdi) { this.sigdi = true; this.uzak = this.sigdir(); }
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
    const gokRenk = new THREE.Color(0x1e293b).lerp(new THREE.Color(0x9cc3e6), gun);
    (this.sahne.background as THREE.Color).copy(gokRenk); this.sahne.fog!.color.copy(gokRenk);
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
    for (let i = 0; i < na; i++) {
      const a = k.arabalar[i]!;
      m.compose(v.set(a.x, 3.6, a.y), q.setFromEuler(e.set(0, -a.aci, 0)), bir); this.arabaM.setMatrixAt(i, m);
      this.arabaM.setColorAt(i, c.set(a.renk));
    }
    this.arabaM.count = na;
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
