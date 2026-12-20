import { balance } from "@otobus/data";
import { describe, expect, it } from "vitest";
import { applyCommand, botlariKur, checkInvariants, firma, krediLimiti, post, type World } from "../src/index.js";
import { ok, ornekDunya, runChecked } from "./helpers.js";

const N = balance.borsa.hisseSayisi;

function ikiInsan(tohum = 3) {
  const { w, firmaId, otobusler } = ornekDunya(tohum, 3_000_000);
  const kardesId = ok(w, { tip: "firmaKur", ad: "Kardeş Turizm", insan: true, ilkSube: "42" });
  const k = firma(w, kardesId)!;
  k.kasa += 3_000_000; k.ledger.acilis += 3_000_000;
  return { w, abi: firma(w, firmaId)!, kardes: k, otobusler };
}

const sorunsuz = (w: World) => expect(checkInvariants(w)).toEqual([]);

describe("borsa", () => {
  it("her firma %60 kurucu, %40 halka açık başlar; fiyat saatte bir güncellenir", () => {
    const { w, abi } = ikiInsan();
    expect(abi.hisse.sahipler[abi.id]).toBe(N * 0.6);
    expect(abi.hisse.sahipler.piyasa).toBe(N * 0.4);
    expect(abi.hisse.fiyat).toBeGreaterThan(0);
    runChecked(w, 180);
    expect(abi.hisse.gecmis.length).toBeGreaterThanOrEqual(3);
  });

  it("hisse alınır, %1 komisyon kesilir, 1 saat dolmadan satılamaz", () => {
    const { w, abi, kardes } = ikiInsan();
    const fiyat = kardes.hisse.fiyat;
    const kasa0 = abi.kasa;
    ok(w, { tip: "hisseAl", firmaId: abi.id, hedefId: kardes.id, adet: 10_000 });
    expect(kasa0 - abi.kasa).toBe(Math.round(10_000 * fiyat * 1.01));
    expect(kardes.hisse.sahipler[abi.id]).toBe(10_000);
    expect(applyCommand(w, { tip: "hisseSat", firmaId: abi.id, hedefId: kardes.id, adet: 10_000 }).ok).toBe(false);
    runChecked(w, 61);
    ok(w, { tip: "hisseSat", firmaId: abi.id, hedefId: kardes.id, adet: 10_000 });
    expect(kardes.hisse.sahipler[abi.id]).toBe(0);
    expect(applyCommand(w, { tip: "hisseAl", firmaId: abi.id, hedefId: kardes.id, adet: N }).ok).toBe(false);
    sorunsuz(w);
  });

  it("kredi: limit firma değerinin yarısı, günlük %2 faiz, geri ödeme", () => {
    const { w, abi } = ikiInsan();
    const limit = krediLimiti(w, abi);
    expect(limit).toBeGreaterThan(0);
    expect(applyCommand(w, { tip: "krediCek", firmaId: abi.id, tutar: limit + 1000 }).ok).toBe(false);
    ok(w, { tip: "krediCek", firmaId: abi.id, tutar: 100_000 });
    expect(abi.borc).toBe(100_000);
    runChecked(w, 1440 - w.dakika);
    expect(abi.ledger.toplam.faiz).toBe(-2000);
    ok(w, { tip: "krediOde", firmaId: abi.id, tutar: 100_000 });
    expect(abi.borc).toBe(0);
    sorunsuz(w);
  });

  it("bot firma: halka açık %40 + zarar ettiği gün kurucusundan %11 alınınca satın alınır", () => {
    const { w, abi } = ikiInsan();
    botlariKur(w, 2, "orta");
    runChecked(w, 600);
    const bot = w.firmalar.find((f) => !f.insan)!;
    const botOtobus = w.otobusler.filter((b) => b.firmaId === bot.id).length;
    ok(w, { tip: "hisseAl", firmaId: abi.id, hedefId: bot.id, adet: N * 0.4 });
    expect(applyCommand(w, { tip: "firmaSatinAl", firmaId: abi.id, hedefId: bot.id }).ok).toBe(false);
    // Kârdayken kurucu satmaz
    bot.netGecmis = [5000];
    expect(applyCommand(w, { tip: "kurucuPayiAl", firmaId: abi.id, hedefId: bot.id, adet: 110_000, fiyat: bot.hisse.fiyat * 1.3 }).ok).toBe(false);
    bot.netGecmis = [-5000];
    expect(applyCommand(w, { tip: "kurucuPayiAl", firmaId: abi.id, hedefId: bot.id, adet: 110_000, fiyat: bot.hisse.fiyat * 1.1 }).ok).toBe(false);
    ok(w, { tip: "kurucuPayiAl", firmaId: abi.id, hedefId: bot.id, adet: 110_000, fiyat: bot.hisse.fiyat * 1.25 });
    const onceki = w.otobusler.filter((b) => b.firmaId === abi.id).length;
    ok(w, { tip: "firmaSatinAl", firmaId: abi.id, hedefId: bot.id });
    expect(w.firmalar.includes(bot)).toBe(false);
    expect(w.otobusler.filter((b) => b.firmaId === abi.id).length).toBe(onceki + botOtobus);
    expect(w.otobusler.some((b) => b.firmaId === bot.id)).toBe(false);
    expect(w.seferler.some((t) => t.firmaId === bot.id)).toBe(false);
    sorunsuz(w);
    runChecked(w, 1500);
  });

  it("kardeşin firması ancak kurucu payı %51'in altına inince satın alınır; o da yeniden başlar", () => {
    const { w, abi, kardes } = ikiInsan();
    ok(w, { tip: "otobusAl", firmaId: kardes.id, otobusTipi: "2+2", yakit: "dizel", ikinciEl: true, sehirId: "42" });
    ok(w, { tip: "hisseAl", firmaId: abi.id, hedefId: kardes.id, adet: N * 0.4 });
    expect(applyCommand(w, { tip: "kurucuPayiAl", firmaId: abi.id, hedefId: kardes.id, adet: 1000, fiyat: 999 }).ok).toBe(false);
    // Kardeş nakit için kurucu payından satar ve abiye teklif eder
    const tid = ok(w, { tip: "hisseTeklif", firmaId: kardes.id, aliciId: abi.id, adet: 150_000, fiyat: 200_000 });
    ok(w, { tip: "teklifCevap", firmaId: abi.id, teklifId: tid, kabul: true });
    expect(kardes.hisse.sahipler[abi.id]).toBe(550_000);
    const kasa = kardes.kasa;
    ok(w, { tip: "firmaSatinAl", firmaId: abi.id, hedefId: kardes.id });
    expect(w.firmalar.includes(kardes)).toBe(true);
    expect(kardes.subeler).toEqual(["42"]);
    expect(w.otobusler.some((b) => b.firmaId === kardes.id)).toBe(false);
    expect(Math.abs(kardes.kasa - kasa * balance.iflas.satinAlinanKasaPayi)).toBeLessThanOrEqual(1);
    expect(kardes.hisse.sahipler[kardes.id]).toBe(N * 0.6);
    expect(abi.subeler).toContain("42");
    sorunsuz(w);
  });

  it("kasa eksi kalırsa 1 gün sonra banka otobüs satar; otobüs kalmazsa iflas ve yeniden başlangıç", () => {
    const { w, abi } = ikiInsan();
    post(abi, w.dakika, "diger", -abi.kasa - 2_000_000, "deneme borcu");
    const n0 = w.otobusler.filter((b) => b.firmaId === abi.id).length;
    expect(n0).toBe(3);
    runChecked(w, 1440 + 5);
    expect(w.otobusler.filter((b) => b.firmaId === abi.id).length).toBe(2);
    runChecked(w, 4 * 60);
    expect(w.haberler.some((h) => h.metin.includes("iflas etti"))).toBe(true);
    expect(abi.kasa).toBeGreaterThanOrEqual(0);
    expect(w.otobusler.filter((b) => b.firmaId === abi.id)).toHaveLength(1);
    expect(abi.subeler).toHaveLength(1);
    sorunsuz(w);
  });

  it("kasa biraz ekside kalırsa banka önce otomatik kredi verir, otobüs satmaz", () => {
    const { w, abi } = ikiInsan();
    post(abi, w.dakika, "diger", -abi.kasa - 30_000, "deneme gideri");
    runChecked(w, 1440 + 5);
    expect(w.otobusler.filter((b) => b.firmaId === abi.id)).toHaveLength(3);
    expect(abi.borc).toBeGreaterThan(30_000);
    expect(abi.kasa).toBeGreaterThanOrEqual(0);
    expect(w.haberler.some((h) => h.metin.includes("otomatik kredi"))).toBe(true);
    sorunsuz(w);
  });

  it("otobüssüz kalan ve kasası yetmeyen oyuncuya banka kredisiyle otobüs verir", () => {
    const { w, abi } = ikiInsan();
    w.otobusler = w.otobusler.filter((b) => b.firmaId !== abi.id);
    w.seferler = w.seferler.filter((t) => t.firmaId !== abi.id);
    post(abi, w.dakika, "diger", -abi.kasa + 40_000, "deneme gideri");
    runChecked(w, 1440 - (w.dakika % 1440) + 1);
    const bus = w.otobusler.filter((b) => b.firmaId === abi.id);
    expect(bus).toHaveLength(1);
    expect(abi.borc).toBeGreaterThan(0);
    expect(w.haberler.some((h) => h.metin.includes("banka") && h.metin.includes(bus[0]!.plaka))).toBe(true);
    sorunsuz(w);
  });

  it("uyuyan firmaya maaş, faiz, sigorta işlemez; banka süresi durur", () => {
    const { w, abi } = ikiInsan();
    ok(w, { tip: "krediCek", firmaId: abi.id, tutar: 10_000 });
    ok(w, { tip: "firmaUyku", firmaId: abi.id, uyku: true });
    post(abi, w.dakika, "diger", -abi.kasa - 1_000, "deneme gideri");
    const kasa = abi.kasa;
    runChecked(w, 3 * 1440);
    expect(abi.kasa).toBe(kasa);
    expect(w.otobusler.filter((b) => b.firmaId === abi.id)).toHaveLength(3);
    ok(w, { tip: "firmaUyku", firmaId: abi.id, uyku: false });
    runChecked(w, 1440 + 60);
    expect(abi.kasa).toBeGreaterThanOrEqual(0);
    sorunsuz(w);
  });

  it("şube bota satılır ya da kardeşe teklif edilir; kapatınca %40 döner", () => {
    const { w, abi, kardes } = ikiInsan();
    botlariKur(w, 1, "orta");
    const bot = w.firmalar.find((f) => !f.insan)!;
    bot.kasa += 1_000_000; bot.ledger.acilis += 1_000_000;
    const botaSatilan = ["10", "20", "45", "26", "16"].find((s) => !bot.subeler.includes(s))!;
    ok(w, { tip: "subeAc", firmaId: abi.id, sehirId: botaSatilan });
    ok(w, { tip: "subeAc", firmaId: abi.id, sehirId: "35" });
    ok(w, { tip: "subeAc", firmaId: abi.id, sehirId: "41" });
    expect(applyCommand(w, { tip: "subeSat", firmaId: abi.id, sehirId: botaSatilan, aliciId: bot.id, fiyat: 5_000_000 }).ok).toBe(false);
    ok(w, { tip: "subeSat", firmaId: abi.id, sehirId: botaSatilan, aliciId: bot.id, fiyat: 70_000 });
    expect(bot.subeler).toContain(botaSatilan);
    expect(abi.subeler).not.toContain(botaSatilan);
    const tid = ok(w, { tip: "subeSat", firmaId: abi.id, sehirId: "35", aliciId: kardes.id, fiyat: 80_000 });
    expect(kardes.subeler).not.toContain("35");
    ok(w, { tip: "teklifCevap", firmaId: kardes.id, teklifId: tid, kabul: true });
    expect(kardes.subeler).toContain("35");
    const kasa = abi.kasa;
    ok(w, { tip: "subeKapat", firmaId: abi.id, sehirId: "41" });
    expect(abi.kasa - kasa).toBe(Math.round(balance.sube.ortaIl * 0.4));
    sorunsuz(w);
  });

  it("kârlı firma hissedarlarına temettü öder", () => {
    const { w, abi, kardes } = ikiInsan();
    ok(w, { tip: "hisseAl", firmaId: abi.id, hedefId: kardes.id, adet: 100_000 });
    kardes.gunluk.net = 1_000_000;
    runChecked(w, 1440 - w.dakika);
    expect(abi.ledger.son.find((x) => x.kategori === "temettu" && x.tutar > 0)?.tutar).toBe(Math.round(1_000_000 * 0.1 * 0.1));
  });
});
