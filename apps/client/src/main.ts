import { mount } from "svelte";
import App from "./App.svelte";
import "./app.css";

import { SURUM } from "./surum";
import { kayitHazirla } from "./save";

// iPhone Safari'nin kendi sayfa yakınlaştırması haritanın iki parmak hareketini yutmasın
for (const ad of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(ad, (e) => e.preventDefault(), { passive: false });
}

// Sayfa açıkken yeni sürüm yayınlanırsa eski sayfa artık olmayan parçayı (ör. 3D otogar) yükleyemez:
// bir kez yenile (kayıt sayfadan ayrılırken yazılır). Aynı dakikada ikinci kez yenilemez, döngüye girmez.
window.addEventListener("vite:preloadError", (e) => {
  const anahtar = "otobus-parca-yenilendi", son = Number(sessionStorage.getItem(anahtar) ?? 0);
  if (Date.now() - son < 60_000) return;
  e.preventDefault();
  sessionStorage.setItem(anahtar, String(Date.now()));
  location.reload();
});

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
