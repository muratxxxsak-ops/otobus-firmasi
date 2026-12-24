import { describe, expect, test } from "vitest";
import { existsSync } from "node:fs";
import { loadAllCities } from "@otobus/data";
import { BOT_ADLARI } from "../src/bot.js";
import { ANONS, anahtar, sayiYazi, tumParcalar } from "../../../apps/client/src/anonsParca.js";

const klasor = new URL("../../../apps/client/public/anons/", import.meta.url);
const sehirler = loadAllCities().map((c) => c.ad);

describe("anons kayıtları", () => {
  test("her parçanın kaydı var (yeni şehir eklenince tools/anons ile seslendir)", () => {
    const eksik = tumParcalar(sehirler, BOT_ADLARI).filter((p) => !existsSync(new URL(p.k + ".mp3", klasor))).map((p) => p.k);
    expect(eksik).toEqual([]);
  });
  test("anonslar hep listedeki parçalardan kurulur", () => {
    const var_ = new Set(tumParcalar(sehirler, BOT_ADLARI).map((p) => p.k));
    const anonslar = [
      ANONS.kalkis("Kervan Turizm", 14 * 60 + 5, "Ankara", 32), ANONS.kalkis("Benim Firmam", 0, "Şanlıurfa", 1),
      ANONS.sonCagri("Benim Firmam", "İstanbul", 7), ANONS.yanasti("Mavi Yol", "Iğdır", 12),
      ANONS.hosgeldiniz("Erbil"), ANONS.mola(), ANONS.vardik("Çorum", true), ANONS.vardik("Çorum", false),
    ];
    for (const a of anonslar) for (const p of a) if (!p.secmeli) expect(var_.has(p.k), p.k).toBe(true);
  });
  test("anahtar ve sayılar", () => {
    expect(anahtar("İstanbul")).toBe("istanbul");
    expect(anahtar("Şanlıurfa seferi,")).toBe("sanliurfa-seferi");
    expect(sayiYazi(47)).toBe("kırk yedi");
    expect(ANONS.kalkis("X", 14 * 60 + 5, "Ankara", 3).map((p) => p.s ?? p.y).slice(2, 4)).toEqual(["saat on dört", "sıfır beş"]);
  });
});
