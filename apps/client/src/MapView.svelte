<script lang="ts">
  import maplibregl, { type GeoJSONSource, type StyleSpecification } from "maplibre-gl";
  import "maplibre-gl/dist/maplibre-gl.css";
  import { cizgiNoktasi, rota, yolCizgileri, type Nokta, type World } from "@otobus/sim-core";

  let { world, firmaId, secili = [], onSehir }: {
    world: World; firmaId: string; secili?: string[]; onSehir: (id: string) => void;
  } = $props();

  /** Gerçek harita: OpenFreeMap (OpenStreetMap verisi, ücretsiz, anahtarsız). */
  const STIL_URL = "https://tiles.openfreemap.org/styles/liberty";
  const TURKIYE: [[number, number], [number, number]] = [[25.6, 35.7], [44.9, 42.2]];

  /** İnternet yoksa ya da harita sunucusu yanıt vermezse oyun yine çalışsın diye sade yedek stil. */
  const YEDEK_STIL: StyleSpecification = {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {},
    layers: [{ id: "arka", type: "background", paint: { "background-color": "#dfe7ef" } }],
  };

  let kap: HTMLDivElement;
  let harita: maplibregl.Map | null = null;
  let hazir = $state(false);

  function sehirVerisi(): GeoJSON.FeatureCollection {
    const f = world.firmalar.find((x) => x.id === firmaId);
    const sube = new Set(f?.subeler ?? []);
    return {
      type: "FeatureCollection",
      features: Object.values(world.sehirler).map((c) => ({
        type: "Feature",
        id: Number(c.id) || undefined,
        properties: { id: c.id, ad: c.ad, nufus: c.nufusBin, sube: sube.has(c.id), dis: c.yurtDisi, secili: secili.includes(c.id) },
        geometry: { type: "Point", coordinates: [c.lon, c.lat] },
      })),
    };
  }

  function hatVerisi(): GeoJSON.FeatureCollection {
    const hatlar: GeoJSON.Feature[] = [];
    // Hat, duraklar arası gerçek karayolu rotalarından oluşur.
    const cizgi = (duraklar: string[]) => {
      const out: Nokta[] = [];
      for (let i = 0; i + 1 < duraklar.length; i++) {
        const c = rota(world.sehirler[duraklar[i]!]!, world.sehirler[duraklar[i + 1]!]!).cizgi;
        out.push(...(i === 0 ? c : c.slice(1)));
      }
      return out;
    };
    for (const t of world.seferler) {
      if (t.durum !== "yolda") continue;
      hatlar.push({ type: "Feature", properties: { benim: t.firmaId === firmaId, tur: "sefer" }, geometry: { type: "LineString", coordinates: cizgi(t.duraklar) } });
    }
    if (secili.length > 1) {
      hatlar.push({ type: "Feature", properties: { benim: true, tur: "plan" }, geometry: { type: "LineString", coordinates: cizgi(secili) } });
    }
    return { type: "FeatureCollection", features: hatlar };
  }

  function otobusVerisi(): GeoJSON.FeatureCollection {
    const out: GeoJSON.Feature[] = [];
    for (const t of world.seferler) {
      if (t.durum !== "yolda") continue;
      const a = world.sehirler[t.duraklar[t.segment]!]!;
      const b = world.sehirler[t.duraklar[Math.min(t.segment + 1, t.duraklar.length - 1)]!]!;
      const p = Math.min(1, t.segmentIlerlemeKm / (t.segmentKm[t.segment] || 1));
      out.push({
        type: "Feature",
        properties: { benim: t.firmaId === firmaId, sefer: t.id },
        // Otobüs, bu aradaki gerçek yol çizgisi üzerinde aldığı yol oranında ilerler.
        geometry: { type: "Point", coordinates: cizgiNoktasi(rota(a, b).cizgi, p) },
      });
    }
    return { type: "FeatureCollection", features: out };
  }

  /** Otobüslerin kullandığı ana yollar. Uzak görünümde temel harita bazı otoyolları gizlediği için kendimiz çizeriz. */
  function anaYolVerisi(): GeoJSON.FeatureCollection {
    return {
      type: "FeatureCollection",
      features: yolCizgileri().map((y) => ({ type: "Feature", properties: { sinif: y.sinif }, geometry: { type: "LineString", coordinates: y.cizgi } })),
    };
  }

  function katmanlariEkle(m: maplibregl.Map) {
    m.addSource("anayollar", { type: "geojson", data: anaYolVerisi() });
    m.addLayer({
      id: "anayollar", type: "line", source: "anayollar", maxzoom: 11,
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": ["match", ["get", "sinif"], 0, "#e8923a", 1, "#f0a95a", "#f4c27f"],
        "line-width": ["interpolate", ["linear"], ["zoom"], 4, ["match", ["get", "sinif"], 0, 2, 1, 1.6, 1.2], 10, ["match", ["get", "sinif"], 0, 6, 1, 5, 4]],
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 9.5, 0.9, 11, 0],
      },
    });
    m.addSource("hatlar", { type: "geojson", data: hatVerisi() });
    m.addSource("sehirler", { type: "geojson", data: sehirVerisi() });
    m.addSource("otobusler", { type: "geojson", data: otobusVerisi() });
    m.addLayer({
      id: "hatlar", type: "line", source: "hatlar",
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": ["case", ["==", ["get", "tur"], "plan"], "#f59e0b", ["get", "benim"], "#0284c7", "#64748b"],
        "line-width": ["interpolate", ["linear"], ["zoom"], 4, ["case", ["==", ["get", "tur"], "plan"], 3, 2], 10, ["case", ["==", ["get", "tur"], "plan"], 4, 3], 14, ["case", ["==", ["get", "tur"], "plan"], 7, 5]],
        "line-opacity": 0.8,
      },
    });
    m.addLayer({
      id: "sehirler", type: "circle", source: "sehirler",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["interpolate", ["linear"], ["get", "nufus"], 50, 3, 15000, 9], 9, ["interpolate", ["linear"], ["get", "nufus"], 50, 7, 15000, 16]],
        "circle-color": ["case", ["get", "sube"], "#f59e0b", ["get", "dis"], "#8b5cf6", "#334155"],
        "circle-stroke-color": ["case", ["get", "secili"], "#dc2626", "#ffffff"],
        "circle-stroke-width": ["case", ["get", "secili"], 3, 1.5],
      },
    });
    m.addLayer({
      id: "sehir-adlari", type: "symbol", source: "sehirler",
      layout: {
        "text-field": ["get", "ad"],
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 4, 11, 9, 15],
        "text-offset": [0, 1.2],
        "text-anchor": "top",
        "symbol-sort-key": ["-", 0, ["get", "nufus"]],
      },
      paint: { "text-color": "#0f172a", "text-halo-color": "#ffffff", "text-halo-width": 1.6 },
    });
    m.addLayer({
      id: "otobusler", type: "circle", source: "otobusler",
      paint: {
        "circle-radius": 7,
        "circle-color": ["case", ["get", "benim"], "#0284c7", "#94a3b8"],
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2,
      },
    });
  }

  let sonSehirAnahtari = "";
  let sonHatAnahtari = "";

  /** Telefonu yormamak için şehir ve hat katmanı sadece değişince, otobüsler her çeyrek saniyede güncellenir. */
  function guncelle() {
    if (!harita || !hazir) return;
    const f = world.firmalar.find((x) => x.id === firmaId);
    const sehirAnahtari = `${f?.subeler.join(",")}|${secili.join(",")}`;
    if (sehirAnahtari !== sonSehirAnahtari) {
      sonSehirAnahtari = sehirAnahtari;
      (harita.getSource("sehirler") as GeoJSONSource | undefined)?.setData(sehirVerisi());
    }
    const hatAnahtari = world.seferler.filter((t) => t.durum === "yolda").map((t) => t.id).join(",") + "|" + secili.join(",");
    if (hatAnahtari !== sonHatAnahtari) {
      sonHatAnahtari = hatAnahtari;
      (harita.getSource("hatlar") as GeoJSONSource | undefined)?.setData(hatVerisi());
    }
    (harita.getSource("otobusler") as GeoJSONSource | undefined)?.setData(otobusVerisi());
  }

  function enYakinSehir(x: number, y: number): string | null {
    if (!harita) return null;
    let en: string | null = null, mesafe = 28;
    for (const c of Object.values(world.sehirler)) {
      const p = harita.project([c.lon, c.lat]);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < mesafe) { mesafe = d; en = c.id; }
    }
    return en;
  }

  /** Haritadaki yazılar Türkçe olsun; il merkezlerini bizim katmanımız gösterdiği için haritanın kendi şehir adları gizlenir. */
  function turkcelestir(stil: StyleSpecification): StyleSpecification {
    const gizle = new Set(["label_city", "label_city_capital", "label_state"]);
    stil.layers = stil.layers
      .filter((l) => !gizle.has(l.id))
      .map((l) => {
        if (l.type !== "symbol" || !l.layout || !("text-field" in l.layout)) return l;
        const tf = JSON.stringify(l.layout["text-field"]);
        if (!tf.includes("name")) return l;
        return { ...l, layout: { ...l.layout, "text-field": ["coalesce", ["get", "name:tr"], ["get", "name:latin"], ["get", "name"]] } };
      });
    return stil;
  }

  async function stilGetir(): Promise<StyleSpecification> {
    try {
      const r = await fetch(STIL_URL);
      if (!r.ok) throw new Error(String(r.status));
      return turkcelestir((await r.json()) as StyleSpecification);
    } catch {
      return YEDEK_STIL;
    }
  }

  $effect(() => {
    let iptal = false;
    stilGetir().then((stil) => {
      if (iptal) return;
      const m = new maplibregl.Map({
        container: kap,
        style: stil,
        bounds: TURKIYE,
        fitBoundsOptions: { padding: 10 },
        minZoom: 3,
        maxZoom: 14,
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
      });
      m.touchZoomRotate.disableRotation();
      harita = m;
      (window as unknown as { __harita: maplibregl.Map }).__harita = m;
      m.on("load", () => {
        katmanlariEkle(m);
        hazir = true;
        (window as unknown as { __haritaHazir: boolean }).__haritaHazir = true;
        // Telif yazısı küçük "i" düğmesi olarak kalsın, haritayı kapatmasın
        kap.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      });
      m.on("click", (e) => { const id = enYakinSehir(e.point.x, e.point.y); if (id) onSehir(id); });
    });
    const zamanlayici = setInterval(guncelle, 250);
    return () => { iptal = true; clearInterval(zamanlayici); harita?.remove(); harita = null; };
  });

  // Seçim değişince hemen çiz
  $effect(() => { secili; guncelle(); });
</script>

<div class="kap">
  <div class="harita" bind:this={kap}></div>
  <div class="kontrol">
    <button aria-label="Yakınlaştır" onclick={() => harita?.zoomIn()}>+</button>
    <button aria-label="Uzaklaştır" onclick={() => harita?.zoomOut()}>−</button>
    <button aria-label="Türkiye'ye dön" onclick={() => harita?.fitBounds(TURKIYE, { padding: 10 })}>⌂</button>
  </div>
</div>

<style>
  .kap { position: relative; width: 100%; height: 100%; }
  .harita { position: absolute; inset: 0; background: #dfe7ef; }
  .kontrol { position: absolute; right: 8px; top: 8px; display: flex; flex-direction: column; gap: 6px; z-index: 2; }
  .kontrol button { width: 46px; height: 46px; padding: 0; font-size: 26px; font-weight: 700; background: #f59e0b; color: #111827; border-color: #f59e0b; }
</style>
