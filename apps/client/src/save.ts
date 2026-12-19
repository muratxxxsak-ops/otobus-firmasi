import { KAYIT_SURUMU, kayitGoc, type World } from "@otobus/sim-core";

const KEY = "otobus-firmasi-kayit-v1";

export function kaydet(w: World): void {
  try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* depolama dolu: sessizce geç */ }
}

export function yukle(): World | null {
  try {
    const s = localStorage.getItem(KEY);
    if (!s) return null;
    const w = JSON.parse(s) as World & { surum: number };
    if (w.surum >= 1 && w.surum <= KAYIT_SURUMU) return kayitGoc(w);
    return null;
  } catch { return null; }
}

export function sil(): void { localStorage.removeItem(KEY); }
