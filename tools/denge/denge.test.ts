// Denge simülasyonu: "usta" ve "acemi" otomatik oyuncular botlarla 15 oyun günü (≈6 gerçek saat) oynar.
// Çalıştırma: npx vitest run --config tools/denge/vitest.config.ts
import { describe, it } from "vitest";
import { applyCommand, botlariKur, createWorld, firmaDegeri, step, checkInvariants, type World } from "../../packages/sim-core/src/index.js";

const GUN = Number(process.env.GUN ?? 15);
const TOHUMLAR = (process.env.TOHUM ?? "1,2,3").split(",").map(Number);

function oyna(tohum: number, tip: "usta" | "acemi", botSayisi = 8) {
  const w: World = createWorld(tohum);
  const r = applyCommand(w, { tip: "firmaKur", ad: "Oyuncu Turizm", insan: true, ilkSube: "34" });
  if (!r.ok) throw new Error(r.hata);
  const f = w.firmalar.find((x) => x.id === r.id)!;
  f.bot = { zorluk: tip, sonKarar: 0 };
  botlariKur(w, botSayisi, "orta");
  const rapor: string[] = [];
  let hepsi: number | undefined;
  for (let d = 1; d <= GUN * 1440; d++) {
    step(w);
    if (d % 1440 === 0) {
      const v = checkInvariants(w);
      if (v.length) throw new Error(v.join("; "));
      const otobus = w.otobusler.filter((b) => b.firmaId === f.id).length;
      const deger = firmaDegeri(w, f);
      if (hepsi === undefined && otobus >= 81) hepsi = d / 1440;
      rapor.push(`G${d / 1440}: ${otobus} otobüs, ${f.subeler.length} şube, kasa ${Math.round(f.kasa / 1000)}k, değer ${Math.round(deger / 1000)}k, iflas ${f.ledger.toplam.iflas ? "VAR" : "-"}`);
    }
  }
  const botDeger = w.firmalar.filter((x) => x.bot && x !== f).map((x) => firmaDegeri(w, x));
  return { rapor, hepsi, iflas: !!f.ledger.toplam.iflas || w.otobusler.filter((b) => b.firmaId === f.id).length === 0, deger: firmaDegeri(w, f), botOrt: botDeger.reduce((s, x) => s + x, 0) / Math.max(1, botDeger.length) };
}

describe("denge", () => {
  for (const tip of ["usta", "acemi"] as const) {
    for (const t of TOHUMLAR) {
      it(`${tip} tohum ${t}`, () => {
        const s = oyna(t, tip);
        console.log(`\n=== ${tip} tohum ${t}: 81 otobüse ulaşma ${s.hepsi ?? "-"} gün, iflas ${s.iflas}, değer ${Math.round(s.deger / 1000)}k, bot ort ${Math.round(s.botOrt / 1000)}k\n${s.rapor.join("\n")}`);
      }, 600_000);
    }
  }
});
