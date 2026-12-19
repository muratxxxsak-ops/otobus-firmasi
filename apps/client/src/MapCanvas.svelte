<script lang="ts">
  import type { World } from "@otobus/sim-core";
  import { fitView, project, type View } from "./geo-view";

  let { world, firmaId, secili = [], onSehir }: {
    world: World; firmaId: string; secili?: string[]; onSehir: (id: string) => void;
  } = $props();

  let canvas: HTMLCanvasElement;
  let view: View | null = null;

  function boyutla() {
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = r.width * dpr;
    canvas.height = r.height * dpr;
    view = fitView(r.width, r.height);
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
    // Şehirler
    for (const c of Object.values(world.sehirler)) {
      const [x, y] = project(view, c.lat, c.lon);
      if (x < -10 || x > view.w + 10) continue;
      const r = Math.max(2.5, Math.min(9, Math.sqrt(c.nufusBin) / 12));
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = sube.has(c.id) ? "#f59e0b" : c.yurtDisi ? "#a78bfa" : "#64748b";
      ctx.fill();
      if (secili.includes(c.id)) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke(); }
      if (c.nufusBin > 2000 || sube.has(c.id) || secili.includes(c.id)) {
        ctx.fillStyle = "#cbd5e1"; ctx.font = "11px system-ui"; ctx.fillText(c.ad, x + r + 2, y + 4);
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

  function dokun(e: PointerEvent) {
    if (!view) return;
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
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

<canvas bind:this={canvas} onpointerup={dokun}></canvas>

<style>
  canvas { width: 100%; height: 100%; display: block; touch-action: manipulation; background: radial-gradient(circle at 50% 45%, #13213d, #0b1222); }
</style>
