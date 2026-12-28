<script lang="ts">
  import maplibregl, { type GeoJSONSource, type StyleSpecification } from "maplibre-gl";
  import "maplibre-gl/dist/maplibre-gl.css";
  import { DUNYA_ORTUSU, gecePaleti } from "./haritaGece";
  import { cizgiNoktasi, firmaBasHarfleri, otogarDurumu, peronSayisi, rota, yolCizgileri, type Nokta, type World } from "@otobus/sim-core";

  let { world, firmaId, secili = [], onSehir, onOtogar, takip = "", onTakipBitti, durgun = false }: {
    world: World; firmaId: string; secili?: string[]; onSehir: (id: string) => void;
    onOtogar?: (id: string) => void; takip?: string; onTakipBitti?: (kendiliginden?: boolean) => void;
    /** Harita bir sahnenin arkasında kalınca otobüsleri yeniden çizmez (pil ve akıcılık için). */
    durgun?: boolean;
  } = $props();
  let yakinSehir = $state("");

  /** Gerçek harita: OpenFreeMap (OpenStreetMap verisi, ücretsiz, anahtarsız). */
  const STIL_URL = "https://tiles.openfreemap.org/styles/liberty";
  /** İlçe duraklarının göründüğü yakınlaştırma düzeyi. */
  const ILCE_ZUM = 6.3;
  const TURKIYE: [[number, number], [number, number]] = [[25.6, 35.7], [44.9, 42.2]];
  /** Sağdaki düğme sütunu doğu illerinin (Van, Kars, Iğdır) üstünü kapatmasın. */
  const TURKIYE_PAY = { top: 10, bottom: 10, left: 10, right: 62 };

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
        properties: { id: c.id, ad: c.ad, nufus: c.nufusBin, sube: sube.has(c.id), dis: c.yurtDisi, secili: secili.includes(c.id), ilce: !!c.il },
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

  // ------------------------------------------------------------ süzülerek hareket
  // Oyun saniyede bir adım atar; otobüs o adımda bir anda ileri sıçrıyordu. Her otobüsün yol üzerindeki
  // oranını iki adım arasında zamanla yumuşakça ilerletiriz (canlı konum gibi). Gösterilen konum bir adım geride kalır.
  type Kayma = { seg: number; p0: number; p1: number; t0: number; sure: number; sonDegisim: number };
  const kaymalar = new Map<string, Kayma>();
  const simdi = () => performance.now();
  function hamOran(t: World["seferler"][number]): number {
    return Math.min(1, t.segmentIlerlemeKm / (t.segmentKm[t.segment] || 1));
  }
  function kaymaOrani(k: Kayma, an = simdi()): number {
    const u = Math.min(1, (an - k.t0) / k.sure);
    return k.p0 + (k.p1 - k.p0) * u;
  }
  /** Her guncelle çağrısında yeni hedef oranları kaydeder. */
  function kaymalariGuncelle() {
    const an = simdi();
    const yolda = new Set<string>();
    for (const t of world.seferler) {
      if (t.durum !== "yolda") continue;
      yolda.add(t.id);
      const p = hamOran(t);
      const k = kaymalar.get(t.id);
      if (!k || k.seg !== t.segment || p < k.p1 - 1e-9) { kaymalar.set(t.id, { seg: t.segment, p0: p, p1: p, t0: an, sure: 1000, sonDegisim: an }); continue; }
      if (p === k.p1) continue;
      // İki adım arası süre ölçülür (1x'te 1 sn, 4x'te 250 ms, çok oyunculuda değişken)
      const aralik = Math.max(150, Math.min(2000, an - k.sonDegisim));
      k.p0 = kaymaOrani(k, an); k.p1 = p; k.t0 = an; k.sure = aralik; k.sonDegisim = an;
    }
    for (const id of [...kaymalar.keys()]) if (!yolda.has(id)) kaymalar.delete(id);
  }
  function gorunenOran(t: World["seferler"][number], an = simdi()): number {
    const k = kaymalar.get(t.id);
    return k && k.seg === t.segment ? kaymaOrani(k, an) : hamOran(t);
  }
  function gorunenNokta(t: World["seferler"][number], an = simdi()): Nokta {
    const a = world.sehirler[t.duraklar[t.segment]!]!;
    const b = world.sehirler[t.duraklar[Math.min(t.segment + 1, t.duraklar.length - 1)]!]!;
    return cizgiNoktasi(rota(a, b).cizgi, gorunenOran(t, an));
  }

  function otobusVerisi(): GeoJSON.FeatureCollection {
    const out: GeoJSON.Feature[] = [];
    for (const t of world.seferler) {
      if (t.durum !== "yolda") continue;
      const f = world.firmalar.find((x) => x.id === t.firmaId);
      out.push({
        type: "Feature",
        properties: { benim: t.firmaId === firmaId, sefer: t.id, renk: f?.kimlik?.renk ?? "#94a3b8", serit: f?.kimlik?.serit ?? "#ffffff" },
        // Otobüs, bu aradaki gerçek yol çizgisi üzerinde aldığı yol oranında ilerler.
        geometry: { type: "Point", coordinates: gorunenNokta(t) },
      });
    }
    return { type: "FeatureCollection", features: out };
  }

  /** Yoldaki her otobüsün arkasında, geçtiği yol boyunca solan firma renginde iz (son ~60 km). */
  const IZ_KM = 60, IZ_PARCA = 6;
  function izVerisi(): GeoJSON.FeatureCollection {
    const out: GeoJSON.Feature[] = [];
    for (const t of world.seferler) {
      if (t.durum !== "yolda") continue;
      const a = world.sehirler[t.duraklar[t.segment]!]!;
      const b = world.sehirler[t.duraklar[Math.min(t.segment + 1, t.duraklar.length - 1)]!]!;
      const km = t.segmentKm[t.segment] || 1;
      const p = gorunenOran(t);
      if (p <= 0) continue;
      const cizgi = rota(a, b).cizgi;
      const f = world.firmalar.find((x) => x.id === t.firmaId);
      const benim = t.firmaId === firmaId;
      const adim = Math.min(p, IZ_KM / km) / IZ_PARCA;
      for (let i = 0; i < IZ_PARCA; i++) {
        const bas = p - i * adim, son = Math.max(0, bas - adim);
        if (bas <= 0) break;
        const nokta: [number, number][] = [];
        for (let k = 0; k <= 4; k++) nokta.push(cizgiNoktasi(cizgi, bas - ((bas - son) * k) / 4) as [number, number]);
        out.push({
          type: "Feature",
          properties: { benim, renk: f?.kimlik?.renk ?? "#94a3b8", saydam: (1 - i / IZ_PARCA) * (benim ? 0.85 : 0.5) },
          geometry: { type: "LineString", coordinates: nokta },
        });
      }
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

  // Yükselti verisi: AWS'deki açık arazi karoları (Terrarium kodlaması). Tepeler gölgelenir; düğmeyle 3D eğik görünüm açılır.
  const DEM_KAYNAK = {
    type: "raster-dem" as const,
    tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
    encoding: "terrarium" as const,
    tileSize: 256,
    maxzoom: 12,
    attribution: "Yükselti: Mapzen Terrain Tiles (AWS Open Data)",
  };
  let dag = $state(typeof localStorage !== "undefined" && localStorage.getItem("otobus-harita-3d") === "1");
  function daglariUygula(m: maplibregl.Map, yumusak = true) {
    try {
      if (dag) {
        m.setTerrain({ source: "dem", exaggeration: 1.8 });
        m.touchPitch.enable();
        m.easeTo({ pitch: 58, duration: yumusak ? 900 : 0 });
      } else {
        m.setTerrain(null);
        m.touchPitch.disable();
        m.easeTo({ pitch: 0, duration: yumusak ? 600 : 0 });
      }
    } catch { /* stil henüz hazır değil */ }
  }
  function dagDegistir() {
    dag = !dag;
    try { localStorage.setItem("otobus-harita-3d", dag ? "1" : "0"); } catch { /* gizli sekme */ }
    if (harita && hazir) {
      daglariUygula(harita);
      // Yükselti kaynağının telif yazısı eklenince kutu kendiliğinden açılıyor: harita durulunca kapat
      const m = harita;
      m.once("idle", () => kap.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
    }
  }

  function katmanlariEkle(m: maplibregl.Map) {
    if (!m.getSource("dem")) m.addSource("dem", DEM_KAYNAK);
    // Gölgelendirme temel haritanın yazılarının altına girsin
    const ilkYazi = m.getStyle().layers?.find((l) => l.type === "symbol")?.id;
    m.addLayer({
      id: "tepe-golge", type: "hillshade", source: "dem", minzoom: 5,
      paint: { "hillshade-exaggeration": 0.35, "hillshade-shadow-color": "#5b4a3a", "hillshade-highlight-color": "#fffaf0", "hillshade-accent-color": "#6b5a48" },
    }, ilkYazi);
    // Gece örtüsü: temel haritanın üstünde, kendi katmanlarımızın altında (yazılar ve otobüsler parlak kalır)
    m.addSource("gece-ortu", { type: "geojson", data: DUNYA_ORTUSU });
    m.addLayer({ id: "gece-ortu", type: "fill", source: "gece-ortu", layout: { visibility: "none" }, paint: { "fill-color": "#0a163a", "fill-opacity": 0, "fill-antialias": false } });
    m.addSource("anayollar", { type: "geojson", data: anaYolVerisi() });
    // Gece yol kenarı lambaları: ana yolların çevresinde sarı ışıltı
    m.addLayer({
      id: "anayol-isik", type: "line", source: "anayollar", maxzoom: 11, layout: { visibility: "none", "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": "#ffc861",
        "line-blur": ["interpolate", ["linear"], ["zoom"], 4, 3, 10, 8],
        "line-width": ["interpolate", ["linear"], ["zoom"], 4, ["match", ["get", "sinif"], 0, 6, 1, 4, 3], 10, ["match", ["get", "sinif"], 0, 16, 1, 12, 9]],
        "line-opacity": 0,
      },
    });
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
    // İlçeler yakınlaşınca görünür (şubesi olan ya da rotaya seçilen ilçe her zaman görünür, aşağıdaki il katmanında).
    const ilceSuz: maplibregl.FilterSpecification = ["all", ["get", "ilce"], ["!", ["get", "sube"]], ["!", ["get", "secili"]]];
    // Gece şehir ışıkları: nüfusa göre büyüyen, yumuşak kenarlı sıcak sarı ışıltı
    m.addLayer({
      id: "sehir-isik", type: "circle", source: "sehirler", layout: { visibility: "none" }, filter: ["any", ["!", ["get", "ilce"]], ["get", "sube"], ["get", "secili"]],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"],
          4, ["interpolate", ["linear"], ["get", "nufus"], 20, 9, 1000, 20, 15000, 44],
          9, ["interpolate", ["linear"], ["get", "nufus"], 20, 26, 1000, 60, 15000, 140],
          13, ["interpolate", ["linear"], ["get", "nufus"], 20, 60, 1000, 160, 15000, 400]],
        "circle-color": ["interpolate", ["linear"], ["get", "nufus"], 50, "#ffb347", 3000, "#ffd27a", 15000, "#ffe9b0"],
        "circle-blur": 1,
        "circle-opacity": 0,
        "circle-pitch-alignment": "map",
      },
    });
    m.addLayer({
      id: "ilceler", type: "circle", source: "sehirler", minzoom: ILCE_ZUM, maxzoom: 13, filter: ilceSuz,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], ILCE_ZUM, 2.5, 9, 6],
        "circle-color": "#64748b",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 1.2,
        "circle-opacity": ["interpolate", ["linear"], ["zoom"], ILCE_ZUM, 0, ILCE_ZUM + 0.4, 1],
        "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], ILCE_ZUM, 0, ILCE_ZUM + 0.4, 1],
      },
    });
    m.addLayer({
      id: "ilce-adlari", type: "symbol", source: "sehirler", minzoom: ILCE_ZUM + 0.8, filter: ilceSuz,
      layout: {
        "text-field": ["get", "ad"],
        "text-font": ["Noto Sans Regular"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 7, 10, 10, 13],
        "text-offset": [0, 0.9],
        "text-anchor": "top",
        "symbol-sort-key": ["-", 0, ["get", "nufus"]],
      },
      paint: { "text-color": "#334155", "text-halo-color": "#ffffff", "text-halo-width": 1.4 },
    });
    const ilSuz: maplibregl.FilterSpecification = ["any", ["!", ["get", "ilce"]], ["get", "sube"], ["get", "secili"]];
    m.addLayer({
      id: "sehirler", type: "circle", source: "sehirler", maxzoom: 13, filter: ilSuz,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["interpolate", ["linear"], ["get", "nufus"], 50, 3, 15000, 9], 9, ["interpolate", ["linear"], ["get", "nufus"], 50, 7, 15000, 16]],
        "circle-color": ["case", ["get", "sube"], "#f59e0b", ["get", "dis"], "#8b5cf6", "#334155"],
        "circle-stroke-color": ["case", ["get", "secili"], "#dc2626", "#ffffff"],
        "circle-stroke-width": ["case", ["get", "secili"], 3, 1.5],
      },
    });
    m.addLayer({
      id: "sehir-adlari", type: "symbol", source: "sehirler", filter: ilSuz,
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
    m.addSource("izler", { type: "geojson", data: izVerisi() });
    // Altta beyaz parlak kenar: iz, aynı renkteki hat çizgisinden ayrılsın
    m.addLayer({
      id: "izler-kenar", type: "line", source: "izler",
      layout: { "line-join": "round", "line-cap": "butt" },
      paint: {
        "line-color": "#ffffff",
        "line-opacity": ["get", "saydam"],
        "line-blur": 1,
        "line-width": ["interpolate", ["linear"], ["zoom"], 5, ["case", ["get", "benim"], 7, 5], 10, ["case", ["get", "benim"], 12, 9]],
      },
    });
    m.addLayer({
      id: "izler", type: "line", source: "izler",
      layout: { "line-join": "round", "line-cap": "butt" },
      paint: {
        "line-color": ["get", "renk"],
        "line-opacity": ["get", "saydam"],
        "line-width": ["interpolate", ["linear"], ["zoom"], 5, ["case", ["get", "benim"], 4, 2.5], 10, ["case", ["get", "benim"], 7, 5]],
      },
    });
    // İlçe ışıkları yalnız yakınlaşınca (uzak görünümde yüzlerce ışık kalabalık eder)
    m.addLayer({
      id: "ilce-isik", type: "circle", source: "sehirler", minzoom: ILCE_ZUM, layout: { visibility: "none" }, filter: ilceSuz,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], ILCE_ZUM, ["interpolate", ["linear"], ["get", "nufus"], 5, 8, 500, 22], 13, ["interpolate", ["linear"], ["get", "nufus"], 5, 60, 500, 180]],
        "circle-color": "#ffc35c", "circle-blur": 1, "circle-opacity": 0, "circle-pitch-alignment": "map",
      },
    }, "ilceler");
    // Gece farlar: otobüsün çevresinde küçük açık sarı ışıltı
    m.addLayer({
      id: "otobus-isik", type: "circle", source: "otobusler", layout: { visibility: "none" },
      paint: { "circle-radius": ["case", ["get", "benim"], 18, 14], "circle-color": "#fff1b8", "circle-blur": 1, "circle-opacity": 0 },
    });
    m.addLayer({
      id: "otobusler", type: "circle", source: "otobusler",
      paint: {
        "circle-radius": ["case", ["get", "benim"], 8, 6],
        "circle-color": ["get", "renk"],
        "circle-stroke-color": ["case", ["get", "benim"], "#fbbf24", ["get", "serit"]],
        "circle-stroke-width": ["case", ["get", "benim"], 3, 2],
      },
    });
    // En yakın zoomda otogar peronları ve perondaki otobüsler
    m.addSource("peronlar", { type: "geojson", data: peronVerisi() });
    m.addLayer({ id: "peron-zemin", type: "fill", source: "peronlar", minzoom: 13, filter: ["==", ["get", "tur"], "peron"], paint: { "fill-color": "#64748b", "fill-outline-color": "#f8fafc", "fill-opacity": 0.85 } });
    m.addLayer({ id: "peron-otobus", type: "fill", source: "peronlar", minzoom: 13, filter: ["==", ["get", "tur"], "otobus"], paint: { "fill-color": ["get", "renk"], "fill-outline-color": ["get", "serit"] } });
    m.addLayer({
      id: "peron-no", type: "symbol", source: "peronlar", minzoom: 15.5, filter: ["==", ["get", "tur"], "no"],
      layout: { "text-field": ["get", "metin"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-allow-overlap": true },
      paint: { "text-color": "#fde68a", "text-halo-color": "#111827", "text-halo-width": 1.4 },
    });
  }

  /** Otogarın peronları: şehir noktasının çevresinde gerçek ölçeğe yakın dikdörtgenler (metre). */
  function peronVerisi(): GeoJSON.FeatureCollection {
    const out: GeoJSON.Feature[] = [];
    if (!harita || harita.getZoom() < 12.5) return { type: "FeatureCollection", features: out };
    const sinir = harita.getBounds();
    for (const c of Object.values(world.sehirler)) {
      if (!sinir.contains([c.lon, c.lat])) continue;
      const n = peronSayisi(c);
      const sira = n <= 8 ? 1 : n <= 16 ? 2 : 3;
      const sutun = Math.ceil(n / sira);
      const mx = 1 / (111_320 * Math.cos((c.lat * Math.PI) / 180)), my = 1 / 110_540;
      const pw = 14, ph = 30, ara = 22;
      const x0 = -(sutun * pw) / 2, y0 = (sira * (ph + ara)) / 2;
      const dikdortgen = (x: number, y: number, w: number, h: number): GeoJSON.Polygon => ({
        type: "Polygon", coordinates: [[[c.lon + x * mx, c.lat + y * my], [c.lon + (x + w) * mx, c.lat + y * my], [c.lon + (x + w) * mx, c.lat + (y - h) * my], [c.lon + x * mx, c.lat + (y - h) * my], [c.lon + x * mx, c.lat + y * my]]],
      });
      const yer = (i: number) => ({ x: x0 + (i % sutun) * pw, y: y0 - Math.floor(i / sutun) * (ph + ara) });
      for (let i = 0; i < n; i++) {
        const { x, y } = yer(i);
        out.push({ type: "Feature", properties: { tur: "peron" }, geometry: dikdortgen(x + 1, y, pw - 2, ph) });
        out.push({ type: "Feature", properties: { tur: "no", metin: String(i + 1) }, geometry: { type: "Point", coordinates: [c.lon + (x + pw / 2) * mx, c.lat + (y - ph - 5) * my] } });
      }
      for (const o of otogarDurumu(world, c.id)) {
        const { x, y } = yer(o.peron - 1);
        const f = world.firmalar.find((z) => z.id === o.firmaId);
        out.push({ type: "Feature", properties: { tur: "otobus", renk: f?.kimlik.renk ?? "#94a3b8", serit: f?.kimlik.serit ?? "#fff", harf: f ? firmaBasHarfleri(f) : "" }, geometry: dikdortgen(x + 3.5, y - 2, pw - 7, ph - 5) });
      }
    }
    return { type: "FeatureCollection", features: out };
  }

  /** Gece/gündüz yalnız oyun saati 5 dakika ilerleyince güncellenir: her karede stil değişmez. */
  let sonGeceAdim = -1;
  function geceyiUygula(m: maplibregl.Map) {
    const zorla = (window as unknown as { __haritaSaat?: number | null }).__haritaSaat;
    const dk = (((typeof zorla === "number" ? zorla : world.dakika) % 1440) + 1440) % 1440;
    const adim = Math.floor(dk / 5);
    if (adim === sonGeceAdim) return;
    sonGeceAdim = adim;
    const p = gecePaleti(adim * 5);
    const goster = (id: string, acik: boolean) => { if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", acik ? "visible" : "none"); };
    goster("gece-ortu", p.ortuSaydam > 0.005);
    m.setPaintProperty("gece-ortu", "fill-color", p.ortuRenk);
    m.setPaintProperty("gece-ortu", "fill-opacity", p.ortuSaydam);
    const isikVar = p.isik > 0.01;
    for (const id of ["sehir-isik", "ilce-isik", "anayol-isik", "otobus-isik"]) goster(id, isikVar);
    if (!isikVar) return;
    m.setPaintProperty("sehir-isik", "circle-opacity", 0.8 * p.isik);
    m.setPaintProperty("ilce-isik", "circle-opacity", 0.45 * p.isik);
    m.setPaintProperty("anayol-isik", "line-opacity", 0.35 * p.isik);
    m.setPaintProperty("otobus-isik", "circle-opacity", 0.7 * p.isik);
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
    try { geceyiUygula(harita); } catch { /* stil henüz hazır değil */ }
    kaymalariGuncelle();
    (harita.getSource("izler") as GeoJSONSource | undefined)?.setData(izVerisi());
    const z = harita.getZoom();
    if (z >= 12.5) (harita.getSource("peronlar") as GeoJSONSource | undefined)?.setData(peronVerisi());
    // Ekranın ortasına en yakın şehir: otogar düğmesi için
    if (z >= 10) {
      const m = harita.getCenter();
      let en = "", d = Infinity;
      for (const c of Object.values(world.sehirler)) { const x = Math.hypot(c.lon - m.lng, c.lat - m.lat); if (x < d) { d = x; en = c.id; } }
      yakinSehir = d < 0.6 ? en : "";
    } else yakinSehir = "";
    // Takip modu: kamera seçilen otobüsü izler
    if (takip) {
      const t = world.seferler.find((x) => x.id === takip);
      // Sefer bitince App sıradaki seferine (dönüş) geçer; o kalkana kadar kamera otobüsün beklediği şehirde kalır
      if (!t || (t.durum !== "yolda" && t.durum !== "satista")) { onTakipBitti?.(true); return; }
      if (harita.getZoom() < 9) harita.setZoom(9);
    }
  }

  function enYakinSehir(x: number, y: number): string | null {
    if (!harita) return null;
    let en: string | null = null, mesafe = 28;
    const ilceGorunur = harita.getZoom() >= ILCE_ZUM + 0.2;
    const f = world.firmalar.find((x) => x.id === firmaId);
    for (const c of Object.values(world.sehirler)) {
      if (c.il && !ilceGorunur && !f?.subeler.includes(c.id) && !secili.includes(c.id)) continue;
      const p = harita.project([c.lon, c.lat]);
      // İl ile ilçe üst üste düşerse il tercih edilir
      const d = Math.hypot(p.x - x, p.y - y) + (c.il ? 6 : 0);
      if (d < mesafe) { mesafe = d; en = c.id; }
    }
    return en;
  }

  /** Haritadaki yazılar Türkçe olsun; il merkezlerini bizim katmanımız gösterdiği için haritanın kendi şehir adları gizlenir. */
  function turkcelestir(stil: StyleSpecification): StyleSpecification {
    const gizle = new Set(["label_city", "label_city_capital", "label_state", "label_town"]);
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
      const r = await fetch(STIL_URL, { signal: AbortSignal.timeout(10000) });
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
        fitBoundsOptions: { padding: TURKIYE_PAY },
        minZoom: 3,
        maxZoom: 17.5,
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
        maxPitch: 70,
      });
      m.touchZoomRotate.disableRotation();
      harita = m;
      (window as unknown as { __harita: maplibregl.Map }).__harita = m;
      // "load" bütün karolar inince gelir; yavaş mobil ağda karolar takılırsa şehirler hiç çizilmiyordu.
      // Stil hazır olur olmaz kendi katmanlarımızı ekleriz.
      let eklendi = false;
      const hazirla = () => {
        if (eklendi || iptal) return;
        try { katmanlariEkle(m); } catch { return; }
        eklendi = true;
        hazir = true;
        daglariUygula(m, false);
        // Yükselti kaynağı telif yazısını sonradan ekleyince kutu kendiliğinden açılıyordu: ilk kez dolunca yine kapat
        const kapat = () => kap.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
        m.once("idle", kapat);
        const demDinle = (e: maplibregl.MapSourceDataEvent) => { if (e.sourceId === "dem" && e.isSourceLoaded) { kapat(); m.off("sourcedata", demDinle); } };
        m.on("sourcedata", demDinle);
        (window as unknown as { __haritaHazir: boolean }).__haritaHazir = true;
        // Telif yazısı küçük "i" düğmesi olarak kalsın, haritayı kapatmasın
        kap.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      };
      m.on("style.load", hazirla);
      m.on("load", hazirla);
      // Stil nesnesi kurucuda hemen yüklenmiş olabilir: o zaman olayı kaçırmamak için kısa aralıklarla dene
      const stilHazirMi = () => (m as unknown as { style?: { _loaded?: boolean } }).style?._loaded === true;
      const yokla = setInterval(() => { if (eklendi || iptal) clearInterval(yokla); else if (stilHazirMi()) hazirla(); }, 300);
      m.on("dragstart", () => onTakipBitti?.());
      m.on("click", (e) => { const id = enYakinSehir(e.point.x, e.point.y); if (id) onSehir(id); });
    });
    const zamanlayici = setInterval(() => { if (!durgun) guncelle(); }, 250);
    // Otobüs noktaları ve takip kamerası her karede (en fazla ~30 kez/sn) yumuşakça yerine konur
    let kare = 0, sonKare = 0;
    const kareDongu = (an: number) => {
      kare = requestAnimationFrame(kareDongu);
      if (!harita || !hazir || durgun || an - sonKare < 32 || document.hidden) return;
      sonKare = an;
      kaymalariGuncelle();
      (harita.getSource("otobusler") as GeoJSONSource | undefined)?.setData(otobusVerisi());
      if (takip) {
        const t = world.seferler.find((x) => x.id === takip);
        // Yakınlaştırma sürerken merkez değiştirilmez: jumpTo yakınlaşma animasyonunu keser
        if (t && !harita.isZooming() && !harita.isRotating()) {
          if (t.durum === "yolda") harita.jumpTo({ center: gorunenNokta(t) as [number, number] });
          else if (t.durum === "satista") { const c = world.sehirler[t.duraklar[0]!]; if (c) harita.jumpTo({ center: [c.lon, c.lat] }); }
        }
      }
    };
    kare = requestAnimationFrame(kareDongu);
    // Panel büyüyüp harita küçülünce harita kendini yeni boyuta uydurur
    const boyut = new ResizeObserver(() => harita?.resize());
    boyut.observe(kap);
    return () => { iptal = true; clearInterval(zamanlayici); cancelAnimationFrame(kare); boyut.disconnect(); harita?.remove(); harita = null; };
  });

  // Seçim değişince hemen çiz
  $effect(() => { secili; guncelle(); });
  // Takip başlayınca hemen yakınlaş
  $effect(() => { if (takip && harita) { harita.setZoom(Math.max(harita.getZoom(), 9)); guncelle(); } });
</script>

<div class="kap">
  <div class="harita" bind:this={kap}></div>
  <!-- Küçük haritada dikey sütun taşmasın diye 3D düğmesi yanda ayrı durur -->
  <div class="kontrol dag-dugme"><button aria-label="3D dağlar" class:acik={dag} onclick={dagDegistir}>⛰️</button></div>
  <div class="kontrol">
    <button aria-label="Yakınlaştır" onclick={() => harita?.zoomIn({ duration: takip ? 0 : 300 })}>+</button>
    <button aria-label="Uzaklaştır" onclick={() => harita?.zoomOut({ duration: takip ? 0 : 300 })}>−</button>
    <button aria-label="Türkiye'ye dön" onclick={() => { onTakipBitti?.(); harita?.fitBounds(TURKIYE, { padding: TURKIYE_PAY }); }}>⌂</button>
  </div>
  {#if yakinSehir && onOtogar && !takip}
    <button class="otogar-dugme" onclick={() => onOtogar(yakinSehir)}>🚏 {world.sehirler[yakinSehir]?.ad} otogarı</button>
  {/if}
  {#if takip}
    <button class="otogar-dugme" onclick={() => onTakipBitti?.()}>🎥 Takibi bırak</button>
  {/if}
</div>

<style>
  .kap { position: relative; width: 100%; height: 100%; container-type: size; }
  .harita { position: absolute; inset: 0; background: #dfe7ef; }
  .kontrol { position: absolute; right: 8px; top: 8px; display: flex; flex-direction: column; gap: 6px; z-index: 2; }
  .otogar-dugme { position: absolute; left: 8px; bottom: 30px; z-index: 2; background: #111827; color: #fbbf24; border: 1px solid #fbbf24; padding: 6px 10px; font-weight: 700; }
  .kontrol.dag-dugme { right: 60px; }
  .kontrol button.acik { background: #16a34a; border-color: #16a34a; }
  .kontrol button { width: 46px; height: 46px; padding: 0; font-size: 26px; font-weight: 700; background: #f59e0b; color: #111827; border-color: #f59e0b; }
  /* Harita alçakken düğmeler küçülür, alttaki haber bandının üstüne binmez */
  @container (max-height: 250px) {
    .kontrol { gap: 4px; top: 6px; }
    .kontrol button { width: 36px; height: 36px; min-height: 36px; font-size: 20px; }
    .kontrol.dag-dugme { right: 48px; }
  }
</style>
