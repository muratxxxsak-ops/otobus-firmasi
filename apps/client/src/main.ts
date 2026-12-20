import { mount } from "svelte";
import App from "./App.svelte";
import "./app.css";

import { SURUM } from "./surum";
import { kayitHazirla } from "./save";

// iPhone Safari'nin kendi sayfa yakınlaştırması haritanın iki parmak hareketini yutmasın
for (const ad of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(ad, (e) => e.preventDefault(), { passive: false });
}

// Yeni sürüm yayınlandıysa sayfayı bir kez yenile (önbellekteki eski sürümde kalmamak için)
fetch(`./surum.json?t=${Date.now()}`, { cache: "no-store" })
  .then((r) => (r.ok ? r.json() : null))
  .then((d: { surum?: string } | null) => {
    const anahtar = "otobus-surum-yenilendi";
    if (d?.surum && d.surum !== SURUM && sessionStorage.getItem(anahtar) !== d.surum) {
      sessionStorage.setItem(anahtar, d.surum);
      location.reload();
    }
  })
  .catch(() => {});

// Kayıt IndexedDB'den okunduktan sonra oyun açılır
void kayitHazirla().finally(() => mount(App, { target: document.getElementById("app")! }));
