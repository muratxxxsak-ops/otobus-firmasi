// Otogar 3D sahnesinin görsel efektleri: gökyüzü (Mie halesi), ortam haritası, koddan üretilen dokular,
// egzoz dumanı / çay buharı parçacıkları ve güvercin sürüsü (boids). Hepsi telefonda ucuz kalacak biçimde:
// her biri tek çizim çağrısı, doku boyları küçük.
import * as THREE from "three";
import type { PlanNokta } from "@otobus/sim-core";

// ---------------------------------------------------------------- Gökyüzü
/** Gökyüzü renkleri: gün (0 gece, 1 öğle) ve güneş yüksekliğine göre. */
export function gokRenkleri(gun: number, gunesY: number) {
  const ust = new THREE.Color(0x060b1f).lerp(new THREE.Color(0x3f7fc4), gun);
  const ufuk = new THREE.Color(0x18233f).lerp(new THREE.Color(0xc9def0), gun);
  // Güneş alçaktayken ufuk turuncuya çalar
  const alcak = Math.max(0, 1 - Math.abs(gunesY) * 3.5) * Math.min(1, gun * 2.5);
  ufuk.lerp(new THREE.Color(0xf2a66b), alcak * 0.55);
  const alt = new THREE.Color(0x0c1018).lerp(new THREE.Color(0x6b7a55), gun);
  return { ust, ufuk, alt };
}

const GOK_VS = /* glsl */ `
varying vec3 vYon;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vYon = wp.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const GOK_FS = /* glsl */ `
uniform vec3 uGunes; uniform float uGun; uniform vec3 uUst; uniform vec3 uUfuk; uniform vec3 uAlt;
varying vec3 vYon;
void main() {
  vec3 d = normalize(vYon);
  float h = d.y;
  vec3 c = mix(uUfuk, uUst, pow(clamp(h, 0.0, 1.0), 0.55));
  c = mix(c, uAlt, clamp(-h * 6.0, 0.0, 1.0));
  float mu = dot(d, uGunes);
  // Mie saçılması (Henyey-Greenstein, g=0.76): güneşin çevresinde parlak hale
  float g = 0.76;
  float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) / 12.566;
  vec3 gRenk = mix(vec3(1.0, 0.55, 0.28), vec3(1.0, 0.95, 0.85), clamp(uGunes.y * 3.0, 0.0, 1.0));
  float gorunur = smoothstep(-0.08, 0.04, uGunes.y);
  c += gRenk * hg * 0.32 * uGun * gorunur;
  c += gRenk * smoothstep(0.99935, 0.9997, mu) * 2.5 * gorunur;
  // Gece: yıldızlar
  if (uGun < 0.5) {
    vec3 p = floor(d * 320.0);
    float r = fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    c += step(0.9975, r) * (1.0 - uGun * 2.0) * clamp(h * 5.0, 0.0, 1.0) * vec3(0.85, 0.9, 1.0) * (0.5 + 0.5 * fract(r * 91.7));
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

export class Gok {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  constructor(yaricap = 50) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: GOK_VS, fragmentShader: GOK_FS, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: { uGunes: { value: new THREE.Vector3(0, 1, 0) }, uGun: { value: 1 }, uUst: { value: new THREE.Color() }, uUfuk: { value: new THREE.Color() }, uAlt: { value: new THREE.Color() } },
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(yaricap, 32, 16), this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -1000;
  }
  /** bakis: kameranın baktığı yön; güneşe doğru bakınca ufuk pusu (Mie ileri saçılması) ısınır. */
  ayarla(gun: number, gunes: THREE.Vector3, bakis?: THREE.Vector3) {
    const r = gokRenkleri(gun, gunes.y), u = this.mat.uniforms;
    if (bakis) {
      const gx = gunes.x, gz = gunes.z, gl = Math.hypot(gx, gz) || 1, bl = Math.hypot(bakis.x, bakis.z) || 1;
      const yon = Math.max(0, (gx * bakis.x + gz * bakis.z) / gl / bl);
      const f = Math.pow(yon, 3) * Math.max(0, 1 - Math.abs(gunes.y) * 1.6) * Math.min(1, gun * 2);
      r.ufuk.lerp(new THREE.Color(0xffc48a), f * 0.55);
    }
    (u.uUst!.value as THREE.Color).copy(r.ust); (u.uUfuk!.value as THREE.Color).copy(r.ufuk); (u.uAlt!.value as THREE.Color).copy(r.alt);
    (u.uGunes!.value as THREE.Vector3).copy(gunes).normalize(); u.uGun!.value = gun;
    return r;
  }
}

/** Ortam haritası: öğle gökyüzü ve altta yer; PBR camlar ve kaporta bunu yansıtır. Bir kez üretilir. */
export function ortamHaritasi(r: THREE.WebGLRenderer, gunes: THREE.Vector3): THREE.Texture {
  const s = new THREE.Scene();
  const g = new Gok(40); g.ayarla(1, gunes); g.mat.depthTest = true; s.add(g.mesh);
  // Yerde birkaç parlak bulut / bina yansıması: yansımalar düz görünmesin
  const bulut = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4, y = 6 + (i % 3) * 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(16, 4), bulut);
    m.position.set(Math.cos(a) * 30, y, Math.sin(a) * 30); m.lookAt(0, y, 0); s.add(m);
  }
  const pm = new THREE.PMREMGenerator(r);
  const rt = pm.fromScene(s, 0.03, 0.1, 100);
  pm.dispose();
  s.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
  return rt.texture;
}

// ---------------------------------------------------------------- Koddan üretilen dokular
function rastgele(tohum: number) {
  let s = tohum >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
/** Yükseklik alanından (n×n, tekrarlı) normal haritası. */
function normalDokusu(h: Float32Array, n: number, guc: number): THREE.DataTexture {
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const hx = h[y * n + ((x + 1) % n)]! - h[y * n + ((x + n - 1) % n)]!;
    const hy = h[((y + 1) % n) * n + x]! - h[((y + n - 1) % n) * n + x]!;
    let nx = -hx * guc, ny = -hy * guc; const nz = 1, L = Math.hypot(nx, ny, nz);
    nx /= L; ny /= L;
    const k = (y * n + x) * 4;
    d[k] = (nx * 0.5 + 0.5) * 255; d[k + 1] = (ny * 0.5 + 0.5) * 255; d[k + 2] = (nz / L * 0.5 + 0.5) * 255; d[k + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
let asfaltN: THREE.DataTexture | null = null;
/** Asfalt / taş pürüzü ve ince çatlaklar: 256×256 tekrarlı normal haritası. */
export function asfaltNormal(): THREE.DataTexture {
  if (asfaltN) return asfaltN;
  const n = 256, h = new Float32Array(n * n), r = rastgele(7);
  // Tekrarlı değer gürültüsü (4 kat)
  for (const [hucre, g] of [[32, 0.5], [16, 0.25], [8, 0.6], [4, 0.9]] as const) {
    const m = n / hucre, k = new Float32Array(m * m).map(() => r());
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = x / hucre, fy = y / hucre, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const a = k[(y0 % m) * m + (x0 % m)]!, b = k[(y0 % m) * m + ((x0 + 1) % m)]!, c = k[((y0 + 1) % m) * m + (x0 % m)]!, d = k[((y0 + 1) % m) * m + ((x0 + 1) % m)]!;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      h[y * n + x] = h[y * n + x]! + g * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
    }
  }
  // İnce çatlaklar: rastgele yürüyüş, yükseklikte çukur
  for (let c = 0; c < 7; c++) {
    let x = r() * n, y = r() * n, a = r() * Math.PI * 2;
    const L = 40 + r() * 90;
    for (let i = 0; i < L; i++) {
      a += (r() - 0.5) * 0.8; x += Math.cos(a); y += Math.sin(a);
      const ix = ((Math.round(x) % n) + n) % n, iy = ((Math.round(y) % n) + n) % n;
      h[iy * n + ix] = h[iy * n + ix]! - 1.4;
    }
  }
  return (asfaltN = normalDokusu(h, n, 1.6));
}
let suN: THREE.DataTexture | null = null;
/** Su dalgaları: tamsayı frekanslı sinüslerin toplamı (kenarlar tekrarlı). */
export function suNormal(): THREE.DataTexture {
  if (suN) return suN;
  const n = 128, h = new Float32Array(n * n), r = rastgele(3);
  const dalgalar = Array.from({ length: 9 }, () => ({ kx: Math.round((r() - 0.5) * 10), ky: Math.round((r() - 0.5) * 10), f: r() * 6.28, g: 0.4 + r() }));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let s = 0;
    for (const d of dalgalar) s += d.g * Math.sin(((d.kx * x + d.ky * y) / n) * Math.PI * 2 + d.f);
    h[y * n + x] = s;
  }
  return (suN = normalDokusu(h, n, 0.9));
}
/** Cam cephe: 8 sütun × 3 kat pencere. map gündüz camı, emissiveMap gece yanan pencereler. Doku 64×34 birim. */
export function cepheDokulari(): { map: THREE.CanvasTexture; isik: THREE.CanvasTexture } {
  const PX = 4, W = 64 * PX, H = 34 * PX, r = rastgele(11);
  const c1 = document.createElement("canvas"), c2 = document.createElement("canvas");
  c1.width = c2.width = W; c1.height = c2.height = H;
  const a = c1.getContext("2d")!, b = c2.getContext("2d")!;
  a.fillStyle = "#c5ccd4"; a.fillRect(0, 0, W, H);
  b.fillStyle = "#000"; b.fillRect(0, 0, W, H);
  const katlar = [[0, 9], [9, 17.5], [17.5, 26]] as const;
  katlar.forEach(([y0, y1], kat) => {
    for (let i = 0; i < 8; i++) {
      const x = i * 8 * PX + PX * 0.5, w = 7 * PX, top = H - (y1 - 0.4) * PX, hh = (y1 - y0 - 1.4) * PX;
      const gr = a.createLinearGradient(0, top, 0, top + hh);
      gr.addColorStop(0, "#5f88ab"); gr.addColorStop(1, "#86aac6");
      a.fillStyle = gr; a.fillRect(x, top, w, hh);
      // Gece: zemin kat (bekleme salonu) hep aydınlık, üst katlarda rastgele odalar
      const yan = kat === 0 || r() < 0.55;
      if (yan) {
        const p = kat === 0 ? 1 : 0.55 + r() * 0.45;
        b.fillStyle = `rgba(255,${200 + Math.round(r() * 40)},${120 + Math.round(r() * 60)},${p})`;
        b.fillRect(x, top, w, hh);
      }
    }
  });
  const t1 = new THREE.CanvasTexture(c1), t2 = new THREE.CanvasTexture(c2);
  for (const t of [t1, t2]) { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 64, 1 / 34); t.offset.set(0, 33 / 34); t.anisotropy = 4; }
  return { map: t1, isik: t2 };
}
/** Jant dokusu: beş kollu jant; dönerken görünür. */
export function jantDokusu(): THREE.CanvasTexture {
  const n = 64, c = document.createElement("canvas"); c.width = c.height = n;
  const x = c.getContext("2d")!;
  x.fillStyle = "#e5e7eb"; x.fillRect(0, 0, n, n);
  x.fillStyle = "#1f2937";
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    x.beginPath(); x.arc(n / 2, n / 2, n * 0.36, a + 0.25, a + 1.0); x.arc(n / 2, n / 2, n * 0.16, a + 1.0, a + 0.25, true); x.closePath(); x.fill();
  }
  x.beginPath(); x.arc(n / 2, n / 2, n * 0.07, 0, Math.PI * 2); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------- Parçacıklar
const PAR_VS = /* glsl */ `
attribute float aYas; attribute float aBoy; attribute float aTur;
uniform float uOlcek;
varying float vA; varying float vTur;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float y = clamp(aYas, 0.0, 1.0);
  vA = aYas >= 1.0 ? 0.0 : (1.0 - y) * smoothstep(0.0, 0.12, y);
  vTur = aTur;
  gl_PointSize = aYas >= 1.0 ? 0.0 : aBoy * (1.0 + y * 2.2) * uOlcek / max(1.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const PAR_FS = /* glsl */ `
uniform float uIsik;
varying float vA; varying float vTur;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float r = dot(p, p) * 4.0;
  if (r > 1.0) discard;
  float a = (1.0 - r) * (1.0 - r) * vA;
  vec3 c = mix(vec3(0.42, 0.43, 0.45), vec3(0.97), vTur) * uIsik;
  gl_FragColor = vec4(c, a * mix(0.6, 0.55, vTur));
  #include <colorspace_fragment>
}`;
/** Duman ve buhar: tek THREE.Points, halka tamponlu. */
export class Parcaciklar {
  points: THREE.Points;
  private N: number;
  private pos: Float32Array; private hiz: Float32Array; private yas: Float32Array; private omur: Float32Array; private boy: Float32Array; private tur: Float32Array;
  private sira = 0;
  mat: THREE.ShaderMaterial;
  constructor(N = 150) {
    this.N = N;
    this.pos = new Float32Array(N * 3); this.hiz = new Float32Array(N * 3);
    this.yas = new Float32Array(N).fill(1); this.omur = new Float32Array(N).fill(1); this.boy = new Float32Array(N); this.tur = new Float32Array(N);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aYas", new THREE.BufferAttribute(this.yas, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aBoy", new THREE.BufferAttribute(this.boy, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aTur", new THREE.BufferAttribute(this.tur, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ vertexShader: PAR_VS, fragmentShader: PAR_FS, transparent: true, depthWrite: false, uniforms: { uOlcek: { value: 500 }, uIsik: { value: 1 } } });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false; this.points.renderOrder = 6;
  }
  /** tur 0: egzoz dumanı (gri), 1: buhar (beyaz). */
  yay(x: number, y: number, z: number, vx: number, vy: number, vz: number, omur: number, boy: number, tur: number) {
    const i = this.sira; this.sira = (this.sira + 1) % this.N;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.hiz[i * 3] = vx; this.hiz[i * 3 + 1] = vy; this.hiz[i * 3 + 2] = vz;
    this.yas[i] = 0; this.omur[i] = omur; this.boy[i] = boy; this.tur[i] = tur;
  }
  adim(dt: number) {
    for (let i = 0; i < this.N; i++) {
      if (this.yas[i]! >= 1) continue;
      this.yas[i] = Math.min(1, this.yas[i]! + dt / this.omur[i]!);
      const k = i * 3, s = Math.exp(-dt * 1.2);
      this.hiz[k] = this.hiz[k]! * s + 1.2 * dt; this.hiz[k + 2] = this.hiz[k + 2]! * s + 0.6 * dt;
      this.hiz[k + 1] = this.hiz[k + 1]! * Math.exp(-dt * 0.4);
      this.pos[k] = this.pos[k]! + this.hiz[k]! * dt; this.pos[k + 1] = this.pos[k + 1]! + this.hiz[k + 1]! * dt; this.pos[k + 2] = this.pos[k + 2]! + this.hiz[k + 2]! * dt;
    }
    const a = this.points.geometry.attributes;
    a.position!.needsUpdate = a.aYas!.needsUpdate = a.aBoy!.needsUpdate = a.aTur!.needsUpdate = true;
  }
}

/** Gece farları ve stop lambaları için parlama noktaları: tek Points, toplamalı karışım. */
const PARLA_VS = /* glsl */ `
attribute vec3 color; attribute float aBoy;
uniform float uOlcek;
varying vec3 vRenk;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vRenk = color;
  gl_PointSize = aBoy * uOlcek / max(1.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const PARLA_FS = /* glsl */ `
uniform float uGuc;
varying vec3 vRenk;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float r = dot(p, p) * 4.0;
  if (r > 1.0) discard;
  float a = pow(1.0 - r, 2.5);
  gl_FragColor = vec4(vRenk * a * uGuc, 1.0);
  #include <colorspace_fragment>
}`;
export class Parlamalar {
  points: THREE.Points;
  mat: THREE.ShaderMaterial;
  pos: Float32Array; renk: Float32Array; boy: Float32Array;
  constructor(public N = 200) {
    this.pos = new Float32Array(N * 3); this.renk = new Float32Array(N * 3); this.boy = new Float32Array(N);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", new THREE.BufferAttribute(this.renk, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aBoy", new THREE.BufferAttribute(this.boy, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ vertexShader: PARLA_VS, fragmentShader: PARLA_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uOlcek: { value: 500 }, uGuc: { value: 1 } } });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false; this.points.renderOrder = 7;
  }
  guncelle(n: number) {
    this.points.geometry.setDrawRange(0, n);
    const a = this.points.geometry.attributes;
    a.position!.needsUpdate = a.color!.needsUpdate = a.aBoy!.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- Güvercinler (boids)
function icinde(p: { x: number; y: number }, poly: PlanNokta[]): boolean {
  let ic = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) ic = !ic;
  }
  return ic;
}
/** Küçük güvercin: gövde, kuyruk ve iki kanat (kanat ucu kanat çırpar). Burnu +x. */
function guvercinGeo(): THREE.BufferGeometry {
  const v: number[] = [];
  const ucgen = (a: number[], b: number[], c: number[]) => v.push(...a, ...b, ...c);
  const B = 1.4, Y = 0.55;
  // Gövde: baklava biçimli, 4 yüz üst 4 yüz alt
  const on = [B, 0, 0], ark = [-B * 0.9, 0.1, 0], sol = [0, 0, -Y], sag = [0, 0, Y], ust = [0, Y, 0], alt = [0, -Y * 0.8, 0];
  ucgen(on, ust, sag); ucgen(on, sol, ust); ucgen(ark, sag, ust); ucgen(ark, ust, sol);
  ucgen(on, sag, alt); ucgen(on, alt, sol); ucgen(ark, alt, sag); ucgen(ark, sol, alt);
  // Kanatlar (yatay, iki yüzlü malzeme)
  ucgen([0.5, 0.15, 0], [-0.5, 0.15, 0], [-0.2, 0.15, 2.4]);
  ucgen([0.5, 0.15, 0], [-0.2, 0.15, -2.4], [-0.5, 0.15, 0]);
  // Kuyruk
  ucgen([-B * 0.8, 0.1, 0], [-B * 1.6, 0.1, 0.5], [-B * 1.6, 0.1, -0.5]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}
export class Guvercinler {
  mesh: THREE.InstancedMesh;
  private N: number;
  private p: THREE.Vector3[] = []; private v: THREE.Vector3[] = []; private hedef: THREE.Vector3[] = [];
  private kanat: THREE.InstancedBufferAttribute;
  private zaman = { u: { value: 0 } };
  private mod: "uc" | "in" | "kon" = "uc";
  private sure = 6;
  private mer: THREE.Vector3;
  private yer: number;
  constructor(private poly: PlanNokta[], yer: number, N = 16) {
    this.N = N; this.yer = yer;
    // Sürü meydanın ön (güney) tarafında, binaların önünde döner
    let x0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of poly) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
    this.mer = new THREE.Vector3((x0 + x1) / 2, 0, y1 - 38);
    const m = new THREE.MeshLambertMaterial({ color: 0x8b93a1, side: THREE.DoubleSide });
    const z = this.zaman;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uZaman = z.u;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aKanat;\nuniform float uZaman;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat kk = max(0.0, abs(transformed.z) - 0.4);\nif (aKanat < 0.0) transformed.z *= abs(transformed.z) > 0.7 ? 0.28 : 1.0;\nelse transformed.y += kk * aKanat * 0.75 * sin(uZaman * 17.0 + float(gl_InstanceID) * 1.7);");
    };
    const g = guvercinGeo();
    this.kanat = new THREE.InstancedBufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aKanat", this.kanat);
    this.mesh = new THREE.InstancedMesh(g, m, N);
    this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const r = rastgele(5);
    for (let i = 0; i < N; i++) {
      this.p.push(new THREE.Vector3(this.mer.x + (r() - 0.5) * 30, 30 + r() * 10, this.mer.z + (r() - 0.5) * 30));
      this.v.push(new THREE.Vector3(r() - 0.5, 0, r() - 0.5).normalize().multiplyScalar(18));
      this.hedef.push(new THREE.Vector3());
    }
  }
  private yerSec(i: number) {
    // Meydanın içinde, merkeze yakın rastgele bir nokta
    for (let k = 0; k < 20; k++) {
      const x = this.mer.x + (Math.random() - 0.5) * 120, y = this.mer.z + (Math.random() - 0.4) * 40;
      if (icinde({ x, y }, this.poly)) { this.hedef[i]!.set(x, this.yer, y); return; }
    }
    this.hedef[i]!.set(this.mer.x + (Math.random() - 0.5) * 10, this.yer, this.mer.z + (Math.random() - 0.5) * 10);
  }
  adim(dt: number) {
    this.zaman.u.value += dt;
    this.sure -= dt;
    if (this.sure <= 0) {
      if (this.mod === "uc") { this.mod = "in"; this.sure = 14; for (let i = 0; i < this.N; i++) this.yerSec(i); }
      else { this.mod = "uc"; this.sure = 16 + Math.random() * 10; for (const v of this.v) v.y += 12; }
    }
    const ayr = new THREE.Vector3(), hiz = new THREE.Vector3(), top = new THREE.Vector3(), d = new THREE.Vector3(), ivme = new THREE.Vector3();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), bir = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < this.N; i++) {
      const p = this.p[i]!, v = this.v[i]!;
      ivme.set(0, 0, 0);
      let konmus = false;
      if (this.mod === "uc") {
        ayr.set(0, 0, 0); hiz.set(0, 0, 0); top.set(0, 0, 0);
        let n = 0;
        for (let j = 0; j < this.N; j++) {
          if (j === i) continue;
          d.subVectors(p, this.p[j]!);
          const L = d.length();
          if (L > 28) continue;
          n++;
          if (L < 6) ayr.addScaledVector(d, 1 / Math.max(0.5, L * L));
          hiz.add(this.v[j]!); top.add(this.p[j]!);
        }
        if (n) {
          ivme.addScaledVector(ayr, 40);                                     // ayrılma
          ivme.addScaledVector(hiz.divideScalar(n).sub(v), 0.9);             // hizalanma
          ivme.addScaledVector(top.divideScalar(n).sub(p), 0.35);            // toplanma
        }
        // Meydanın üstünde geniş daire çizerek dönsünler, 25-45 yüksekte kalsınlar
        d.set(p.x - this.mer.x, 0, p.z - this.mer.z);
        const R = d.length() || 1;
        ivme.addScaledVector(d, -(R - 32) / R * 0.5);
        ivme.x += (-d.z / R) * 6; ivme.z += (d.x / R) * 6;
        ivme.y += (38 - p.y) * 0.6;
        v.addScaledVector(ivme, dt);
        const s = v.length(), s2 = Math.max(14, Math.min(26, s));
        v.multiplyScalar(s2 / (s || 1));
        this.kanat.setX(i, 1);
      } else {
        // İnişe geç: hedefe süzül, yerde dur, ara ara gagala
        d.subVectors(this.hedef[i]!, p);
        const L = d.length();
        if (L < 0.8) { p.copy(this.hedef[i]!); v.multiplyScalar(Math.exp(-dt * 10)); konmus = true; }
        else { v.lerp(d.multiplyScalar(Math.min(20, L * 1.2) / L), Math.min(1, dt * 2.5)); }
        this.kanat.setX(i, konmus ? -1 : L < 6 ? 0.4 : 1);
      }
      if (!konmus) p.addScaledVector(v, dt);
      const yon = Math.atan2(v.z, v.x), egim = konmus ? 0.25 * Math.max(0, Math.sin(this.zaman.u.value * 3 + i * 2.1)) - 0.05 : Math.atan2(v.y, Math.hypot(v.x, v.z)) * 0.6;
      q.setFromEuler(e.set(0, -yon, -egim, "YZX"));
      m.compose(d.set(p.x, p.y + (konmus ? 0.6 : 0), p.z), q, bir);
      this.mesh.setMatrixAt(i, m);
    }
    this.mesh.instanceMatrix.needsUpdate = true; this.kanat.needsUpdate = true;
  }
}
