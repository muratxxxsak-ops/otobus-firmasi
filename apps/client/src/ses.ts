import { Howl } from "howler";
import type { Parca } from "./anonsParca";
// Sesler ve anonslar. Ses dosyası yok: sesler Web Audio ile anında üretilir (telif sorunu yok),
// anonslar önceden seslendirilmiş parçalardan kurulur (public/anons).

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
type KayitAdi = "korna" | "motor-calisma" | "hava-1" | "hava-2" | "hava-3" | "hava-4" | "para" | "anons-gong";
const kayitlar = new Map<KayitAdi, Howl>();
function kayitlariHazirla(): void {
  if (kayitlar.size || typeof window === "undefined") return;
  const taban = (import.meta.env.BASE_URL ?? "/") + "sesler/";
  const adlar: KayitAdi[] = ["korna", "motor-calisma", "hava-1", "hava-2", "hava-3", "hava-4", "para", "anons-gong"];
  for (const ad of adlar) kayitlar.set(ad, new Howl({ src: [taban + ad + ".mp3"], preload: true, html5: false }));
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
  korna: () => { if (ayar.ortam && !cal("korna", 0.25, 0.72)) { ton(330, 0.35, "sawtooth", 0.06); ton(415, 0.35, "sawtooth", 0.05); } },
  kalkis: () => { if (ayar.motor && !cal("motor-calisma", 0.25, 0.62)) ton(70, 1.6, "sawtooth", 0.07, 0, 140); },
  // Havalı fren "pışşş": dört kayıttan biri, her seferinde biraz farklı tonda
  fren: () => {
    if (!ayar.motor) return;
    const ad = (["hava-1", "hava-2", "hava-3", "hava-4"] as const)[Math.floor(Math.random() * 4)]!;
    if (!cal(ad, 0.2, 0.9 + Math.random() * 0.25)) ton(2400, 0.5, "sine", 0.03, 0, 1800);
  },
};

/** Otogar ortam sesi (kalabalık uğultusu + rölanti). Durdurmak için dönen fonksiyon çağrılır. */
export function ortamSesi(): () => void {
  if (!ctx || !ayar.genel || (!ayar.ortam && !ayar.motor)) return () => {};
  const c = ctx;
  const durdur: (() => void)[] = [];
  // Kalabalık uğultusu kaldırıldı: anonsları bastırıyor, "kaos" gibi duyuluyordu. Otogarda yalnızca
  // anonslar, ara sıra korna ve frenler duyulur; arkada çok hafif bir rölanti kalır.
  if (ayar.motor) {
    const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = 42;
    const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 180;
    const g = c.createGain(); g.gain.value = 0.012;
    o.connect(f).connect(g).connect(c.destination);
    o.start();
    durdur.push(() => { try { o.stop(); } catch { /* zaten durdu */ } });
  }
  return () => durdur.forEach((d) => d());
}

/** Türkçe sesli anons. Firma adı oyuncunun yazdığı ad olduğu için her zaman sesli okumayla söylenir. */
// iPhone Safari konuşmayı ancak ilk kez bir dokunuşun içinde başlatılırsa açar; sonradan zamanlayıcıyla yapılan
// anonslar sessizce yutuluyordu. İlk dokunuşta boş, sessiz bir cümle okutup konuşmayı açarız.
let konusmaAcik = false;
function konusmayiAc(): void {
  if (konusmaAcik || typeof speechSynthesis === "undefined") return;
  konusmaAcik = true;
  try {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    u.lang = "tr-TR";
    speechSynthesis.speak(u);
    speechSynthesis.getVoices();
  } catch { /* desteklenmiyor */ }
}
if (typeof window !== "undefined") {
  for (const olay of ["click", "touchend"] as const) window.addEventListener(olay, konusmayiAc, { passive: true });
  // Sesler bazı tarayıcılarda geç yüklenir
  if (typeof speechSynthesis !== "undefined") speechSynthesis.addEventListener?.("voiceschanged", () => { turkceSes = null; });
}
let turkceSes: SpeechSynthesisVoice | null = null;
function turkceSesBul(): SpeechSynthesisVoice | undefined {
  if (turkceSes) return turkceSes;
  const sesler = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith("tr"));
  // iPhone'da "Yelda", Android/Chrome'da Google Türkçe: yerel (cihazda) olanı yeğle
  turkceSes = sesler.find((v) => v.localService) ?? sesler[0] ?? null;
  return turkceSes ?? undefined;
}
let anonsBasi = 0;

// Hazır seslendirilmiş anons parçaları (public/anons). Telefonun sesli okuması (iPhone'da çoğu zaman
// sessiz kalıyor) yalnız kayıt yüklenemezse yedek olarak kullanılır.
const parcaKayitlari = new Map<string, Promise<Howl | null>>();
function parcaYukle(k: string): Promise<Howl | null> {
  let s = parcaKayitlari.get(k);
  if (!s) {
    s = new Promise<Howl | null>((coz) => {
      const h = new Howl({
        src: [(import.meta.env.BASE_URL ?? "/") + "anons/" + k + ".mp3"], preload: true, html5: false,
        onload: () => coz(h), onloaderror: () => { parcaKayitlari.delete(k); coz(null); },
      });
    });
    parcaKayitlari.set(k, s);
  }
  return s;
}
let kayitAnonsu = false;
function sirayla(sesler: Howl[], i = 0): void {
  const h = sesler[i];
  if (!h || !ayar.genel || !ayar.anons) { kayitAnonsu = false; return; }
  const id = h.play();
  h.volume(0.95, id);
  h.once("end", () => setTimeout(() => sirayla(sesler, i + 1), 90), id);
}

export async function anons(parcalar: Parca[]): Promise<void> {
  if (!ayar.genel || !ayar.anons) return;
  anonsBasi = Date.now();
  kayitAnonsu = true;
  const metin = parcalar.map((p) => p.y).filter(Boolean).join(" ");
  const sure = new Promise<null>((coz) => setTimeout(() => coz(null), 6000));
  const yuklu = await Promise.race([Promise.all(parcalar.map(async (p) => ({ p, h: await parcaYukle(p.k) }))), sure]);
  const tamam = !!yuklu && yuklu.every((x) => x.h || x.p.secmeli);
  const ding = () => { ton(784, 0.5, "sine", 0.1); ton(988, 0.5, "sine", 0.1, 0.35); ton(659, 0.7, "sine", 0.1, 0.7); };
  if (!cal("anons-gong", 0.4)) ding();
  if (tamam) {
    const sesler = yuklu!.map((x) => x.h).filter((h): h is Howl => !!h);
    setTimeout(() => sirayla(sesler), 1300);
    return;
  }
  kayitAnonsu = false;
  if (typeof speechSynthesis === "undefined") return;
  const u = new SpeechSynthesisUtterance(metin);
  u.lang = "tr-TR";
  u.rate = 0.9;
  u.volume = 1;
  const tr = turkceSesBul();
  if (tr) u.voice = tr;
  setTimeout(() => {
    try {
      // iOS'ta önceki bir cancel() konuşmayı duraklatılmış bırakabiliyor
      speechSynthesis.resume();
      speechSynthesis.speak(u);
    } catch { /* desteklenmiyor */ }
  }, 1300);
}
export function saatMetni(dk: number): string {
  const g = ((dk % 1440) + 1440) % 1440;
  return `${String(Math.floor(g / 60)).padStart(2, "0")}.${String(g % 60).padStart(2, "0")}`;
}

/** Şu an anons çalıyor mu (o sırada korna çalınmaz). */
export function anonsSuruyor(): boolean {
  // Takılı kalan anons 30 sn sonra bitmiş sayılır
  if (Date.now() - anonsBasi > 30000) return false;
  if (kayitAnonsu) return true;
  if (typeof speechSynthesis === "undefined") return false;
  return speechSynthesis.speaking || speechSynthesis.pending;
}
