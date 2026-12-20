// Hata taraması: rastgele (ama gerçekçi) komutlar veren iki "insan" oyuncu + botlar, uzun süre.
// Her gün kurallar, takılan seferler, NaN değerler ve kayıt/yükleme eşitliği denetlenir.
// Çalıştırma: TOHUM=1,2 GUN=30 npx vitest run --config tools/denge/vitest.config.ts tarama
import { describe, expect, it } from "vitest";
import { applyCommand, botlariKur, checkInvariants, createRng, dunyaOzeti, kayitGoc, OTO_KARAR_SECENEKLERI, range, step, type Command, type World } from "../../packages/sim-core/src/index.js";
const EKLENTILER = { klima: 1, ekran: 1, wifi: 1, usb: 1, muzik: 1, diz: 1, hgs: 1, takograf: 1, gps: 1 };

const GUN = Number(process.env.GUN ?? 20);
const TOHUMLAR = (process.env.TOHUM ?? "1,2,3").split(",").map(Number);

function sec<T>(r: ReturnType<typeof createRng>, a: readonly T[]): T { return a[Math.floor(range(r, 0, 1) * a.length)]!; }

function rastgeleKomut(w: World, fid: string, r: ReturnType<typeof createRng>): Command | undefined {
  const f = w.firmalar.find((x) => x.id === fid)!;
  const bus = w.otobusler.filter((b) => b.firmaId === fid);
  const pers = w.personel.filter((p) => p.firmaId === fid);
  const aday = w.personel.filter((p) => p.firmaId === null);
  const sehirler = Object.keys(w.sehirler).filter((s) => !w.sehirler[s]!.yurtDisi);
  const b = bus.length ? sec(r, bus) : undefined;
  const x = range(r, 0, 1);
  const benimSeferler = w.seferler.filter((t) => t.firmaId === fid && t.durum === "satista");
  const kart = w.kartlar.find((k) => k.firmaId === fid);
  if (kart && x < 0.5) return { tip: "kartSec", firmaId: fid, kartId: kart.id, secenek: sec(r, kart.secenekler).id };
  const secim = Math.floor(range(r, 0, 22));
  switch (secim) {
    case 0: case 1: return { tip: "otobusAl", firmaId: fid, otobusTipi: sec(r, ["2+1", "2+2", "1+1"] as const), yakit: "dizel", ikinciEl: range(r, 0, 1) < 0.6, sehirId: sec(r, f.subeler) };
    case 2: if (aday.length) return { tip: "personelAl", firmaId: fid, personelId: sec(r, aday).id }; return;
    case 3: if (pers.length && b) return { tip: "personelAta", firmaId: fid, personelId: sec(r, pers).id, otobusId: b.id }; return;
    case 4: case 5: case 6: {
      if (!b) return;
      const nereden = b.sehirId;
      const nereye = sec(r, f.subeler.length > 1 ? f.subeler.filter((s) => s !== nereden) : sehirler.filter((s) => s !== nereden));
      if (!nereye || nereye === nereden) return;
      return { tip: "seferAc", firmaId: fid, otobusId: b.id, duraklar: [nereden, nereye], kalkisDk: w.dakika + Math.floor(range(r, 60, 600)), hiz: "normal", ...(range(r, 0, 1) < 0.5 ? { donus: { beklemeDk: 90 } } : {}) };
    }
    case 7: {
      if (!b || f.subeler.length < 2) return;
      const nereye = sec(r, f.subeler.filter((s) => s !== b.sehirId));
      if (!nereye) return;
      return { tip: "hatAc", firmaId: fid, otobusId: b.id, duraklar: [b.sehirId, nereye], kalkisDk: w.dakika + 120, hiz: "normal", donusBeklemeDk: 90, tekrarBeklemeDk: 120 };
    }
    case 8: if (f.hatlar.length && x < 0.3) return { tip: "hatKapat", firmaId: fid, hatId: sec(r, f.hatlar).id }; return;
    case 9: return { tip: "subeAc", firmaId: fid, sehirId: sec(r, sehirler) };
    case 10: if (b) return { tip: "eklentiTak", firmaId: fid, otobusId: b.id, eklenti: sec(r, Object.keys(EKLENTILER)) as never }; return;
    case 11: if (b) return { tip: "bakimYap", firmaId: fid, otobusId: b.id }; return;
    case 12: if (benimSeferler.length && x < 0.3) return { tip: "seferIptal", firmaId: fid, seferId: sec(r, benimSeferler).id }; return;
    case 13: if (pers.length && x < 0.2) return { tip: "personelCikar", firmaId: fid, personelId: sec(r, pers).id }; return;
    case 14: return { tip: "krediCek", firmaId: fid, tutar: 20_000 };
    case 15: return { tip: "krediOde", firmaId: fid, tutar: 20_000 };
    case 16: return { tip: "reklamVer", firmaId: fid, tur: sec(r, ["billboard", "sosyal", "bayram"] as const), sehirId: sec(r, f.subeler) };
    case 17: { const g = sec(r, w.firmalar.filter((y) => y.id !== fid)); if (g) return { tip: "hisseAl", firmaId: fid, hedefId: g.id, adet: 10 }; return; }
    case 18: if (b) return { tip: "sponsorAyarla", firmaId: fid, otobusId: b.id, acik: x < 0.5 }; return;
    case 19: if (x < 0.15) return { tip: "ikAyar", firmaId: fid, ayar: { acik: x > 0.03, hostes: x > 0.06, yedek: x > 0.09, minYildiz: 1 + Math.floor(x * 30) % 4 } }; return;
    case 21: if (x < 0.2) { const tur = sec(r, ["mola", "kaza", "kapanma", "ariza"] as const); return { tip: "otoKarar", firmaId: fid, tur, secim: x < 0.05 ? null : sec(r, OTO_KARAR_SECENEKLERI[tur]).id }; } return;
    case 20: return { tip: "acenteAc", firmaId: fid, sehirId: sec(r, sehirler) };
  }
}

function anomaliler(w: World): string[] {
  const v = checkInvariants(w);
  for (const f of w.firmalar) {
    for (const [ad, d] of Object.entries({ kasa: f.kasa, puan: f.puan, fiyat: f.hisse.fiyat, borc: f.borc })) if (!Number.isFinite(d)) v.push(`${f.ad}: ${ad} sayı değil (${d})`);
  }
  for (const t of w.seferler) {
    if (t.durum === "satista" && w.dakika - t.kalkisDk > 16 * 60) v.push(`${t.id} (${w.firmalar.find((f) => f.id === t.firmaId)?.ad}): kalkış saati 16 saattir geçmiş ama hâlâ satışta (takılmış)`);
    if (t.durum === "yolda" && w.dakika - (t.kalkisDk) > 3 * 1440) v.push(`${t.id}: 3 gündür yolda`);
    if (!Number.isFinite(t.gelir) || !Number.isFinite(t.gider)) v.push(`${t.id}: gelir/gider sayı değil`);
  }
  for (const b of w.otobusler) {
    if (!Number.isFinite(b.durum) || b.durum < 0 || b.durum > 100) v.push(`${b.plaka}: durum ${b.durum}`);
    if (!w.sehirler[b.sehirId]) v.push(`${b.plaka}: bilinmeyen şehirde ${b.sehirId}`);
  }
  return v;
}

describe("tarama", () => {
  for (const tohum of TOHUMLAR) {
    it(`tohum ${tohum}: ${GUN} gün rastgele oyun`, async () => {
      const w = createWorldWith(tohum);
      const r = createRng(tohum * 7919);
      const insanlar = w.firmalar.filter((f) => f.insan).map((f) => f.id);
      const hatalar = new Map<string, number>();
      const sorunlar: string[] = [];
      for (let d = 1; d <= GUN * 1440; d++) {
        if (d % 30 === 0) {
          for (const fid of insanlar) {
            if (!w.firmalar.some((f) => f.id === fid)) continue;
            const c = rastgeleKomut(w, fid, r);
            if (!c) continue;
            let res;
            try { res = applyCommand(w, c); } catch (e) { sorunlar.push(`G${Math.floor(w.dakika / 1440)} ${c.tip} çöktü: ${(e as Error).stack?.split("\n").slice(0, 3).join(" | ")}`); continue; }
            if (!res.ok) hatalar.set(`${c.tip}: ${res.hata}`, (hatalar.get(`${c.tip}: ${res.hata}`) ?? 0) + 1);
          }
        }
        // İkinci oyuncu geceleri çevrimdışı (uyku)
        const saat = Math.floor((w.dakika % 1440) / 60);
        const k = w.firmalar.find((f) => f.id === insanlar[1]);
        if (k && (saat >= 1 && saat < 8) !== !!k.uyku) applyCommand(w, { tip: "firmaUyku", firmaId: k.id, uyku: !k.uyku });
        if (process.env.DOKUM_DK && w.dakika === Number(process.env.DOKUM_DK)) { (await import("node:fs")).writeFileSync("/tmp/gez/dokum-dk.json", JSON.stringify(w)); break; }
        try { step(w); } catch (e) { sorunlar.push(`G${Math.floor(w.dakika / 1440)} adım çöktü: ${(e as Error).stack?.split("\n").slice(0, 4).join(" | ")}`); break; }
        if (d % 360 === 0) {
          const yeni = anomaliler(w);
          if (yeni.length && process.env.DOKUM && !sorunlar.length) (await import("node:fs")).writeFileSync(process.env.DOKUM, JSON.stringify(w));
          for (const s of yeni) sorunlar.push(`G${(w.dakika / 1440).toFixed(2)} ${s}`);
        }
        if (d % (5 * 1440) === 0) {
          // Kayıt/yükleme: yüklenen dünya aynı yoldan devam etmeli
          const kopya = kayitGoc(JSON.parse(JSON.stringify(w)));
          for (let i = 0; i < 120; i++) { step(kopya); }
          const asil = JSON.parse(JSON.stringify(w)) as World;
          for (let i = 0; i < 120; i++) step(asil);
          if (dunyaOzeti(kopya) !== dunyaOzeti(asil)) sorunlar.push(`G${d / 1440}: kayıttan yüklenen dünya farklı ilerliyor`);
        }
        if (sorunlar.length > 40) break;
      }
      const ozet = w.firmalar.filter((f) => f.insan).map((f) => `${f.ad}: ${w.otobusler.filter((b) => b.firmaId === f.id).length} otobüs, kasa ${Math.round(f.kasa / 1000)}k, borç ${Math.round(f.borc / 1000)}k, iflas ${f.ledger.toplam.iflas ?? 0}`);
      const red = [...hatalar.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([m, n]) => `${n}× ${m}`);
      console.log(`\n=== tohum ${tohum}\n${ozet.join("\n")}\n--- reddedilen komutlar\n${red.join("\n")}\n--- sorunlar (${sorunlar.length})\n${[...new Set(sorunlar)].slice(0, 40).join("\n")}`);
      expect([...new Set(sorunlar.map((s) => s.replace(/^G[\d.]+ /, "")))].slice(0, 8)).toEqual([]);
    }, 900_000);
  }
});

import { createWorld } from "../../packages/sim-core/src/index.js";
function createWorldWith(tohum: number): World {
  const w = createWorld(tohum);
  for (const [ad, sube] of [["Abi Turizm", "34"], ["Kardeş Turizm", "42"]] as const) {
    const r = applyCommand(w, { tip: "firmaKur", ad, insan: true, ilkSube: sube, sahip: ad, ik: true });
    if (!r.ok) throw new Error(r.hata);
  }
  botlariKur(w, 6, "orta");
  return w;
}
