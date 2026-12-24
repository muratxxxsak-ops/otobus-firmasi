import { Howl } from "howler";
// Sesler ve anonslar. Ses dosyası yok: sesler Web Audio ile anında üretilir (telif sorunu yok),
// anonslar telefonun Türkçe sesli okumasıyla yapılır.

export interface Ayarlar {
  genel: boolean; motor: boolean; ortam: boolean; anons: boolean;
  animasyon: "hep" | "takip" | "kapali";
  pil: boolean;
}
const VARSAYILAN: Ayarlar = { genel: true, motor: true, ortam: true, anons: true, animasyon: "hep", pil: false };
const ANAHTAR = "otobus-ayar";

export function ayarOku(): Ayarlar {
  try { return { ...VARSAYILAN, ...(JSON.parse(localStorage.getItem(ANAHTAR) ?? "{}") as Partial<Ayarlar>) }; } catch { return { ...VARSAYILAN }; }
}
export function ayarYaz(a: Ayarlar): void { localStorage.setItem(ANAHTAR, JSON.stringify(a)); ayar = a; }
let ayar = typeof localStorage !== "undefined" ? ayarOku() : VARSAYILAN;

let ctx: AudioContext | null = null;
/** iPhone'da ses ancak bir dokunuştan sonra açılır; ilk dokunuşta çağrılır. */
export function sesiAc(): void {
  if (typeof window === "undefined") return;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx ??= new AC();
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  kayitlariHazirla();
}

function ton(frek: number, sure: number, tur: OscillatorType = "sine", ses = 0.15, gecikme = 0, bitisFrek?: number): void {
  if (!ctx || !ayar.genel) return;
  const t0 = ctx.currentTime + gecikme;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = tur;
  o.frequency.setValueAtTime(frek, t0);
  if (bitisFrek) o.frequency.exponentialRampToValueAtTime(bitisFrek, t0 + sure);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(ses, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + sure);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + sure + 0.02);
}

// ------------------------------------------------------------ gerçek kayıtlar (Howler.js)
// CC0 kayıtlar public/sesler altında; yüklenemezse (çevrimdışı, eski tarayıcı) sentez sesler çalar.
type KayitAdi = "korna" | "motor-calisma" | "kalabalik" | "hava-1" | "hava-2" | "hava-3" | "hava-4" | "para" | "anons-gong";
const kayitlar = new Map<KayitAdi, Howl>();
function kayitlariHazirla(): void {
  if (kayitlar.size || typeof window === "undefined") return;
  const taban = (import.meta.env.BASE_URL ?? "/") + "sesler/";
  const adlar: KayitAdi[] = ["korna", "motor-calisma", "kalabalik", "hava-1", "hava-2", "hava-3", "hava-4", "para", "anons-gong"];
  for (const ad of adlar) kayitlar.set(ad, new Howl({ src: [taban + ad + ".mp3"], preload: true, loop: ad === "kalabalik", html5: false }));
}
/** Kayıt hazırsa çalar ve true döner; değilse false (çağıran sentez sese düşer). */
function cal(ad: KayitAdi, ses: number, hiz = 1): boolean {
  const h = kayitlar.get(ad);
  if (!h || h.state() !== "loaded" || !ayar.genel) return false;
  const id = h.play();
  h.volume(ses, id); h.rate(hiz, id);
  return true;
}

/** Arayüz sesleri. */
export const ses = {
  tik: () => ton(1800, 0.04, "square", 0.05),
  para: () => { if (!cal("para", 0.5)) { ton(1320, 0.12, "triangle", 0.12); ton(1760, 0.18, "triangle", 0.12, 0.09); } },
  uyari: () => { ton(520, 0.18, "sawtooth", 0.08); ton(390, 0.25, "sawtooth", 0.08, 0.2); },
  gorev: () => [523, 659, 784, 1047].forEach((f, i) => ton(f, 0.16, "triangle", 0.12, i * 0.09)),
  // Otobüs kornası arabadan kalındır: kayıt biraz yavaş (pes) çalınır
  korna: () => { if (ayar.ortam && !cal("korna", 0.45, 0.72)) { ton(330, 0.35, "sawtooth", 0.06); ton(415, 0.35, "sawtooth", 0.05); } },
  kalkis: () => { if (ayar.motor && !cal("motor-calisma", 0.35, 0.62)) ton(70, 1.6, "sawtooth", 0.07, 0, 140); },
  // Havalı fren "pışşş": dört kayıttan biri, her seferinde biraz farklı tonda
  fren: () => {
    if (!ayar.motor) return;
    const ad = (["hava-1", "hava-2", "hava-3", "hava-4"] as const)[Math.floor(Math.random() * 4)]!;
    if (!cal(ad, 0.3, 0.9 + Math.random() * 0.25)) ton(2400, 0.5, "sine", 0.03, 0, 1800);
  },
};

/** Otogar ortam sesi (kalabalık uğultusu + rölanti). Durdurmak için dönen fonksiyon çağrılır. */
export function ortamSesi(): () => void {
  if (!ctx || !ayar.genel || (!ayar.ortam && !ayar.motor)) return () => {};
  const c = ctx;
  const durdur: (() => void)[] = [];
  const kalabalik = kayitlar.get("kalabalik");
  if (ayar.ortam && kalabalik && kalabalik.state() === "loaded") {
    const id = kalabalik.play(); kalabalik.volume(0, id); kalabalik.fade(0, 0.22, 1200, id);
    durdur.push(() => { kalabalik.fade(0.22, 0, 400, id); setTimeout(() => kalabalik.stop(id), 450); });
  } else if (ayar.ortam) {
    const uzunluk = c.sampleRate * 2;
    const tampon = c.createBuffer(1, uzunluk, c.sampleRate);
    const v = tampon.getChannelData(0);
    let son = 0;
    for (let i = 0; i < uzunluk; i++) { son = (son + 0.02 * (Math.random() * 2 - 1)) / 1.02; v[i] = son * 3.5; }
    const kaynak = c.createBufferSource();
    kaynak.buffer = tampon; kaynak.loop = true;
    const filtre = c.createBiquadFilter(); filtre.type = "bandpass"; filtre.frequency.value = 600; filtre.Q.value = 0.6;
    const g = c.createGain(); g.gain.value = 0.05;
    kaynak.connect(filtre).connect(g).connect(c.destination);
    kaynak.start();
    durdur.push(() => { try { kaynak.stop(); } catch { /* zaten durdu */ } });
  }
  if (ayar.motor) {
    const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = 42;
    const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 180;
    const g = c.createGain(); g.gain.value = 0.025;
    o.connect(f).connect(g).connect(c.destination);
    o.start();
    durdur.push(() => { try { o.stop(); } catch { /* zaten durdu */ } });
  }
  return () => durdur.forEach((d) => d());
}

/** Türkçe sesli anons. Firma adı oyuncunun yazdığı ad olduğu için her zaman sesli okumayla söylenir. */
export function anons(metin: string): void {
  if (!ayar.genel || !ayar.anons || typeof speechSynthesis === "undefined") return;
  const ding = () => { ton(784, 0.5, "sine", 0.1); ton(988, 0.5, "sine", 0.1, 0.35); ton(659, 0.7, "sine", 0.1, 0.7); };
  if (!cal("anons-gong", 0.4)) ding();
  const u = new SpeechSynthesisUtterance(metin);
  u.lang = "tr-TR";
  u.rate = 0.95;
  const tr = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith("tr"));
  if (tr) u.voice = tr;
  setTimeout(() => speechSynthesis.speak(u), 1300);
}

export function saatMetni(dk: number): string {
  const g = ((dk % 1440) + 1440) % 1440;
  return `${String(Math.floor(g / 60)).padStart(2, "0")}.${String(g % 60).padStart(2, "0")}`;
}
