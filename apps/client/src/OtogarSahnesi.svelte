<script lang="ts">
  import { SEHIR_KARTLARI } from "@otobus/data";
  import { firmaBasHarfleri, kalkisTablosu, otogarBoyu, otogarDurumu, peronSayisi, type PerondakiOtobus, type World } from "@otobus/sim-core";
  import Logo from "./Logo.svelte";
  import { anons, ayarOku, ortamSesi, saatMetni, ses } from "./ses";

  let { world, sehirId, firmaId, surum, onKapat }: { world: World; sehirId: string; firmaId: string; surum: number; onKapat: () => void } = $props();

  const sehir = $derived(world.sehirler[sehirId]!);
  const kart = $derived(SEHIR_KARTLARI[sehirId]);
  const n = $derived(peronSayisi(sehir));
  const BOY_AD = { kucuk: "Küçük otogar", orta: "Orta boy otogar", buyuk: "Büyük otogar", dev: "Dev terminal" } as const;
  const durum = $derived.by(() => { surum; return otogarDurumu(world, sehirId); });
  const tablo = $derived.by(() => { surum; return kalkisTablosu(world, sehirId, 6); });
  const firma = (id: string) => world.firmalar.find((f) => f.id === id);

  let kap: HTMLDivElement;
  let tuval: HTMLCanvasElement;
  const ayar = ayarOku();

  // Otobüslerin ekrandaki hareketi: perona girerken ve çıkarken kısa animasyon
  interface Gorsel { o: PerondakiOtobus; giris: number; cikis?: number }
  const gorseller = new Map<string, Gorsel>();
  const anonsYapildi = new Set<string>();
  let anonsKuyrugu: string[] = [];
  let sonAnons = 0;

  $effect(() => {
    const simdi = performance.now();
    const ilk = gorseller.size === 0;
    const var_ = new Set(durum.map((o) => o.seferId));
    for (const o of durum) {
      const g = gorseller.get(o.seferId);
      if (g) g.o = o;
      else {
        gorseller.set(o.seferId, { o, giris: ilk ? simdi - 5000 : simdi });
        if (!ilk && o.hal !== "kalkacak") ses.fren();
      }
      // Kalkışa 10 dakika kala anons
      if (o.hal === "kalkacak" && o.dk <= 10 && !anonsYapildi.has(o.seferId)) {
        anonsYapildi.add(o.seferId);
        const f = firma(o.firmaId);
        if (f) {
          const metin = `Sayın yolcularımız, ${f.ad} firmasının saat ${saatMetni(o.saat)} ${world.sehirler[o.nereye]?.ad} seferi ${o.peron} numaralı perondan kalkmak üzeredir. İyi yolculuklar dileriz.`;
          if (o.firmaId === firmaId) anonsKuyrugu.unshift(metin); else anonsKuyrugu.push(metin);
          anonsKuyrugu = anonsKuyrugu.slice(0, 3);
        }
      }
    }
    for (const [id, g] of gorseller) {
      if (!var_.has(id) && g.cikis === undefined) { g.cikis = simdi; if (g.o.hal === "kalkacak" || g.o.hal === "ara") ses.kalkis(); }
      if (g.cikis !== undefined && simdi - g.cikis > 3000) gorseller.delete(id);
    }
    if (anonsKuyrugu.length && Date.now() - sonAnons > 9000) {
      sonAnons = Date.now();
      anons(anonsKuyrugu.shift()!);
    }
  });

  function yerlesim(W: number, H: number) {
    const ust = Math.max(54, H * 0.15);
    const alt = Math.max(46, H * 0.14);
    const sira = n <= 8 ? 1 : n <= 16 ? 2 : 3;
    const sutun = Math.ceil(n / sira);
    const siraH = (H - ust - alt) / sira;
    const peronW = (W - 16) / sutun;
    const peronlar: { x: number; y: number; w: number; h: number; no: number }[] = [];
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / sutun), c = i % sutun;
      peronlar.push({ x: 8 + c * peronW, y: ust + r * siraH, w: peronW, h: siraH * 0.62, no: i + 1 });
    }
    return { ust, alt, peronlar, yolY: H - alt / 2 };
  }

  function kutu(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  function otobusCiz(c: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number, renk: string, serit: string, harf: string, benim: boolean) {
    // Hafif eğik kuş bakışı: tavan + sağ yan yüzey
    c.fillStyle = "rgba(0,0,0,.3)"; kutu(c, cx - w / 2 + 3, cy - h / 2 + 4, w, h, 5); c.fill();
    c.fillStyle = renk; kutu(c, cx - w / 2, cy - h / 2, w, h, 5); c.fill();
    c.fillStyle = "rgba(0,0,0,.22)"; c.fillRect(cx + w / 2 - w * 0.18, cy - h / 2 + 4, w * 0.18, h - 8);
    c.fillStyle = serit; c.fillRect(cx - w / 2 + w * 0.3, cy - h / 2 + 3, w * 0.12, h - 6);
    c.fillStyle = "#bae6fd"; kutu(c, cx - w / 2 + 3, cy - h / 2 + 2, w - 6, h * 0.1, 3); c.fill();
    if (benim) { c.strokeStyle = "#fbbf24"; c.lineWidth = 2; kutu(c, cx - w / 2 - 2, cy - h / 2 - 2, w + 4, h + 4, 6); c.stroke(); }
    c.save(); c.translate(cx, cy + h * 0.12); c.rotate(-Math.PI / 2);
    c.fillStyle = "#fff"; c.font = `800 ${Math.max(8, Math.min(w * 0.55, 15))}px system-ui`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(harf, 0, 0);
    c.restore();
  }

  function ciz(zaman: number) {
    if (!tuval || !kap) return;
    const W = kap.clientWidth, H = kap.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (tuval.width !== Math.round(W * dpr) || tuval.height !== Math.round(H * dpr)) { tuval.width = Math.round(W * dpr); tuval.height = Math.round(H * dpr); }
    const c = tuval.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { ust, alt, peronlar, yolY } = yerlesim(W, H);
    // Zemin
    c.fillStyle = "#3f4651"; c.fillRect(0, 0, W, H);
    // Terminal binası
    c.fillStyle = "#e7e5e4"; c.fillRect(0, 0, W, ust - 8);
    c.fillStyle = "#a8a29e"; c.fillRect(0, ust - 12, W, 4);
    // Çatı: şehre özel simge ve bekleme salonu camları
    c.fillStyle = "#93c5fd";
    for (let x = 60; x < W - 10; x += 26) c.fillRect(x, (ust - 8) * 0.3, 16, (ust - 8) * 0.4);
    c.font = `${Math.min(34, ust * 0.6)}px system-ui`; c.textAlign = "left"; c.textBaseline = "middle";
    c.fillText(kart?.simge ?? "🚌", 10, (ust - 8) / 2);
    // Yol
    c.fillStyle = "#27272a"; c.fillRect(0, H - alt, W, alt);
    c.strokeStyle = "#facc15"; c.setLineDash([14, 10]); c.lineWidth = 2; c.beginPath(); c.moveTo(0, yolY); c.lineTo(W, yolY); c.stroke(); c.setLineDash([]);
    // Peronlar
    for (const p of peronlar) {
      c.fillStyle = "#a8a29e"; c.fillRect(p.x, p.y - 20, p.w, 14);
      c.fillStyle = "#57606c"; c.fillRect(p.x + 2, p.y, p.w - 4, p.h);
      c.strokeStyle = "#e5e7eb"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(p.x + 2, p.y); c.lineTo(p.x + 2, p.y + p.h); c.moveTo(p.x + p.w - 2, p.y); c.lineTo(p.x + p.w - 2, p.y + p.h); c.stroke();
      c.fillStyle = "#cbd5e1"; c.fillRect(p.x + 2, p.y - 6, p.w - 4, 6);
      c.fillStyle = "#fde68a"; c.font = `700 ${Math.max(9, Math.min(p.w * 0.35, 13))}px system-ui`; c.textAlign = "center"; c.textBaseline = "top";
      c.fillText(String(p.no), p.x + p.w / 2, p.y + p.h + 3);
    }
    // Otobüsler, yolcular, bagaj
    const simdi = performance.now();
    for (const g of gorseller.values()) {
      const p = peronlar[g.o.peron - 1];
      if (!p) continue;
      const f = firma(g.o.firmaId);
      const bw = Math.min(p.w * 0.66, 30), bh = Math.min(p.h * 0.88, bw * 2.6);
      const hedefX = p.x + p.w / 2, hedefY = p.y + bh / 2 + 4;
      let x = hedefX, y = hedefY;
      const anim = ayar.animasyon !== "kapali";
      const girisT = anim ? Math.min(1, (simdi - g.giris) / 1800) : 1;
      if (girisT < 1) { const e = 1 - (1 - girisT) ** 3; x = -40 + (hedefX + 40) * Math.min(1, e * 1.4); y = yolY + (hedefY - yolY) * Math.max(0, e * 1.4 - 0.4) / 1; y = Math.min(yolY, y); }
      if (g.cikis !== undefined) {
        if (!anim) continue;
        const t = Math.min(1, (simdi - g.cikis) / 2500);
        y = hedefY + (yolY - hedefY) * Math.min(1, t * 2);
        x = hedefX + Math.max(0, t * 2 - 1) * (W + 60 - hedefX);
      }
      // Bekleyen yolcular perona yakın; kalkış yaklaştıkça otobüse biner
      if (g.o.hal === "kalkacak" && g.cikis === undefined) {
        const t = world.seferler.find((s) => s.id === g.o.seferId);
        const yolcu = Math.min(12, Math.max(4, Math.round((t?.biletler.length ?? 0) / 3)));
        const binis = Math.max(0, Math.min(1, (30 - g.o.dk) / 25));
        for (let i = 0; i < yolcu; i++) {
          if (i / yolcu < binis) continue;
          const ax = p.x + 6 + ((i * 37) % Math.max(6, p.w - 12));
          const ay = p.y - 9 - ((i * 7) % 8) + (anim ? Math.sin(zaman / 400 + i) * 1 : 0);
          c.fillStyle = ["#f87171", "#60a5fa", "#fbbf24", "#a78bfa", "#34d399"][i % 5]!;
          c.beginPath(); c.arc(ax, ay, 3.2, 0, Math.PI * 2); c.fill();
        }
        if (g.o.dk > 12) { c.fillStyle = "#a16207"; c.fillRect(hedefX + bw / 2 + 1, hedefY + bh * 0.2, 4, 5); c.fillRect(hedefX + bw / 2 + 1, hedefY + bh * 0.35, 4, 4); }
      }
      if (g.o.hal === "geldi" && g.cikis === undefined && g.o.dk < 10) {
        for (let i = 0; i < 5; i++) {
          const k = (g.o.dk / 10 + i * 0.15) % 1;
          c.fillStyle = "#e5e7eb"; c.beginPath(); c.arc(hedefX - bw / 2 - 4, p.y - k * (p.y - 10), 2.2, 0, Math.PI * 2); c.fill();
        }
      }
      if (f) otobusCiz(c, x, y, bw, bh, f.kimlik.renk, f.kimlik.serit, firmaBasHarfleri(f), f.id === firmaId);
    }
  }

  $effect(() => {
    let id = 0, son = 0;
    const aralik = ayar.pil ? 1000 / 15 : 1000 / 45;
    const dongu = (t: number) => {
      id = requestAnimationFrame(dongu);
      if (t - son < aralik) return;
      son = t;
      ciz(t);
    };
    id = requestAnimationFrame(dongu);
    const durdur = ortamSesi();
    const korna = setInterval(() => { if (Math.random() < 0.3) ses.korna(); }, 9000);
    return () => { cancelAnimationFrame(id); durdur(); clearInterval(korna); speechSynthesis?.cancel?.(); };
  });
</script>

<div class="sahne" role="dialog" aria-label={`${sehir.ad} otogarı`}>
  <div class="ust">
    <strong>{kart?.simge} {sehir.otogarAdi}</strong>
    <span>{BOY_AD[otogarBoyu(sehir)]} · {n} peron</span>
    <button aria-label="Otogarı kapat" onclick={onKapat}>✕</button>
  </div>
  <div class="tuval" bind:this={kap}><canvas bind:this={tuval} aria-label="Otogar peronları"></canvas></div>
  <div class="tablo" aria-label="Kalkış tablosu">
    <div class="baslik">KALKIŞLAR</div>
    {#each tablo as k (k.seferId)}
      {@const f = firma(k.firmaId)}
      <div class="satir" class:benim={k.firmaId === firmaId}>
        <span class="saat">{saatMetni(k.saat)}</span>
        {#if f}<Logo kimlik={f.kimlik} harfler={firmaBasHarfleri(f)} boy={16} />{/if}
        <span class="yer">{world.sehirler[k.nereye]?.ad}</span>
        <span class="peron">P{k.peron}</span>
      </div>
    {:else}
      <div class="satir bos">Yakında kalkış yok</div>
    {/each}
  </div>
</div>

<style>
  .sahne { position: fixed; inset: 0; z-index: 60; padding-top: env(safe-area-inset-top); background: #18181b; display: flex; flex-direction: column; }
  .ust { display: flex; align-items: center; gap: 8px; padding: 6px 8px; background: #111827; color: #f9fafb; font-size: 14px; }
  .ust span { opacity: .75; font-size: 12px; flex: 1; }
  .ust button { width: 36px; height: 36px; padding: 0; font-size: 18px; }
  .tuval { flex: 1; position: relative; min-height: 0; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .tablo { background: #0b0b0b; color: #fbbf24; font-family: ui-monospace, monospace; font-size: 12px; padding: 4px 8px; max-height: 32%; overflow-y: auto; }
  .baslik { color: #f9fafb; font-weight: 700; letter-spacing: 2px; }
  .satir { display: flex; align-items: center; gap: 6px; padding: 1px 0; }
  .satir.benim { color: #4ade80; }
  .satir .yer { flex: 1; }
  .satir.bos { opacity: .6; }
</style>
