// Ekran denetimi için gerçekçi bir kayıt üretir (usta oyuncu 6 gün oynar, sonra insan olur).
import { it } from "vitest";
import { writeFileSync } from "node:fs";
import { applyCommand, botlariKur, createWorld, step } from "../../packages/sim-core/src/index.js";
it("kayıt üret", () => {
  const w = createWorld(11);
  const r = applyCommand(w, { tip: "firmaKur", ad: "Test Turizm", insan: true, ilkSube: process.env.SUBE ?? "34" });
  if (!r.ok) throw new Error(r.hata);
  const f = w.firmalar.find((x) => x.id === r.id)!;
  f.bot = { zorluk: "usta", sonKarar: 0 };
  botlariKur(w, 6, "orta");
  for (let i = 0; i < Number(process.env.GUN ?? 6) * 1440 + 600; i++) step(w);
  delete f.bot;
  writeFileSync(process.env.CIKTI ?? "/tmp/gez/kayit.json", JSON.stringify(w));
  console.log("otobüs", w.otobusler.filter((b) => b.firmaId === f.id).length, "kasa", f.kasa, "boyut", JSON.stringify(w).length);
}, 300_000);
