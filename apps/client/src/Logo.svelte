<script lang="ts">
  import type { FirmaKimligi } from "@otobus/sim-core";
  let { kimlik, harfler, boy = 36 }: { kimlik: FirmaKimligi; harfler: string; boy?: number } = $props();
  const yol: Record<FirmaKimligi["sekil"], string> = {
    daire: "M50 4 A46 46 0 1 1 49.9 4 Z",
    kalkan: "M50 4 L92 18 L88 58 Q80 86 50 96 Q20 86 12 58 L8 18 Z",
    yildiz: "M50 3 L62 36 L97 37 L69 58 L79 93 L50 72 L21 93 L31 58 L3 37 L38 36 Z",
    kare: "M10 6 H90 Q94 6 94 10 V90 Q94 94 90 94 H10 Q6 94 6 90 V10 Q6 6 10 6 Z",
    elmas: "M50 3 L97 50 L50 97 L3 50 Z",
    ucgen: "M50 5 L96 92 L4 92 Z",
  };
</script>

<svg width={boy} height={boy} viewBox="0 0 100 100" aria-hidden="true" class="logo">
  <path d={yol[kimlik.sekil]} fill={kimlik.renk} stroke={kimlik.serit} stroke-width="6" />
  <text x="50" y={kimlik.sekil === "ucgen" ? 74 : kimlik.sekil === "yildiz" ? 64 : 62} text-anchor="middle" font-size={kimlik.sekil === "yildiz" || kimlik.sekil === "ucgen" ? 24 : 34} font-weight="800" fill={kimlik.serit} font-family="system-ui, sans-serif">{harfler}</text>
</svg>

<style>
  .logo { flex: none; vertical-align: middle; }
</style>
