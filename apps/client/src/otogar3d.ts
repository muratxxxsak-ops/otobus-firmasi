// Otogar sahnesinin 3D çizimi (Three.js). Plan ve hareket mantığı OtogarSahnesi'nde kalır;
// burası her karede gelen anlık durumu (otobüs, yolcu, araba konumları) üç boyutlu çizer.
// Plan birimi: otobüs boyu 48 ≈ 12 m, yani 1 birim ≈ 25 cm. Plan (x, y) → sahne (x, z).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { OtogarPlani, PlanNokta } from "@otobus/sim-core";
import { esnafYerleri } from "./esnaf";
import { asfaltNormal, cepheDokulari, Gok, Guvercinler, jantDokusu, ortamHaritasi, Parcaciklar, Parlamalar, suNormal } from "./otogar3dEfekt";
import { bayrakCiz, kaldirimAcikliklari, zeminBilgisi, zeminCiz } from "./zemin";

const BX = 10, BY = 7;

export interface Otobus3D { id: string; x: number; y: number; aci: number; renk: string; serit: string; harf: string; benim: boolean; fren: boolean; geri: boolean; bagaj: boolean; /** 2+2, 2+1, 1+1, cift-katli */ tip?: string }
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
    sar.traverse((o) => {
      const me = o as THREE.Mesh;
      if (!me.isMesh) return;
      me.castShadow = true;
      // Kaporta biraz parlasın (ortam haritasını yansıtır)
      const mm = me.material as THREE.MeshStandardMaterial;
      if (mm.isMeshStandardMaterial) { mm.roughness = 0.42; mm.metalness = 0.15; mm.envMapIntensity = 0.8; }
    });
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

/** Otobüsün durağan parçaları malzeme yuvasına göre tek geometride birleşir: otobüs başına az çizim çağrısı. */
type Yuva = "boya" | "cam" | "kapiCam" | "siyah" | "gri" | "tabela" | "far" | "desen" | "teker";
interface OtobusKaydi {
  g: THREE.Group; govdeG: THREE.Group; fren: THREE.MeshBasicMaterial; bagaj: THREE.Mesh; jantlar: THREE.Mesh[];
  /** Önceki karedeki yer ve yön; hız, ivme, gövde yalpası (öne) ve yatışı (yana), teker açısı, duman sayacı. */
  x: number; y: number; aci: number; v: number; ivme: number; yalpa: number; yatis: number; teker: number; duman: number;
}
const TEKER_YERLERI: [number, number][] = [];
/** Far (önde) ve stop lambası (arkada) parlama noktaları: x, y, z, ön mü. */
const PARLAMA_YERLERI: [number, number, number, boolean][] = [
  [BOY / 2 + 1.2, 4.2, -EN / 2 + 1.6, true], [BOY / 2 + 1.2, 4.2, EN / 2 - 1.6, true],
  [-BOY / 2 - 1.1, 6, -EN / 2 + 1.5, false], [-BOY / 2 - 1.1, 6, EN / 2 - 1.5, false],
];
for (const x of [BOY / 2 - 9, -BOY / 2 + 13, -BOY / 2 + 6.5]) for (const z of [-EN / 2 + 0.3, EN / 2 - 0.3]) TEKER_YERLERI.push([x, z]);
let kalip: Map<Yuva, THREE.BufferGeometry> | null = null;
function otobusKalibi(): Map<Yuva, THREE.BufferGeometry> {
  if (kalip) return kalip;
  const l = new Map<Yuva, THREE.BufferGeometry[]>();
  const ekle = (y: Yuva, g: THREE.BufferGeometry, x = 0, yy = 0, z = 0, rz = 0, ry = 0) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, yy, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz)), new THREE.Vector3(1, 1, 1));
    const gg = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m);
    for (const ad of Object.keys(gg.attributes)) if (ad !== "position" && ad !== "normal" && ad !== "uv") gg.deleteAttribute(ad);
    gg.clearGroups();
    (l.get(y) ?? l.set(y, []).get(y)!).push(gg);
  };
  const a = BOY / 2;
  ekle("boya", govdeGeometrisi());
  ekle("cam", new THREE.BoxGeometry(BOY - 9, 4.3, EN + 0.25), -1.5, YUK - 3.9, 0);
  for (let x = -a + 6; x < a - 7; x += 6.2) ekle("boya", new THREE.BoxGeometry(0.7, 4.4, EN + 0.35), x, YUK - 3.9, 0);
  const egik = Math.atan2(1.4, 6.0);
  ekle("cam", new THREE.BoxGeometry(0.3, 5.6, EN - 0.8), a - 0.75, 9.9, 0, egik);
  ekle("tabela", new THREE.BoxGeometry(0.3, 0.9, EN - 3), a - 2.0, YUK - 1.3, 0, egik);
  ekle("cam", new THREE.BoxGeometry(0.3, 3.2, EN - 3), -a - 0.55, YUK - 4.2, 0);
  ekle("siyah", new THREE.BoxGeometry(0.3, 2.2, EN - 4), -a - 0.55, 4.6, 0);
  for (const [x, gen] of [[a - 4.6, 3.6], [-1, 3.2]] as const) {
    ekle("kapiCam", new THREE.BoxGeometry(gen, 9.6, 0.3), x, 6.9, EN / 2 + 0.02);
    ekle("boya", new THREE.BoxGeometry(0.25, 9.6, 0.35), x, 6.9, EN / 2 + 0.05);
  }
  // Firma boyası: dokunun üst yarısı sağ yan, alt yarısı sol yan
  for (const sg of [1, -1]) {
    const p = new THREE.PlaneGeometry(BOY - 2, 7.4), uv = p.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 0.5 + (sg > 0 ? 0.5 : 0));
    ekle("desen", p, 0, 5.6, sg * (EN / 2 + 0.03), 0, sg > 0 ? 0 : Math.PI);
  }
  ekle("gri", new THREE.BoxGeometry(BOY * 0.24, 1.3, EN - 4), -3, YUK + 0.55, 0);
  ekle("gri", new THREE.BoxGeometry(3, 0.4, 3), 10, YUK + 0.35, 0);
  for (const sg of [-1, 1]) {
    ekle("siyah", new THREE.BoxGeometry(2.4, 0.4, 0.4), a + 0.6, YUK - 2.2, sg * (EN / 2 - 0.4), 0, sg * -0.5);
    ekle("siyah", new THREE.BoxGeometry(0.5, 2.4, 1.1), a + 1.6, YUK - 3.4, sg * (EN / 2 + 0.3));
  }
  const teker = new THREE.CylinderGeometry(2.1, 2.1, 1.6, 18).rotateX(Math.PI / 2);
  for (const [x, z] of TEKER_YERLERI) ekle("teker", teker, x, 2.1, z);
  for (const z of [-EN / 2 + 1.6, EN / 2 - 1.6]) ekle("far", new THREE.BoxGeometry(0.4, 0.9, 2.4), BOY / 2 + 0.75, 4.2, z);
  kalip = new Map([...l].map(([y, gs]) => [y, mergeGeometries(gs)!] as const));
  return kalip;
}

/** Peron numarası: koyu yuvarlak üstünde sarı rakam (2D ile aynı). */
function peronNoDokusu(no: number): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d")!;
  x.fillStyle = "rgba(15,23,42,.8)"; x.beginPath(); x.arc(32, 32, 30, 0, Math.PI * 2); x.fill();
  x.fillStyle = "#facc15"; x.font = "800 38px system-ui"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(no), 32, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** Blender'da kodla kurulan otobüs (public/modeller/otobus.glb, tools/model/otobus.py): yüklenince kalıbın gövde,
 *  cam, teker parçaları onunla değişir; firma boyası dokusu, tabela ve far yuvaları aynı kalır. */
let glbKalip: Map<Yuva, THREE.BufferGeometry> | null = null;
let glbSoz: Promise<void> | null = null;
function glbOtobusYukle(): Promise<void> {
  if (glbSoz) return glbSoz;
  const y = new GLTFLoader(); y.setMeshoptDecoder(MeshoptDecoder);
  const YUVA: Record<string, Yuva | null> = { govde: "boya", cam: "cam", teker: "teker", jant: "gri", far: "far", stop: "siyah", metal: "gri", koyu: "siyah" };
  glbSoz = y.loadAsync((import.meta.env.BASE_URL ?? "/") + "modeller/otobus.glb").then((g) => {
    g.scene.updateMatrixWorld(true);
    const l = new Map<Yuva, THREE.BufferGeometry[]>();
    g.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const yuva = YUVA[(mats[0]?.name ?? "").toLowerCase()] ?? "gri";
      if (!yuva) return;
      // Sıkıştırılmış (tamsayı) öznitelikleri düz sayıya çevir, dünya konumuna taşı
      const kaynak = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
      const ng = new THREE.BufferGeometry();
      for (const ad of ["position", "normal", "uv"] as const) {
        const a = kaynak.getAttribute(ad) as THREE.BufferAttribute | undefined;
        const k = ad === "uv" ? 2 : 3, n = kaynak.getAttribute("position").count, arr = new Float32Array(n * k);
        if (a) for (let i = 0; i < n; i++) { arr[i * k] = a.getX(i); arr[i * k + 1] = a.getY(i); if (k === 3) arr[i * k + 2] = a.getZ(i); }
        ng.setAttribute(ad, new THREE.BufferAttribute(arr, k));
      }
      ng.applyMatrix4(m.matrixWorld);
      if (!kaynak.getAttribute("normal")) ng.computeVertexNormals();
      (l.get(yuva) ?? l.set(yuva, []).get(yuva)!).push(ng);
    });
    const eski = otobusKalibi();
    const yeni = new Map<Yuva, THREE.BufferGeometry>();
    for (const [yv, gs] of l) { const mg = mergeGeometries(gs); if (mg) yeni.set(yv, mg); }
    for (const yv of ["desen", "tabela", "kapiCam"] as Yuva[]) { const e = eski.get(yv); if (e && yv !== "kapiCam") yeni.set(yv, e); }
    if (yeni.get("boya") && yeni.get("teker")) glbKalip = yeni;
  }).catch((e) => { console.warn("otobüs modeli yüklenemedi, kalıp kullanılıyor", e); });
  return glbSoz;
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
  const m = new THREE.Mesh(g, typeof renk === "string" ? yerMalzemesi(renk) : renk);
  m.receiveShadow = true; m.castShadow = h > 1;
  return m;
}
/** Yer malzemesi: mat PBR, koddan üretilmiş pürüz / çatlak normal haritası (dünya UV'si, 24 birimde bir tekrar). */
function yerMalzemesi(renk: string | number, normalGuc = 0.6): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: renk, roughness: 0.92, metalness: 0, envMapIntensity: 0.3 });
  if (normalGuc > 0) { const n = asfaltNormal(); n.repeat.set(1 / 24, 1 / 24); m.normalMap = n; m.normalScale.set(normalGuc, normalGuc); }
  return m;
}
function icindeMi(q: PlanNokta, c: PlanNokta[]): boolean {
  let ic = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) { const a = c[i]!, b = c[j]!; if (a.y > q.y !== b.y > q.y && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) ic = !ic; }
  return ic;
}
/** Cadde lambası direği gişe ağzına, taksi cebine ya da meydana düşmesin. */
function caddeLambasi(p: OtogarPlani, x: number): boolean {
  const y = p.yol.y - p.yol.genislik / 2 - 6;
  if (kaldirimAcikliklari(p).some((a) => Math.abs(a - x) < 24)) return false;
  return ![...(p.meydanlar ?? []), ...(p.taksiYollari ?? [])].some((m) => icindeMi({ x, y }, m) || icindeMi({ x, y: y - 8 }, m));
}
/** Çokgenin dönme yönü: dış normal (-dy, dx) ise 1, değilse -1. */
function poligonYonu(p: PlanNokta[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[i]!, r = p[(i + 1) % p.length]!; a += q.x * r.y - r.x * q.y; }
  return a > 0 ? -1 : 1;
}
/** Çokgeni d kadar dışa genişletir (köşe normallerinin ortalamasıyla). */
function disaKaydir(p: PlanNokta[], d: number): PlanNokta[] {
  const y = poligonYonu(p), n = p.length;
  return p.map((q, i) => {
    const a = p[(i - 1 + n) % n]!, b = p[(i + 1) % n]!;
    const n1 = norm(-(q.y - a.y), q.x - a.x), n2 = norm(-(b.y - q.y), b.x - q.x);
    let mx = n1.x + n2.x, my = n1.y + n2.y; const L = Math.hypot(mx, my) || 1; mx /= L; my /= L;
    const k = Math.max(0.5, mx * n1.x + my * n1.y);
    return { x: q.x + (mx * d * y) / k, y: q.y + (my * d * y) / k };
  });
}
function norm(x: number, y: number) { const L = Math.hypot(x, y) || 1; return { x: x / L, y: y / L }; }
/** Aynı geometriden çok kopya: tek çizim çağrısı. */
function kopyalar(geo: THREE.BufferGeometry, mat: THREE.Material, matrisler: THREE.Matrix4[], golge = false): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, matrisler.length));
  matrisler.forEach((x, i) => m.setMatrixAt(i, x));
  m.count = matrisler.length; m.castShadow = golge; m.receiveShadow = true;
  m.computeBoundingSphere();
  return m;
}
const yerde = (x: number, y: number, z: number, aci = 0) => new THREE.Matrix4().makeRotationY(aci).setPosition(x, y, z);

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
  private otobusler = new Map<string, OtobusKaydi>();
  private kisiGovde: THREE.InstancedMesh;
  private kisiBas: THREE.InstancedMesh;
  private arabaM: THREE.InstancedMesh;
  // PBR malzemeler: kaporta parlak, lastik mat, camlar ve metaller ortam haritasını yansıtır
  private ortak = {
    altin: new THREE.MeshStandardMaterial({ color: 0xd4a017, metalness: 0.9, roughness: 0.3 }),
    jant: new THREE.CylinderGeometry(1.25, 1.25, 1.75, 14).rotateX(Math.PI / 2),
    jantM: new THREE.MeshStandardMaterial({ map: jantDokusu(), metalness: 0.9, roughness: 0.3 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.28 }),
    kapiCam: new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.08 }),
    tabela: new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    siyah: new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.92, metalness: 0 }),
    cam: new THREE.MeshStandardMaterial({ color: 0x0b1324, metalness: 0.75, roughness: 0.06 }),
    gri: new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.5, metalness: 0.3 }),
    sari: new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
  };
  /** Ön farlar: bütün otobüslerde ortak; gece parlar. */
  private farM = new THREE.MeshBasicMaterial({ color: 0xd8d4c0 });
  private renkler = new Map<string, THREE.Material>();
  private cepheD = cepheDokulari();
  /** Cam cephe: gündüz gökyüzünü yansıtan cam, gece pencereleri yanar (emissiveMap). */
  private cephe = new THREE.MeshStandardMaterial({ color: 0xffffff, map: this.cepheD.map, metalness: 0.55, roughness: 0.16, emissive: 0xffffff, emissiveMap: this.cepheD.isik, emissiveIntensity: 0 });
  private gokK = new Gok(60);
  private parcacik = new Parcaciklar(190);
  private parla = new Parlamalar(240);
  private guvercin: Guvercinler | null = null;
  private suMalzemeleri: THREE.MeshStandardMaterial[] = [];
  private buharYeri: THREE.Vector3[] = [];
  private buharSay = 0;
  private sonKare = 0;
  private gunesYon = new THREE.Vector3();
  /** Gece yanan yüzeyler (emissive): malzeme ve gece gücü. */
  private geceIsiklari: { m: THREE.MeshStandardMaterial; guc: number }[] = [];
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
    // Uzak pus: ufuk rengine karışır (gökyüzüyle dikişsiz ufuk)
    this.sahne.fog = new THREE.Fog(0x9cc3e6, 1400, 3600);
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
    // Ortam haritası (bir kez): öğle gökyüzü; PBR yüzeyler bunu yansıtır
    this.gunesYon.copy(this.gunes.position).sub(this.gunes.target.position).normalize();
    try { this.sahne.environment = ortamHaritasi(this.r, this.gunesYon); } catch { /* ortam haritası yapılamazsa düz ışık kalır */ }
    this.sahne.add(this.gokK.mesh, this.parcacik.points, this.parla.points);
    const mey = plan.meydanlar?.[0];
    if (mey && mey.length > 2) { this.guvercin = new Guvercinler(mey, 0.75, 16); this.sahne.add(this.guvercin.mesh); }
    // Yolcular ve arabalar: tek çizimde yüzlerce kopya
    this.kisiGovde = new THREE.InstancedMesh(new THREE.CapsuleGeometry(1.2, 3, 3, 8), new THREE.MeshLambertMaterial(), 400);
    this.kisiBas = new THREE.InstancedMesh(new THREE.SphereGeometry(1.05, 10, 8), new THREE.MeshLambertMaterial({ color: 0xe0b48a }), 400);
    this.arabaM = new THREE.InstancedMesh(new THREE.BoxGeometry(16, 5.5, 7), new THREE.MeshStandardMaterial({ metalness: 0.3, roughness: 0.35 }), 30);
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
    { const l: THREE.Matrix4[] = []; for (let x = -400; x < p.W + 400; x += 18) l.push(yerde(x, 0.75, p.yol.y)); s.add(kopyalar(new THREE.PlaneGeometry(10, 0.9).rotateX(-Math.PI / 2), cizgi, l)); }
    // Avlu zemini: 2D ile aynı çizim (çimen, bordürlü asfalt yollar, şerit çizgileri, meydan) doku olarak
    {
      const yolUst = p.yol.y - p.yol.genislik / 2, olcek = 2;
      const zc = document.createElement("canvas"); zc.width = Math.ceil(p.W * olcek); zc.height = Math.ceil(yolUst * olcek);
      const x = zc.getContext("2d")!; x.scale(olcek, olcek); zeminCiz(x, p);
      const t = new THREE.CanvasTexture(zc); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const g = new THREE.PlaneGeometry(p.W, yolUst).rotateX(-Math.PI / 2);
      const n = asfaltNormal().clone(); n.repeat.set(p.W / 24, yolUst / 24);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9, metalness: 0, normalMap: n, normalScale: new THREE.Vector2(0.7, 0.7), envMapIntensity: 0.3 }));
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
      if (xs.length) s.add(kopyalar(new THREE.PlaneGeometry(0.9, boy).rotateX(-Math.PI / 2), cz, xs.map((x) => yerde(x, 0.8, p.bekleme.yerler[0]!.y))));
    }
    // Peron çizgileri ve numaraları
    const beyaz = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
    const peronCizgi: THREE.Matrix4[] = [];
    for (const q of p.peronlar) {
      const u = BOY + 8, tx = -q.n.y, ty = q.n.x;
      for (const sg of [-1, 1]) peronCizgi.push(yerde(q.c.x + tx * 10.5 * sg + q.n.x * u / 2, 0.8, q.c.y + ty * 10.5 * sg + q.n.y * u / 2, -Math.atan2(q.n.y, q.n.x)));
      const no = new THREE.Sprite(new THREE.SpriteMaterial({ map: peronNoDokusu(q.no), transparent: true, alphaTest: 0.05, depthWrite: false }));
      no.scale.set(10, 10, 1);
      no.position.set(q.c.x + q.n.x * (u + 7), 3, q.c.y + q.n.y * (u + 7));
      s.add(no);
    }
    if (peronCizgi.length) s.add(kopyalar(new THREE.PlaneGeometry(BOY + 8, 0.9).rotateX(-Math.PI / 2), beyaz, peronCizgi));
    // Kaldırım (yüksek bordür) ve üstünde direkli saçak
    const sacak = new THREE.MeshLambertMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide });
    const direk = new THREE.CylinderGeometry(0.6, 0.6, 22, 8);
    const direkM = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.35 });
    const direkler: THREE.Matrix4[] = [];
    for (const k of p.kaldirimlar) {
      s.add(zemin(k, 0, 1.6, "#c8c3b8"));
      const ust = zemin(k, 22, 0.8, sacak); ust.castShadow = true; s.add(ust);
      // Direkler: kaldırımın avluya bakan kenarı boyunca
      for (let i = 0; i < k.length; i++) {
        const a = k[i]!, b = k[(i + 1) % k.length]!, L = Math.hypot(b.x - a.x, b.y - a.y);
        for (let t = 20; t < L - 10; t += 42) {
          direkler.push(yerde(a.x + (b.x - a.x) * t / L, 11, a.y + (b.y - a.y) * t / L));
        }
      }
    }
    if (direkler.length) s.add(kopyalar(direk, direkM, direkler, true));
    // Bina: taş kaide, cam cephe (alüminyum dikmeler ve kat bandı), taşan saçaklı, yivli metal çatı
    const cephe = this.cephe;
    const tasM = yerMalzemesi("#d6d0c4", 0.4), alinM = yerMalzemesi("#f1ede4", 0);
    const dikmeM = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.3 });
    const catiM = new THREE.MeshStandardMaterial({ color: p.catiRenk ?? "#e7e5e4", metalness: 0.35, roughness: 0.45 });
    const yivM = new THREE.MeshStandardMaterial({ color: new THREE.Color(p.catiRenk ?? "#e7e5e4").multiplyScalar(0.78), metalness: 0.4, roughness: 0.4 });
    const dikmeler: THREE.Matrix4[] = [], bantlar: THREE.Matrix4[] = [], yivler: THREE.Matrix4[] = [];
    const q4 = new THREE.Quaternion(), yukari = new THREE.Vector3(0, 1, 0), bir = new THREE.Vector3(1, 1, 1);
    for (const b of p.binalar) {
      s.add(zemin(b, 0, 3, tasM));
      s.add(zemin(b, 3, 23, cephe));
      s.add(zemin(disaKaydir(b, 0.4), 26, 7, alinM));
      // Çatı: her yandan 5 birim taşar, kenarı pahlı
      const cati = disaKaydir(b, 5);
      const cg = new THREE.ExtrudeGeometry(sekil(cati), { depth: 2.4, bevelEnabled: true, bevelThickness: 1, bevelSize: 1.2, bevelSegments: 2 });
      cg.rotateX(Math.PI / 2); cg.translate(0, 33 + 2.4 + 1, 0);
      const cm = new THREE.Mesh(cg, catiM); cm.castShadow = true; cm.receiveShadow = true; s.add(cm);
      const alan = Math.abs(b.reduce((t, q, i) => { const r = b[(i + 1) % b.length]!; return t + q.x * r.y - r.x * q.y; }, 0) / 2);
      for (let i = 0; i < b.length; i++) {
        const a = b[i]!, c = b[(i + 1) % b.length]!, L = Math.hypot(c.x - a.x, c.y - a.y);
        if (L < 0.5) continue;
        const aci = -Math.atan2(c.y - a.y, c.x - a.x);
        q4.setFromAxisAngle(yukari, aci);
        // Dikmeler her ~6 birimde (cam panel), kat bandı kenar boyunca
        for (let t = 0; t < L; t += 6) {
          dikmeler.push(new THREE.Matrix4().compose(new THREE.Vector3(a.x + (c.x - a.x) * t / L, 14.5, a.y + (c.y - a.y) * t / L), q4, bir));
        }
        bantlar.push(new THREE.Matrix4().compose(new THREE.Vector3((a.x + c.x) / 2, 14.5, (a.y + c.y) / 2), q4, new THREE.Vector3(L + 0.6, 1, 1)));
        // Çatı yivleri: kenara dik, saçaktan içeri
        const ic = Math.min(14, Math.sqrt(alan) * 0.3);
        const nx = -(c.y - a.y) / L, ny = (c.x - a.x) / L, dis = poligonYonu(b);
        for (let t = 2; t < L; t += 4) {
          const x = a.x + (c.x - a.x) * t / L - nx * dis * (ic / 2 - 4), y = a.y + (c.y - a.y) * t / L - ny * dis * (ic / 2 - 4);
          yivler.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 37.2, y), q4, new THREE.Vector3(1, 1, ic)));
        }
      }
    }
    if (dikmeler.length) s.add(kopyalar(new THREE.BoxGeometry(0.7, 23, 0.9), dikmeM, dikmeler, true));
    if (bantlar.length) s.add(kopyalar(new THREE.BoxGeometry(1, 1.1, 1.3), dikmeM, bantlar));
    if (yivler.length) s.add(kopyalar(new THREE.BoxGeometry(0.6, 0.6, 1), yivM, yivler));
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
    const govde = new THREE.MeshLambertMaterial({ color: 0x6b4f2a });
    // Ağaçların hepsi sonda üç çeşit hâlinde instancing ile çizilir
    const agaclar: { x: number; y: number; r: number }[] = [];
    const agac = (x: number, y: number, r: number) => { agaclar.push({ x, y, r }); };
    {
      const dl: THREE.Matrix4[] = [], al: THREE.Matrix4[] = [];
      for (let x = 33; x < p.W; x += 92) if (caddeLambasi(p, x)) { dl.push(yerde(x, 15, y0 - 3)); al.push(yerde(x, 30, y0 - 1)); }
      if (dl.length) s.add(kopyalar(new THREE.CylinderGeometry(0.5, 0.7, 30, 6), direkM, dl, true), kopyalar(new THREE.BoxGeometry(5, 1, 2.4), this.lambalar, al));
    }
    for (let x = 10; x < p.W; x += 46) agac(x, p.yol.y + p.yol.genislik / 2 + 9, 6);
    // Çiçek tarhları: yeşil yuva + renkli çiçek tanecikleri (tek InstancedMesh)
    const tarhlar: { x: number; y: number; en: number; boy: number; h: number }[] = [];
    for (let x = 33; x < p.W; x += 46) tarhlar.push({ x, y: p.yol.y + p.yol.genislik / 2 + 10, en: 9, boy: 4, h: 0 });
    // Yolun üst kenarında bordürlü kaldırım (gişe ağızlarında açık)
    {
      const acik = kaldirimAcikliklari(p);
      const kaldirimM = yerMalzemesi(0xd6d3cb, 0.8);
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
      if (tarhlar.length) s.add(kopyalar(new THREE.CylinderGeometry(1, 1, 1.2, 16), yuva, tarhlar.map((t) => new THREE.Matrix4().makeScale(t.en, 1, t.boy).setPosition(t.x, t.h + 0.6, t.y))));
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
      for (const a of z.agaclar) agac(a.x, a.y, a.r);
      const mt = new THREE.Matrix4();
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
      for (let x = 33; x < p.W; x += 92) if (caddeLambasi(p, x)) ekle(x, y0 - 6);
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
        this.buharYeri.push(new THREE.Vector3(sm.x, 10.6, sm.y));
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
          const k = new THREE.Mesh(new THREE.BoxGeometry(14, 5, 6.5), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.3, roughness: 0.35 }));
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
        // Taş havuz kenarı ve akan su (normal haritası karede kaydırılır: akış / dalga)
        const kenar = new THREE.Mesh(new THREE.CylinderGeometry(su.r + 1.3, su.r + 1.5, 1.8, 40, 1, true), yerMalzemesi(0xd6d3cb, 0.8));
        kenar.position.set(su.x, 0.9, su.y); kenar.castShadow = true; kenar.receiveShadow = true; s.add(kenar);
        const ust = new THREE.Mesh(new THREE.RingGeometry(su.r, su.r + 1.4, 40).rotateX(-Math.PI / 2), yerMalzemesi(0xe2ddd2, 0.5));
        ust.position.set(su.x, 1.8, su.y); s.add(ust);
        const n = suNormal(); n.wrapS = n.wrapT = THREE.RepeatWrapping; n.repeat.set(1.3, 1.3); n.center.set(0.5, 0.5);
        const sm = new THREE.MeshStandardMaterial({ color: 0x2f86ad, metalness: 0.1, roughness: 0.22, normalMap: n, normalScale: new THREE.Vector2(0.22, 0.22), envMapIntensity: 1.1 });
        this.suMalzemeleri.push(sm);
        const h = new THREE.Mesh(new THREE.CircleGeometry(su.r, 40).rotateX(-Math.PI / 2), sm);
        h.position.set(su.x, 1.4, su.y); h.receiveShadow = true; s.add(h);
      } else if (su.tur === "otopark") {
        s.add(zemin([{ x: su.x - su.r, y: su.y - su.r * 0.55 }, { x: su.x + su.r, y: su.y - su.r * 0.55 }, { x: su.x + su.r, y: su.y + su.r * 0.55 }, { x: su.x - su.r, y: su.y + su.r * 0.55 }], 0.5, 0.2, "#4b4e55"));
        const renk = [0xe5e7eb, 0x111827, 0xdc2626, 0x2563eb, 0x9ca3af, 0xfacc15];
        let i = 0;
        for (let x = su.x - su.r + 12; x < su.x + su.r; x += 8) for (const yy of [su.y - su.r * 0.3, su.y + su.r * 0.3]) {
          if ((i++ * 7) % 5 >= 3) continue;
          const a = new THREE.Mesh(new THREE.BoxGeometry(6, 5, 13), new THREE.MeshStandardMaterial({ color: renk[i % renk.length], metalness: 0.3, roughness: 0.35 }));
          a.position.set(x, 3, yy); a.castShadow = true; s.add(a);
          this.parkKutulari.push({ m: a, ad: renk[i % renk.length] === 0xfacc15 ? "taxi" : ARABA_MODELLERI[(i * 5) % 4]!, aci: yy < su.y ? Math.PI / 2 : -Math.PI / 2 });
        }
      } else if (su.tur === "kubbe") {
        // Camlı kubbeli rotunda (Konya terminalinin ortası)
        const r = su.r, g = new THREE.Group();
        const govde = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.2, r * 1.25, 26, 40), new THREE.MeshLambertMaterial({ color: 0xd6d3cb }));
        govde.position.y = 13;
        const bant = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.21, r * 1.21, 6, 40), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.12, emissive: 0xffd28a, emissiveIntensity: 0 }));
        this.geceIsiklari.push({ m: bant.material as THREE.MeshStandardMaterial, guc: 0.55 });
        bant.position.y = 18;
        const kubbe = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xa5b4c4, metalness: 0.8, roughness: 0.08, transparent: true, opacity: 0.9 }));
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
    this.agaclarKur(agaclar, govde);
    this.otlarKur();
  }

  /** Üç ağaç çeşidi (yuvarlak, servi, iki taçlı) yükleme anında bir kez üretilir, hepsi instancing ile çizilir. */
  private agaclarKur(ag: { x: number; y: number; r: number }[], govde: THREE.Material) {
    const tac = (g: THREE.BufferGeometry, tohum: number) => {
      // Taç yüzeyini biraz boz: kusursuz küre gibi durmasın
      const pa = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
      for (let i = 0; i < pa.count; i++) {
        v.fromBufferAttribute(pa, i);
        const k = 1 + 0.12 * Math.sin(v.x * 5.1 + tohum) * Math.cos(v.z * 4.3 + tohum * 2) + 0.06 * Math.sin(v.y * 7.7);
        pa.setXYZ(i, v.x * k, v.y * k, v.z * k);
      }
      g.computeVertexNormals();
      return g;
    };
    const birles = (l: THREE.BufferGeometry[]) => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => { g.deleteAttribute("uv"); return g; }))!;
    // Hepsi birim boyda: taç tabanı y≈0 (gövde ucunun biraz altı)
    const cesitler = [
      tac(mergeGeometries([new THREE.IcosahedronGeometry(1, 1).scale(1, 1.1, 1).translate(0, 0.55, 0)])!, 1),
      birles([new THREE.ConeGeometry(0.75, 1.9, 8).translate(0, 0.6, 0), new THREE.ConeGeometry(0.55, 1.6, 8).translate(0, 1.5, 0)]),
      tac(birles([new THREE.IcosahedronGeometry(0.85, 1).translate(0.3, 0.45, 0), new THREE.IcosahedronGeometry(0.7, 1).translate(-0.4, 0.85, 0.2)]), 3),
    ];
    const yesil = [0x3f7a45, 0x2f6b3a, 0x4d8a4a, 0x386f3f].map((c) => new THREE.Color(c)), servi = [0x2a5a35, 0x23502f].map((c) => new THREE.Color(c));
    const tacM = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const listeler: { m: THREE.Matrix4; c: THREE.Color }[][] = [[], [], []];
    const gv: THREE.Matrix4[] = [];
    ag.forEach((a, i) => {
      const t = (Math.floor(a.x * 13.37 + a.y * 7.11) % 7 + 7) % 7, c = t < 4 ? 0 : t < 5 ? 1 : 2;
      gv.push(new THREE.Matrix4().makeScale(1, a.r * 1.2, 1).setPosition(a.x, a.r * 0.6, a.y));
      const m = new THREE.Matrix4().makeRotationY(i * 2.39).scale(new THREE.Vector3(a.r, a.r, a.r)).setPosition(a.x, a.r * 1.2, a.y);
      listeler[c]!.push({ m, c: (c === 1 ? servi : yesil)[i % (c === 1 ? 2 : 4)]! });
    });
    if (gv.length) this.sahne.add(kopyalar(new THREE.CylinderGeometry(0.8, 1, 1, 6), govde, gv, true));
    listeler.forEach((l, c) => {
      if (!l.length) return;
      const im = kopyalar(cesitler[c]!, tacM, l.map((x) => x.m), true);
      l.forEach((x, i) => im.setColorAt(i, x.c));
      this.sahne.add(im);
    });
  }

  /** Cadde kenarlarında az sayıda ot kümesi (tek çizim). */
  private otlarKur() {
    const p = this.plan, y1 = p.yol.y + p.yol.genislik / 2;
    const v: number[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, dx = Math.cos(a) * 0.9, dz = Math.sin(a) * 0.9, h = 2.2 + (i % 3) * 0.6;
      v.push(-dz * 0.25, 0, dx * 0.25, dz * 0.25, 0, -dx * 0.25, dx * 1.4, h, dz * 1.4);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
    const l: THREE.Matrix4[] = [];
    let t = 17;
    const r = () => { t = (t * 16807) % 2147483647; return t / 2147483647; };
    for (let x = -60; x < p.W + 60; x += 5 + r() * 6) {
      const s = 0.8 + r() * 0.7;
      l.push(new THREE.Matrix4().makeRotationY(r() * 6.28).scale(new THREE.Vector3(s, s, s)).setPosition(x, 0.6, y1 + 1.5 + r() * 2.5));
      if (r() < 0.6) l.push(new THREE.Matrix4().makeRotationY(r() * 6.28).scale(new THREE.Vector3(s, s * 1.2, s)).setPosition(x + 2, 0.6, y1 + 14 + r() * 4));
    }
    const m = kopyalar(g, new THREE.MeshLambertMaterial({ color: 0x5f8f3c, side: THREE.DoubleSide }), l);
    m.receiveShadow = true;
    this.sahne.add(m);
  }

  private boyalar = new Map<string, THREE.MeshPhysicalMaterial>();
  /** Yan boya: alt kenardan öne doğru yükselen iki kavisli şerit ve firmanın baş harfleri. */
  private boyaDokusu(renk: string, serit: string, harf: string): THREE.MeshPhysicalMaterial {
    const anahtar = renk + serit + harf;
    let m = this.boyalar.get(anahtar);
    if (m) return m;
    // İki yan tek dokuda: üst yarı sağ yan, alt yarı sol yan (şerit aynalı, yazı düz okunur)
    const W = 512, H = 80, c = document.createElement("canvas");
    c.width = W; c.height = H * 2;
    const x = c.getContext("2d")!;
    const dalga = (y0: number, y1: number, kal: number, stil: string) => {
      x.fillStyle = stil; x.beginPath();
      x.moveTo(0, y0); x.bezierCurveTo(W * 0.35, y0, W * 0.55, y1, W, y1);
      x.lineTo(W, y1 + kal); x.bezierCurveTo(W * 0.55, y1 + kal, W * 0.35, y0 + kal * 1.6, 0, y0 + kal * 1.6);
      x.closePath(); x.fill();
    };
    dalga(H * 0.62, H * 0.2, 9, serit);
    dalga(H * 0.82, H * 0.48, 5, "rgba(255,255,255,.85)");
    x.save(); x.translate(W, H); x.scale(-1, 1);
    dalga(H * 0.62, H * 0.2, 9, serit);
    dalga(H * 0.82, H * 0.48, 5, "rgba(255,255,255,.85)");
    x.restore();
    x.font = "900 40px system-ui"; x.textAlign = "center"; x.textBaseline = "middle";
    for (const [tx, ty] of [[W * 0.3, H * 0.46], [W * 0.7, H * 1.46]]) {
      x.fillStyle = "rgba(0,0,0,.25)"; x.fillText(harf, tx! + 2, ty! + 2);
      x.fillStyle = "#ffffff"; x.fillText(harf, tx!, ty!);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    m = new THREE.MeshPhysicalMaterial({ map: t, transparent: true, roughness: 0.32, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, polygonOffset: true, polygonOffsetFactor: -2 });
    this.boyalar.set(anahtar, m);
    return m;
  }
  /** Kaporta: metalik boya üstüne vernik (clearcoat); gökyüzünü yansıtır. */
  private renk(r: string): THREE.Material {
    let m = this.renkler.get(r);
    if (!m) { m = new THREE.MeshPhysicalMaterial({ color: r, roughness: 0.32, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 }); this.renkler.set(r, m); }
    return m;
  }

  private otobusYap(o: Otobus3D): OtobusKaydi {
    const g = new THREE.Group(), govdeG = new THREE.Group();
    const kalip = glbKalip ?? otobusKalibi();
    const malz: Record<Yuva, THREE.Material> = {
      boya: this.renk(o.renk), cam: this.ortak.cam, kapiCam: this.ortak.kapiCam, siyah: this.ortak.siyah, gri: this.ortak.gri,
      tabela: this.ortak.tabela, far: this.farM, desen: this.boyaDokusu(o.renk, o.serit, o.harf), teker: this.ortak.siyah,
    };
    for (const [y, geo] of kalip) {
      const m = new THREE.Mesh(geo, malz[y]); m.castShadow = y !== "desen" && y !== "far" && y !== "tabela";
      (y === "teker" ? g : govdeG).add(m);
    }
    g.add(govdeG);
    if (o.tip === "cift-katli") {
      // Çift katlı: alt kat kalıbın kendisi; üstüne ayrı ikinci kat oturur (firma rengi gövde, boydan boya pencere,
      // önde panoramik üst cam, tavanda klima). Gövde uzatılmaz.
      const H2 = 8.2, y0 = YUK - 0.6;
      const ekle2 = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z = 0) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); k.castShadow = true; govdeG.add(k); };
      ekle2(new THREE.BoxGeometry(BOY - 1.2, H2, EN - 0.1), this.renk(o.renk), -0.3, y0 + H2 / 2);
      ekle2(new THREE.BoxGeometry(BOY - 7, 3.6, EN + 0.12), this.ortak.cam, -1.8, y0 + H2 * 0.55);
      for (let x = -BOY / 2 + 5, i = 0; x < BOY / 2 - 6; x += 6.2, i++) ekle2(new THREE.BoxGeometry(0.6, 3.7, EN + 0.2), this.renk(o.renk), x, y0 + H2 * 0.55);
      ekle2(new THREE.BoxGeometry(0.35, 4.6, EN - 1.6), this.ortak.cam, BOY / 2 - 0.5, y0 + H2 * 0.52);
      ekle2(new THREE.BoxGeometry(0.35, 2.6, EN - 3), this.ortak.cam, -BOY / 2 + 0.3, y0 + H2 * 0.55);
      ekle2(new THREE.BoxGeometry(BOY - 2.4, 0.6, EN - 0.8), this.ortak.gri, -0.3, y0 + H2 + 0.3);
      ekle2(new THREE.BoxGeometry(BOY * 0.22, 1.1, EN - 4.5), this.ortak.gri, -4, y0 + H2 + 1.1);
    } else if (o.tip === "2+1" || o.tip === "1+1") {
      // Lüks: yan boyunca altın şerit
      const s = new THREE.Mesh(new THREE.BoxGeometry(BOY - 4, 0.7, EN + 0.32), this.ortak.altin);
      s.position.set(0, YUK - 6.6, 0); govdeG.add(s);
    }
    // Jantlar ayrı ayrı döner
    const jantlar: THREE.Mesh[] = [];
    if (!glbKalip) for (const [x, z] of TEKER_YERLERI) { const j = new THREE.Mesh(this.ortak.jant, this.ortak.jantM); j.position.set(x, 2.1, z); g.add(j); jantlar.push(j); }
    // Stop lambaları: iki lamba tek parça, renk her karede ayarlanır
    const fren = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
    const frenGeo = mergeGeometries([-EN / 2 + 1.5, EN / 2 - 1.5].map((z) => new THREE.BoxGeometry(0.3, 2.5, 1.6).translate(-BOY / 2 - 0.8, 6, z)))!;
    govdeG.add(new THREE.Mesh(frenGeo, fren));
    // Bagaj kapağı (sağ yanda, açılınca yukarı kalkar)
    const bagaj = new THREE.Mesh(new THREE.BoxGeometry(BOY * 0.3, 3.5, 0.4), this.renk(o.renk)); bagaj.position.set(-BOY * 0.03, 4.2, EN / 2 + 0.25); bagaj.visible = false; govdeG.add(bagaj);
    if (o.benim) {
      // Kendi otobüsün: yerde sarı çerçeve
      const l = ([[BOY + 4, 0.9, 0, EN / 2 + 1.6], [BOY + 4, 0.9, 0, -EN / 2 - 1.6], [0.9, EN + 4, BOY / 2 + 1.6, 0], [0.9, EN + 4, -BOY / 2 - 1.6, 0]] as const).map(([w, d, x, z]) => new THREE.BoxGeometry(w, 0.3, d).translate(x, 0.9, z));
      g.add(new THREE.Mesh(mergeGeometries(l)!, this.ortak.sari));
    }
    this.sahne.add(g);
    const kayit: OtobusKaydi = { g, govdeG, fren, bagaj, jantlar, x: o.x, y: o.y, aci: o.aci, v: 0, ivme: 0, yalpa: 0, yatis: 0, teker: 0, duman: Math.random() };
    this.otobusler.set(o.id, kayit);
    return kayit;
  }

  /** Otobüsün hareketinden gövde yatışı (fren: öne, viraj: yana), teker dönüşü ve egzoz dumanı. */
  private otobusHareket(b: OtobusKaydi, o: Otobus3D, dt: number) {
    let dx = o.x - b.x, dy = o.y - b.y, da = o.aci - b.aci;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    if (Math.hypot(dx, dy) > 60 || dt <= 0) { dx = dy = da = 0; b.v = 0; b.ivme = 0; }
    const ileri = dt > 0 ? (dx * Math.cos(o.aci) + dy * Math.sin(o.aci)) / dt : 0;
    const vYeni = b.v + (ileri - b.v) * Math.min(1, dt * 8);
    const ivmeHam = dt > 0 ? (vYeni - b.v) / dt : 0;
    b.ivme += (ivmeHam - b.ivme) * Math.min(1, dt * 4);
    b.v = vYeni;
    const donus = dt > 0 ? da / dt : 0;
    const yalpaH = Math.max(-0.035, Math.min(0.035, b.ivme * 0.0013 - (o.fren && Math.abs(b.v) > 2 ? 0.01 : 0)));
    const yatisH = Math.max(-0.04, Math.min(0.04, -b.v * donus * 0.0016));
    b.yalpa += (yalpaH - b.yalpa) * Math.min(1, dt * 5);
    b.yatis += (yatisH - b.yatis) * Math.min(1, dt * 5);
    b.govdeG.rotation.set(b.yatis, 0, b.yalpa);
    b.teker -= (ileri * dt) / 2.1;
    for (const j of b.jantlar) j.rotation.z = b.teker;
    b.x = o.x; b.y = o.y; b.aci = o.aci;
    // Egzoz: hareket ederken arkadan hafif duman
    if (Math.abs(b.v) > 3) {
      b.duman += dt * (9 + Math.min(8, Math.abs(b.ivme) * 0.4));
      const c = Math.cos(o.aci), s = Math.sin(o.aci);
      while (b.duman >= 1) {
        b.duman -= 1;
        const lx = -BOY / 2 - 0.6, lz = -EN / 2 + 2.2;
        const x = o.x + lx * c - lz * s, z = o.y + lx * s + lz * c;
        this.parcacik.yay(x, 1.8, z, -c * 2 + (Math.random() - 0.5), 2.5 + Math.random() * 1.5, -s * 2 + (Math.random() - 0.5), 1.1 + Math.random() * 0.5, 2.1, 0);
      }
    }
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
    const simdi = performance.now(), dt = this.sonKare ? Math.min(0.1, (simdi - this.sonKare) / 1000) : 0;
    this.sonKare = simdi;
    const gece = Math.max(0, 1 - gun * 1.6);
    this.gunes.intensity = 0.45 + 1.6 * gun;
    this.gunes.color.setHSL(0.11, 0.35 * (1 - gun), 0.75 + 0.25 * gun);
    this.gok.intensity = 0.8 + 0.25 * gun;
    this.gok.color.set(gun > 0.2 ? 0xdbeafe : 0x93a4c8);
    // Ortam haritası öğle göğüdür: gece yansımalar ve dolaylı ışık kısılır
    this.sahne.environmentIntensity = 0.12 + 0.68 * gun;
    this.cephe.emissiveIntensity = 1.25 * gece;
    for (const x of this.geceIsiklari) x.m.emissiveIntensity = x.guc * gece;
    this.farM.color.set(gece > 0.3 ? 0xffffff : 0xd8d4c0);
    this.lambalar.color.set(gun < 0.35 ? 0xfff3c4 : 0x475569);
    this.isikKonisi.opacity = 0.09 * gece;
    this.isikLekesi.opacity = 0.5 * gece;
    // Gökyüzü: güneş saatle doğudan batıya (yön, gölge veren ışığın yatay yönüne yakın); ufukta Mie halesi
    {
      const yuk = Math.sin(((saat - 6) / 12) * Math.PI), yat = Math.atan2(this.gunesYon.z, this.gunesYon.x) + ((saat - 12) / 6) * 0.7;
      const el = yuk * 0.95, gy = new THREE.Vector3(Math.cos(yat) * Math.cos(el), Math.sin(el), Math.sin(yat) * Math.cos(el));
      const r = this.gokK.ayarla(gun, gy, this.kam.getWorldDirection(new THREE.Vector3()));
      this.gokK.mesh.position.copy(this.kam.position);
      (this.sahne.background as THREE.Color).copy(r.ufuk); this.sahne.fog!.color.copy(r.ufuk);
    }
    // Havuz suyu: normal haritası kayar ve yavaşça döner (akış)
    for (const m of this.suMalzemeleri) { const n = m.normalMap!; n.offset.x += dt * 0.035; n.offset.y += dt * 0.02; n.rotation += dt * 0.05; }
    // Çay buharı (simit arabalarının üstünde) ve parçacıklar
    this.buharSay += dt * 2.2 * this.buharYeri.length;
    while (this.buharSay >= 1 && this.buharYeri.length) {
      this.buharSay -= 1;
      const b = this.buharYeri[Math.floor(Math.random() * this.buharYeri.length)]!;
      this.parcacik.yay(b.x + (Math.random() - 0.5) * 2, b.y, b.z + (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 0.6, 2.6 + Math.random(), (Math.random() - 0.5) * 0.6, 2 + Math.random(), 1.4, 1);
    }
    const olcek = this.r.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan((this.kam.fov * Math.PI) / 360));
    this.parcacik.mat.uniforms.uOlcek!.value = olcek; this.parla.mat.uniforms.uOlcek!.value = olcek;
    this.parcacik.mat.uniforms.uIsik!.value = 0.35 + 0.65 * gun;
    this.guvercin?.adim(dt);
    // Hazır araba modelleri yüklenince otoparktaki kutuların yerine geçer
    if (!this.modelIstendi) {
      this.modelIstendi = true;
      // Blender otobüsü gelince sahnedeki otobüsler yeniden kurulur
      glbOtobusYukle().then(() => { if (!glbKalip) return; for (const b of this.otobusler.values()) this.sahne.remove(b.g); this.otobusler.clear(); });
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
    const v = new THREE.Vector3();
    let np = 0;
    for (const o of k.otobusler) {
      var_.add(o.id);
      const b = this.otobusler.get(o.id) ?? this.otobusYap(o);
      this.otobusHareket(b, o, dt);
      b.g.position.set(o.x, 0, o.y);
      b.g.rotation.y = -o.aci;
      // Stop lambaları: gece hep kısık yanar, frende parlak; geri viteste beyaz
      b.fren.color.setHex(o.geri ? 0xffffff : o.fren ? 0xff3b3b : gece > 0.3 ? 0xb91c1c : 0x7f1d1d);
      b.bagaj.visible = o.bagaj;
      // Gece far ve stop parlamaları (tek Points)
      if (gece > 0.05 && np + 4 <= this.parla.N) {
        b.g.updateMatrixWorld(true);
        const mw = b.govdeG.matrixWorld;
        for (const [lx, ly, lz, on] of PARLAMA_YERLERI) {
          v.set(lx, ly, lz).applyMatrix4(mw);
          this.parla.pos.set([v.x, v.y, v.z], np * 3);
          const cr = on ? [1, 0.93, 0.75] : o.geri ? [0.9, 0.9, 0.9] : o.fren ? [1, 0.15, 0.1] : [0.7, 0.06, 0.04];
          this.parla.renk.set(cr, np * 3);
          this.parla.boy[np] = on ? 9 : o.fren || o.geri ? 7 : 4.5;
          np++;
        }
      }
    }
    this.parla.mat.uniforms.uGuc!.value = gece;
    this.parla.guncelle(np);
    this.parcacik.adim(dt);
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
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), bir = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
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
