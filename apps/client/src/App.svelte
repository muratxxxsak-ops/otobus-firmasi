<script lang="ts">
  import { balance, busType, type BusTypeId, type City, type EklentiId, type FuelType, type IkramId } from "@otobus/data";
  import {
    adaylar, applyCommand, seferOzeti, otobusDurumu, bakimBilgisi, botlariKur, calisanlar, firmaDegeri, createWorld, durakSaatleri, seferEki, formatZaman, segmentler, giseTahmini, otobusFiyati, otobusMusaitlik, gerekenIzinler, panoDurumu,
    step, subeFiyati, Oda, krediLimiti, kontrolAdedi, hisseDegeri, type Command, type SpeedRule, type World,
  } from "@otobus/sim-core";
  import { baglan, baglantiHatasi, bekleyenIs, bekleyenIsYaz, kodDuzelt, odaBilgisi, odaBilgisiYaz, sonMod, sonModYaz, yeniKod, yerelMod, type BekleyenIs } from "./cok/baglanti";
  import { onMount } from "svelte";
  import MapView from "./MapView.svelte";
  import OtogarSahnesi from "./OtogarSahnesi.svelte";
  import Logo from "./Logo.svelte";
  import Grafik from "./Grafik.svelte";
  import { anons, ayarOku, ayarYaz, saatMetni, ses, sesiAc, type Ayarlar } from "./ses";
  import { ANONS } from "./anonsParca";
  import { SEHIR_KARTLARI } from "@otobus/data";
  import { bugunkuOdulHakki, DESENLER, FIRMA_RENKLERI, LOGO_SEKILLERI, SERIT_RENKLERI, firmaBasHarfleri, IK_VARSAYILAN, OTO_KARAR_ADLARI, OTO_KARAR_SECENEKLERI, type OtoKararTuru } from "@otobus/sim-core";
  import { kaydet, kayitDurumu, sil, yedekDinle, yedekler, yedekYukle, yukle, type YedekBilgisi } from "./save";
  import { SURUM } from "./surum";

  const tl = (n: number) => `${Math.round(n).toLocaleString("tr-TR")} ₺`;
  const sureYaz = (dk: number) => `${Math.floor(dk / 60)} sa ${dk % 60} dk`;

  // Son oynanan bir odaysa sayfa yenilenince (güncellemede) eski tek kişilik kayıt açılmaz, odaya dönülür.
  const odayaDonulecek = !!odaBilgisi() && sonMod() !== "tek";
  let world: World | null = $state.raw(odayaDonulecek ? null : yukle());
  /** Telefonda duran tek kişilik kayıt (başlangıç ekranında "devam et" için). */
  const tekKayit = (): World | null => yukle();
  const tekBilgi = (() => {
    const w = odayaDonulecek ? tekKayit() : null;
    const f = w?.firmalar.find((x) => x.insan);
    return f && w ? `${f.ad}, ${w.otobusler.filter((b) => b.firmaId === f.id).length} otobüs` : "";
  })();
  let surum = $state(0); // her adımda artar; arayüz bu sayede yenilenir
  // Sayfa yenilenince (iPhone arka planda sayfayı atınca) açık sekme, hız ve takip 30 dakika içindeyse geri gelir
  type Sekme = "sefer" | "filo" | "personel" | "sube" | "seferler" | "kasa" | "borsa" | "gorev" | "menu";
  const arayuz = (() => { try { const a = JSON.parse(localStorage.getItem("otobus-arayuz") ?? "null"); return a && Date.now() - a.zaman < 30 * 60_000 ? a as { sekme: Sekme; hiz: number; takip: string } : null; } catch { return null; } })();
  let hiz = $state([0, 1, 2, 4, 8].includes(arayuz?.hiz ?? -1) ? arayuz!.hiz : 1);
  // Menü ve Görevler geri açılmaz: yenileyince oyuna dönülür
  let sekme: Sekme = $state(arayuz?.sekme && arayuz.sekme !== "menu" && arayuz.sekme !== "gorev" ? arayuz.sekme : "sefer");
  let acikOtobus = $state("");
  let altFilo: "liste" | "al" | "toplu" = $state("liste");
  let alAdet = $state(1);
  let topluEklenti: string = $state("klima");
  let topluSecili = $state(new Set<string>());
  let filoFiltre: "hepsi" | "bosta" | "calisiyor" | "bakimda" | "ekipsiz" = $state("hepsi");
  let personelFiltre: "hepsi" | "bosta" | "gorevde" = $state("hepsi");
  const ROL = (r: string) => (r === "sofor" ? "Şoför" : r === "evrak" ? "Evrak memuru" : "Host/hostes");
  function personelAta(personelId: string, otobusId: string | null) {
    komut({ tip: "personelAta", firmaId: benimId, personelId, otobusId });
  }
  const HAL: Record<string, [string, string]> = { bosta: ["🟡", "Boşta"], planli: ["🔵", "Sefer bekliyor"], yolda: ["🟢", "Yolda"], bakimda: ["🔧", "Bakımda"] };
  const plakasi = (id: string) => world?.otobusler.find((b) => b.id === id)?.plaka ?? id;
  function seferAyarla(b: { id: string; sehirId: string }) {
    seciliOtobus = b.id;
    duraklar = [b.sehirId];
    sekme = "sefer";
    mesaj = "Otobüs seçildi, kalkış şehri otobüsün bulunduğu yer. Şimdi haritada varış şehrine dokun.";
    mesajTuru = "bilgi";
  }
  let altPersonel: "calisan" | "ilan" | "ik" = $state("calisan");
  let altSeferler: "aktif" | "gecmis" = $state("aktif");
  let ikram: IkramId = $state("su");
  let donusTuru: "tek" | "donus" | "hat" = $state("donus");
  let donusBekleme = $state(30);
  let tekrarBekleme = $state(60);
  let acenteSehir = $state("");
  let sinirRed: number[] = $state([]);
  let hepBoyle = $state(false);
  const otoKararlar = Object.keys(OTO_KARAR_SECENEKLERI) as OtoKararTuru[];
  function kartSecimi(k: { id: string; tur: string }, secim: string) {
    if (hepBoyle && k.tur in OTO_KARAR_SECENEKLERI) { komut({ tip: "otoKarar", firmaId: benimId, tur: k.tur as OtoKararTuru, secim }); hepBoyle = false; return; }
    komut({ tip: "kartSec", firmaId: benimId, kartId: k.id, secenek: secim });
  }
  // Aşama 11: otogar sahnesi, takip, şehir kartları, kimlik, sesler
  let otogarSehir = $state("");
  let takipSefer = $state(arayuz?.takip ?? "");
  $effect(() => {
    const yaz = () => { try { localStorage.setItem("otobus-arayuz", JSON.stringify({ sekme, hiz, takip: takipSefer, zaman: Date.now() })); } catch { /* dolu */ } };
    yaz();
    const gizlen = () => { if (document.visibilityState === "hidden") yaz(); };
    document.addEventListener("visibilitychange", gizlen); addEventListener("pagehide", yaz);
    return () => { document.removeEventListener("visibilitychange", gizlen); removeEventListener("pagehide", yaz); };
  });
  let ayarlar: Ayarlar = $state(ayarOku());
  let acikSehirKarti = $state("");
  let yeniKartMi = $state(false);
  let sloganTaslak = $state("");
  let altMenu: "genel" | "kimlik" | "album" | "ses" = $state("genel");
  let sonKomutId = "";
  let izinUlke = $state("");
  let reklamSehir = $state("34");
  let acikHisse = $state("");
  let hisseAdet = $state(10_000);
  let satisSehir = $state("");
  let satisAlici = $state("");
  let satisFiyat = $state(80_000);
  let teklifAdet = $state(50_000);
  let teklifFiyat = $state(100_000);
  const tekliflerim = $derived.by(() => { surum; return (world?.teklifler ?? []).filter((t) => t.alici === benimId).map((t) => ({ ...t })); });
  const gonderdigim = $derived.by(() => { surum; return (world?.teklifler ?? []).filter((t) => t.gonderen === benimId).map((t) => ({ ...t })); });
  // ------------------------------------------------------------ grafikler (ECharts)
  const ARTI = "#22c55e", EKSI = "#ef4444", YAZI = "#94a3b8", IZGARA = "#1e293b";
  const kisaTl = (n: number) => {
    const a = Math.abs(n);
    const t = a >= 1e6 ? `${(a / 1e6).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} mn` : a >= 1e3 ? `${(a / 1e3).toLocaleString("tr-TR", { maximumFractionDigits: 0 })} bin` : `${Math.round(a)}`;
    return (n < 0 ? "-" : "") + t + " ₺";
  };
  const ipucuStil = { backgroundColor: "#0b1222", borderColor: "#334155", textStyle: { color: "#e2e8f0", fontSize: 14 }, confine: true };
  function cubukSecenek(adlar: string[], degerler: number[], yatay: boolean) {
    const deger = { type: "value", axisLabel: { color: YAZI, formatter: kisaTl, fontSize: 11 }, splitLine: { lineStyle: { color: IZGARA } } };
    const kat = { type: "category", data: adlar, axisLabel: { color: YAZI, fontSize: 11, interval: 0 }, axisLine: { lineStyle: { color: "#334155" } }, axisTick: { show: false } };
    return {
      animationDuration: 400,
      grid: { left: yatay ? 8 : 8, right: 16, top: 12, bottom: 8, containLabel: true },
      tooltip: { ...ipucuStil, trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v: number) => tl(v) },
      xAxis: yatay ? deger : kat,
      yAxis: yatay ? { ...kat, inverse: true } : deger,
      series: [{
        type: "bar", barMaxWidth: 28,
        data: degerler.map((v) => ({ value: Math.round(v), itemStyle: { color: v >= 0 ? ARTI : EKSI, borderRadius: yatay ? (v >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4]) : (v >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4]) } })),
      }],
    };
  }
  /** Son günlerin net kârı (eski solda), en sağda bugün şimdiye kadar. */
  const karGrafigi = $derived.by(() => {
    surum;
    if (!ben) return null;
    const eski = [...ben.netGecmis].reverse();
    const adlar = eski.map((_, i) => { const geri = eski.length - i; return geri === 1 ? "Dün" : `${geri} gün önce`; });
    return cubukSecenek([...adlar, "Bugün"], [...eski, ben.gunluk.net], false);
  });
  /** Açılıştan bu yana gelir ve gider kalemleri, büyükten küçüğe. */
  const kalemGrafigi = $derived.by(() => {
    surum;
    const k = Object.entries(ben?.ledger.toplam ?? {}).filter(([, v]) => Math.abs(v ?? 0) >= 1).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
    if (!k.length) return null;
    return { s: cubukSecenek(k.map(([a]) => KATEGORI[a] ?? a), k.map(([, v]) => v ?? 0), true), boy: 40 + k.length * 30 };
  });
  function hisseSecenek(g: number[]) {
    const n = g.length;
    return {
      animationDuration: 300,
      grid: { left: 8, right: 16, top: 12, bottom: 8, containLabel: true },
      tooltip: { ...ipucuStil, trigger: "axis", valueFormatter: (v: number) => `${v.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺` },
      xAxis: { type: "category", boundaryGap: false, data: g.map((_, i) => (i === n - 1 ? "Şimdi" : `${n - 1 - i} sa önce`)), axisLabel: { color: YAZI, fontSize: 11 }, axisLine: { lineStyle: { color: "#334155" } }, axisTick: { show: false } },
      yAxis: { type: "value", scale: true, axisLabel: { color: YAZI, fontSize: 11 }, splitLine: { lineStyle: { color: IZGARA } } },
      series: [{ type: "line", data: g.map((v) => Math.round(v * 100) / 100), showSymbol: false, symbolSize: 8, lineStyle: { width: 2, color: "#f59e0b" }, itemStyle: { color: "#f59e0b" },
        areaStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: "rgba(245,158,11,0.25)" }, { offset: 1, color: "rgba(245,158,11,0)" }] } } }],
    };
  }

  const borsaListesi = $derived.by(() => {
    surum;
    const w = world;
    if (!w) return [];
    return w.firmalar.map((f) => {
      const g = f.hisse.gecmis;
      const once = g.length > 24 ? g[g.length - 25]! : g[0] ?? f.hisse.fiyat;
      return {
        id: f.id, ad: f.ad, insan: f.insan, ben: f.id === benimId, fiyat: f.hisse.fiyat, degisim: once ? (f.hisse.fiyat / once - 1) * 100 : 0,
        gecmis: [...g], benimki: f.hisse.sahipler[benimId] ?? 0, kurucu: f.hisse.sahipler[f.id] ?? 0, piyasa: f.hisse.sahipler.piyasa ?? 0,
        zarar: (f.netGecmis[0] ?? 0) < 0, deger: hisseDegeri(w, f),
      };
    }).sort((a, b) => (b.ben ? 1 : 0) - (a.ben ? 1 : 0) || b.deger - a.deger);
  });
  const adet = (n: number) => n.toLocaleString("tr-TR");
  const yuzde = (n: number) => `%${(n / balance.borsa.hisseSayisi * 100).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`;
  function cizgi(g: number[]): string {
    if (g.length < 2) return "";
    const min = Math.min(...g), max = Math.max(...g), r = max - min || 1;
    return g.map((v, i) => `${(i / (g.length - 1)) * 100},${28 - ((v - min) / r) * 26}`).join(" ");
  }
  const BEKLEMELER = [[30, "30 dk"], [60, "1 saat"], [90, "1,5 saat"], [120, "2 saat"], [180, "3 saat"], [240, "4 saat"], [360, "6 saat"], [480, "8 saat"], [720, "12 saat"]] as const;
  const KATEGORI: Record<string, string> = {
    bilet: "Bilet satışı", iade: "İadeler", "otobus-alim": "Otobüs alımı", "sube-acilis": "Şube açılışı", yakit: "Yakıt, aşınma, yol",
    personel: "Maaşlar", bakim: "Bakım", "yol-ucreti": "Yol ücreti", ikram: "İkram", eklenti: "Eklentiler", odul: "Ödüller", diger: "Diğer",
    acente: "Acente komisyonu", ceza: "Cezalar", sigorta: "Sigorta", tamir: "Tamir", hisse: "Hisse alım-satım", temettu: "Temettü", kredi: "Kredi",
    faiz: "Kredi faizi", "sube-satis": "Şube satışı", "satin-alma": "Firma satın alma", iflas: "Banka satışı / iflas", "kar-payi": "Ortaklara kâr payı",
  };
  const yildiz = (n: number) => "★".repeat(Math.round(n)) + "☆".repeat(5 - Math.round(n));
  let mesaj = $state("");
  let mesajTuru: "hata" | "bilgi" = $state("hata");

  // Başlangıç ekranı
  let firmaAdi = $state("");
  let ilkSube = $state("42");
  let botSayisi = $state(5);
  let botZorluk: "kolay" | "orta" | "zor" = $state("orta");

  // Sefer planlama
  let duraklar: string[] = $state([]);
  let seciliOtobus = $state("");
  /** Kalkış: şu andan itibaren yarım saatlik dilimlerden biri (0 = otomatik: 6 saat sonraki ilk tam saat). */
  let kalkisSecim = $state(0);
  const kalkisSecenekleri = $derived.by(() => {
    surum;
    if (!world) return [];
    const ilk = Math.ceil((world.dakika + 60) / 30) * 30;
    return Array.from({ length: 96 }, (_, i) => ilk + i * 30);
  });
  let hizKurali: SpeedRule = $state("normal");

  // Otobüs alma
  let yeniTip: BusTypeId = $state("2+2");
  let yeniYakit: FuelType = $state("dizel");
  let ikinciEl = $state(true);
  let teslimSehir = $state("");
  let yeniSubeSehir = $state("");
  let cikarOnay = $state("");
  // Kayıttan açılınca ya da şube değişince teslim şehri hep firmanın bir şubesi olsun (boş kutu kalmasın)
  $effect(() => { const s = ben?.subeler ?? []; if (s.length && !s.includes(teslimSehir)) teslimSehir = s[0]!; });

  // Çok oyunculu oda (yoksa tek oyunculu)
  let oda: Oda | null = $state.raw(null);
  let baslangicModu: "tek" | "kur" | "katil" = $state("tek");
  let katilKod = $state("");
  let baglaniyor = $state(false);
  let benimHizim = $state(1);
  let kodGoster = $state(false);
  const kayitliOda = odaBilgisi();
  // Google girişi: Firebase açılışta hazırlanır ki dokununca giriş penceresi hemen açılsın (iPhone Safari şartı)
  type FsMod = typeof import("./cok/firestore");
  let fsMod: FsMod | null = $state.raw(null);
  let girisli: { uid: string; ad: string } | null = $state(null);
  let kayitSorunu = $state(false);
  let yedekListesi: YedekBilgisi[] = $state(yedekler());
  yedekDinle(() => (yedekListesi = yedekler()));
  const sonKayitYazi = $derived.by(() => {
    surum;
    const k = kayitDurumu;
    if (!k.zaman) return "Henüz kayıt yok.";
    const sn = Math.max(0, Math.round((Date.now() - k.zaman) / 1000));
    return `Son kayıt: ${saatYaz(k.dakika)} (${sn < 60 ? `${sn} sn` : `${Math.round(sn / 60)} dk`} önce)`;
  });
  /** Tek kişilik oyunu kaydeder; yazılamazsa uyarı gösterilir. */
  function tekKaydet(w: World) {
    // Testler kaydı elle düzenleyip sayfayı yenilerken üzerine yazılmasın
    if ((window as { __kayitKilit?: boolean }).__kayitKilit) return;
    kayitSorunu = !kaydet(w);
    yedekListesi = yedekler();
  }
  async function yedektenDon(y: YedekBilgisi) {
    const w = await yedekYukle(y.anahtar);
    if (!w) { mesaj = "Yedek açılamadı."; mesajTuru = "hata"; return; }
    oda?.durdur(); oda = null;
    world = w; sekme = "sefer"; duraklar = []; seciliOtobus = "";
    tekKaydet(w);
    sonModYaz("tek");
    mesaj = `Yedek yüklendi: ${y.firma}, ${y.otobus} otobüs.`; mesajTuru = "bilgi";
  }
  /** Ana kayıttan belirgin şekilde ileride bir yedek varsa (ana kayıt yazılamamış olabilir) önerilir. */
  const yeniYedek = $derived.by(() => {
    surum;
    if (!world || oda) return undefined;
    const f = world.firmalar.find((x) => x.insan);
    return yedekListesi.find((y) => y.firma === f?.ad && y.dakika > world!.dakika + 120);
  });
  const yedekEtiketi = (y: YedekBilgisi) => `${y.firma} · ${y.otobus} otobüs · ${tl(y.kasa)} · oyun G${Math.floor(y.dakika / 1440) + 1} · ${new Date(y.zaman).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
  onMount(() => {
    window.addEventListener("pointerdown", sesiAc, { passive: true });
    // iPhone arka plana atılan sekmeyi kapatabilir: ayrılırken son durum kaydedilir
    const ayrilirken = () => { if (world && !oda) tekKaydet(world); };
    window.addEventListener("pagehide", ayrilirken);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") ayrilirken(); });
    // Tarayıcı içi (test) odasında giriş gerekmez: yenilenince odaya hemen dönülür
    if (yerelMod() && odayaDonulecek && kayitliOda) odayaKatil(kayitliOda.kod);
  });
  // Tek başına oynanan kayıtta Google girişi gerekmez; sadece başlangıç ekranında hazırlanır
  let fsHazirlaniyor = false;
  $effect(() => {
    if (world || fsHazirlaniyor || yerelMod()) return;
    fsHazirlaniyor = true;
    import("./cok/firestore").then(async (m) => {
      fsMod = m;
      await m.girisHazirla();
      girisli = m.kullanici();
      m.kullaniciDinle((k) => (girisli = k));
      // Yönlendirmeyle girişten dönüldüyse yarım kalan işi sürdür
      const b = bekleyenIs();
      bekleyenIsYaz(null);
      if (b && !girisli) { mesaj = "Google girişi tamamlanamadı. Tekrar dokun; giriş penceresi açılınca hesabını seç."; mesajTuru = "hata"; }
      // Odada oynarken sayfa yenilendiyse (güncelleme) giriş açıksa odaya kendiliğinden dönülür
      if (!b && girisli && !world && odayaDonulecek && kayitliOda) { odayaKatil(kayitliOda.kod); return; }
      if (!b || !girisli || world) return;
      if (b.tur === "kur") {
        baslangicModu = "kur";
        firmaAdi = b.firmaAdi ?? firmaAdi; ilkSube = b.ilkSube ?? ilkSube; botSayisi = b.botSayisi ?? botSayisi; botZorluk = b.botZorluk ?? botZorluk;
        odaKur();
      } else if (b.kod) { baslangicModu = "katil"; katilKod = b.kod; odayaKatil(b.kod); }
    }).catch(() => {});
  });
  /** Girişli değilse önce Google girişi (dokunuşun içinde, beklemeden), sonra işi yapar. */
  function girisleSonra(is: BekleyenIs, sonra: () => void) {
    if (yerelMod() || girisli) { sonra(); return; }
    if (!fsMod) { mesaj = "Giriş hazırlanıyor, bir saniye sonra tekrar dokun."; mesajTuru = "bilgi"; return; }
    const m = fsMod;
    bekleyenIsYaz(is);
    m.popupGiris().then((k) => { girisli = k; bekleyenIsYaz(null); sonra(); }).catch((e) => {
      const kod = (e as { code?: string }).code ?? "";
      if (kod.includes("popup-blocked") || kod.includes("operation-not-supported")) { m.yonlendirGiris().catch(() => {}); return; }
      bekleyenIsYaz(null);
      mesaj = baglantiHatasi(e); mesajTuru = "hata";
    });
  }
  const odaKurTikla = () => girisleSonra({ tur: "kur", firmaAdi, ilkSube, botSayisi, botZorluk }, odaKur);
  const katilTikla = (kod: string) => girisleSonra({ tur: "katil", kod: kodDuzelt(kod) }, () => odayaKatil(kod));
  const benimId = $derived.by(() => { surum; return oda ? (oda.firmam?.id ?? "") : (world?.firmalar.find((f) => f.insan)?.id ?? ""); });
  const oyuncular = $derived.by(() => { surum; return oda ? oda.oyuncuListesi() : []; });
  const etkinHiz = $derived.by(() => { surum; return oda ? oda.hiz : hiz; });

  function odaBagla(o: Oda, kod: string) {
    o.onSonuc = (_id, r) => {
      if (!r.ok) { mesaj = r.hata; mesajTuru = "hata"; }
      else if (r.id === "bekliyor") { mesaj = "Otobüs yolda: seçtiğin işlem otobüs varınca yapılacak, sefer iptal olmaz."; mesajTuru = "bilgi"; }
      surum++;
    };
    o.onBilgi = (m) => { mesaj = m; mesajTuru = "bilgi"; };
    o.onDegisim = () => { if (world !== o.w) world = o.w; };
    oda = o;
    world = o.w;
    odaBilgisiYaz({ kod });
    sonModYaz("oda");
    (window as unknown as { __oda: Oda }).__oda = o;
  }

  async function odaKur() {
    if (baglaniyor) return;
    baglaniyor = true; mesaj = "";
    try {
      const kod = yeniKod();
      const { depo, oid, ad } = await baglan(kod);
      const o = await Oda.kur(depo, { oid, oyuncuAdi: ad, firmaAdi: firmaAdi || "Benim Turizm", ilkSube, tohum: Math.floor(Math.random() * 2 ** 31), botSayisi, zorluk: botZorluk });
      if (typeof o === "string") { mesaj = o; mesajTuru = "hata"; return; }
      odaBagla(o, kod);
      teslimSehir = ilkSube;
      kodGoster = true;
    } catch (e) { mesaj = baglantiHatasi(e); mesajTuru = "hata"; } finally { baglaniyor = false; }
  }

  async function odayaKatil(kod: string) {
    if (baglaniyor) return;
    kod = kodDuzelt(kod);
    if (kod.length !== 6) { mesaj = "Oda kodu 6 karakter olmalı"; mesajTuru = "hata"; return; }
    baglaniyor = true; mesaj = "";
    try {
      const { depo, oid, ad } = await baglan(kod);
      const o = await Oda.katil(depo, oid, ad);
      if (typeof o === "string") { mesaj = o; mesajTuru = "hata"; return; }
      odaBagla(o, kod);
      if (!o.firmam) firmamiKur();
      teslimSehir = o.firmam?.subeler[0] ?? ilkSube;
    } catch (e) { mesaj = baglantiHatasi(e); mesajTuru = "hata"; } finally { baglaniyor = false; }
  }

  function firmamiKur() {
    if (!oda) return;
    oda.gonder({ tip: "firmaKur", ad: firmaAdi || "Kardeş Turizm", insan: true, ilkSube, ik: true });
    teslimSehir = ilkSube;
    mesaj = "Firman kuruluyor…"; mesajTuru = "bilgi";
  }

  function odadanCik() {
    oda?.durdur();
    oda = null; world = null; odaBilgisiYaz(null); sekme = "sefer"; mesaj = ""; duraklar = []; seciliOtobus = "";
  }

  function hizSec(h: number) {
    if (oda) { benimHizim = h; oda.hizIste(h); }
    else hiz = h;
  }

  // Telefon arka plana atılınca kurucu son durumu hemen yazar
  $effect(() => {
    const f = () => { if (document.visibilityState === "hidden") void oda?.bosalt(); };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  });

  // Çok oyunculu döngü: kurucu dünyayı yürütür, misafir yetişir
  $effect(() => {
    const o = oda;
    if (!o) return;
    let id: ReturnType<typeof setTimeout>;
    const plan = () => { id = setTimeout(() => { o.tik(); surum++; plan(); }, 1000 / Math.max(o.hiz, 1)); };
    plan();
    return () => clearTimeout(id);
  });
  // Dünya yerinde değiştiği için her türetilmiş değer yeni bir kopya döndürür; yoksa Svelte değişikliği görmez.
  const ben = $derived.by(() => { surum; const f = world?.firmalar.find((x) => x.id === benimId); return f ? { ...f, ledger: { ...f.ledger, toplam: { ...f.ledger.toplam } } } : undefined; });
  const seferlerim = $derived.by(() => {
    surum;
    const w = world;
    if (!w) return [];
    const benim = w.seferler.filter((t) => t.firmaId === benimId).reverse();
    // Açık seferlerin hepsi, bitenlerden son 60'ı
    let biten = 0;
    return benim.filter((t) => t.durum === "satista" || t.durum === "yolda" || biten++ < 60).map((t) => ({ ...t, ...seferOzeti(w, t) }));
  });
  type SeferSatiri = (typeof seferlerim)[number];
  /** Açık seferler otobüs otobüs: her otobüs tek kart, içinde sıradaki seferleri. */
  const seferGruplari = $derived.by(() => {
    const m = new Map<string, SeferSatiri[]>();
    for (const t of seferlerim) if (t.durum === "satista" || t.durum === "yolda") m.set(t.otobusId, [...(m.get(t.otobusId) ?? []), t]);
    return [...m.entries()].map(([otobusId, ts]) => {
      ts.sort((a, b) => a.kalkisDk - b.kalkisDk);
      const yolda = ts.find((t) => t.durum === "yolda");
      return { otobusId, seferler: ts, simdiki: yolda ?? ts[0]!, yolda: !!yolda, hat: hatlarim.find((h) => h.otobusId === otobusId) };
    }).sort((a, b) => Number(b.yolda) - Number(a.yolda) || a.simdiki.kalkisDk - b.simdiki.kalkisDk);
  });
  let seferFiltre: "hepsi" | "yolda" | "satista" | "hat" = $state("hepsi");
  let acikGrup = $state(new Set<string>());
  let acikSefer = $state("");
  function grupAc(id: string) { const s2 = new Set(acikGrup); if (s2.has(id)) s2.delete(id); else s2.add(id); acikGrup = s2; }
  const kisaSaat = (dk: number) => { const g = Math.floor(dk / 1440) + 1, h = Math.floor((dk % 1440) / 60), d = dk % 60; return `${g === Math.floor(world!.dakika / 1440) + 1 ? "" : `G${g} `}${String(h).padStart(2, "0")}:${String(d).padStart(2, "0")}`; };
  const rota = (t: { duraklar: string[] }) => t.duraklar.map((id) => world!.sehirler[id]!.ad).join(" → ");
  function seferDurumu(t: SeferSatiri): string {
    if (t.durum === "satista") {
      if (world!.dakika >= t.kalkisDk) return "Rötar: otobüs önceki seferden dönüyor";
      const p = panoDurumu(world!, t.id);
      return p.tur === "rotar" ? `Satışta · ⚠️ ${p.metin} (otobüs önceki seferden dönüyor)` : "Satışta";
    }
    if (t.durum === "yolda") return t.kartId ? "Yolda · kararını bekliyor" : t.beklemeDk > 0 ? `Yolda · bekliyor (${t.beklemeDk} dk)` : "Yolda";
    return t.durum === "tamamlandi" ? "Tamamlandı" : "İptal";
  }
  const ilerleme = (t: SeferSatiri) => Math.max(0, Math.min(1, (world!.dakika - t.kalkisDk) / Math.max(1, t.varisDk - t.kalkisDk)));
  const otobuslerim = $derived.by(() => { surum; const w = world; return w ? w.otobusler.filter((b) => b.firmaId === benimId).map((b) => ({ ...b, hal: otobusDurumu(w, b) })) : []; });
  const personelim = $derived.by(() => { surum; return world ? calisanlar(world, benimId).map((p) => ({ ...p })) : []; });
  const ilan = $derived.by(() => { surum; return world ? adaylar(world).map((p) => ({ ...p })).sort((a, b) => b.yildiz - a.yildiz) : []; });
  const haberler = $derived.by(() => { surum; return (world?.haberler ?? []).slice(0, 6).map((h) => ({ ...h })); });
  // Çok oyunculuda dönünce "sen yokken" özeti
  let sonDonus = "";
  $effect(() => {
    const ad = ben?.ad;
    const h = haberler.find((x) => ad && x.metin.startsWith(`${ad} geri döndü`));
    if (h && h.metin + h.dakika !== sonDonus && world!.dakika - h.dakika < 60) {
      mesaj = `Hoş geldin! ${h.metin.slice(ad!.length + 1)}`;
      mesajTuru = "bilgi";
      sonDonus = h.metin + h.dakika;
    }
  });
  const gorevlerim = $derived.by(() => { surum; return (ben?.gorevler ?? []).map((g) => ({ ...g })); });
  const toplanacak = $derived(gorevlerim.filter((g) => g.durum === "tamam").length);
  const GOREV_BASLIK: Record<string, string> = { gunluk: "Bugünün görevleri", hat: "Hat görevi", personel: "Personel görevi", basarim: "Başarımlar", koleksiyon: "Koleksiyonlar" };
  const kisi = (id?: string) => (id ? world?.personel.find((p) => p.id === id) : undefined);
  /** Seçim listelerinde ilçe, iliyle birlikte yazılır: "Alanya (Antalya)". */
  const etiket = (c: City) => (c.ilAdi ? `${c.ad} (${c.ilAdi})` : c.ad);
  const sehirListesi = $derived(world ? Object.values(world.sehirler).sort((a, b) => a.ad.localeCompare(b.ad, "tr")) : []);

  /** Aynı komutu art arda verir; kaç tanesinin başarılı olduğunu döner (çok oyunculuda hepsi gönderilir). */
  function topluKomut(cs: Command[]): number {
    let n = 0;
    for (const c of cs) if (komut(c)) n++;
    return n;
  }
  function otobusleriAl() {
    const n = Math.max(1, Math.min(alAdet, balance.filo.maxOtobus - otobuslerim.length));
    const al = (): Command => ({ tip: "otobusAl", firmaId: benimId, otobusTipi: yeniTip, yakit: yeniYakit, ikinciEl, sehirId: teslimSehir || ben!.subeler[0]! });
    const alinan = topluKomut(Array.from({ length: n }, al));
    if (alinan > 0) { altFilo = "liste"; const atama = ben?.ik?.acik ? "Otomatik İK şoför ve hostesi bir saat içinde yerleştirir." : "Şoför atamayı unutma.";
      mesaj = alinan === n ? `${alinan} otobüs alındı. ${atama}` : `${alinan} otobüs alındı, kasa ancak bu kadarına yetti. ${atama}`; mesajTuru = "bilgi"; }
  }
  function topluEklentiTak() {
    const ids = [...topluSecili];
    const n = topluKomut(ids.map((id): Command => ({ tip: "eklentiTak", firmaId: benimId, otobusId: id, eklenti: topluEklenti as EklentiId })));
    topluSecili = new Set();
    if (n > 0) { mesaj = `${balance.eklentiler.find((e) => e.id === topluEklenti)?.ad}: ${n} otobüse takıldı ya da varınca takılmak üzere sıraya alındı.${n < ids.length ? ` ${ids.length - n} otobüs için kasa yetmedi.` : ""}`; mesajTuru = "bilgi"; }
  }

  function komut(c: Command): boolean {
    if (!world) return false;
    if (oda) { oda.gonder(c); mesaj = ""; return true; }
    const r = applyCommand(world, c);
    if (r.ok) ses.tik();
    sonKomutId = r.ok ? (r.id ?? "") : "";
    mesaj = r.ok ? (r.id === "bekliyor" ? (c.tip === "eklentiTak" ? "Otobüs yolda: eklenti sıraya alındı, otobüs varınca takılacak." : "Otobüs yolda: çalışan otobüs şehre varınca binecek, sefer iptal olmaz.") : "") : r.hata;
    mesajTuru = r.ok ? "bilgi" : "hata";
    surum++;
    tekKaydet(world);
    return r.ok;
  }

  function oyunuKur() {
    const w = createWorld(Math.floor(Math.random() * 2 ** 31));
    const r = applyCommand(w, { tip: "firmaKur", ad: firmaAdi || "Benim Turizm", insan: true, ilkSube, ik: true });
    if (!r.ok) { mesaj = r.hata; return; }
    botlariKur(w, botSayisi, botZorluk);
    world = w;
    teslimSehir = ilkSube;
    tekKaydet(w);
    sonModYaz("tek");
  }

  function yeniOyun() {
    if (!confirmYeni) { confirmYeni = true; return; }
    sil(); world = null; confirmYeni = false; sekme = "sefer"; duraklar = []; seciliOtobus = ""; mesaj = ""; hiz = 1;
  }
  let confirmYeni = $state(false);

  // Oyun döngüsü: 1x hızda saniyede 1 oyun dakikası
  $effect(() => {
    if (!world || hiz === 0 || oda) return;
    const w = world;
    let sayac = 0;
    const id = setInterval(() => {
      step(w);
      surum++;
      if (++sayac % 15 === 0) tekKaydet(w);
    }, 1000 / hiz);
    return () => clearInterval(id);
  });

  // Tek kişilik oyunda bekleme kısaltılır: kendi otobüslerinden biri varana ya da karar kartı çıkana kadar zaman hızla ilerler (en çok 1 oyun günü)
  function sonrakiVarisaAtla() {
    if (!world || oda) return;
    const w = world;
    const yoldakiler = new Set(w.seferler.filter((t) => t.firmaId === benimId && t.durum === "yolda").map((t) => t.id));
    if (!yoldakiler.size) return;
    const kartVardi = w.kartlar.filter((k) => k.firmaId === benimId).length;
    let n = 0;
    for (; n < 1440; n++) {
      step(w);
      if (w.kartlar.filter((k) => k.firmaId === benimId).length > kartVardi) break;
      if (w.seferler.some((t) => yoldakiler.has(t.id) && t.durum !== "yolda")) break;
    }
    const varan = w.seferler.find((t) => yoldakiler.has(t.id) && t.durum !== "yolda");
    mesaj = varan ? `⏭ ${sureYaz(n + 1)} ileri gidildi: ${rota(varan)} seferi vardı` : `⏭ ${sureYaz(n + 1)} ileri gidildi: karar bekleyen bir olay var`;
    mesajTuru = "bilgi";
    surum++;
    tekKaydet(w);
  }

  // Sefer önizlemesi
  const onizleme = $derived.by(() => {
    surum;
    if (!world || duraklar.length < 2) return null;
    return giseTahmini(world, { firmaId: benimId, otobusId: seciliOtobus, duraklar, kalkisDk: kalkisDakikasi(), hiz: hizKurali, ikram });
  });
  // Sefer planı: her şehre varış ve dönüşün saatleri
  const plan = $derived.by(() => {
    surum;
    if (!world || duraklar.length < 2) return null;
    const seg = segmentler(world, duraklar);
    const gidis = durakSaatleri(seg, hizKurali, kalkisDakikasi(), seferEki(world, duraklar, seg));
    const varis = gidis[gidis.length - 1]!.varisDk;
    const donusKalkis = varis + donusBekleme;
    const donus = durakSaatleri([...seg].reverse(), hizKurali, donusKalkis, seferEki(world, [...duraklar].reverse(), [...seg].reverse()));
    return { gidis, varis, donus, donusDuraklar: [...duraklar].reverse() };
  });
  const bir = (x: number) => x.toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const saatYaz = (dk: number) => formatZaman(dk).replace("Gün ", "G").replace(",", "");
  const varisSubeli = $derived(duraklar.length > 1 && !!ben?.subeler.includes(duraklar[duraklar.length - 1]!));
  $effect(() => { if (!varisSubeli && donusTuru === "tek") donusTuru = "donus"; });
  const kartlarim = $derived.by(() => { surum; return (world?.kartlar ?? []).filter((k) => k.firmaId === benimId).map((k) => ({ ...k })); });
  const hatlarim = $derived.by(() => { surum; return (ben?.hatlar ?? []).filter((h) => h.aktif).map((h) => ({ ...h })); });
  const seciliHostesVar = $derived.by(() => { surum; return !!world?.otobusler.find((b) => b.id === seciliOtobus)?.hostesId; });

  function takipEt(id: string) {
    takipSefer = id; otogarSehir = "";
    const t = world?.seferler.find((x) => x.id === id);
    const f = world?.firmalar.find((x) => x.id === t?.firmaId);
    if (t && f && world) { const son = world.sehirler[t.duraklar[t.duraklar.length - 1]!]?.ad; if (son) anons(ANONS.hosgeldiniz(son)); }
  }
  // Takip edilen sefer bitince aynı otobüsün sıradaki seferi (hat dönüşü, planlı sefer) 6 saat içindeyse takip onunla sürer
  function takipBitti(kendiliginden = false) {
    const eski = takipSefer ? world?.seferler.find((x) => x.id === takipSefer) : undefined;
    takipSefer = "";
    if (!kendiliginden || !eski || !world) return;
    const sonraki = world.seferler
      .filter((x) => x.otobusId === eski.otobusId && x.id !== eski.id && (x.durum === "satista" || x.durum === "yolda") && x.kalkisDk - world!.dakika < 6 * 60)
      .sort((a, b) => a.kalkisDk - b.kalkisDk)[0];
    if (sonraki) {
      takipSefer = sonraki.id;
      mesaj = `🎥 Otobüs vardı, takip sıradaki seferiyle sürüyor: ${rota(sonraki)} (kalkış ${kisaSaat(sonraki.kalkisDk)})`; mesajTuru = "bilgi";
    }
  }
  // Takip edilen otobüste mola ve varış anonsu
  let takipOlay = 0, takipSegment = 0, takipId = "";
  $effect(() => {
    surum;
    const t = takipSefer ? world?.seferler.find((x) => x.id === takipSefer) : undefined;
    if (!t || !world) { takipOlay = -1; return; }
    if (takipId !== t.id) { takipId = t.id; takipOlay = -1; }
    if (takipOlay < 0) { takipOlay = t.olaylar.length; takipSegment = t.segment; return; }
    for (const o of t.olaylar.slice(takipOlay)) if (o.tur === "mola") anons(ANONS.mola());
    takipOlay = t.olaylar.length;
    if (t.segment !== takipSegment) {
      takipSegment = t.segment;
      const c = world.sehirler[t.duraklar[t.segment]!];
      if (c) anons(ANONS.vardik(c.ad, t.segment >= t.duraklar.length - 1));
    }
  });
  // Şehir kartları: bir şehre ilk sefer ulaşınca kartı açılır
  const GORULDU = "otobus-kartlar-goruldu";
  function gorulenler(): string[] { try { return JSON.parse(localStorage.getItem(GORULDU) ?? "null") ?? []; } catch { return []; } }
  $effect(() => {
    surum;
    if (!ben || acikSehirKarti) return;
    if (localStorage.getItem(GORULDU) === null) { localStorage.setItem(GORULDU, JSON.stringify(ben.ziyaret)); return; }
    const g = gorulenler();
    const yeni = ben.ziyaret.find((id) => !g.includes(id) && SEHIR_KARTLARI[id]);
    if (yeni) { acikSehirKarti = yeni; yeniKartMi = true; ses.gorev(); }
  });
  function kartiKapat() {
    const g = gorulenler();
    if (!g.includes(acikSehirKarti)) localStorage.setItem(GORULDU, JSON.stringify([...g, acikSehirKarti]));
    acikSehirKarti = ""; yeniKartMi = false;
  }
  // Arayüz sesleri: karar kartı, para, görev
  let sesSay = { kart: 0, biten: -1, gorev: 0 };
  $effect(() => {
    surum;
    const biten = seferlerim.filter((t) => t.durum === "tamamlandi").length;
    if (kartlarim.length > sesSay.kart) ses.uyari();
    if (sesSay.biten >= 0 && biten > sesSay.biten) ses.para();
    if (toplanacak > sesSay.gorev) ses.gorev();
    sesSay = { kart: kartlarim.length, biten, gorev: toplanacak };
  });
  function ayarDegis(a: Partial<Ayarlar>) { ayarlar = { ...ayarlar, ...a }; ayarYaz(ayarlar); }

  // İlk açılış rehberi: adımlar oyuncu yaptıkça kendiliğinden ilerler
  const REHBER: { metin: string; bitti?: () => boolean; elle?: boolean }[] = [
    { metin: "Hoş geldin! Önce Filo bölümünden bir otobüs al. İkinci el ucuzdur, şoförü de otomatik gelir.", bitti: () => otobuslerim.length > 0 },
    { metin: "Şimdi Sefer aç: haritada kalkış şehrine, sonra varış şehrine dokun. Büyük iki şehir arası daha çok yolcu getirir.", bitti: () => duraklar.length >= 2 || seferlerim.length > 0 },
    { metin: "Otobüsünü seç ve \"Seferi aç\"a bas. Biletler kalkıştan önce yavaş yavaş satılır.", bitti: () => seferlerim.length > 0 },
    { metin: "Üstteki 2x ve 4x ile zamanı hızlandırabilirsin. Otobüs varınca para kasaya girer; Seferler'den takip et.", elle: true },
    { metin: "Haritayı otogara kadar yakınlaştır: peronları ve kalkış tablosunu görürsün. Menü'den firma rengini ve logonu seç.", elle: true },
    { metin: "Para biriktikçe yeni otobüs ve şube al, 🎯 görevleri topla. Kasan eksiye düşerse banka otobüs satar, dikkat!", elle: true },
  ];
  let rehberAdim = $state(Number(typeof localStorage !== "undefined" ? (localStorage.getItem("otobus-rehber") ?? 0) : 0));
  function rehberIlerle(n: number) { rehberAdim = n; localStorage.setItem("otobus-rehber", String(n)); }
  $effect(() => {
    surum; otobuslerim; seferlerim; duraklar;
    let n = rehberAdim;
    while (n < REHBER.length && REHBER[n]!.bitti?.()) n++;
    if (n !== rehberAdim) rehberIlerle(n);
  });

  function kalkisDakikasi(): number {
    if (!world) return 0;
    if (kalkisSecim > world.dakika + 30) return kalkisSecim;
    const oneri = Math.ceil((world.dakika + 6 * 60) / 60) * 60;
    // Seçilen otobüs başka seferdeyse önerilen saat onun boşalacağı saatten önce olmasın
    const b = seciliOtobus ? world.otobusler.find((x) => x.id === seciliOtobus) : undefined;
    return b ? Math.max(oneri, Math.ceil(otobusMusaitlik(world, b).enErkenDk / 30) * 30) : oneri;
  }

  function sehreDokun(id: string) {
    if (sekme !== "sefer") { sekme = "sefer"; }
    if (duraklar.includes(id)) { duraklar = duraklar.filter((x) => x !== id); return; }
    const c = world?.sehirler[id], son = world?.sehirler[duraklar[duraklar.length - 1] ?? ""];
    // Kazakistan'a karayolu yok: önceki durak Bakü ya da Kazakistan değilse Bakü otomatik eklenir (feribot)
    if (c?.feribot && son && !son.feribot && son.id !== "BAK" && !duraklar.includes("BAK")) {
      duraklar = [...duraklar, "BAK", id];
      mesaj = "Kazakistan'a Bakü'den Hazar feribotuyla gidilir, Bakü ara durak olarak eklendi."; mesajTuru = "bilgi";
      return;
    }
    duraklar = [...duraklar, id];
  }

  function seferAc() {
    if (!world) return;
    const ortak = { firmaId: benimId, otobusId: seciliOtobus, duraklar, kalkisDk: kalkisDakikasi(), hiz: hizKurali, ikram: seciliHostesVar ? ikram : "yok" as IkramId };
    const basarili = donusTuru === "hat"
      ? komut({ tip: "hatAc", ...ortak, donusBeklemeDk: donusBekleme, tekrarBeklemeDk: tekrarBekleme })
      : komut({ tip: "seferAc", ...ortak, donus: donusTuru === "donus" ? { beklemeDk: donusBekleme } : undefined });
    if (basarili) {
      mesaj = donusTuru === "hat" ? "Hat açıldı: otobüs sen durdurana kadar gidip gelecek." : donusTuru === "donus" ? "Gidiş ve dönüş seferi açıldı, iki yönde de biletler satışta." : "Sefer açıldı, biletler satışta.";
      mesajTuru = "bilgi";
      duraklar = [];
    }
  }

  const uygunOtobusler = $derived.by(() => {
    surum;
    if (!world || duraklar.length === 0) return otobuslerim;
    return otobuslerim.filter((b) => otobusMusaitlik(world!, b).sehirId === duraklar[0]);
  });
</script>

{#snippet firmaAlanlari()}
  <label>Firma adı <input bind:value={firmaAdi} placeholder="Örnek: Kardeşler Turizm" maxlength="30" /></label>
  <label>İlk yazıhane
    <select bind:value={ilkSube}>
      {#each Object.values(createWorld(1).sehirler).filter((c) => !c.yurtDisi).sort((a, b) => a.ad.localeCompare(b.ad, "tr")) as c}
        <option value={c.id}>{etiket(c)}</option>
      {/each}
    </select>
  </label>
{/snippet}
{#if !world}
  <main class="baslangic">
    <h1>Otobüs Firması</h1>
    {#if kayitliOda}
      <button class="primary" disabled={baglaniyor} onclick={() => katilTikla(kayitliOda.kod)}>{baglaniyor ? "Bağlanıyor…" : `Odaya geri dön (${kayitliOda.kod})`}</button>
    {/if}
    {#if tekBilgi}
      <button onclick={() => { world = tekKayit(); sonModYaz("tek"); }}>Tek kişilik kayda devam et ({tekBilgi})</button>
    {/if}
    {#if yedekListesi.length}
      <details class="kart">
        <summary>Kayıt yedekleri ({yedekListesi.length})</summary>
        {#each yedekListesi as y (y.anahtar)}
          <div class="satir"><span>{yedekEtiketi(y)}</span><button onclick={() => yedektenDon(y)}>Geri yükle</button></div>
        {/each}
      </details>
    {/if}
    <div class="alt" role="tablist" aria-label="Oyun türü">
      {#each [["tek", "Tek başıma"], ["kur", "Oda kur"], ["katil", "Odaya katıl"]] as [k, ad]}
        <button role="tab" aria-selected={baslangicModu === k} class:aktif={baslangicModu === k} onclick={() => { baslangicModu = k as typeof baslangicModu; mesaj = ""; }}>{ad}</button>
      {/each}
    </div>
    {#if baslangicModu === "katil"}
      <p>Kardeşinin kurduğu odanın 6 haneli kodunu yaz, sonra kendi firmanı kur. Google hesabınla giriş istenir.</p>
      <label>Oda kodu <input bind:value={katilKod} placeholder="Örnek: K7M2QX" maxlength="6" autocapitalize="characters" autocomplete="off" /></label>
      {@render firmaAlanlari()}
      <button class="primary" disabled={baglaniyor} onclick={() => katilTikla(katilKod)}>{baglaniyor ? "Bağlanıyor…" : "Odaya katıl"}</button>
    {:else}
      <p>{baslangicModu === "kur" ? "Odayı kur, çıkan kodu kardeşine gönder; o da \"Odaya katıl\" deyip kodu yazsın. Google hesabınla giriş istenir." : `Firmanı kur, ilk yazıhaneni seç. İlk yazıhane ücretsiz, kasanda ${tl(balance.baslangic.para)} var.`}</p>
      {@render firmaAlanlari()}
      <div class="satir">
        <label>Rakip firma sayısı
          <select bind:value={botSayisi}>{#each [0, 2, 3, 5, 8, 12, 20, 28] as n}<option value={n}>{n === 0 ? "Rakipsiz" : n}</option>{/each}</select>
        </label>
        <label>Rakiplerin zorluğu
          <select bind:value={botZorluk}><option value="kolay">Kolay</option><option value="orta">Orta</option><option value="zor">Zor</option></select>
        </label>
      </div>
      {#if baslangicModu === "kur"}
        <button class="primary" disabled={baglaniyor} onclick={odaKurTikla}>{baglaniyor ? "Oda kuruluyor…" : "Odayı kur"}</button>
      {:else}
        <button class="primary" onclick={oyunuKur}>Oyuna başla</button>
      {/if}
    {/if}
    {#if baslangicModu !== "tek" && !yerelMod()}
      <p class="ipucu">{girisli ? `Google ile girişli: ${girisli.ad}` : "Dokununca Google giriş penceresi açılır; hesabını seç, oda kendiliğinden kurulur."}</p>
    {/if}
    {#if mesaj}<p class={mesajTuru}>{mesaj}</p>{/if}
  </main>
{:else if oda && !ben}
  <main class="baslangic">
    <h1>Firmanı kur</h1>
    <p>Odaya bağlandın (kod {odaBilgisi()?.kod}). Şimdi kendi firmanı kur.</p>
    {@render firmaAlanlari()}
    <button class="primary" onclick={firmamiKur}>Firmamı kur</button>
    {#if mesaj}<p class={mesajTuru}>{mesaj}</p>{/if}
    <button onclick={odadanCik}>Vazgeç</button>
  </main>
{:else}
  <header>
    <div class="firma"><strong>{#if ben?.kimlik}<Logo kimlik={ben.kimlik} harfler={firmaBasHarfleri(ben)} boy={22} />{/if} {ben?.ad}</strong><span><span class="puan" title="Firma puanı">★{bir((ben?.puan ?? 3))}</span> <span class="kasa">{tl(ben?.kasa ?? 0)}</span></span></div>
    <div class="zaman">{(surum, formatZaman(world.dakika).replace("Gün ", "G").replace(", ", " "))}</div>
    <div class="hizlar">
      {#each [0, 1, 2, 4, 8] as h}
        <button class:aktif={etkinHiz === h} class:istek={!!oda && benimHizim === h && etkinHiz !== h} onclick={() => hizSec(h)}>{h === 0 ? "❚❚" : `${h}x`}</button>
      {/each}
      <button aria-label="Görevler" class="gorev-rozet" class:parla={toplanacak > 0} class:aktif={sekme === "gorev"} onclick={() => (sekme = sekme === "gorev" ? "sefer" : "gorev")}>🎯{toplanacak ? ` ${toplanacak}` : ""}</button>
      <button aria-label="Menü" class:aktif={sekme === "menu"} onclick={() => { sekme = sekme === "menu" ? "sefer" : "menu"; confirmYeni = false; }}>☰</button>
    </div>
  </header>

  {#if !oda && yeniYedek}
    <button class="oda-serit tek-uyari" onclick={() => { if (yeniYedek) yedektenDon(yeniYedek); }}>
      <span>💾 Daha ileri bir kayıt yedeği var: <b>{yedekEtiketi(yeniYedek)}</b>. Geri yüklemek için dokun.</span>
    </button>
  {/if}
  {#if kayitSorunu && !oda}
    <div class="uyari-serit" role="alert">⚠️ Oyun kaydedilemedi: telefonda yer kalmamış olabilir ya da gizli sekmedesin. Bu durumda sayfayı kapatırsan ilerleme kaybolur.</div>
  {/if}
  {#if !oda && kayitliOda}
    <button class="oda-serit tek-uyari" onclick={() => { world = null; katilTikla(kayitliOda.kod); }} aria-label="Odaya dön">
      <span>📱 Bu, telefondaki <b>tek kişilik</b> oyun. Kardeşinle oynadığın oda için dokun: <b>Odaya dön ({kayitliOda.kod})</b></span>
    </button>
  {/if}
  {#if oda}
    <button class="oda-serit" onclick={() => (sekme = "menu")} aria-label="Oda bilgisi">
      <span>🔗 Oda <b>{odaBilgisi()?.kod}</b></span>
      {#each oyuncular as o}<span class:cevrimdisi={!o.cevrimici}>{o.cevrimici ? "🟢" : world.firmalar.some((f) => f.sahip === o.oid && f.uyku) ? "💤" : "⚪"} {o.ad}{o.oid === oda.kurucuId ? " ⭐" : ""}</span>{/each}
      {#if benimHizim !== etkinHiz}<span class="ipucu">{benimHizim === 0 ? "Durması için ikiniz de ❚❚ demelisiniz" : "Hız en yavaş isteyene göre"}</span>{/if}
    </button>
  {/if}
  {#if ben && ben.kasa < 0}
    <button class="kasa-uyari" onclick={() => (sekme = "kasa")}>⚠️ Kasa eksi! {ben.eksiDk !== undefined ? `${Math.max(0, Math.ceil((ben.eksiDk + balance.iflas.sureDk - world.dakika) / 60))} oyun saati` : "1 oyun günü"} içinde düzelmezse banka önce kredi verir, yetmezse otobüs satar. Dokun: Kasa</button>
  {/if}
  {#if ben && otobuslerim.length === 0 && personelim.length > 0 && ben.kasa >= 0 && world.dakika >= 1440}
    <button class="kasa-uyari" onclick={() => (sekme = "personel")}>⚠️ Otobüsün yok ama {personelim.length} çalışanın maaş alıyor (günde {personelim.reduce((s, p) => s + p.maas, 0).toLocaleString("tr-TR")} ₺). Gerekmeyenleri çıkar ya da otobüs al. Parası yetmezse banka gün başında kredili otobüs verir.</button>
  {/if}
  {#if kodGoster && oda}
    <div class="kod-kutusu" role="dialog" aria-label="Oda kodu">
      <p>Oda kuruldu. Kardeşin "Odaya katıl" deyip bu kodu yazsın:</p>
      <strong class="oda-kodu">{odaBilgisi()?.kod}</strong>
      <div class="satir">
        {#if typeof navigator !== "undefined" && "share" in navigator}<button onclick={() => navigator.share({ text: `Otobüs Firması oda kodu: ${odaBilgisi()?.kod} ${location.origin}${location.pathname}` }).catch(() => {})}>Kodu gönder</button>{/if}
        <button class="primary" onclick={() => (kodGoster = false)}>Tamam</button>
      </div>
    </div>
  {/if}

  <section class="harita" class:kucuk={sekme !== "sefer"}>
    <MapView {world} firmaId={benimId} secili={sekme === "sefer" ? duraklar : []} onSehir={sehreDokun} onOtogar={(id) => (otogarSehir = id)} takip={takipSefer} onTakipBitti={takipBitti} durgun={!!otogarSehir} />
    {#if otogarSehir && world.sehirler[otogarSehir]}
      <OtogarSahnesi {world} sehirId={otogarSehir} firmaId={benimId} {surum} hiz={etkinHiz} onKapat={() => (otogarSehir = "")} />
    {/if}
    {#if acikSehirKarti && SEHIR_KARTLARI[acikSehirKarti]}
      {@const sk = SEHIR_KARTLARI[acikSehirKarti]!}
      {@const sc = world.sehirler[acikSehirKarti]}
      <div class="sehir-karti" role="dialog" aria-label={`${sc?.ad} şehir kartı`}>
        {#if yeniKartMi}<small class="yeni">Yeni şehir kartı açıldı!</small>{/if}
        <strong><span class="simge">{sk.simge}</span> {sc?.ad}{sc?.yurtDisi ? ` · ${sc.ulke}` : ""}</strong>
        <p>{sk.tanitim}</p>
        <p><b>Mutlaka tadın:</b> {sk.yemek.join(", ")}</p>
        <p><b>Görülecek yerler:</b> {sk.yer.join(", ")}</p>
        <p><b>Biliyor muydunuz?</b> {sk.bilgi}</p>
        <button class="primary" onclick={kartiKapat}>Albüme ekle</button>
      </div>
    {/if}
    {#each kartlarim.slice(0, 1) as k (k.id)}
      <div class="olay-karti" role="dialog" aria-label={k.baslik}>
        <strong>{k.baslik}</strong>
        <p>{k.metin}</p>
        {#if k.sinir}
          <p class="ipucu">Bugün {k.sinir.bugun} · {k.sinir.ulke} {(["Bulgaristan", "Yunanistan", "Romanya"].includes(k.sinir.ulke)) ? "vize ister" : "vize istemez"}. Sorunlu gördüğün yolcuya dokunup reddet.</p>
          <div class="yolcular">
            {#each k.sinir.yolcular as y, i}
              <button class="yolcu" class:red={sinirRed.includes(i)} aria-pressed={sinirRed.includes(i)} aria-label={`Yolcu ${y.biletAdi}`} onclick={() => (sinirRed = sinirRed.includes(i) ? sinirRed.filter((x) => x !== i) : [...sinirRed, i])}>
                <span class="yuzler"><span title="Yüz">{y.foto}</span><span title="Belgedeki fotoğraf">🪪{y.belgeFoto}</span></span>
                <span><b>Bilet:</b> {y.biletAdi}</span>
                <span><b>Pasaport:</b> {y.ad} · {y.dogum}</span>
                <span><b>Geçerlilik:</b> {y.pasaportBitis} · <b>Vize:</b> {y.vize === "var" ? "var" : y.vize === "yok" ? "yok" : "gerekmez"}</span>
                <span class="karar">{sinirRed.includes(i) ? "⛔ Reddedilecek" : "✅ Geçecek"}</span>
              </button>
            {/each}
          </div>
          <button class="primary" onclick={() => { if (komut({ tip: "sinirKontrol", firmaId: benimId, kartId: k.id, reddedilen: sinirRed }) && !oda) { mesaj = sonKomutId === "hatasiz" ? "Kontrol hatasız geçti 👏" : "Kontrolde hata oldu: ayrıntılar seferin olaylarında."; mesajTuru = sonKomutId === "hatasiz" ? "bilgi" : "hata"; } sinirRed = []; }}>Kararı onayla ({sinirRed.length} red)</button>
        {:else}
        {#each k.secenekler as s}
          <button class:primary={s.id === k.varsayilan} onclick={() => kartSecimi(k, s.id)}>
            <span>{s.ad}</span><small>{s.aciklama}</small>
          </button>
        {/each}
        {#if k.tur in OTO_KARAR_SECENEKLERI}
          <label class="secim"><input type="checkbox" aria-label="Bunu bir daha sorma" bind:checked={hepBoyle} /> <span>Bunu bir daha sorma, hep seçtiğimi yap<br /><small>Menü → Otomatik kararlar'dan değiştirebilirsin</small></span></label>
        {/if}
        {/if}
        <small class="ipucu">{(surum, Math.max(0, k.sonDk - world.dakika))} oyun dakikası içinde seçmezsen vurgulu seçenek uygulanır{kartlarim.length > 1 ? ` · ${kartlarim.length - 1} karar daha bekliyor` : ""}</small>
      </div>
    {/each}
    {#if haberler.length}
      <div class="bant" aria-label="Haber bandı"><div class="kayan">{#each haberler as h}<span>{h.metin}</span>{/each}</div></div>
    {/if}
  </section>

  {#if rehberAdim < REHBER.length && ben}
    <div class="rehber" role="note" aria-label="Rehber">
      <span>💡 <b>{rehberAdim + 1}/{REHBER.length}</b> {REHBER[rehberAdim]!.metin}</span>
      <span class="satir">
        {#if REHBER[rehberAdim]!.elle}<button class="primary" onclick={() => rehberIlerle(rehberAdim + 1)}>Anladım</button>{/if}
        <button onclick={() => rehberIlerle(REHBER.length)}>Rehberi kapat</button>
      </span>
    </div>
  {/if}
  <nav>
    {#each [["sefer", "🗺️", "Sefer aç"], ["seferler", "🎫", "Seferler"], ["filo", "🚌", "Filo"], ["personel", "👥", "Personel"], ["sube", "🏢", "Şubeler"], ["kasa", "💰", "Kasa"], ["borsa", "📈", "Borsa"]] as [k, ikon, ad]}
      <button class:aktif={sekme === k} aria-label={ad} onclick={() => { sekme = k as typeof sekme; mesaj = ""; if (k === "filo" && otobuslerim.length === 0) altFilo = "al"; }}><span aria-hidden="true">{ikon}</span> {ad}{k === "sube" && tekliflerim.length ? ` (${tekliflerim.length})` : ""}</button>
    {/each}
  </nav>

  {#snippet alt<T extends string>(secenekler: [T, string][], deger: T, sec: (v: T) => void)}
    <div class="alt" role="tablist">
      {#each secenekler as [k, ad]}<button role="tab" aria-selected={deger === k} class:aktif={deger === k} onclick={() => sec(k)}>{ad}</button>{/each}
    </div>
  {/snippet}

  <section class="panel">
    {#if mesaj}<p class={mesajTuru}>{mesaj}</p>{/if}

    {#if sekme === "sefer"}
      {#if duraklar.length === 0}
        <p>Haritada kalkış şehrine, sonra varış şehrine dokun. Araya şehir eklersen sefer duraklı olur.</p>
      {:else}
        <p class="duraklar">{duraklar.map((id) => world!.sehirler[id]!.ad).join(" → ")}
          <button onclick={() => (duraklar = [])}>Temizle</button></p>
        {@const izinsiz = (surum, duraklar.length > 1 && ben ? gerekenIzinler(world, duraklar).filter((u) => !ben.izinler.includes(u)) : [])}
        {#if izinsiz.length}<p class="hata">🛂 Bu sefer için {izinsiz.join(", ")} sefer izni gerekiyor. <button onclick={() => { sekme = "sube"; izinUlke = izinsiz[0]!; }}>İzni al</button></p>{/if}
      {/if}
      {#if onizleme}
        <p>{onizleme.tur === "direkt" ? "Direkt" : onizleme.tur === "ekspres" ? "Ekspres" : "Normal (duraklı)"} sefer · {Math.round(onizleme.km)} km · {sureYaz(onizleme.sureDk)}</p>
        {#if seciliOtobus}<p>Gişe tahmini: {onizleme.min}-{onizleme.max} yolcu · uçtan uca bilet {tl(onizleme.fiyat)}</p>{/if}
      {/if}
      <label>Otobüs
        <select bind:value={seciliOtobus}>
          <option value="">Seç</option>
          {#each uygunOtobusler as b}
            <option value={b.id}>{b.plaka} · {busType(b.tip).ad} · {world.sehirler[otobusMusaitlik(world, b).sehirId]?.ad} · {HAL[b.hal]![1].toLocaleLowerCase("tr")}{(surum, otobusMusaitlik(world, b).enErkenDk > world.dakika + 10 ? ` · ${kisaSaat(otobusMusaitlik(world, b).enErkenDk)}'de boşalır` : "")}{b.soforId ? "" : " · şoför yok"}</option>
          {/each}
        </select>
      </label>
      {#if seciliOtobus}
        {@const sb = otobuslerim.find((x) => x.id === seciliOtobus)}
        <p class="ekip">Şoför: {kisi(sb?.soforId)?.ad ?? "yok, Personel'den ata"} · Host: {kisi(sb?.hostesId)?.ad ?? "yok"}</p>
      {/if}
      <label>İkram
        <select bind:value={ikram} disabled={!seciliHostesVar}>
          {#each Object.entries(balance.ikram).filter(([k]) => k !== "uzunYolKm") as [k, v]}
            <option value={k}>{(v as { ad: string }).ad}{(v as { yolcuBasiTl: number }).yolcuBasiTl ? ` (yolcu başı ${(v as { yolcuBasiTl: number }).yolcuBasiTl} ₺)` : ""}</option>
          {/each}
        </select>
      </label>
      {#if seciliOtobus && !seciliHostesVar}<p class="ipucu">İkram için otobüse host/hostes ata. Uzun yolda ikramsız sefer kötü yorum alır.</p>{/if}
      <label>Dönüş
        <select aria-label="Dönüş türü" bind:value={donusTuru}>
          <option value="donus">Gidiş-dönüş (boş dönmesin)</option>
          <option value="hat">Sürekli gidip gelsin (ben durdurana kadar)</option>
          <option value="tek" disabled={!varisSubeli}>Tek yön, orada kalsın{varisSubeli ? "" : " (sadece şubeli şehirde)"}</option>
        </select>
      </label>
      {#if donusTuru !== "tek"}
        <div class="satir">
          <label>Dönüş saat kaçta
            <select bind:value={donusBekleme}>{#each BEKLEMELER as [dk, ad]}<option value={dk}>{plan ? `${saatYaz(plan.varis + dk)} (varıştan ${ad} sonra)` : `${ad} sonra`}</option>{/each}</select>
          </label>
          {#if donusTuru === "hat"}
            <label>Dönünce yeni tur
              <select bind:value={tekrarBekleme}>{#each BEKLEMELER as [dk, ad]}<option value={dk}>{ad} sonra</option>{/each}</select>
            </label>
          {/if}
        </div>
        {#if onizleme && duraklar.length > 1}
          <p class="ipucu">Dönüş biletleri hemen satışa çıkar{ben?.subeler.includes(duraklar[duraklar.length - 1]!) ? "" : ben?.acenteler.includes(duraklar[duraklar.length - 1]!) ? " (acenten satıyor)" : " (orada şuben yok: sadece internetten, acente açarsan daha çok satar)"}.</p>
        {/if}
      {/if}
      <div class="satir">
        <label>Kalkış saati
          <select bind:value={kalkisSecim}>
            <option value={0}>{saatYaz(kalkisDakikasi())} (önerilen)</option>
            {#each kalkisSecenekleri as dk}{@const bos = seciliOtobus ? otobusMusaitlik(world, world.otobusler.find((x) => x.id === seciliOtobus)!).enErkenDk : 0}<option value={dk}>{saatYaz(dk)}{dk < bos ? " (otobüs daha dönmemiş olur, rötar)" : ""}</option>{/each}
          </select>
        </label>
        <label>Sürüş
          <select bind:value={hizKurali}><option value="yavas">Yavaş ve dikkatli</option><option value="normal">Normal</option><option value="hizli">Hızlı</option></select>
        </label>
      </div>
      {#if plan}
        <div class="plan" aria-label="Sefer planı">
          <strong>Gidiş</strong>
          {#each plan.gidis as d, i}
            <div class="satir"><span>{world.sehirler[duraklar[i]!]?.ad}</span><span>{i === 0 ? `kalkış ${saatYaz(d.kalkisDk!)}` : `varış ${saatYaz(d.varisDk)}`}</span></div>
          {/each}
          {#if donusTuru !== "tek"}
            <strong>Dönüş{donusTuru === "hat" ? " (her turda tekrar eder)" : ""}</strong>
            {#each plan.donus as d, i}
              <div class="satir"><span>{world.sehirler[plan.donusDuraklar[i]!]?.ad}</span><span>{i === 0 ? `kalkış ${saatYaz(d.kalkisDk!)}` : `varış ${saatYaz(d.varisDk)}`}</span></div>
            {/each}
          {/if}
          <small class="ipucu">Saatler tahmini: kaza, kar ya da yol kapanması rötar yaptırabilir. Molalar dahil.</small>
        </div>
      {/if}
      <button class="primary" disabled={duraklar.length < 2 || !seciliOtobus} onclick={seferAc}>Seferi aç</button>

    {:else if sekme === "seferler"}
      {#snippet seferKarti(t: SeferSatiri)}
        <div class="sefer-detay">
          <span>{seferDurumu(t)}{t.hatYon === "donus" ? " · dönüş" : t.hatYon === "gidis" ? " · gidiş" : ""}</span>
          <span>Kalkış {formatZaman(t.kalkisDk)} · {t.durum === "tamamlandi" ? "varış" : "tahmini varış"} {formatZaman(t.varisDk)}</span>
          <span>🎫 {t.bilet} / {t.kapasite} bilet satıldı{t.fiyat ? ` · bilet ${tl(t.fiyat)}` : ""}</span>
          <span>Gelir {tl(t.gelir)}{t.durum === "tamamlandi" ? ` · gider ${tl(t.gider)} · kâr ${tl(t.gelir - t.gider)}` : ""}</span>
          {#each t.olaylar.slice(-3) as o}<span class="ipucu">• {o.metin}</span>{/each}
          {#if t.memnuniyet}<span>Yolcu memnuniyeti: <span class="puan">{yildiz(t.memnuniyet)}</span> {bir(t.memnuniyet)}</span>{/if}
          {#if t.durum === "satista" && !t.hatId}<button onclick={() => komut({ tip: "seferIptal", firmaId: benimId, seferId: t.id })}>İptal et (biletler iade)</button>{/if}
          {#if t.durum === "yolda"}<button onclick={() => takipEt(t.id)}>🎥 Haritada takip et</button>{/if}
        </div>
      {/snippet}
      {#snippet seferSatiri(t: SeferSatiri, plakaGoster: boolean)}
        <div class="sefer" class:acik={acikSefer === t.id}>
          <button class="sefer-satir" aria-expanded={acikSefer === t.id} onclick={() => (acikSefer = acikSefer === t.id ? "" : t.id)}>
            <span class="ok">{t.durum === "yolda" ? "🟢" : t.durum === "satista" ? "🎫" : t.durum === "iptal" ? "✖" : "✓"}</span>
            <span class="saat">{kisaSaat(t.kalkisDk)}</span>
            <span class="yer">{#if plakaGoster}<span class="plaka">{plakasi(t.otobusId)}</span> {/if}{rota(t)}</span>
            <span class="sag">{t.durum === "tamamlandi" ? tl(t.gelir - t.gider) : `${t.bilet}/${t.kapasite}`}</span>
          </button>
          {#if acikSefer === t.id}{@render seferKarti(t)}{/if}
        </div>
      {/snippet}
      {#if !oda && seferlerim.some((t) => t.durum === "yolda")}
        <button class="atla" onclick={sonrakiVarisaAtla}>⏭ Sonraki varışa atla</button>
      {/if}
      {@render alt([["aktif", `Açık seferler (${seferGruplari.length} otobüs)`], ["gecmis", "Biten seferler"]], altSeferler, (v) => (altSeferler = v))}
      {#if altSeferler === "aktif"}
        <div class="filtre" role="group" aria-label="Sefer süzgeci">
          {#each [["hepsi", `Hepsi ${seferGruplari.length}`], ["yolda", `🟢 Yolda ${seferGruplari.filter((g) => g.yolda).length}`], ["satista", `🎫 Satışta ${seferGruplari.filter((g) => !g.yolda).length}`], ["hat", `🔁 Hatlar ${seferGruplari.filter((g) => g.hat).length}`]] as [k, ad]}
            <button class:aktif={seferFiltre === k} onclick={() => (seferFiltre = k as typeof seferFiltre)}>{ad}</button>
          {/each}
        </div>
        <p class="ipucu">Her otobüs tek kartta. Seferlerini görmek için otobüse, ayrıntı için sefere dokun.</p>
        {#each seferGruplari.filter((g) => seferFiltre === "hepsi" || (seferFiltre === "yolda" && g.yolda) || (seferFiltre === "satista" && !g.yolda) || (seferFiltre === "hat" && g.hat)) as g (g.otobusId)}
          {@const t = g.simdiki}
          {@const acik = acikGrup.has(g.otobusId) || seferGruplari.length === 1}
          <div class="kart grup" class:hat={!!g.hat} aria-label={g.hat ? "Tekrarlı hat" : `Otobüs ${plakasi(g.otobusId)} seferleri`}>
            <button class="kart-baslik" aria-expanded={acik} onclick={() => grupAc(g.otobusId)}>
              <strong><span class="plaka">{plakasi(g.otobusId)}</span> {g.hat ? `🔁 ${g.hat.duraklar.map((id) => world!.sehirler[id]!.ad).join(" ⇄ ")}` : rota(t)}</strong>
              <span>{g.yolda ? "🟢" : "🎫"} {seferDurumu(t)} · {g.yolda ? `varış ${kisaSaat(t.varisDk)}` : `kalkış ${kisaSaat(t.kalkisDk)}`} · 🎫 {t.bilet}/{t.kapasite} bilet{g.seferler.length > 1 ? ` · +${g.seferler.length - 1} sefer` : ""} <span class="ac">{acik ? "▲" : "▼"}</span></span>
              {#if g.yolda}<span class="cubuk"><span style={`width:${Math.round(ilerleme(t) * 100)}%`}></span></span>{/if}
            </button>
            {#if acik}
              {#if g.hat}
                <span class="ipucu">{g.hat.tur}. tur · şimdiye kadar {g.hat.yolcu ?? 0} yolcu · kâr {tl(g.hat.net ?? 0)} · 🔧 durum %60 altına inince bakım kendiliğinden</span>
              {/if}
              {#each g.seferler as s2 (s2.id)}{@render seferSatiri(s2, false)}{/each}
              {#if g.hat}<button onclick={() => komut({ tip: "hatKapat", firmaId: benimId, hatId: g.hat!.id })}>Hattı durdur (açık seferler tamamlanır)</button>{/if}
            {/if}
          </div>
        {:else}<p>Açık sefer yok. "Sefer aç" sekmesinden yeni sefer aç.</p>{/each}
      {:else}
        {@const biten = seferlerim.filter((t) => t.durum === "tamamlandi" || t.durum === "iptal")}
        {#if biten.length}<p class="ipucu">Son {biten.length} sefer · toplam kâr {tl(biten.reduce((x, t) => x + (t.durum === "tamamlandi" ? t.gelir - t.gider : 0), 0))}. Ayrıntı için dokun.</p>{/if}
        {#each biten as t, i (t.id)}
          {@const gun = Math.floor((t.varisDk ?? t.kalkisDk) / 1440) + 1}
          {#if i === 0 || Math.floor((biten[i - 1]!.varisDk ?? biten[i - 1]!.kalkisDk) / 1440) + 1 !== gun}<h4 class="gun-baslik">Gün {gun}</h4>{/if}
          {@render seferSatiri(t, true)}
        {:else}<p>Henüz biten sefer yok.</p>{/each}
      {/if}

    {:else if sekme === "filo"}
      {@render alt([["liste", `Otobüslerim (${otobuslerim.length})`], ["toplu", "Toplu eklenti"], ["al", "Otobüs al"]], altFilo, (v) => (altFilo = v))}
      {#if altFilo === "liste"}
      {@const say = (h: string[]) => otobuslerim.filter((b) => h.includes(b.hal)).length}
      <div class="filtre" role="group" aria-label="Otobüs durumu">
        {#each [["hepsi", `Hepsi ${otobuslerim.length}`], ["bosta", `🟡 Boşta ${say(["bosta"])}`], ["calisiyor", `🟢 Çalışıyor ${say(["yolda", "planli"])}`], ["bakimda", `🔧 Bakımda ${say(["bakimda"])}`], ["ekipsiz", `⚠️ Şoförsüz ${otobuslerim.filter((b) => !b.soforId).length}`]] as [k, ad]}
          <button class:aktif={filoFiltre === k} onclick={() => (filoFiltre = k as typeof filoFiltre)}>{ad}</button>
        {/each}
      </div>
      <p class="ipucu">{otobuslerim.length} / {balance.filo.maxOtobus} otobüs. Ayrıntı, bakım ve eklenti için otobüse dokun.</p>
      {#each otobuslerim.filter((b) => filoFiltre === "hepsi" || (filoFiltre === "bosta" && b.hal === "bosta") || (filoFiltre === "calisiyor" && (b.hal === "yolda" || b.hal === "planli")) || (filoFiltre === "bakimda" && b.hal === "bakimda") || (filoFiltre === "ekipsiz" && !b.soforId)) as b (b.id)}
        {@const bk = bakimBilgisi(b)}
        <div class="kart" aria-label={`Otobüs ${b.plaka}`}>
          <button class="kart-baslik" onclick={() => (acikOtobus = acikOtobus === b.id ? "" : b.id)}>
            <strong><span class="plaka">{b.plaka}</span> {busType(b.tip).ad}</strong>
            <span>{HAL[b.hal]![0]} {b.hal === "bakimda" && b.bakimBitisDk ? `Bakımda, ${formatZaman(b.bakimBitisDk)} biter` : HAL[b.hal]![1]}{#if b.hal === "yolda"}{@const yt = world.seferler.find((t) => t.otobusId === b.id && t.durum === "yolda")} · {world.sehirler[b.sehirId]?.ad}{yt ? ` → ${world.sehirler[yt.duraklar[yt.duraklar.length - 1]!]?.ad}` : ""}{:else} · {world.sehirler[b.sehirId]?.ad}{/if} · durum %{Math.round(b.durum)}</span>
          </button>
          {#if b.hal === "bosta"}<button class="primary" onclick={() => seferAyarla(b)}>Sefer ayarla ({world.sehirler[b.sehirId]?.ad} çıkışlı)</button>{/if}
          <span>{#if b.soforId}👨‍✈️ {kisi(b.soforId)?.ad}{:else}<b class="uyari">⚠️ Şoför yok, sefer kalkamaz</b>{/if} · {b.hostesId ? `🧑‍💼 ${kisi(b.hostesId)?.ad}` : "hostes yok (ikram verilemez)"}</span>
          {#each personelim.filter((p) => p.bekledigiOtobusId === b.id) as p}<span class="ipucu">⏳ {p.ad} otobüs varınca binecek</span>{/each}
          <span>{b.yakit} · {Math.round(b.toplamKm).toLocaleString("tr-TR")} km</span>
          {#if b.eklentiler.length}<span>Eklentiler: {b.eklentiler.map((e) => balance.eklentiler.find((x) => x.id === e)?.ad).join(", ")}</span>{/if}
          {#if acikOtobus === b.id}
            {#each [["sofor", b.soforId], ["hostes", b.hostesId]] as [rol, mevcut]}
              <label>{ROL(rol!)}
                <select aria-label={`${ROL(rol!)} ata`} value={mevcut ?? ""} onchange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; if (v) personelAta(v, b.id); else if (mevcut) personelAta(mevcut, null); }}>
                  <option value="">{mevcut ? "Otobüsten indir" : "Seç"}</option>
                  {#each personelim.filter((p) => p.rol === rol) as p}<option value={p.id}>{p.ad} {yildiz(p.yildiz)} · {p.otobusId ? (p.otobusId === b.id ? "bu otobüste" : plakasi(p.otobusId)) : "boşta"}</option>{/each}
                </select>
              </label>
            {/each}
            {#if !b.bakimBitisDk && bk.kayip >= 1}
              <button onclick={() => komut({ tip: "bakimYap", firmaId: benimId, otobusId: b.id })}>Bakıma al · {tl(bk.ucret)} · {sureYaz(bk.sureDk)}</button>
            {/if}
            {#if b.durum < 60}<p class="ipucu">Durum %60'ın altında: yolcu şikâyet eder, arıza riski artar.</p>{/if}
            <label class="secim"><input type="checkbox" checked={!!b.sponsor} onchange={(e) => komut({ tip: "sponsorAyarla", firmaId: benimId, otobusId: b.id, acik: (e.currentTarget as HTMLInputElement).checked })} /> <span>Sponsor giydirmesi (+{tl(balance.reklam.sponsorGunluk)}/gün, bu otobüs bilinirlik getirmez)</span></label>
            <h4>Eklenti tak</h4>
            {#if b.hal === "yolda"}<p class="ipucu">Otobüs yolda: seçtiğin eklentiler otobüs varınca takılır, parası o zaman ödenir.</p>{/if}
            {#each b.bekleyenEklentiler ?? [] as id}
              {@const e = balance.eklentiler.find((x) => x.id === id)}
              <div class="satir bekleyen-eklenti"><span>⏳ {e?.ad} · varınca takılacak ({tl(e?.fiyat ?? 0)})</span><button onclick={() => komut({ tip: "eklentiIptal", firmaId: benimId, otobusId: b.id, eklenti: id })}>Vazgeç</button></div>
            {/each}
            {#each balance.eklentiler.filter((e) => !b.eklentiler.includes(e.id) && !b.bekleyenEklentiler?.includes(e.id)) as e}
              <button class="eklenti" onclick={() => komut({ tip: "eklentiTak", firmaId: benimId, otobusId: b.id, eklenti: e.id })}>
                <span>{e.ad} · {tl(e.fiyat)}</span><small>{e.aciklama}</small>
              </button>
            {/each}
          {/if}
        </div>
      {:else}<p>Henüz otobüsün yok. "Otobüs al" bölümünden ilk otobüsünü al.</p>{/each}
      {:else if altFilo === "toplu"}
      {@const e = balance.eklentiler.find((x) => x.id === topluEklenti)!}
      {@const uygun = otobuslerim.filter((b) => !b.eklentiler.includes(e.id) && !b.bekleyenEklentiler?.includes(e.id))}
      <label>Eklenti
        <select aria-label="Toplu eklenti" bind:value={topluEklenti} onchange={() => (topluSecili = new Set())}>
          {#each balance.eklentiler as x}<option value={x.id}>{x.ad} · {tl(x.fiyat)}</option>{/each}
        </select>
      </label>
      <p class="ipucu">{e.aciklama}. {otobuslerim.length - uygun.length} otobüste zaten var. Yoldaki otobüslere varınca takılır.</p>
      <div class="filtre">
        <button onclick={() => (topluSecili = new Set(uygun.map((b) => b.id)))}>Hepsini seç ({uygun.length})</button>
        <button onclick={() => (topluSecili = new Set(uygun.filter((b) => b.hal !== "yolda").map((b) => b.id)))}>Sadece duranlar</button>
        <button onclick={() => (topluSecili = new Set())}>Temizle</button>
      </div>
      <div class="secim-listesi">
        {#each uygun as b (b.id)}
          <label class="secim">
            <input type="checkbox" checked={topluSecili.has(b.id)} onchange={() => { const x = new Set(topluSecili); if (x.has(b.id)) x.delete(b.id); else x.add(b.id); topluSecili = x; }} />
            <span class="plaka">{b.plaka}</span>
            <span class="yer">{busType(b.tip).ad} · {HAL[b.hal]![0]} {world.sehirler[b.sehirId]?.ad}</span>
          </label>
        {:else}<p>Bütün otobüslerinde {e.ad} var.</p>{/each}
      </div>
      <button class="primary" disabled={topluSecili.size === 0} onclick={topluEklentiTak}>{topluSecili.size ? `${topluSecili.size} otobüse tak · ${tl(topluSecili.size * e.fiyat)}` : "Otobüs seç"}</button>
      {:else}
      <p class="ipucu">Yeni otobüs pahalı ama sağlamdır; ikinci el ucuzdur, daha sık bakım ister. Otobüs seçtiğin şubede teslim edilir.</p>
      <div class="satir">
        <select bind:value={yeniTip}>{#each balance.filo.tipler as t}<option value={t.id}>{t.ad} ({t.koltuk} koltuk)</option>{/each}</select>
        <select bind:value={yeniYakit}><option value="dizel">Dizel</option><option value="lpg">LPG</option><option value="benzin">Benzin</option></select>
      </div>
      <div class="satir">
        <label style="display:flex;flex-direction:row;align-items:center;gap:6px;white-space:nowrap;flex:0 0 auto;align-self:center"><input type="checkbox" bind:checked={ikinciEl} style="width:22px;height:22px;min-height:auto;margin:0" /> İkinci el</label>
        <select aria-label="Teslim şubesi" bind:value={teslimSehir}>{#each ben?.subeler ?? [] as id}<option value={id}>{world.sehirler[id]?.ad}</option>{/each}</select>
      </div>
      {@const bosYer = balance.filo.maxOtobus - otobuslerim.length}
      <div class="adet" role="group" aria-label="Adet">
        <span>Adet</span>
        <button aria-label="Bir azalt" onclick={() => (alAdet = Math.max(1, alAdet - 1))}>−</button>
        <b>{alAdet}</b>
        <button aria-label="Bir artır" onclick={() => (alAdet = Math.min(Math.max(1, bosYer), alAdet + 1))}>+</button>
        {#each [1, 3, 5, 10] as k}<button class:aktif={alAdet === k} disabled={k > bosYer} onclick={() => (alAdet = k)}>{k}</button>{/each}
      </div>
      <p>Fiyat: {ikinciEl ? `${tl(otobusFiyati(yeniTip, yeniYakit, true, 0.55))} - ${tl(otobusFiyati(yeniTip, yeniYakit, true, 0.7))} (paran yetiyorsa uygun bir otobüs bulunur)` : tl(otobusFiyati(yeniTip, yeniYakit, false))}{alAdet > 1 ? ` · ${alAdet} tane: yaklaşık ${tl(alAdet * (ikinciEl ? otobusFiyati(yeniTip, yeniYakit, true, 0.625) : otobusFiyati(yeniTip, yeniYakit, false)))}` : ""}</p>
      <button class="primary" disabled={bosYer <= 0} onclick={otobusleriAl}>{alAdet > 1 ? `${alAdet} otobüs satın al` : "Satın al"}</button>
      {/if}

    {:else if sekme === "personel"}
      {@render alt([["calisan", `Çalışanlar (${personelim.length})`], ["ilan", `İş ilanı (${ilan.length})`], ["ik", `🤖 Otomatik İK ${ben?.ik?.acik ? "açık" : "kapalı"}`]], altPersonel, (v) => (altPersonel = v))}
      {#if altPersonel === "ik"}
        {@const ik = ben?.ik ?? IK_VARSAYILAN}
        <p class="ipucu">Otomatik İK açıkken şoförü ya da hostesi olmayan her otobüse, saatte bir kontrol edilerek ilandaki en tecrübeli uygun aday alınır ve yerleştirilir. Yorgun çalışan dinlenmiş yedekle değişir, zayıf çalışan daha tecrübelisiyle değiştirilir, boşta fazla bekleyen çıkarılır. Kasada en az 3 günlük maaş kalmıyorsa kimse alınmaz. Yaptıkları haber bandına yazılır.</p>
        <div class="kart">
          <label class="secim"><input type="checkbox" aria-label="Otomatik İK" checked={ik.acik} onchange={(e) => komut({ tip: "ikAyar", firmaId: benimId, ayar: { acik: e.currentTarget.checked } })} /> <span><strong>Otomatik İK</strong><br /><small>Boş otobüslere personel al ve yerleştir</small></span></label>
          <label class="secim"><input type="checkbox" aria-label="Hostes de alınsın" checked={ik.hostes} onchange={(e) => komut({ tip: "ikAyar", firmaId: benimId, ayar: { hostes: e.currentTarget.checked } })} /> <span>Hostes de alınsın<br /><small>Hostessiz otobüste ikram verilemez</small></span></label>
          <label class="secim"><input type="checkbox" aria-label="Yedek ve dinlenme" checked={ik.yedek} onchange={(e) => komut({ tip: "ikAyar", firmaId: benimId, ayar: { yedek: e.currentTarget.checked } })} /> <span>Yedek tut, yorgunu dinlendir<br /><small>Her rolde 1 yedek; morali düşen yedekle değişir</small></span></label>
          <label class="secim"><input type="checkbox" aria-label="Zayıfı değiştir" checked={ik.iyilestir} onchange={(e) => komut({ tip: "ikAyar", firmaId: benimId, ayar: { iyilestir: e.currentTarget.checked } })} /> <span>Zayıf çalışanı değiştir<br /><small>Günde bir, ilanda en az 2 yıldız daha iyisi varsa (en çok 3 kişi)</small></span></label>
          <label>En az tecrübe
            <select aria-label="En az yıldız" value={String(ik.minYildiz)} onchange={(e) => komut({ tip: "ikAyar", firmaId: benimId, ayar: { minYildiz: Number(e.currentTarget.value) } })}>
              {#each [1, 2, 3, 4, 5] as y}<option value={String(y)}>{"★".repeat(y)} ({tl(balance.personel.maas.sofor[y]!)} şoför maaşı)</option>{/each}
            </select>
          </label>
        </div>
      {:else if altPersonel === "calisan"}
      <p>{personelim.length} çalışan · günlük maaş toplamı {tl(personelim.reduce((s, p) => s + p.maas, 0))} (her gün 00:00'da ödenir)</p>
      {@const bostaSay = personelim.filter((p) => p.rol !== "evrak" && !p.otobusId && !p.bekledigiOtobusId).length}
      <div class="filtre" role="group" aria-label="Çalışan durumu">
        {#each [["hepsi", `Hepsi ${personelim.length}`], ["bosta", `🟡 Boşta ${bostaSay}`], ["gorevde", `🚌 Otobüste ${personelim.length - bostaSay}`]] as [k, ad]}
          <button class:aktif={personelFiltre === k} onclick={() => (personelFiltre = k as typeof personelFiltre)}>{ad}</button>
        {/each}
      </div>
      {#each personelim.filter((p) => personelFiltre === "hepsi" || (personelFiltre === "bosta") === (p.rol !== "evrak" && !p.otobusId && !p.bekledigiOtobusId)) as p (p.id)}
        {@const tavan = balance.personel.maas[p.rol][p.yildiz]! * 2}
        <div class="kart" aria-label={`Çalışan ${p.ad}`}>
          <strong>{p.ad} · {ROL(p.rol)} <span class="puan">{yildiz(p.yildiz)}</span></strong>
          <span>{#if p.rol === "evrak"}🛂 Merkezde, sınır kapılarındaki kimlik kontrollerini yapar{:else if p.bekledigiOtobusId}⏳ {p.bekledigiOtobusId === "-" ? "Otobüsten inecek" : `${plakasi(p.bekledigiOtobusId)} otobüsünü bekliyor`} (otobüs varınca){:else if p.otobusId}🚌 <span class="plaka">{plakasi(p.otobusId)}</span>{:else}🟡 Boşta, bir otobüse ata{/if}</span>
          <span>Maaş {tl(p.maas)}/gün · moral %{Math.round(p.moral)}{p.moral < 30 ? " · yorgun, istifa edebilir" : p.moral < 50 && p.yildiz >= 4 ? " · rakipler kapmak isteyebilir, zam yap" : ""}</span>
          <div class="satir">
            {#if p.rol !== "evrak"}<select aria-label="Otobüse ata" value={p.bekledigiOtobusId ?? p.otobusId ?? ""} onchange={(e) => personelAta(p.id, (e.currentTarget as HTMLSelectElement).value || null)}>
              <option value="">Boşta</option>
              {#each otobuslerim as b}
                {@const yerinde = p.rol === "sofor" ? b.soforId : b.hostesId}
                <option value={b.id}>{b.plaka} · {yerinde ? (yerinde === p.id ? "bu kişi" : `${ROL(p.rol).toLocaleLowerCase("tr")}: ${kisi(yerinde)?.ad}`) : `${ROL(p.rol).toLocaleLowerCase("tr")} yok ⚠️`}{b.hal === "yolda" ? " · yolda" : ""}</option>
              {/each}
            </select>{/if}
            <button disabled={p.maas >= tavan} onclick={() => { if (komut({ tip: "personelZam", firmaId: benimId, personelId: p.id }) && !oda) { mesaj = `${p.ad} zam aldı, morali yükseldi`; mesajTuru = "bilgi"; } }}>{p.maas >= tavan ? "Maaş en üstte" : `Zam yap (+${tl(Math.min(tavan, Math.round(p.maas * 1.15)) - p.maas)}/gün)`}</button>
            {#if cikarOnay === p.id}
              <button class="tehlike" onclick={() => { cikarOnay = ""; komut({ tip: "personelCikar", firmaId: benimId, personelId: p.id }); }}>Evet, çıkar</button>
              <button onclick={() => (cikarOnay = "")}>Vazgeç</button>
            {:else}
              <button onclick={() => (cikarOnay = p.id)}>Çıkar</button>
            {/if}
          </div>
        </div>
      {:else}<p>Bu grupta çalışan yok.</p>{/each}
      {:else if altPersonel === "ilan"}
      <p class="ipucu">Tecrübeli şoför ve hostes yolcu memnuniyetini artırır ama maaşı yüksektir. Evrak memuru yurt dışı seferlerinde sınırdaki kimlik kontrolünü senin yerine yapar. İşe aldığın adayın yerine her oyun saatinde (gerçekte 1 dakika) yenisi gelir; her gün adayların yarısı başka iş bulur.</p>
      {#each ilan as p (p.id)}
        <div class="kart satir">
          <span><strong>{p.ad}</strong><br />{ROL(p.rol)} <span class="puan">{yildiz(p.yildiz)}</span> · {tl(p.maas)}/gün</span>
          <button onclick={() => komut({ tip: "personelAl", firmaId: benimId, personelId: p.id })}>İşe al</button>
        </div>
      {/each}
      {/if}

    {:else if sekme === "sube"}
      {#each tekliflerim as t (t.id)}
        <div class="kart teklif" aria-label="Gelen teklif">
          <strong>📩 {world.firmalar.find((f) => f.id === t.gonderen)?.ad} teklif ediyor</strong>
          <span>{t.tur === "sube" ? `${world.sehirler[t.sehirId!]?.ad} şubesi` : `kendi firmasından ${adet(t.adet!)} hisse (${yuzde(t.adet!)})`} · {tl(t.fiyat)}</span>
          <div class="satir">
            <button class="primary" onclick={() => komut({ tip: "teklifCevap", firmaId: benimId, teklifId: t.id, kabul: true })}>Kabul et</button>
            <button onclick={() => komut({ tip: "teklifCevap", firmaId: benimId, teklifId: t.id, kabul: false })}>Reddet</button>
          </div>
        </div>
      {/each}
      <p>Şubeler: {(ben?.subeler ?? []).map((id) => world!.sehirler[id]?.ad).join(", ")}</p>
      <label>Yeni şube
        <select bind:value={yeniSubeSehir}>
          <option value="" disabled>Şehir seç…</option>
          {#each sehirListesi.filter((c) => !ben?.subeler.includes(c.id)) as c}<option value={c.id}>{etiket(c)} · {tl(subeFiyati(world, ben!, c))}</option>{/each}
        </select>
      </label>
      <button class="primary" disabled={!yeniSubeSehir} onclick={() => { if (komut({ tip: "subeAc", firmaId: benimId, sehirId: yeniSubeSehir })) yeniSubeSehir = ""; }}>Şube aç</button>
      <h3>Reklam ve sadakat</h3>
      <p class="ipucu">Reklam bilinirlik getirir: yolcu seni rakibe tercih eder. Etki zamanla azalır, aynı kampanyayı üst üste vermek daha az getirir.</p>
      {#if ben?.reklamlar.some((r) => r.bitisDk > world!.dakika)}
        <p>Süren kampanyalar: {ben.reklamlar.filter((r) => r.bitisDk > world!.dakika).map((r) => `${r.tur === "billboard" ? `${world!.sehirler[r.sehirId!]?.ad} billboardı` : r.tur === "sosyal" ? "sosyal medya" : "bayram"} (${Math.ceil((r.bitisDk - world!.dakika) / 60)} saat)`).join(", ")}</p>
      {/if}
      <label>Billboard (o şehirde +%15 bilinirlik, 2 gün)
        <select bind:value={reklamSehir}>
          {#each sehirListesi as c}<option value={c.id}>{etiket(c)}</option>{/each}
        </select>
      </label>
      <button onclick={() => { if (komut({ tip: "reklamVer", firmaId: benimId, tur: "billboard", sehirId: reklamSehir })) { mesaj = "Billboard asıldı."; mesajTuru = "bilgi"; } }}>Billboard as · {tl(balance.reklam.billboard.ucret)}</button>
      <button onclick={() => { if (komut({ tip: "reklamVer", firmaId: benimId, tur: "sosyal" })) { mesaj = "Sosyal medya kampanyası başladı."; mesajTuru = "bilgi"; } }}>Sosyal medya kampanyası (tüm ülke +%8, 2 gün) · {tl(balance.reklam.sosyal.ucret)}</button>
      <button onclick={() => { if (komut({ tip: "reklamVer", firmaId: benimId, tur: "bayram" })) { mesaj = "Bayram kampanyası hazır, bayram günlerinde etkili."; mesajTuru = "bilgi"; } }}>Bayram kampanyası (bayramda +%10, 3 gün) · {tl(balance.reklam.bayram.ucret)}</button>
      {#if ben?.sadakat}
        <p>💳 Sadakat kartın var.{(ben.puan ?? 3) < balance.reklam.sadakatEnAzPuan ? " Puanın 3'ün altında: kart sahipleri seni bırakıyor!" : " Kart sahipleri %15'e kadar pahalı olsan da seni seçer."}</p>
      {:else}
        <button onclick={() => komut({ tip: "sadakatKur", firmaId: benimId })}>💳 Sadakat kartı kur · {tl(balance.reklam.sadakatKurulus)} (10 yolculukta 1 bedava, kârın ~%3'ü)</button>
      {/if}
      <h3>Yurt dışı izinleri</h3>
      <p class="ipucu">Yabancı bir ülkeye sefer açmak için o ülkenin uluslararası sefer izni gerekir ({tl(balance.yurtDisi.izinUcreti)}, bir kez alınır). Sınır kapılarında 1-4 saat beklenir, bayramlarda daha uzun.</p>
      {#if ben?.izinler.length}<p>İzinler: {ben.izinler.join(", ")}</p>{/if}
      <label>İzin al
        <select bind:value={izinUlke}>
          <option value="">Ülke seç</option>
          {#each [...new Set(sehirListesi.filter((c) => c.yurtDisi).map((c) => c.ulke))].filter((u) => !ben?.izinler.includes(u)).sort((a, b) => a.localeCompare(b, "tr")) as u}<option value={u}>{u}</option>{/each}
        </select>
      </label>
      <button disabled={!izinUlke} onclick={() => { if (komut({ tip: "izinAl", firmaId: benimId, ulke: izinUlke })) { mesaj = `${izinUlke} izni alındı.`; mesajTuru = "bilgi"; izinUlke = ""; } }}>İzni al</button>
      <h3>Acente</h3>
      <p class="ipucu">Şuben olmayan şehirde bilet sadece internetten satılır. {tl(balance.acente.kurulus)} ile yerel bir acenteyle anlaşırsan oradan kalkan seferlerin daha çok satar, acente her biletten %{Math.round(balance.acente.komisyon * 100)} komisyon alır.</p>
      {#if ben?.acenteler.length}<p>Acenteler: {ben.acenteler.map((id) => world!.sehirler[id]?.ad).join(", ")}</p>{/if}
      <label>Acente aç
        <select bind:value={acenteSehir}>
          <option value="">Şehir seç</option>
          {#each sehirListesi.filter((c) => !ben?.subeler.includes(c.id) && !ben?.acenteler.includes(c.id)) as c}<option value={c.id}>{etiket(c)}</option>{/each}
        </select>
      </label>
      <button disabled={!acenteSehir} onclick={() => { if (komut({ tip: "acenteAc", firmaId: benimId, sehirId: acenteSehir })) acenteSehir = ""; }}>Acenteyle anlaş</button>
      {#if (ben?.subeler.length ?? 0) > 1}
        <h3>Şube sat ya da kapat</h3>
        <p class="ipucu">Kapatırsan açılış bedelinin %{Math.round(balance.sube.kapatmaIade * 100)}'ı geri döner. Satarsan fiyatı sen koyarsın: bot firma açılış bedelinden en fazla %20 pahalıysa alır, kardeşine teklif gider. Otobüslerin sende kalır.</p>
        <label>Şube
          <select bind:value={satisSehir}>
            <option value="">Seç</option>
            {#each ben?.subeler ?? [] as id}<option value={id}>{world.sehirler[id]?.ad}</option>{/each}
          </select>
        </label>
        {#if satisSehir}
          <div class="satir">
            <label>Alıcı
              <select bind:value={satisAlici}>
                <option value="">Seç</option>
                {#each world.firmalar.filter((f) => f.id !== benimId && !f.subeler.includes(satisSehir)) as f}<option value={f.id}>{f.ad}{f.insan ? " (kardeşin)" : ""}</option>{/each}
              </select>
            </label>
            <label>Fiyat (₺) <input type="number" inputmode="numeric" min="1" step="5000" bind:value={satisFiyat} /></label>
          </div>
          <div class="satir">
            <button class="primary" disabled={!satisAlici} onclick={() => { if (komut({ tip: "subeSat", firmaId: benimId, sehirId: satisSehir, aliciId: satisAlici, fiyat: satisFiyat })) satisSehir = ""; }}>Satışa çıkar</button>
            <button onclick={() => { if (komut({ tip: "subeKapat", firmaId: benimId, sehirId: satisSehir })) satisSehir = ""; }}>Kapat</button>
          </div>
        {/if}
      {/if}
      {#each gonderdigim as t (t.id)}<p class="ipucu">⏳ {world.firmalar.find((f) => f.id === t.alici)?.ad} teklifini bekliyor: {t.tur === "sube" ? `${world.sehirler[t.sehirId!]?.ad} şubesi` : `${adet(t.adet!)} hisse`} · {tl(t.fiyat)}</p>{/each}

    {:else if sekme === "kasa"}
      {#if ben && ben.kasa < 0}<p class="hata">⚠️ Kasa eksiye düştü! {ben.eksiDk !== undefined ? `${sureYaz(Math.max(0, balance.iflas.sureDk - (world.dakika - ben.eksiDk)))} içinde düzelmezse banka otobüslerini satar.` : ""} Kredi çekebilir ya da otobüs/şube satabilirsin.</p>{/if}
      <div class="kart" aria-label="Banka">
        <strong>🏦 Banka</strong>
        <span>Borç: {tl(ben?.borc ?? 0)} · günlük faiz %{balance.kredi.gunlukFaiz * 100} ({tl((ben?.borc ?? 0) * balance.kredi.gunlukFaiz)}/gün)</span>
        <span>Kredi limiti: {(surum, tl(ben ? krediLimiti(world, world.firmalar.find((f) => f.id === benimId)!) : 0))} (firma değerinin yarısı, borcun düşülmüş)</span>
        <div class="satir">
          {#each [50_000, 100_000, 250_000] as t}<button disabled={(surum, !ben || t > krediLimiti(world, world.firmalar.find((f) => f.id === benimId)!))} onclick={() => { if (komut({ tip: "krediCek", firmaId: benimId, tutar: t }) && !oda) { mesaj = `${tl(t)} kredi kasaya geçti`; mesajTuru = "bilgi"; } }}>+{tl(t)}</button>{/each}
        </div>
        {#if (ben?.borc ?? 0) > 0}
          <div class="satir">
            <button onclick={() => { if (komut({ tip: "krediOde", firmaId: benimId, tutar: Math.min(ben!.borc, 100_000) }) && !oda) { mesaj = "Borç ödendi"; mesajTuru = "bilgi"; } }}>{tl(Math.min(ben!.borc, 100_000))} öde</button>
            <button onclick={() => komut({ tip: "krediOde", firmaId: benimId, tutar: ben!.borc })}>Hepsini öde</button>
          </div>
        {/if}
      </div>
      {#if karGrafigi}
        <h3>Günlük net kâr</h3>
        <Grafik secenek={karGrafigi} yukseklik={170} etiket="Son günlerin ve bugünün net kârı" />
        <p class="ipucu">Otobüs, şube ve eklenti alımları hariç. Yeşil kâr, kırmızı zarar.</p>
      {/if}
      {#if kalemGrafigi}
        <h3>Gelir ve giderler</h3>
        <Grafik secenek={kalemGrafigi.s} yukseklik={kalemGrafigi.boy} etiket="Kategoriye göre toplam gelir ve giderler" />
      {/if}
      <details class="tablo"><summary>Rakamlarla göster</summary>
        {#each Object.entries(ben?.ledger.toplam ?? {}) as [k, v]}<div class="satir"><span>{KATEGORI[k] ?? k}</span><span>{tl(v ?? 0)}</span></div>{/each}
      </details>
      <p>Taşınan yolcu: {ben?.tasinanYolcu}</p>
      <label>Sigorta
        <select value={ben?.sigorta} onchange={(e) => komut({ tip: "sigortaSec", firmaId: benimId, sigorta: (e.currentTarget as HTMLSelectElement).value as "zorunlu" | "kasko" })}>
          {#each Object.entries(balance.sigorta) as [k, v]}<option value={k}>{v.ad}: otobüs başı {v.gunlukPrimOtobus} ₺/gün, kazada %{Math.round(v.karsilama * 100)} karşılar</option>{/each}
        </select>
      </label>
      <h3>Sıralama</h3>
      {#each (surum, [...world.firmalar].map((f) => ({ ad: f.ad, ben: f.id === benimId, deger: firmaDegeri(world!, f), puan: f.puan, otobus: world!.otobusler.filter((b) => b.firmaId === f.id).length })).sort((a, b) => b.deger - a.deger)) as r, i}
        <div class="satir" class:benim={r.ben}><span>{i + 1}. {r.ad}</span><span>{tl(r.deger)} · {r.otobus} otobüs · ★{bir(r.puan)}</span></div>
      {/each}
      <p class="ipucu">Firma değeri: kasa + otobüslerin bugünkü değeri + şubeler - borç.</p>
      <h3>Firma puanı <span class="puan">{yildiz(ben?.puan ?? 3)}</span> {(ben?.puan ?? 3).toFixed(2)}</h3>
      <p class="ipucu">Puan yolcunun seni seçmesini etkiler. Konforlu otobüs, ikram, iyi personel ve makul fiyat puanı yükseltir.</p>
      {#each (ben?.yorumlar ?? []).slice(0, 10) as y}
        <div class="kart"><span class="puan">{yildiz(y.yildiz)}</span><span>“{y.metin}”</span></div>
      {:else}<p>Henüz yorum yok. İlk seferin varınca yolcular yorum bırakır.</p>{/each}

    {:else if sekme === "borsa"}
      <p class="ipucu">Hisse fiyatı firma değeri ve gidişatıyla her oyun saatinde değişir. Her işlemde %1 komisyon var, aldığın hisseyi 1 saat dolmadan satamazsın. Bir firmanın %51'ini toplayan onu satın alır. Kârlı firmalar her gün kârlarının %10'unu hissedarlara dağıtır.</p>
      {#each borsaListesi as h (h.id)}
        <div class="kart hisse" class:benim={h.ben} aria-label={`Hisse ${h.ad}`}>
          <button class="kart-baslik" onclick={() => (acikHisse = acikHisse === h.id ? "" : h.id)}>
            <span class="hisse-ust"><strong>{h.ad}{h.ben ? " (sen)" : h.insan ? " (kardeşin)" : ""}</strong><span>{h.fiyat.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺ <b class:artı={h.degisim > 0} class:eksi={h.degisim < 0}>{h.degisim >= 0 ? "▲" : "▼"} %{bir(Math.abs(h.degisim))}</b></span></span>
            {#if h.gecmis.length > 1}<svg viewBox="0 0 100 30" preserveAspectRatio="none" class="grafik" aria-hidden="true"><polyline points={cizgi(h.gecmis)} /></svg>{/if}
            <span class="ipucu">{h.benimki ? `Sende ${adet(h.benimki)} (${yuzde(h.benimki)}) · ` : ""}kurucu {yuzde(h.kurucu)} · piyasada {yuzde(h.piyasa)}</span>
          </button>
          {#if acikHisse === h.id}
            {#if h.gecmis.length > 1}<Grafik secenek={hisseSecenek(h.gecmis)} yukseklik={170} etiket={`${h.ad} hisse fiyatı, saatlik`} />{/if}
            <div class="satir">
              {#each [1_000, 10_000, 50_000, 100_000] as n}<button class:aktif={hisseAdet === n} onclick={() => (hisseAdet = n)}>{adet(n)}</button>{/each}
            </div>
            <span>{adet(hisseAdet)} hisse ≈ {tl(hisseAdet * h.fiyat)}</span>
            <div class="satir">
              <button class="primary" onclick={() => komut({ tip: "hisseAl", firmaId: benimId, hedefId: h.id, adet: hisseAdet })}>Al</button>
              <button disabled={h.benimki === 0} onclick={() => komut({ tip: "hisseSat", firmaId: benimId, hedefId: h.id, adet: Math.min(hisseAdet, h.benimki) })}>Sat</button>
            </div>
            {#if !h.ben && !h.insan}
              <button disabled={!h.zarar} onclick={() => komut({ tip: "kurucuPayiAl", firmaId: benimId, hedefId: h.id, adet: Math.min(hisseAdet, h.kurucu), fiyat: Math.ceil(h.fiyat * 1.2 * 100) / 100 })}>Kurucusundan al (piyasa +%20){h.zarar ? "" : " · şu an kârda, satmıyor"}</button>
            {/if}
            {#if h.ben}
              <p class="ipucu">Kendi payını satarsan nakit bulursun ama %51'in altına inersen firman satın alınabilir.</p>
              {#if world.firmalar.some((f) => f.insan && f.id !== benimId)}
                {@const kardes = world.firmalar.find((f) => f.insan && f.id !== benimId)!}
                <div class="satir">
                  <label>Adet <input type="number" inputmode="numeric" min="1" step="1000" bind:value={teklifAdet} /></label>
                  <label>Toplam fiyat (₺) <input type="number" inputmode="numeric" min="1" step="5000" bind:value={teklifFiyat} /></label>
                </div>
                <button onclick={() => komut({ tip: "hisseTeklif", firmaId: benimId, aliciId: kardes.id, adet: teklifAdet, fiyat: teklifFiyat })}>{kardes.ad}'a hisse teklif et</button>
              {/if}
            {/if}
            {#if !h.ben && h.benimki >= kontrolAdedi()}
              <button class="primary" onclick={() => komut({ tip: "firmaSatinAl", firmaId: benimId, hedefId: h.id })}>🏢 {h.ad} firmasını satın al (kalan hisseler {tl((balance.borsa.hisseSayisi - h.benimki) * h.fiyat)})</button>
            {:else if !h.ben}
              <span class="ipucu">Satın almak için %51 gerekir, sende {yuzde(h.benimki)}.</span>
            {/if}
          {/if}
        </div>
      {/each}

    {:else if sekme === "gorev"}
      {#if ben?.unvan}<p class="unvan">🏆 {ben.unvan}</p>{/if}
      {#if ben?.rozetler.length}<p class="ipucu">Rozetler: {ben.rozetler.join(" · ")}</p>{/if}
      {#if (ben?.bekleyenOdul ?? 0) > 0}<p class="kart">⏳ Bekleyen ödül: {tl(ben!.bekleyenOdul!)}. Görev ödülleri günde en fazla bilet gelirinin %15'i kadar kasaya geçer; kalanı kaybolmaz, bilet sattıkça ve ertesi günlerde kendiliğinden ödenir.</p>{/if}
      {@const biten = gorevlerim.filter((g) => g.durum === "tamam")}
      {#if biten.length > 1}
        <button class="primary" onclick={() => { for (const g of biten) komut({ tip: "gorevTopla", firmaId: benimId, gorevId: g.id }); mesaj = `${biten.length} görevin ödülü toplandı 🎉`; mesajTuru = "bilgi"; }}>Hepsini topla 🎉 ({biten.length} görev · {tl(biten.reduce((t, g) => t + g.odul, 0))})</button>
      {/if}
      {#each ["gunluk", "hat", "personel", "basarim", "koleksiyon"] as tur}
        {@const liste = gorevlerim.filter((g) => g.tur === tur && g.durum !== "bitti" && !(tur !== "gunluk" && g.durum === "toplandi"))}
        {#if liste.length}
          <h3>{GOREV_BASLIK[tur]}</h3>
          {#each liste.sort((a, b) => (b.durum === "tamam" ? 1 : 0) - (a.durum === "tamam" ? 1 : 0)) as g (g.id)}
            <div class="kart gorev" class:bitti={g.durum === "toplandi"}>
              <strong>{g.tur === "gunluk" && g.bitisDk !== undefined && world.dakika >= g.bitisDk ? g.baslik.replace(/^Bugün /, "Dünden kalan: ") : g.baslik}</strong>
              <div class="cubuk"><div style="width: {Math.min(100, (g.ilerleme / g.hedef) * 100)}%"></div></div>
              <span>{Math.min(g.ilerleme, g.hedef)} / {g.hedef}{g.odul ? ` · ödül ${tl(g.odul)}` : ""}{g.ekOdul ? ` · ${g.ekOdul}` : ""}</span>
              {#if g.durum === "tamam"}
                {@const hak = ben ? bugunkuOdulHakki(ben) : 0}
                <button class="primary" onclick={() => komut({ tip: "gorevTopla", firmaId: benimId, gorevId: g.id })}>Ödülü topla 🎉</button>
                {#if g.odul > hak}<span class="ipucu">Şimdi {tl(hak)} kasaya geçer, kalan {tl(g.odul - hak)} bilet sattıkça ve ertesi gün ödenir.</span>{/if}
              {:else if g.durum === "toplandi"}
                <span class="ipucu">Toplandı ✓</span>
              {:else if g.tur === "gunluk" && !ben?.gorevDegisti}
                <button onclick={() => komut({ tip: "gorevDegistir", firmaId: benimId, gorevId: g.id })}>Bu görevi değiştir (günde 1 hak)</button>
              {/if}
            </div>
          {/each}
        {/if}
      {/each}
      <p class="ipucu">Görev ödülleri bir günde bilet gelirinin %15'ini geçemez; ödül ana gelirin önüne geçmesin diye.</p>

    {:else if sekme === "menu"}
      {@render alt([["genel", "Genel"], ["kimlik", "Firma kimliği"], ["album", `Albüm (${ben?.ziyaret.filter((id) => SEHIR_KARTLARI[id]).length ?? 0}/${Object.keys(SEHIR_KARTLARI).length})`], ["ses", "Ses"]], altMenu, (v) => { altMenu = v; if (v === "kimlik") sloganTaslak = ben?.kimlik.slogan ?? ""; })}
      {#if altMenu === "kimlik" && ben}
        <div class="kart kimlik-onizleme">
          <Logo kimlik={ben.kimlik} harfler={firmaBasHarfleri(ben)} boy={64} />
          <span><strong>{ben.ad}</strong>{#if ben.kimlik.slogan}<br /><i>"{ben.kimlik.slogan}"</i>{/if}</span>
        </div>
        <p class="ipucu">Kimlik sadece görünüştür. Haritada ve otogarda otobüslerin bu renkle görünür.</p>
        <label>Ana renk</label>
        <div class="renkler" role="group" aria-label="Ana renk">{#each FIRMA_RENKLERI as r}<button class="renk" class:secili={ben.kimlik.renk === r} style={`background:${r}`} aria-label={`Renk ${r}`} onclick={() => komut({ tip: "firmaKimlik", firmaId: benimId, kimlik: { renk: r } })}></button>{/each}</div>
        <label>Şerit rengi</label>
        <div class="renkler" role="group" aria-label="Şerit rengi">{#each SERIT_RENKLERI as r}<button class="renk" class:secili={ben.kimlik.serit === r} style={`background:${r}`} aria-label={`Şerit ${r}`} onclick={() => komut({ tip: "firmaKimlik", firmaId: benimId, kimlik: { serit: r } })}></button>{/each}</div>
        <label>Logo şekli</label>
        <div class="renkler" role="group" aria-label="Logo şekli">{#each LOGO_SEKILLERI as k}<button class="sekil" class:secili={ben.kimlik.sekil === k} aria-label={`Şekil ${k}`} onclick={() => komut({ tip: "firmaKimlik", firmaId: benimId, kimlik: { sekil: k } })}><Logo kimlik={{ ...ben.kimlik, sekil: k }} harfler={firmaBasHarfleri(ben)} boy={34} /></button>{/each}</div>
        <label>Otobüs deseni
          <select value={ben.kimlik.desen} onchange={(e) => komut({ tip: "firmaKimlik", firmaId: benimId, kimlik: { desen: (e.currentTarget as HTMLSelectElement).value as (typeof DESENLER)[number] } })}>
            {#each DESENLER as d}<option value={d}>{({ duz: "Düz", serit: "Tek şerit", cift: "Çift şerit", dalga: "Dalga" })[d]}</option>{/each}
          </select>
        </label>
        <label>Slogan <input maxlength="40" placeholder="Örnek: Yolunuz açık olsun" bind:value={sloganTaslak} /></label>
        <button onclick={() => komut({ tip: "firmaKimlik", firmaId: benimId, kimlik: { slogan: sloganTaslak } })}>Sloganı kaydet</button>
      {:else if altMenu === "album"}
        <p class="ipucu">Bir şehre ilk seferin ulaşınca o şehrin kartı açılır. Kartlara dokunup tekrar okuyabilirsin.</p>
        <div class="album">
          {#each Object.values(world.sehirler).filter((c) => SEHIR_KARTLARI[c.id]).sort((a, b) => Number(a.yurtDisi) - Number(b.yurtDisi) || a.ad.localeCompare(b.ad, "tr")) as c (c.id)}
            {@const acik = ben?.ziyaret.includes(c.id)}
            <button class="album-kart" class:kapali={!acik} disabled={!acik} aria-label={`${c.ad} kartı${acik ? "" : " (kapalı)"}`} onclick={() => { acikSehirKarti = c.id; yeniKartMi = false; }}>
              <span class="simge">{acik ? SEHIR_KARTLARI[c.id]?.simge : "❔"}</span><span>{c.ad}</span>
            </button>
          {/each}
        </div>
      {:else if altMenu === "ses"}
        <div class="kart">
          {#each [["genel", "Bütün sesler"], ["motor", "Motor sesleri"], ["ortam", "Ortam (korna, motor uğultusu)"], ["anons", "Anonslar"]] as [k, ad]}
            <label class="secim"><input type="checkbox" checked={ayarlar[k as "genel"]} onchange={(e) => ayarDegis({ [k]: (e.currentTarget as HTMLInputElement).checked })} /> <span>{ad}</span></label>
          {/each}
          <label>Animasyon
            <select value={ayarlar.animasyon} onchange={(e) => ayarDegis({ animasyon: (e.currentTarget as HTMLSelectElement).value as Ayarlar["animasyon"] })}>
              <option value="hep">Her zaman</option><option value="takip">Sadece takip edilen</option><option value="kapali">Kapalı</option>
            </select>
          </label>
          <label class="secim"><input type="checkbox" checked={ayarlar.pil} onchange={(e) => ayarDegis({ pil: (e.currentTarget as HTMLInputElement).checked })} /> <span>Pil tasarrufu (daha az kare)</span></label>
          <button onclick={() => { sesiAc(); anons(ANONS.kalkis(ben?.ad ?? "", world!.dakika + 60, "Ankara", 3)); }}>🔊 Anonsu dene</button>
        </div>
        <p class="ipucu">Anonslar hazır seslendirilmiş kayıtlardan çalınır. iPhone sessiz moddaysa ses çıkmaz.</p>
      {:else}
      <h3>Menü</h3>
      <p class="surum">Sürüm: {SURUM.startsWith("yerel") ? "deneme" : SURUM}</p>
      <div class="kart" aria-label="Otomatik kararlar">
        <strong>🤖 Otomatik kararlar</strong>
        <span class="ipucu">Seçtiğin olaylarda kart çıkmaz, karar kendiliğinden verilir ve seferin olaylarına yazılır.</span>
        {#each otoKararlar as tur}
          <label>{OTO_KARAR_ADLARI[tur]}
            <select aria-label={`Otomatik karar: ${OTO_KARAR_ADLARI[tur]}`} value={ben?.otoKarar?.[tur] ?? ""} onchange={(e) => komut({ tip: "otoKarar", firmaId: benimId, tur, secim: e.currentTarget.value || null })}>
              <option value="">Bana sor</option>
              {#each OTO_KARAR_SECENEKLERI[tur] as s}<option value={s.id}>{s.ad}</option>{/each}
            </select>
          </label>
        {/each}
      </div>
      {#if oda}
        <div class="kart">
          <strong>Oda {odaBilgisi()?.kod}</strong>
          {#each oyuncular as o}<span>{o.cevrimici ? "🟢" : "⚪"} {o.ad}{o.oid === oda.kurucuId ? " · oyunu bu telefon yürütüyor ⭐" : ""}{o.cevrimici ? "" : world.firmalar.some((f) => f.sahip === o.oid && f.uyku) ? " · çevrimdışı 💤 firması uyuyor: seferleri sürer, maaş, faiz ve sigorta işlemez, banka bekler" : " · çevrimdışı"}</span>{/each}
          <span class="ipucu">Biri çıkarsa oyun durmaz, diğer telefon yürütmeye devam eder. İkiniz de çıkarsanız oyun kaldığı yerde bekler.</span>
          <button onclick={odadanCik}>Odadan çık (oda silinmez, kodla geri dönebilirsin)</button>
        </div>
      {/if}
      {#if !oda}
      <p class="kart" aria-label="Kayıt durumu">💾 {sonKayitYazi}</p>
      <p>Oyun 15 saniyede bir bu tarayıcıya kaydediliyor. Kayıt tarayıcıya özeldir: Safari, ana ekran simgesi ve başka uygulamaların içinde açılan sayfa ayrı ayrı kayıt tutar, oyunu hep aynı yoldan aç. Oyunu bitirip baştan başlamak istersen aşağıdaki düğmeyi kullan.</p>
      {#if yedekListesi.length}
        <div class="kart" aria-label="Kayıt yedekleri">
          <strong>Kayıt yedekleri</strong>
          <span class="ipucu">5 dakikada bir yedek alınır, son 3 tanesi tutulur. Geri yüklersen şimdiki oyun o yedekle değişir.</span>
          {#each yedekListesi as y (y.anahtar)}
            <div class="satir"><span>{yedekEtiketi(y)}</span><button onclick={() => yedektenDon(y)}>Geri yükle</button></div>
          {/each}
        </div>
      {/if}
      <button class:tehlike={confirmYeni} onclick={yeniOyun}>{confirmYeni ? "Emin misin? Firma ve kayıt silinecek. Silmek için tekrar dokun" : "Oyunu sonlandır ve sil"}</button>
      {#if confirmYeni}<button onclick={() => (confirmYeni = false)}>Vazgeç</button>{/if}
      {/if}
      {/if}
    {/if}
  </section>
{/if}

<style>
  .baslangic { padding: 24px; display: flex; flex-direction: column; gap: 14px; max-width: 480px; margin: auto; }
  label { display: flex; flex-direction: column; gap: 4px; font-size: 14px; color: #94a3b8; flex: 1; }
  header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; padding: calc(env(safe-area-inset-top) + 4px) 8px 6px; gap: 4px 6px; background: #111827; font-size: 14px; }
  .kasa { color: #fbbf24; font-weight: 600; white-space: nowrap; }
  .zaman { font-variant-numeric: tabular-nums; font-size: 14px; }
  .hizlar { display: flex; gap: 4px; }
  .hizlar { gap: 3px; }
  .hizlar button { padding: 0 3px; min-width: 33px; }
  .atla { width: 100%; margin: 4px 0; }
  .firma { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; flex: 1 0 100%; }
  .firma > span { white-space: nowrap; flex-shrink: 0; }
  .firma strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .zaman { white-space: nowrap; }
  .aktif { background: #f59e0b !important; color: #111827 !important; }
  .harita { flex: 1 1 45%; min-height: 200px; }
  /* Sefer aç dışındaki sekmelerde harita küçülür, liste ekranın çoğunu alır */
  .harita.kucuk { flex: 0 0 24vh; min-height: 130px; }
  .harita.kucuk ~ .panel { flex: 1 1 auto; }
  /* Tek sıra sekme: simge üstte, ad altta (iki sıra harita alanını yiyordu) */
  nav { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; padding: 4px; background: #111827; }
  nav button { min-height: 44px; padding: 2px 1px; font-size: 10.5px; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; }
  nav button span[aria-hidden] { font-size: 17px; }
  .plaka { display: inline-block; padding: 0 6px; border: 2px solid #1e3a8a; border-left-width: 8px; border-radius: 4px; background: #f8fafc; color: #0f172a; font-family: ui-monospace, monospace; font-weight: 700; font-size: 13px; letter-spacing: 0.5px; }
  .oda-serit { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; justify-content: flex-start; width: 100%; min-height: 0; padding: 3px 10px; border-radius: 0; border: none; background: #0b1220; font-size: 12px; color: #cbd5e1; text-align: left; }
  .oda-serit .cevrimdisi { color: #64748b; }
  .uyari-serit { background: #7f1d1d; color: #fee2e2; padding: 6px 10px; font-size: 13px; }
  .oda-serit.tek-uyari { background: #78350f; color: #fef3c7; font-size: 13px; padding: 6px 10px; }
  .kod-kutusu { position: fixed; inset: auto 12px 30% 12px; z-index: 20; padding: 16px; border-radius: 14px; background: #1e293b; border: 2px solid #f59e0b; display: flex; flex-direction: column; gap: 8px; text-align: center; }
  .oda-kodu { font-size: 40px; letter-spacing: 6px; font-family: ui-monospace, monospace; color: #fbbf24; }
  .hizlar button.istek { outline: 2px dashed #f59e0b; }
  .hisse-ust { display: flex; justify-content: space-between; gap: 8px; width: 100%; }
  .grafik { width: 100%; height: 30px; }
  details.tablo summary { color: #94a3b8; padding: 8px 0; cursor: pointer; }
  .grafik polyline { fill: none; stroke: #f59e0b; stroke-width: 1.5; vector-effect: non-scaling-stroke; }
  b.artı { color: #86efac; }
  b.eksi { color: #fca5a5; }
  .kart.teklif { border: 2px solid #f59e0b; }
  .uyari { color: #fca5a5; font-weight: 600; }
  .filtre { display: flex; flex-wrap: wrap; gap: 4px; }
  .filtre button { flex: 1 0 auto; min-height: 32px; font-size: 13px; padding: 2px 8px; }
  .alt { display: flex; gap: 4px; padding: 3px; background: #0f172a; border-radius: 10px; }
  .alt button { flex: 1; min-height: 34px; font-size: 14px; background: transparent; border: none; }
  .alt button.aktif { background: #334155; color: #fff; }
  .panel { flex: 1 1 40%; overflow-y: auto; padding: 10px 12px calc(env(safe-area-inset-bottom) + 12px); display: flex; flex-direction: column; gap: 10px; }
  .satir { display: flex; gap: 8px; justify-content: space-between; align-items: flex-end; }
  .kart { display: flex; flex-direction: column; gap: 4px; padding: 10px; border-radius: 10px; background: #1e293b; font-size: 14px; }
  .kart.satir { flex-direction: row; align-items: center; }
  .kart.hat { background: #172554; border: 1px solid #1d4ed8; }
  .kart.grup { gap: 6px; }
  .kart-baslik .ac { float: right; opacity: .6; margin-left: 6px; }
  .cubuk { display: block; width: 100%; height: 4px; border-radius: 2px; background: #334155; overflow: hidden; }
  .cubuk span { display: block; height: 100%; background: #22c55e; }
  .sefer { border-radius: 8px; background: rgba(255,255,255,.05); }
  .sefer.acik { background: rgba(255,255,255,.09); }
  .sefer-satir { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 40px; padding: 4px 8px; background: none; border: none; color: inherit; text-align: left; font-size: 13px; }
  .sefer-satir .saat { font-variant-numeric: tabular-nums; opacity: .85; white-space: nowrap; }
  .sefer-satir .yer { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sefer-satir .sag { white-space: nowrap; font-variant-numeric: tabular-nums; opacity: .9; }
  .sefer-detay { display: flex; flex-direction: column; gap: 3px; padding: 2px 10px 10px; font-size: 13px; }
  .adet { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .adet button { min-width: 40px; min-height: 36px; padding: 0 8px; }
  .adet b { min-width: 24px; text-align: center; font-size: 18px; }
  .adet button.aktif { background: #f59e0b; color: #111; }
  .secim-listesi { display: flex; flex-direction: column; gap: 2px; max-height: 45vh; overflow-y: auto; }
  .secim { display: flex; flex-direction: row; align-items: center; color: #e2e8f0; flex: none; gap: 8px; padding: 6px 8px; border-radius: 8px; background: rgba(255,255,255,.05); font-size: 13px; }
  .secim input { width: 22px; height: 22px; min-height: auto; flex: none; }
  .secim small { color: #94a3b8; }
  .secim .yer { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gun-baslik { margin: 8px 0 2px; font-size: 13px; color: #94a3b8; }
  .hata { color: #fca5a5; margin: 0; }
  .bilgi { color: #86efac; margin: 0; }
  .surum { color: #64748b; font-size: 12px; }
  .tehlike { background: #b91c1c; border-color: #b91c1c; color: #fff; }
  .duraklar { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin: 0; }
  p { margin: 0; }
  .puan { color: #fbbf24; white-space: nowrap; }
  .ipucu { color: #94a3b8; font-size: 13px; }
  .ekip { font-size: 13px; color: #cbd5e1; }
  .kart-baslik { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; background: none; border: none; padding: 0; color: inherit; text-align: left; min-height: 44px; }
  .eklenti { display: flex; flex-direction: column; align-items: flex-start; text-align: left; gap: 2px; }
  .eklenti small { color: #94a3b8; }
  h4 { margin: 6px 0 0; font-size: 14px; }
  .harita { position: relative; }
  .gorev-rozet.parla { animation: parla 1s ease-in-out infinite alternate; background: #16a34a; color: #fff; }
  @keyframes parla { from { transform: scale(1); } to { transform: scale(1.12); } }
  .cubuk { height: 8px; border-radius: 4px; background: #334155; overflow: hidden; }
  .cubuk div { height: 100%; background: #22c55e; }
  .gorev.bitti { opacity: 0.6; }
  .unvan { color: #fbbf24; font-weight: 700; font-size: 18px; }
  .benim { color: #fbbf24; font-weight: 600; }
  .plan { display: flex; flex-direction: column; gap: 2px; background: #1e293b; border-radius: 10px; padding: 8px 10px; font-size: 14px; font-variant-numeric: tabular-nums; }
  .plan strong { margin-top: 4px; color: #fbbf24; }
  .kasa-uyari { background: #7f1d1d; color: #fff; border: 0; border-radius: 0; padding: 6px 10px; font-size: 14px; text-align: left; font-weight: 600; }
  .rehber { background: #1e3a8a; color: #eff6ff; padding: 6px 10px; font-size: 14px; display: flex; flex-direction: column; gap: 4px; }
  .rehber button { padding: 4px 10px; font-size: 13px; }
  .sehir-karti { position: absolute; left: 8px; right: 8px; top: 8px; z-index: 7; background: #fffbeb; color: #1c1917; border: 3px solid #d97706; border-radius: 14px; padding: 12px; display: flex; flex-direction: column; gap: 4px; max-height: calc(100% - 78px); overflow-y: auto; box-shadow: 0 8px 24px rgba(0,0,0,.45); }
  .sehir-karti p { margin: 2px 0; font-size: 14px; }
  .sehir-karti strong { font-size: 18px; }
  .sehir-karti .simge { font-size: 28px; }
  .sehir-karti .yeni { color: #b45309; font-weight: 700; }
  .album { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .album-kart { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 6px 2px; font-size: 12px; }
  .album-kart .simge { font-size: 24px; }
  .album-kart.kapali { opacity: .35; filter: grayscale(1); }
  .renkler { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 6px; }
  .renk { width: 34px; height: 34px; padding: 0; border-radius: 50%; border: 2px solid #374151; }
  .renk.secili, .sekil.secili { outline: 3px solid #fbbf24; outline-offset: 2px; }
  .sekil { padding: 2px; background: transparent; }
  .kimlik-onizleme { flex-direction: row; align-items: center; gap: 12px; }
  .olay-karti { position: absolute; left: 8px; right: 8px; top: 8px; z-index: 5; background: #111827; border: 2px solid #f59e0b; border-radius: 12px; padding: 10px; display: flex; flex-direction: column; gap: 6px; box-shadow: 0 6px 20px rgba(0,0,0,.4); }
  .olay-karti button { display: flex; flex-direction: column; align-items: flex-start; text-align: left; gap: 2px; }
  .olay-karti button small { opacity: .8; }
  .olay-karti:has(.yolcular) { max-height: 80%; overflow-y: auto; }
  .yolcular { display: grid; gap: 6px; }
  .yolcu { background: #1f2937; border: 1px solid #374151; font-size: 13px; }
  .yolcu.red { background: #450a0a; border-color: #dc2626; }
  .yolcu .yuzler { font-size: 26px; display: flex; gap: 14px; }
  .yolcu .karar { font-weight: 600; }
  .bant { position: absolute; left: 0; right: 0; bottom: 0; background: rgba(17, 24, 39, 0.85); color: #fde68a; font-size: 13px; overflow: hidden; white-space: nowrap; padding: 4px 0; pointer-events: none; }
  .kayan { display: inline-block; padding-left: 100%; animation: kay 40s linear infinite; }
  .kayan span { margin-right: 48px; }
  .kayan span::before { content: "● "; color: #f59e0b; }
  @keyframes kay { from { transform: translateX(0); } to { transform: translateX(-100%); } }
</style>
