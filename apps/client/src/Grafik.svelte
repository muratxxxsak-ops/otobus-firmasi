<script lang="ts">
  // ECharts grafiği. Kütüphane yalnızca bir grafik ekrana gelince yüklenir, böylece oyunun açılışı yavaşlamaz.
  import type { EChartsCoreOption, ECharts } from "echarts/core";

  let { secenek, yukseklik = 180, etiket }: { secenek: EChartsCoreOption; yukseklik?: number; etiket: string } = $props();
  let kap: HTMLDivElement;
  let grafik: ECharts | null = null;

  const yukle = () => import("./grafikMotoru");

  $effect(() => {
    let iptal = false;
    const boyut = new ResizeObserver(() => grafik?.resize());
    yukle().then((core) => {
      if (iptal) return;
      grafik = core.init(kap, undefined, { renderer: "canvas" });
      grafik.setOption(secenek);
      boyut.observe(kap);
    });
    return () => { iptal = true; boyut.disconnect(); grafik?.dispose(); grafik = null; };
  });
  // Veri değişince (oyun saati ilerledikçe) grafiği yerinde güncelle
  $effect(() => { const s = secenek; grafik?.setOption(s, { notMerge: true, lazyUpdate: true }); });
</script>

<div class="grafik-kap" role="img" aria-label={etiket} bind:this={kap} style:height={`${yukseklik}px`}></div>

<style>
  .grafik-kap { width: 100%; }
</style>
