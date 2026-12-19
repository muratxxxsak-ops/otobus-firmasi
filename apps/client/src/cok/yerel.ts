// Tarayıcı içi oda deposu: aynı tarayıcıdaki iki sekme localStorage üzerinden konuşur.
// Yalnızca testler ve geliştirme için (adres çubuğunda ?yerel=1).
import type { Istek, OdaDepo, OdaDurumu, Oyuncu } from "@otobus/sim-core";

type Dinleyici = (anahtar: string) => void;
const dinleyiciler = new Set<Dinleyici>();
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => { if (e.key) for (const d of dinleyiciler) d(e.key); });
}

export function yerelDepo(kod: string): OdaDepo {
  const k = (ad: string) => `yerelOda:${kod}:${ad}`;
  const oku = <T>(ad: string): T | null => { const s = localStorage.getItem(k(ad)); return s ? (JSON.parse(s) as T) : null; };
  const yaz = (ad: string, v: unknown) => {
    localStorage.setItem(k(ad), JSON.stringify(v));
    // Aynı sekmedeki dinleyicilere de haber ver (storage olayı sadece diğer sekmelere gider)
    setTimeout(() => { for (const d of dinleyiciler) d(k(ad)); }, 0);
  };
  const dinle = (ad: string, cb: () => void) => {
    const d: Dinleyici = (anahtar) => { if (anahtar === k(ad)) cb(); };
    dinleyiciler.add(d);
    setTimeout(cb, 0);
    return () => { dinleyiciler.delete(d); };
  };

  return {
    async olustur(d, kayit) {
      if (oku("durum")) return false;
      yaz("kayit", { dk: d.kayitDk, veri: kayit });
      yaz("durum", d);
      return true;
    },
    async durumOku() { return oku<OdaDurumu>("durum"); },
    durumDinle(cb) { return dinle("durum", () => { const d = oku<OdaDurumu>("durum"); if (d) cb(d); }); },
    async kayitOku() { return oku<{ dk: number; veri: string }>("kayit"); },
    async kurucuYaz(ben, nabiz, d, kayit) {
      const m = oku<OdaDurumu>("durum");
      if (!m || m.kurucu !== ben || m.nabiz !== nabiz) return false;
      if (kayit) yaz("kayit", kayit);
      yaz("durum", { ...m, ...d });
      return true;
    },
    async devral(eski, nabiz, yeni) {
      const m = oku<OdaDurumu>("durum");
      if (!m || m.kurucu !== eski || m.nabiz !== nabiz) return false;
      yaz("durum", { ...m, kurucu: yeni, nabiz: nabiz + 1 });
      return true;
    },
    async istekGonder(i) { yaz("istekler", { ...(oku<Record<string, Istek>>("istekler") ?? {}), [i.id]: i }); },
    istekleriDinle(cb) { return dinle("istekler", () => cb(Object.values(oku<Record<string, Istek>>("istekler") ?? {}))); },
    async istekSil(ids) {
      const m = oku<Record<string, Istek>>("istekler") ?? {};
      for (const id of ids) delete m[id];
      yaz("istekler", m);
    },
    async oyuncuYaz(oid, o) { yaz("oyuncular", { ...(oku<Record<string, Oyuncu>>("oyuncular") ?? {}), [oid]: o }); },
    oyunculariDinle(cb) { return dinle("oyuncular", () => cb(oku<Record<string, Oyuncu>>("oyuncular") ?? {})); },
  };
}
