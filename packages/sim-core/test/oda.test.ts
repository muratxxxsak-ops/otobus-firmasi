import { describe, expect, it } from "vitest";
import { BellekOdasi, DEVIR_MS, KAYIT_ARALIGI_DK, Oda, checkInvariants, createRng, dunyaOzeti, range, type Command, type Result } from "../src/index.js";

const bekle = () => new Promise((r) => setTimeout(r, 0));

function kurulum() {
  const oda = new BellekOdasi();
  let simdi = 1_000_000;
  const saat = () => simdi;
  const ilerlet = (ms: number) => { simdi += ms; };
  return { oda, saat, ilerlet };
}

/** Bir saniyelik tur: herkes tıklar, ağ dağıtılır. */
async function tur(odalar: Oda[], ortam: ReturnType<typeof kurulum>, n = 1, haric: Oda[] = []) {
  for (let i = 0; i < n; i++) {
    ortam.ilerlet(1000);
    for (const o of odalar) if (!haric.includes(o)) o.tik();
    await bekle();
    ortam.oda.dagit();
    await bekle();
    ortam.oda.dagit();
  }
}

async function ikiOyuncu(tohum = 5) {
  const ortam = kurulum();
  const depoA = ortam.oda.istemci();
  const depoB = ortam.oda.istemci();
  const a = await Oda.kur(depoA, { oid: "abi", oyuncuAdi: "Abi", firmaAdi: "Abi Turizm", ilkSube: "34", tohum, botSayisi: 3, zorluk: "orta" }, ortam.saat);
  if (typeof a === "string") throw new Error(a);
  ortam.oda.dagit();
  const b = await Oda.katil(depoB, "kardes", "Kardeş", ortam.saat);
  if (typeof b === "string") throw new Error(b);
  ortam.oda.dagit();
  const sonuclar = new Map<string, Result>();
  for (const o of [a, b]) o.onSonuc = (id, r) => sonuclar.set(id, r);
  const id = b.gonder({ tip: "firmaKur", ad: "Kardeş Turizm", insan: false, ilkSube: "42" });
  await tur([a, b], ortam, 5);
  expect(sonuclar.get(id)?.ok).toBe(true);
  return { ortam, a, b, depoA, depoB, sonuclar };
}

/** Sonuç gelene kadar (en fazla 20 tur) ilerletir. */
async function sonucuBekle(odalar: Oda[], ortam: ReturnType<typeof kurulum>, sonuclar: Map<string, Result>, ids: string[], haric: Oda[] = []) {
  for (let i = 0; i < 20 && ids.some((id) => !sonuclar.has(id)); i++) await tur(odalar, ortam, 1, haric);
}

const otobusAl = (o: Oda, sehirId: string): Command => ({ tip: "otobusAl", firmaId: o.firmam!.id, otobusTipi: "2+2", yakit: "dizel", ikinciEl: true, sehirId });

describe("çok oyunculu oda", () => {
  it("iki telefon aynı dünyayı birebir aynı yürütür", async () => {
    const { ortam, a, b, sonuclar } = await ikiOyuncu();
    expect(a.rol).toBe("kurucu");
    expect(b.rol).toBe("misafir");
    expect(b.firmam?.ad).toBe("Kardeş Turizm");
    expect(b.firmam?.insan).toBe(true);
    expect(a.firmam?.ad).toBe("Abi Turizm");
    const i1 = a.gonder(otobusAl(a, "34"));
    const i2 = b.gonder(otobusAl(b, "42"));
    await sonucuBekle([a, b], ortam, sonuclar, [i1, i2]);
    expect(sonuclar.get(i1)?.ok).toBe(true);
    expect(sonuclar.get(i2)?.ok).toBe(true);
    const bus = b.w.otobusler.find((x) => x.firmaId === b.firmam!.id)!;
    expect(bus.plaka.startsWith("42 ")).toBe(true);
    const i3 = b.gonder({ tip: "seferAc", firmaId: b.firmam!.id, otobusId: bus.id, duraklar: ["42", "6"], kalkisDk: b.w.dakika + 300, hiz: "normal", donus: { beklemeDk: 60 } });
    await sonucuBekle([a, b], ortam, sonuclar, [i3]);
    expect(sonuclar.get(i3)).toMatchObject({ ok: true });
    await tur([a, b], ortam, KAYIT_ARALIGI_DK * 2 + 30);
    expect(b.w.dakika).toBeGreaterThan(KAYIT_ARALIGI_DK * 2);
    expect(Math.abs(a.w.dakika - b.w.dakika)).toBeLessThanOrEqual(3);
    // Aynı dakikada iki dünya aynı
    while (b.w.dakika < a.w.dakika) await tur([b], ortam, 1);
    expect(dunyaOzeti(b.w)).toBe(dunyaOzeti(a.w));
    expect(b.sayac.yenidenYukleme).toBe(0);
    expect(b.w.seferler.some((t) => t.firmaId === b.firmam!.id && t.durum !== "satista")).toBe(true);
  });

  it("çevrimdışı oyuncunun firması uyur (maaş işlemez), dönünce uyanır; iki dünya aynı kalır", async () => {
    const { ortam, a, b, sonuclar } = await ikiOyuncu();
    const i1 = b.gonder({ tip: "personelAl", firmaId: b.firmam!.id, personelId: b.w.personel.find((p) => p.firmaId === null && p.rol === "sofor")!.id });
    await sonucuBekle([a, b], ortam, sonuclar, [i1]);
    expect(sonuclar.get(i1)?.ok).toBe(true);
    // Kardeş uygulamayı kapattı: sadece kurucu çalışır
    await tur([a], ortam, 60);
    const fk = a.w.firmalar.find((f) => f.sahip === "kardes")!;
    expect(fk.uyku).toBe(true);
    expect(a.w.firmalar.find((f) => f.sahip === "abi")!.uyku).toBeUndefined();
    const kasa = fk.kasa;
    // Bir oyun günü geçsin: kardeşin maaşı kesilmez
    const hedef = a.w.dakika + 1500;
    while (a.w.dakika < hedef) await tur([a], ortam, 50);
    expect(a.w.firmalar.find((f) => f.sahip === "kardes")!.kasa).toBe(kasa);
    // Kendi uyku komutunu gönderemez
    const i2 = b.gonder({ tip: "firmaUyku", firmaId: b.firmam!.id, uyku: true });
    await sonucuBekle([a, b], ortam, sonuclar, [i2]);
    expect(sonuclar.get(i2)?.ok).toBe(false);
    await tur([a, b], ortam, 10);
    expect(a.w.firmalar.find((f) => f.sahip === "kardes")!.uyku).toBeUndefined();
    while (b.w.dakika < a.w.dakika) await tur([b], ortam, 1);
    expect(dunyaOzeti(b.w)).toBe(dunyaOzeti(a.w));
    expect(checkInvariants(a.w)).toEqual([]);
  }, 30_000);

  it("başkasının firmasına komut verilemez", async () => {
    const { ortam, a, b, sonuclar } = await ikiOyuncu();
    const id = b.gonder(otobusAl(a, "34"));
    await sonucuBekle([a, b], ortam, sonuclar, [id]);
    expect(sonuclar.get(id)).toEqual({ ok: false, hata: "Bu firma senin değil" });
    expect(a.w.otobusler.filter((x) => x.firmaId === a.firmam!.id)).toHaveLength(0);
  });

  it("kurucu çıkarsa diğer telefon devralır; geri dönen eski kurucu misafir olur ve eşitlenir", async () => {
    const { ortam, a, b, depoA, sonuclar } = await ikiOyuncu();
    await tur([a, b], ortam, 20);
    depoA.kopuk = true; // abinin telefonu kilitlendi
    await tur([a, b], ortam, Math.ceil(DEVIR_MS / 1000) + 3, [a]);
    expect(b.rol).toBe("kurucu");
    expect(b.sayac.devir).toBe(1);
    const dk = b.w.dakika;
    const id = b.gonder(otobusAl(b, "42"));
    await tur([a, b], ortam, 30, [a]);
    expect(sonuclar.get(id)?.ok).toBe(true);
    expect(b.w.dakika).toBeGreaterThan(dk + 20);
    // Abi geri döner: kopukken kendi başına ilerlemiş olsa bile yazamaz, misafir olup eşitlenir
    depoA.kopuk = false;
    await tur([a, b], ortam, 5);
    await bekle();
    ortam.oda.dagit();
    await tur([a, b], ortam, 5);
    expect(a.rol).toBe("misafir");
    while (a.w.dakika < b.w.dakika) await tur([a], ortam, 1);
    expect(dunyaOzeti(a.w)).toBe(dunyaOzeti(b.w));
    // Abi komut gönderebilir, yeni kurucu işler
    const id2 = a.gonder(otobusAl(a, "34"));
    await sonucuBekle([a, b], ortam, sonuclar, [id2]);
    expect(sonuclar.get(id2)?.ok).toBe(true);
  });

  it("ikisi de çıkıp dönerse oyun kaldığı yerden sürer", async () => {
    const { ortam, a, b, depoA } = await ikiOyuncu();
    a.gonder(otobusAl(a, "34"));
    await tur([a, b], ortam, KAYIT_ARALIGI_DK + 10);
    await a.bosalt();
    const dk = a.w.dakika;
    const ozet = dunyaOzeti(a.w);
    a.durdur(); b.durdur();
    ortam.ilerlet(3_600_000);
    const a2 = await Oda.katil(ortam.oda.istemci(), "abi", "Abi", ortam.saat);
    if (typeof a2 === "string") throw new Error(a2);
    expect(a2.rol).toBe("kurucu");
    expect(a2.w.dakika).toBe(dk);
    expect(dunyaOzeti(a2.w)).toBe(ozet);
    void depoA;
    const b2 = await Oda.katil(ortam.oda.istemci(), "kardes", "Kardeş", ortam.saat);
    if (typeof b2 === "string") throw new Error(b2);
    ortam.oda.dagit();
    await tur([a2, b2], ortam, 10);
    expect(b2.rol).toBe("misafir");
    expect(a2.w.dakika).toBeGreaterThan(dk);
    while (b2.w.dakika < a2.w.dakika) await tur([b2], ortam, 1);
    expect(dunyaOzeti(b2.w)).toBe(dunyaOzeti(a2.w));
  });

  it("kayan misafir kayıt anında bunu fark eder ve kendini düzeltir", async () => {
    const { ortam, a, b } = await ikiOyuncu();
    await tur([a, b], ortam, 10);
    b.w.firmalar[0]!.kasa += 1; // bozulma
    await tur([a, b], ortam, KAYIT_ARALIGI_DK + 10);
    expect(b.sayac.yenidenYukleme).toBeGreaterThanOrEqual(1);
    while (b.w.dakika < a.w.dakika) await tur([b], ortam, 1);
    expect(dunyaOzeti(b.w)).toBe(dunyaOzeti(a.w));
  });

  it("duraklatma ancak iki oyuncu da isterse olur; hız en yavaş isteyene göre", async () => {
    const { ortam, a, b } = await ikiOyuncu();
    a.hizIste(0);
    await tur([a, b], ortam, 3);
    expect(a.hiz).toBe(1);
    b.hizIste(0);
    await tur([a, b], ortam, 3);
    expect(a.hiz).toBe(0);
    const dk = a.w.dakika;
    await tur([a, b], ortam, 20);
    expect(a.w.dakika).toBe(dk);
    expect(b.rol).toBe("misafir"); // duraklatmada da nabız sürer, devir olmaz
    a.hizIste(4); b.hizIste(2);
    await tur([a, b], ortam, 3);
    expect(a.hiz).toBe(2);
    expect(b.hiz).toBe(2);
  });

  it("rastgele komutlar ve kopmalarla 1500 dakika: iki dünya sonunda aynı, kurallar bozulmaz", async () => {
    const { ortam, a, b, depoA, depoB } = await ikiOyuncu(9);
    const rng = createRng(77);
    const sehirler = ["6", "16", "35", "41", "42", "26"];
    let kopuk: { depo: typeof depoA; oda: Oda; bitis: number } | null = null;
    for (let i = 0; i < 1500; i++) {
      if (!kopuk && range(rng, 0, 1) < 0.004) {
        const hangisi = range(rng, 0, 1) < 0.5;
        kopuk = { depo: hangisi ? depoA : depoB, oda: hangisi ? a : b, bitis: i + Math.floor(range(rng, 3, 40)) };
        kopuk.depo.kopuk = true;
      }
      if (kopuk && i >= kopuk.bitis) { kopuk.depo.kopuk = false; kopuk = null; }
      for (const o of [a, b]) {
        if (kopuk?.oda === o || range(rng, 0, 1) > 0.03) continue;
        const f = o.firmam;
        if (!f) continue;
        const otobusler = o.w.otobusler.filter((x) => x.firmaId === f.id);
        const r = range(rng, 0, 1);
        if (r < 0.3 || otobusler.length === 0) o.gonder(otobusAl(o, f.subeler[0]!));
        else {
          const bus = otobusler[Math.floor(range(rng, 0, otobusler.length))]!;
          const hedef = sehirler[Math.floor(range(rng, 0, sehirler.length))]!;
          o.gonder({ tip: "seferAc", firmaId: f.id, otobusId: bus.id, duraklar: [f.subeler[0]!, hedef], kalkisDk: o.w.dakika + 120, hiz: "normal", donus: { beklemeDk: 30 } });
        }
      }
      // Ağ gecikmesi: bazen dağıtım bir tur gecikir
      ortam.ilerlet(1000);
      for (const o of [a, b]) o.tik();
      await bekle();
      if (range(rng, 0, 1) < 0.8) ortam.oda.dagit();
      await bekle();
    }
    if (kopuk) kopuk.depo.kopuk = false;
    await tur([a, b], ortam, 20);
    const [k, m] = a.rol === "kurucu" ? [a, b] : [b, a];
    expect(m.rol).toBe("misafir");
    await k.bosalt();
    ortam.oda.dagit();
    for (let i = 0; i < 200 && m.w.dakika < k.w.dakika; i++) await tur([m], ortam, 1);
    expect(m.w.dakika).toBe(k.w.dakika);
    expect(dunyaOzeti(m.w)).toBe(dunyaOzeti(k.w));
    expect(checkInvariants(k.w)).toEqual([]);
    expect(k.w.otobusler.filter((x) => x.firmaId === a.firmam!.id).length).toBeGreaterThan(0);
    expect(k.w.otobusler.filter((x) => x.firmaId === b.firmam!.id).length).toBeGreaterThan(0);
  }, 60000);
});
