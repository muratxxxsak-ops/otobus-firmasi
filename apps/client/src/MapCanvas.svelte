<script lang="ts">
  import type { World } from "@otobus/sim-core";
  import { fitView, pan, project, zoomAt, type View } from "./geo-view";

  let { world, firmaId, secili = [], onSehir }: {
    world: World; firmaId: string; secili?: string[]; onSehir: (id: string) => void;
  } = $props();

  let canvas: HTMLCanvasElement;
  let view: View | null = null;
  let temelOlcek = 1;

  function boyutla() {
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = r.width * dpr;
    canvas.height = r.height * dpr;
    const ilk = fitView(r.width, r.height);
    temelOlcek = ilk.olcek;
    // Boyut değişince (telefon döndürülünce) bakılan yer korunur
    view = view ? { ...view, w: r.width, h: r.height } : ilk;
  }

  function sifirla() { if (canvas) view = fitView(view!.w, view!.h); }
  function yakinlas(k: number) { if (view) view = zoomAt(view, view.w / 2, view.h / 2, k, temelOlcek); }

  // ---- dokunma: tek parmak kaydırır, iki parmak yakınlaştırır, kısa dokunuş şehir seçer
  const parmaklar = new Map<number, { x: number; y: number }>();
  let toplamHareket = 0;
  let cokluDokunus = false;

  function konum(e: PointerEvent) { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  function bas(e: PointerEvent) {
    canvas.setPointerCapture(e.pointerId);
    parmaklar.set(e.pointerId, konum(e));
    if (parmaklar.size === 1) { toplamHareket = 0; cokluDokunus = false; }
    if (parmaklar.size > 1) cokluDokunus = true;
  }

  function hareket(e: PointerEvent) {
    const onceki = parmaklar.get(e.pointerId);
    if (!onceki || !view) return;
    const simdi = konum(e);
    if (parmaklar.size === 1) {
      view = pan(view, simdi.x - onceki.x, simdi.y - onceki.y);
      toplamHareket += Math.hypot(simdi.x - onceki.x, simdi.y - onceki.y);
    } else if (parmaklar.size === 2) {
      const diger = [...parmaklar.entries()].find(([id]) => id !== e.pointerId)![1];
      const d0 = Math.hypot(onceki.x - diger.x, onceki.y - diger.y);
      const d1 = Math.hypot(simdi.x - diger.x, simdi.y - diger.y);
      const ox = (simdi.x + diger.x) / 2, oy = (simdi.y + diger.y) / 2;
      if (d0 > 0) view = zoomAt(view, ox, oy, d1 / d0, temelOlcek);
      view = pan(view, (simdi.x - onceki.x) / 2, (simdi.y - onceki.y) / 2);
    }
    parmaklar.set(e.pointerId, simdi);
  }

  function birak(e: PointerEvent) {
    const p = parmaklar.get(e.pointerId);
    parmaklar.delete(e.pointerId);
    if (p && parmaklar.size === 0 && !cokluDokunus && toplamHareket < 10) dokun(p.x, p.y);
  }

  function tekerlek(e: WheelEvent) {
    e.preventDefault();
    if (!view) return;
    const p = konum(e as unknown as PointerEvent);
    view = zoomAt(view, p.x, p.y, Math.exp(-e.deltaY * 0.002), temelOlcek);
  }

  function otobusKonumu(t: World["seferler"][number]): [number, number] | null {
    if (!view) return null;
    const a = world.sehirler[t.duraklar[t.segment]!]!;
    const b = world.sehirler[t.duraklar[Math.min(t.segment + 1, t.duraklar.length - 1)]!]!;
    const km = t.segmentKm[t.segment] ?? 1;
    const p = Math.min(1, t.segmentIlerlemeKm / km);
    return project(view, a.lat + (b.lat - a.lat) * p, a.lon + (b.lon - a.lon) * p);
  }

  function ciz() {
    const ctx = canvas?.getContext("2d");
    if (!ctx || !view) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, view.w, view.h);
    const f = world.firmalar.find((x) => x.id === firmaId);
    const sube = new Set(f?.subeler ?? []);

    // Seçili rota
    if (secili.length > 1) {
      ctx.strokeStyle = "#f59e0b"; ctx.lineWidth = 3; ctx.setLineDash([6, 4]); ctx.beginPath();
      secili.forEach((id, i) => { const c = world.sehirler[id]!; const [x, y] = project(view!, c.lat, c.lon); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke(); ctx.setLineDash([]);
    }
    // Yoldaki seferlerin hatları
    for (const t of world.seferler) {
      if (t.durum !== "yolda") continue;
      ctx.strokeStyle = t.firmaId === firmaId ? "rgba(56,189,248,.35)" : "rgba(148,163,184,.2)";
      ctx.lineWidth = 2; ctx.beginPath();
      t.duraklar.forEach((id, i) => { const c = world.sehirler[id]!; const [x, y] = project(view!, c.lat, c.lon); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke();
    }
    // Şehirler (büyükten küçüğe; etiketler çakışmayacak şekilde yerleşir)
    const etiketler: [number, number, number, number][] = [];
    const sirali = Object.values(world.sehirler).sort((a, b) => (sube.has(b.id) ? 1e9 : b.nufusBin) - (sube.has(a.id) ? 1e9 : a.nufusBin));
    for (const c of sirali) {
      const [x, y] = project(view, c.lat, c.lon);
      if (x < -10 || x > view.w + 10) continue;
      const zoom = view.olcek / temelOlcek;
      const r = Math.max(2.5, Math.min(9, Math.sqrt(c.nufusBin) / 12)) * Math.min(1.6, Math.sqrt(zoom));
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = sube.has(c.id) ? "#f59e0b" : c.yurtDisi ? "#a78bfa" : "#64748b";
      ctx.fill();
      if (secili.includes(c.id)) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.font = "12px system-ui";
      const gen = ctx.measureText(c.ad).width;
      const kutu: [number, number, number, number] = [x + r + 2, y - 8, x + r + 4 + gen, y + 6];
      const cakisir = etiketler.some((e) => !(kutu[2] < e[0] || kutu[0] > e[2] || kutu[3] < e[1] || kutu[1] > e[3]));
      if (!cakisir || secili.includes(c.id)) {
        etiketler.push(kutu);
        ctx.fillStyle = sube.has(c.id) ? "#fde68a" : "#cbd5e1";
        ctx.fillText(c.ad, x + r + 3, y + 4);
      }
    }
    // Otobüsler
    for (const t of world.seferler) {
      if (t.durum !== "yolda") continue;
      const p = otobusKonumu(t);
      if (!p) continue;
      ctx.beginPath(); ctx.arc(p[0], p[1], 5, 0, Math.PI * 2);
      ctx.fillStyle = t.firmaId === firmaId ? "#38bdf8" : "#94a3b8"; ctx.fill();
      ctx.strokeStyle = "#0f172a"; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }

  function dokun(x: number, y: number) {
    if (!view) return;
    let en: string | null = null, mesafe = 22;
    for (const c of Object.values(world.sehirler)) {
      const [cx, cy] = project(view, c.lat, c.lon);
      const d = Math.hypot(cx - x, cy - y);
      if (d < mesafe) { mesafe = d; en = c.id; }
    }
    if (en) onSehir(en);
  }

  $effect(() => {
    boyutla();
    let raf = 0;
    const dongu = () => { ciz(); raf = requestAnimationFrame(dongu); };
    dongu();
    const ro = new ResizeObserver(boyutla);
    ro.observe(canvas);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  });
</script>

<div class="kap">
  <canvas bind:this={canvas} onpointerdown={bas} onpointermove={hareket} onpointerup={birak} onpointercancel={birak} onwheel={tekerlek}></canvas>
  <div class="kontrol">
    <button aria-label="Yakınlaştır" onclick={() => yakinlas(1.6)}>+</button>
    <button aria-label="Uzaklaştır" onclick={() => yakinlas(1 / 1.6)}>−</button>
    <button aria-label="Türkiye'ye dön" onclick={sifirla}>⌂</button>
  </div>
</div>

<style>
  .kap { position: relative; width: 100%; height: 100%; }
  .kontrol { position: absolute; right: 8px; top: 8px; display: flex; flex-direction: column; gap: 6px; }
  .kontrol button { width: 52px; height: 52px; padding: 0; font-size: 28px; font-weight: 700; background: #f59e0b; color: #111827; border-color: #f59e0b; }
  canvas { width: 100%; height: 100%; display: block; touch-action: none; background: radial-gradient(circle at 50% 45%, #13213d, #0b1222); }
</style>
