<script lang="ts">
  import { SEHIR_KARTLARI } from "@otobus/data";
  import {
    beklemedenGelisYolu, beklemeyeGidisYolu, bekleyenOtobusler, cikisYolu, firmaBasHarfleri, gelisYolu, geriManevra, kalkisTablosu, kapiNoktalari, OTOBUS_BOY, OTOBUS_EN, otogarBoyu, otogarDurumu, otogarPlani, otogarTipi,
    panoDurumu, parkYeri, peronSayisi, yolNoktasi, type OtogarPlani, type PlanNokta, type PerondakiOtobus, type PeronYeri, type World, type Yol,
  } from "@otobus/sim-core";
  import Logo from "./Logo.svelte";
  import { cayciNoktasi, esnafYerleri, temizlikciNoktasi } from "./esnaf";
  import { bayrakCiz, kaldirimAcikliklari, zeminBilgisi, zeminCiz } from "./zemin";
  import { anons, anonsSuruyor, ayarOku, ortamSesi, saatMetni, ses } from "./ses";
  import { ANONS, type Parca } from "./anonsParca";

  let { world, sehirId, firmaId, surum, onKapat, hiz = 1 }: { world: World; sehirId: string; firmaId: string; surum: number; onKapat: () => void; hiz?: number } = $props();

  const sehir = $derived(world.sehirler[sehirId]!);
  const kart = $derived(SEHIR_KARTLARI[sehirId]);
  const n = $derived(peronSayisi(sehir));
  const plan = $derived(otogarPlani(sehir));
  const BOY_AD = { kucuk: "Küçük otogar", orta: "Orta boy otogar", buyuk: "Büyük otogar", dev: "Dev terminal" } as const;
  const TIP_AD = { duz: "düz peronlu", cift: "iki yanı peronlu", u: "U biçimli", halka: "avlulu", yay: "yay biçimli", yarimhalka: "yarım halka" } as const;
  const durum = $derived.by(() => { surum; return otogarDurumu(world, sehirId); });
  const tablo = $derived.by(() => { surum; return kalkisTablosu(world, sehirId, 6).map((k) => ({ ...k, pano: panoDurumu(world, k.seferId) })); });
  /** Bekleme alanındaki otobüsler: önce benimkiler, yer kadar. */
  const bekleyenler = $derived.by(() => {
    surum;
    const hepsi = bekleyenOtobusler(world, sehirId, durum);
    hepsi.sort((a, b) => Number(b.firmaId === firmaId) - Number(a.firmaId === firmaId) || (a.id < b.id ? -1 : 1));
    return hepsi;
  });
  const firma = (id: string) => world.firmalar.find((f) => f.id === id);

  let kap: HTMLDivElement;
  let tuval: HTMLCanvasElement;
  let tuval3d: HTMLCanvasElement;
  // 3D görünüm (Three.js): destekleniyorsa varsayılan, düğmeyle 2D'ye geçilir
  type R3 = import("./otogar3d").Otogar3D;
  let r3d: R3 | null = null;
  let mod3d = $state(localStorage.getItem("otobus-otogar-3d") !== "0");
  let yukleniyor3d = $state(false);
  $effect(() => {
    if (!mod3d || r3d || !tuval3d) return;
    yukleniyor3d = true;
    import("./otogar3d").then((m) => {
      if (!m.webglVar()) { mod3d = false; return; }
      r3d = new m.Otogar3D(tuval3d, plan, sehir.ad.toLocaleUpperCase("tr") + " OTOGARI");
    }).catch((e) => { console.error("3D açılamadı", e); mod3d = false; }).finally(() => (yukleniyor3d = false));
  });
  $effect(() => () => { r3d?.birak(); r3d = null; });
  function modDegis() { mod3d = !mod3d; localStorage.setItem("otobus-otogar-3d", mod3d ? "1" : "0"); }
  const ayar = ayarOku();
  const anim = ayar.animasyon !== "kapali";

  // ------------------------------------------------------------ hareketli şeyler (gerçek zamanlı)
  type Faz = "geliyor" | "park" | "geri" | "gidiyor";
  interface Kisi { x: number; y: number; yol: PlanNokta[]; hiz: number; renk: string; bagaj: boolean; sonra: "sil" | "bekle"; aci: number; adim: number }
  interface Gorsel {
    o: PerondakiOtobus; pr: PeronYeri; faz: Faz; yol?: Yol; m: number; v: number; frenTut: number;
    gitti: boolean; bekleyen: Kisi[]; hareketli: Kisi[]; inen: number; binen: number; sonKisi: number;
    /** Harekete başladığı an (önce başlayan yol hakkına sahip) ve önü kapalı beklediği süre. */
    sira: number; bekleme: number;
    /** Seferi bitince bekleme alanına gidiyorsa park yerinin sırası. */
    hedefYer?: number;
    /** Uzun süre önü kapalı kalan otobüs manevrasını bitirene kadar yol hakkı alır (kilitlenme olmasın). */
    zorla?: boolean;
  }
  /** Gişe bariyerlerinin açıklığı (0 kapalı, 1 tam açık); otobüs yaklaşınca kalkar. */
  let giseAciklik: number[] = [];
  function giseleriGuncelle(dt: number) {
    if (giseAciklik.length !== plan.giseler.length) giseAciklik = plan.giseler.map(() => 0);
    plan.giseler.forEach((gs, i) => {
      let yakin = false;
      for (const g of gorseller.values()) {
        if (g.faz === "park" || !g.yol) continue;
        const d = durus(g);
        if (Math.hypot(d.x - gs.x, d.y - gs.y) < 95) { yakin = true; break; }
      }
      const h = yakin ? 1 : 0;
      giseAciklik[i] = giseAciklik[i]! + (h - giseAciklik[i]!) * Math.min(1, dt * (yakin ? 5 : 1.6));
    });
  }
  /** Bekleme alanında hangi otobüs hangi yerde (otobüs kimliği → yer sırası); yerler kalıcıdır, kimse yer değiştirmez. */
  const yerler = new Map<string, number>();
  let siraSayac = 0;
  const gorseller = new Map<string, Gorsel>();
  /** Test için: sahne açıldığından beri görülen otobüs fazları (kısa süren fazlar da kaçmasın). */
  const gorulenFazlar = new Set<Faz>();
  const anonsYapildi = new Set<string>();
  /** Sıradaki anonslar: otobüs çoktan gittiyse ya da anons bayatladıysa okunmaz (hızlı oyunda da harekete yetişsin). */
  let anonsKuyrugu: { p: Parca[]; id: string; zaman: number }[] = [];
  let sonAnons = 0;
  let ilkDurum = true;

  const RENKLER = ["#ef4444", "#3b82f6", "#f59e0b", "#a855f7", "#10b981", "#f97316", "#64748b", "#ec4899", "#0ea5e9", "#84cc16", "#e5e7eb", "#1f2937"];
  let tohum = 1;
  const rnd = () => { tohum = (tohum * 16807) % 2147483647; return (tohum - 1) / 2147483646; };
  const sec = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)]!;

  function enYakinKapi(q: PlanNokta): PlanNokta {
    let en = plan.kapilar[0]!, d = Infinity;
    for (const k of plan.kapilar) { const x = Math.hypot(k.x - q.x, k.y - q.y); if (x < d) { d = x; en = k; } }
    return en;
  }
  /** Peronun kaldırımındaki bekleme yeri (kaldırım şeridinde, burnun önünde). */
  function beklemeYeri(pr: PeronYeri, i: number): PlanNokta {
    const tx = -pr.n.y, ty = pr.n.x;
    const yan = ((i % 5) - 2) * 3.2, geri = 3 + Math.floor(i / 5) * 3.2;
    return { x: pr.c.x - pr.n.x * geri + tx * yan, y: pr.c.y - pr.n.y * geri + ty * yan };
  }
  /** Kapıdan perona giden yaya yolu: önce kaldırım şeridine çıkar, kaldırım boyunca yürür. */
  function kaldirimYolu(bas: PlanNokta, hedef: PlanNokta, pr: PeronYeri): PlanNokta[] {
    const s = { x: pr.c.x - pr.n.x * 6, y: pr.c.y - pr.n.y * 6 };
    // Kaldırım çizgisine dik iniş noktası: kapı tarafında
    const tx = -pr.n.y, ty = pr.n.x;
    const d = (bas.x - s.x) * tx + (bas.y - s.y) * ty;
    const ara = { x: s.x + tx * d, y: s.y + ty * d };
    return [bas, ara, hedef];
  }
  function kisiYap(bas: PlanNokta, yol: PlanNokta[], sonra: Kisi["sonra"], bagaj = rnd() < 0.55): Kisi {
    return { x: bas.x, y: bas.y, yol, hiz: 13 + rnd() * 6, renk: sec(RENKLER), bagaj, sonra, aci: 0, adim: rnd() * 6 };
  }

  function yeniGorsel(o: PerondakiOtobus, park: boolean): Gorsel | undefined {
    const pr = plan.peronlar[o.peron - 1];
    if (!pr) return;
    const g: Gorsel = { o, pr, faz: park ? "park" : "geliyor", m: 0, v: 0, frenTut: 0, gitti: false, bekleyen: [], hareketli: [], inen: 0, binen: 0, sonKisi: 0, sira: siraSayac++, bekleme: 0 };
    const yer = yerler.get(o.otobusId);
    if (!park && yer !== undefined && o.hal === "kalkacak") {
      // Bekleme alanında duruyordu: yerinden çıkıp perona gelir
      yerler.delete(o.otobusId);
      g.yol = beklemedenGelisYolu(plan, yer, pr); g.v = 0;
    } else if (!park) { g.yol = gelisYolu(plan, pr); g.v = 70; }
    else if (yer !== undefined) yerler.delete(o.otobusId);
    // Sahne açılınca zaten bekleyen yolcular yerinde
    if (park && o.hal === "kalkacak") {
      const k = yolcuSayisi(o);
      const binmis = Math.round(k * binisOrani(o));
      for (let i = binmis; i < k; i++) { const b = beklemeYeri(pr, i); g.bekleyen.push(kisiYap(b, [], "bekle")); }
      g.binen = binmis;
    }
    if (park && o.hal === "geldi") g.inen = 99;
    return g;
  }
  function yolcuSayisi(o: PerondakiOtobus): number {
    const t = world.seferler.find((s) => s.id === o.seferId);
    const b = t ? (t.ozet?.yolcu ?? t.biletler.length) : 0;
    return Math.min(15, Math.max(3, Math.round(b / 3)));
  }
  const binisOrani = (o: PerondakiOtobus) => Math.max(0, Math.min(1, (24 - o.dk) / 20));

  $effect(() => {
    const ilk = ilkDurum;
    ilkDurum = false;
    const var_ = new Set(durum.map((o) => o.seferId));
    for (const o of durum) {
      const g = gorseller.get(o.seferId);
      if (g) { g.o = o; continue; }
      // Aynı otobüs sahnede iki kez görünmez: gelen otobüs aynı perondan yeniden kalkacaksa o görsel kalkışa döner,
      // başka perondan kalkacaksa önceki görsel sahneden çıkana kadar yeni görsel açılmaz
      const eski = [...gorseller.values()].find((x) => x.o.otobusId === o.otobusId && x.o.seferId !== o.seferId);
      if (eski && anim && !ilk) {
        if (eski.faz === "park" && eski.pr.no === o.peron && o.hal === "kalkacak") {
          gorseller.delete(eski.o.seferId);
          eski.o = o; eski.gitti = false;
          gorseller.set(o.seferId, eski);
        }
        continue;
      }
      if (eski) gorseller.delete(eski.o.seferId);
      const yeni = yeniGorsel(o, ilk || !anim);
      if (yeni) gorseller.set(o.seferId, yeni);
    }
    // Kalkışa 10 dakika kala istikamet ve peron anonsu; kendi otobüsün için 2 dakika kala son çağrı
    for (const o of durum) {
      if (o.hal === "geldi") {
        // Perona yanaşan otobüs (sahne açıkken gelenler; açılışta zaten perondakiler için anons yok)
        if (ilk || anonsYapildi.has(o.seferId + ":geldi")) continue;
        anonsYapildi.add(o.seferId + ":geldi");
        const fg = firma(o.firmaId);
        const sefer = world.seferler.find((x) => x.id === o.seferId);
        const nereden = sefer ? world.sehirler[sefer.duraklar[0]!]?.ad : undefined;
        if (fg && nereden) {
          const metin = { p: ANONS.yanasti(fg.ad, nereden, o.peron), id: o.seferId, zaman: Date.now() };
          if (o.firmaId === firmaId) anonsKuyrugu.unshift(metin); else anonsKuyrugu.push(metin);
          anonsKuyrugu = anonsKuyrugu.slice(0, 3);
        }
        continue;
      }
      if (o.hal !== "kalkacak") continue;
      const f = firma(o.firmaId);
      if (!f) continue;
      const nereye = world.sehirler[o.nereye]?.ad ?? "";
      const benim = o.firmaId === firmaId;
      if (o.dk <= 10 && !anonsYapildi.has(o.seferId)) {
        anonsYapildi.add(o.seferId);
        const metin = { p: ANONS.kalkis(f.ad, o.saat, nereye, o.peron), id: o.seferId, zaman: Date.now() };
        if (benim) anonsKuyrugu.unshift(metin); else anonsKuyrugu.push(metin);
        anonsKuyrugu = anonsKuyrugu.slice(0, 3);
      } else if (benim && o.dk <= 2 && !anonsYapildi.has(o.seferId + ":son")) {
        anonsYapildi.add(o.seferId + ":son");
        anonsKuyrugu.unshift({ p: ANONS.sonCagri(f.ad, nereye, o.peron), id: o.seferId, zaman: Date.now() });
        anonsKuyrugu = anonsKuyrugu.slice(0, 3);
      }
    }
    for (const [id, g] of gorseller) {
      if (var_.has(id) || g.gitti) continue;
      g.gitti = true;
      if (!anim) { gorseller.delete(id); continue; }
      if (g.faz === "park") cikisBaslat(g);
    }
    yerleriGuncelle();
    lotSayiGuncelle();
    // Otobüsü perondan ayrılmış ya da 25 saniyeden eski anons atlanır; anonslar arası kısa nefes payı
    anonsKuyrugu = anonsKuyrugu.filter((a) => { const g = gorseller.get(a.id); return Date.now() - a.zaman < 25000 && !!g && !g.gitti && (g.faz === "park" || g.faz === "geliyor"); });
    if (anonsKuyrugu.length && Date.now() - sonAnons > 2500 && !anonsSuruyor()) {
      sonAnons = Date.now();
      anons(anonsKuyrugu.shift()!.p);
    }
  });

  /** Bekleme alanındaki yerleri güncel listeye uydurur: gidenin yeri boşalır, yeni gelen en baştaki boş yere geçer. */
  function yerleriGuncelle() {
    const B = new Set(bekleyenler.map((b) => b.id));
    const yolda = new Set<string>();
    // Sahnede görünen (perondaki, yoldaki) otobüs bekleme alanında ikinci kez çizilmez
    for (const g of gorseller.values()) yolda.add(g.o.otobusId);
    for (const id of [...yerler.keys()]) if (!B.has(id) && !yolda.has(id)) yerler.delete(id);
    const dolu = new Set(yerler.values()), adet = plan.bekleme.yerler.length;
    let i = 0;
    for (const b of bekleyenler) {
      if (yerler.has(b.id)) continue;
      while (i < adet && dolu.has(i)) i++;
      if (i >= adet) break;
      yerler.set(b.id, i); dolu.add(i);
    }
  }
  /** Bekleme alanında şu an duran otobüsler (oraya yolda olanlar hariç). */
  function lottakiler(): { b: (typeof bekleyenler)[number]; i: number }[] {
    const yolda = new Set<string>();
    // Sahnede görünen (perondaki, yoldaki) otobüs bekleme alanında ikinci kez çizilmez
    for (const g of gorseller.values()) yolda.add(g.o.otobusId);
    const out: { b: (typeof bekleyenler)[number]; i: number }[] = [];
    for (const b of bekleyenler) { const i = yerler.get(b.id); if (i !== undefined && !yolda.has(b.id)) out.push({ b, i }); }
    return out;
  }
  /** Bekleme alanı yazısı: yalnız orada duranlar sayılır, yoldakiler ayrıca yazılır. */
  let lotSayi = $state({ ben: 0, rakip: 0, geliyor: 0 });
  function lotSayiGuncelle() {
    const l = lottakiler();
    const ben = l.filter((x) => x.b.firmaId === firmaId).length;
    const geliyor = [...gorseller.values()].filter((g) => g.hedefYer !== undefined && g.o.firmaId === firmaId).length;
    if (ben !== lotSayi.ben || l.length - ben !== lotSayi.rakip || geliyor !== lotSayi.geliyor) lotSayi = { ben, rakip: l.length - ben, geliyor };
  }
  /** Seferi biten otobüs burada boş kalacaksa bekleme alanında bir yer ayırır. */
  function beklemeYeriAyir(otobusId: string): number | undefined {
    if (!bekleyenOtobusler(world, sehirId, durum).some((b) => b.id === otobusId)) return;
    const var_ = yerler.get(otobusId);
    if (var_ !== undefined) return var_;
    const dolu = new Set(yerler.values());
    for (let i = 0; i < plan.bekleme.yerler.length; i++) if (!dolu.has(i)) { yerler.set(otobusId, i); return i; }
  }

  function cikisBaslat(g: Gorsel) {
    g.faz = "geri";
    g.sira = siraSayac++;
    g.yol = geriManevra(plan, g.pr);
    g.m = 0; g.v = 0;
    if (g.o.hal !== "geldi") ses.kalkis();
    // Binemeyen yolcular binaya döner
    for (const k of g.bekleyen) { k.yol = [enYakinKapi(k)]; k.sonra = "sil"; g.hareketli.push(k); }
    g.bekleyen = [];
  }

  // ------------------------------------------------------------ çarpışma: önü doluysa bekle
  interface Duruş { x: number; y: number; aci: number }
  function durus(g: Gorsel, ileri = 0): Duruş {
    if (g.faz === "park" || !g.yol) { const pk = parkYeri(g.pr); return { x: pk.merkez.x, y: pk.merkez.y, aci: pk.aci }; }
    return yolNoktasi(g.yol, Math.min(g.yol.boy, g.m + ileri));
  }
  /** İki otobüs dikdörtgeni (yarı boy a, yarı en b) üst üste biniyor mu (ayırma ekseni sınaması). */
  function carpisir(p: Duruş, q: Duruş): boolean {
    const a = OTOBUS_BOY / 2 + 1.5, b = OTOBUS_EN / 2 + 0.4;
    if (Math.hypot(p.x - q.x, p.y - q.y) > 2 * Math.hypot(a, b)) return false;
    const eks = [p.aci, p.aci + Math.PI / 2, q.aci, q.aci + Math.PI / 2];
    const kose = (d: Duruş) => [[a, b], [a, -b], [-a, b], [-a, -b]].map(([u, v]) => ({ x: d.x + Math.cos(d.aci) * u! - Math.sin(d.aci) * v!, y: d.y + Math.sin(d.aci) * u! + Math.cos(d.aci) * v! }));
    const kp = kose(p), kq = kose(q);
    for (const t of eks) {
      const ux = Math.cos(t), uy = Math.sin(t);
      const pr = (k: { x: number; y: number }[]) => k.map((c) => c.x * ux + c.y * uy);
      const A = pr(kp), B = pr(kq);
      if (Math.max(...A) < Math.min(...B) || Math.max(...B) < Math.min(...A)) return false;
    }
    return true;
  }
  /** Gidilecek yerde başka otobüs varsa true. Karşılıklı tıkanmada önce harekete başlayan geçer; uzun bekleyen de sonunda geçer. */
  const gorunur = (d: Duruş) => d.x > 0 && d.x < plan.W && d.y > 0 && d.y < plan.H;
  /** b, a'nın burnunun önünde mi (a'nın gidiş yönüne göre). */
  function onde(a: Duruş, b: Duruş): boolean {
    return (b.x - a.x) * Math.cos(a.aci) + (b.y - a.y) * Math.sin(a.aci) > 0;
  }
  function onuKapali(g: Gorsel, hepsi: Gorsel[]): boolean {
    // Kilit çözümü: uzun bekleyen otobüs yalnız kendisini bekleyen (duran ve yolu bu otobüse çıkan) otobüsü yok sayar;
    // hareket eden ya da başka sebeple duran otobüsün içinden asla geçmez (eskiden her şeyi yok sayıp iç içe giriyordu)
    if (g.bekleme > 10) g.zorla = true;
    const ileri = durus(g, 10 + g.v * 0.5);
    const simdi = durus(g);
    const yakinda = [simdi, durus(g, 30), durus(g, 60)];
    const beniBekliyor = (x: Gorsel) => !!g.zorla && x.faz !== "park" && x.v < 1 && !!x.yol &&
      [10, 30, 60, 90].some((d) => { const q = durus(x, d); return yakinda.some((p) => carpisir(q, p)); });
    // Perondan geri çıkmaya başlamadan bütün manevra yolu boş olmalı (yoldan geçen otobüs önce geçer)
    if (g.faz === "geri" && g.m < 1 && g.yol && !g.zorla) {
      // Yakında başka biri manevra yapıyor ya da yeni çıkıyorsa sıra beklenir (aynı anda tek manevra)
      for (const x of hepsi) {
        if (x === g || !x.yol) continue;
        const yakin = Math.hypot(durus(x).x - simdi.x, durus(x).y - simdi.y) < 170;
        if (yakin && ((x.faz === "geri" && x.m > 0 && x.sira < g.sira) || (x.faz === "gidiyor" && x.m < 70))) { g.sira = siraSayac++; return true; }
      }
      for (let m = 0; m <= g.yol.boy; m += 8) {
        const d = yolNoktasi(g.yol, m);
        for (const x of hepsi) {
          if (x === g || x.faz === "park" || carpisir(simdi, durus(x))) continue;
          // Çıkmayı bekleyen otobüs sıranın en sonuna geçer (yoldakilere öncelik)
          if ([0, 30, 60, 90, 120, 160, 200, 250, 300, 380, 460, 540].some((ileri) => carpisir(d, durus(x, ileri)))) { g.sira = siraSayac++; return true; }
          // Geri manevradaki otobüsün ardından gideceği çıkış yolu da hesaba katılır
          if (x.faz === "geri") {
            const cy = cikisYolu(plan, x.pr);
            for (let k = 0; k <= Math.min(cy.boy, 200); k += 25) if (carpisir(d, yolNoktasi(cy, k))) { g.sira = siraSayac++; return true; }
          }
        }
      }
    }
    for (const x of hepsi) {
      if (x === g || beniBekliyor(x)) continue;
      // Peronda duran otobüsler yolu kapatmaz (köşelerde şeride az taşsalar da); sadece gidilecek peron doluysa beklenir
      if (x.faz === "park" && !(g.faz === "geliyor" && x.pr.no === g.pr.no)) continue;
      const xs = durus(x);
      // Zaten iç içeyse (aynı anda girişe gelenler): sonra gelen, öndeki açılana kadar bekler
      if (carpisir(simdi, xs)) {
        if (x.faz === "park") continue;
        // Öndeki ilerleyip açılır, arkadaki bekler; ikisi de birbirinin önündeyse önce gelen gider
        const xOnumde = g.faz !== "geri" && onde(simdi, xs), benOnunde = x.faz !== "geri" && onde(xs, simdi);
        if (xOnumde && !benOnunde) return true;
        if (benOnunde && !xOnumde) continue;
        if (x.sira < g.sira) return true;
        continue;
      }
      // Geri manevradaki otobüsün kalan yolu ona ayrılmıştır: diğerleri o alana girmez
      if (x.faz === "geri" && g.faz !== "geri" && x.yol && x.m > 0 && x.m < x.yol.boy) {
        let ayrili = false;
        for (let m = x.m; m <= x.yol.boy && !ayrili; m += 8) ayrili = carpisir(ileri, yolNoktasi(x.yol, m));
        if (ayrili) return true;
      }
      if (!carpisir(ileri, xs)) continue;
      const karsilikli = x.faz !== "park" && carpisir(durus(x, 10 + x.v * 0.5), simdi);
      if (karsilikli) {
        // Karşılıklı kilitte öndeki gider (arkadaki onun içinden geçmesin); kafa kafaya ise önce gelen
        const xOnumde = g.faz !== "geri" && onde(simdi, xs), benOnunde = x.faz !== "geri" && onde(xs, simdi);
        if (benOnunde && !xOnumde) continue;
        if (xOnumde && !benOnunde) return true;
        if (g.sira < x.sira) continue;
      }
      return true;
    }
    return false;
  }

  /** Hız profili: hedefe yaklaşırken frenler (gelişte ve geri manevrada durur), çıkışta hızlanarak gider. */
  function ilerlet(g: Gorsel, dt: number) {
    const y = g.yol!;
    const kalan = y.boy - g.m;
    const azami = g.faz === "geri" ? 14 : g.faz === "gidiyor" ? (g.hedefYer !== undefined ? 60 : 95) : 85;
    const ivme = g.faz === "geri" ? 14 : g.faz === "gidiyor" ? 26 : 40;
    const durur = g.faz !== "gidiyor" || g.hedefYer !== undefined;
    let hedefV = azami;
    if (durur) hedefV = Math.min(azami, Math.sqrt(2 * ivme * 1.3 * Math.max(0, kalan)) + 2);
    const onceki = g.v;
    g.v = g.v < hedefV ? Math.min(hedefV, g.v + ivme * dt) : Math.max(hedefV, g.v - ivme * 2 * dt);
    g.frenTut = g.v < onceki - 0.01 ? 0.25 : Math.max(0, g.frenTut - dt);
    g.m += g.v * dt;
    if (g.m < y.boy) return;
    g.m = y.boy;
    g.zorla = false;
    if (g.faz === "geliyor") {
      g.faz = "park"; g.v = 0; g.frenTut = 1.2;
      gorulenFazlar.add("park");
      ses.fren();
      if (g.gitti) cikisBaslat(g);
    } else if (g.faz === "geri") {
      g.faz = "gidiyor"; g.m = 0; g.v = 0;
      // Gelen otobüsün yeni seferi yoksa bekleme alanına park eder
      const yer = g.o.hal === "geldi" ? beklemeYeriAyir(g.o.otobusId) : undefined;
      g.hedefYer = yer;
      g.yol = yer !== undefined ? beklemeyeGidisYolu(plan, g.pr, yer) : cikisYolu(plan, g.pr);
    } else if (g.faz === "gidiyor" && g.hareketli.length === 0) {
      gorseller.delete(g.o.seferId);
    }
  }

  function kisiAdimi(k: Kisi, dt: number): boolean {
    const h = k.yol[0];
    if (!h) return k.sonra === "bekle";
    const dx = h.x - k.x, dy = h.y - k.y, d = Math.hypot(dx, dy);
    const adim = k.hiz * dt;
    k.adim += dt * 9;
    if (d > 0.01) k.aci = Math.atan2(dy, dx);
    if (d <= adim) { k.x = h.x; k.y = h.y; k.yol.shift(); return k.yol.length > 0 || k.sonra === "bekle"; }
    k.x += (dx / d) * adim; k.y += (dy / d) * adim;
    return true;
  }

  function yolcuAdimi(g: Gorsel, dt: number, simdi: number) {
    const { kapi } = kapiNoktalari(g.pr);
    const binaKapisi = enYakinKapi(g.pr.c);
    // Kalkacak otobüsün yolcuları otobüs daha gelmeden binadan çıkıp perona dizilir
    if (g.o.hal === "kalkacak" && !g.gitti && (g.faz === "geliyor" || g.faz === "park")) {
      const k = yolcuSayisi(g.o);
      const toplam = g.bekleyen.length + g.binen + g.hareketli.filter((x) => x.sonra === "bekle").length;
      if (toplam < k && g.o.dk > 2 && simdi - g.sonKisi > 260 / hizlilik) {
        g.sonKisi = simdi;
        const hedef = beklemeYeri(g.pr, toplam);
        g.hareketli.push(kisiYap(binaKapisi, kaldirimYolu(binaKapisi, hedef, g.pr), "bekle"));
      }
    }
    if (g.faz === "park" && !g.gitti) {
      if (g.o.hal === "kalkacak") {
        const k = yolcuSayisi(g.o);
        // Kalkış yaklaştıkça sırayla otobüse biner
        const binmeli = Math.round(k * binisOrani(g.o));
        if (g.binen < binmeli && g.bekleyen.length && simdi - g.sonKisi > 300 / hizlilik) {
          g.sonKisi = simdi;
          const kisi = g.bekleyen.shift()!;
          kisi.yol = [{ x: kapi.x - g.pr.n.x * 9, y: kapi.y - g.pr.n.y * 9 }, kapi];
          kisi.sonra = "sil";
          g.hareketli.push(kisi);
          g.binen++;
        }
      } else if (g.o.hal === "geldi" || g.o.hal === "ara") {
        const k = g.o.hal === "ara" ? 3 : yolcuSayisi(g.o);
        if (g.inen < k && simdi - g.sonKisi > 420 / hizlilik) {
          g.sonKisi = simdi;
          g.inen++;
          const kaldirim = { x: kapi.x - g.pr.n.x * 9, y: kapi.y - g.pr.n.y * 9 };
          g.hareketli.push(kisiYap(kapi, [kaldirim, ...kaldirimYolu(kaldirim, binaKapisi, g.pr).slice(1)], "sil"));
        }
      }
    }
    g.hareketli = g.hareketli.filter((x) => {
      const devam = kisiAdimi(x, dt);
      if (x.sonra === "bekle" && x.yol.length === 0) { g.bekleyen.push(x); return false; }
      return devam;
    });
    for (const x of g.bekleyen) x.adim += dt * 0.6;
  }

  // Yoldaki arabalar ve binanın önünde dolaşan yayalar
  interface Araba { x: number; yon: 1 | -1; hiz: number; renk: string; taksi: boolean }
  let arabalar: Araba[] = [];
  const arabalar_ = { map: <T,>(f: (a: Araba) => T) => arabalar.map(f) };
  let yayalar: Kisi[] = [];
  let sonAraba = 0;
  function ortamAdimi(dt: number, simdi: number) {
    if (simdi - sonAraba > 900 && rnd() < 0.08) {
      sonAraba = simdi;
      const yon = rnd() < 0.5 ? 1 : -1;
      arabalar.push({ x: yon === 1 ? -40 : plan.W + 40, yon, hiz: 60 + rnd() * 40, renk: sec(["#e5e7eb", "#111827", "#dc2626", "#2563eb", "#9ca3af", "#facc15", "#166534"]), taksi: rnd() < 0.25 });
    }
    arabalar = arabalar.filter((a) => { a.x += a.yon * a.hiz * dt; return a.x > -60 && a.x < plan.W + 60; });
    if (yayalar.length < plan.kapilar.length * 2 && rnd() < 0.03) {
      const kapi = sec(plan.kapilar);
      const pr = plan.peronlar.reduce((m, p) => (Math.hypot(p.c.x - kapi.x, p.c.y - kapi.y) < Math.hypot(m.c.x - kapi.x, m.c.y - kapi.y) ? p : m));
      const tx = -pr.n.y, ty = pr.n.x;
      const d = (rnd() - 0.5) * 120;
      const s = { x: pr.c.x - pr.n.x * 6, y: pr.c.y - pr.n.y * 6 };
      const dd = (kapi.x - s.x) * tx + (kapi.y - s.y) * ty;
      const a = { x: s.x + tx * dd, y: s.y + ty * dd };
      const b = { x: a.x + tx * d, y: a.y + ty * d };
      yayalar.push(kisiYap(kapi, [a, b, a, kapi], "sil"));
    }
    // Meydanda yürüyenler: taksiden ve otoparktan binaya, binadan taksiye
    if (plan.icKapilar?.length && plan.meydanGirisleri?.length && meydandakiler.length < 10 && rnd() < 0.04) {
      const kapi = sec(plan.icKapilar), dis = sec(plan.meydanGirisleri);
      const ara = { x: (kapi.x + dis.x) / 2 + (rnd() - 0.5) * 30, y: (kapi.y + dis.y) / 2 };
      meydandakiler.push(rnd() < 0.5 ? kisiYap(dis, [ara, kapi], "sil") : kisiYap(kapi, [ara, dis], "sil"));
    }
    // Caddeden (taksiden) yaya yolundan binaya yürüyenler ve binadan taksiye gidenler
    const yy = plan.yayaYollari;
    if (yy?.length && meydandakiler.length < 4 + yy.length * 3 && rnd() < 0.03) {
      const y = sec(yy).map((q) => ({ x: q.x + (rnd() - 0.5) * 3, y: q.y + (rnd() - 0.5) * 3 }));
      if (rnd() < 0.5) y.reverse();
      meydandakiler.push(kisiYap(y[0]!, y.slice(1), "sil"));
    }
    meydandakiler = meydandakiler.filter((k) => kisiAdimi(k, dt));
    kuslarAdimi(dt, simdi);
    yayalar = yayalar.filter((k) => kisiAdimi(k, dt));
  }
  let meydandakiler: Kisi[] = [];

  // Meydanın üstünde küçük güvercin sürüsü (boids: ayrılma, hizalanma, toplanma + gezinen hedef); yalnız 2D, ucuz
  interface Kus { x: number; y: number; vx: number; vy: number }
  const meydanOrta = $derived.by(() => {
    const m = plan.meydanlar?.[0];
    if (!m) return null;
    const xs = m.map((q) => q.x), ys = m.map((q) => q.y);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, r: Math.max(20, (Math.max(...xs) - Math.min(...xs)) / 2), h: Math.max(10, (Math.max(...ys) - Math.min(...ys)) / 2) };
  });
  let kuslar: Kus[] = [];
  function kuslarAdimi(dt: number, simdi: number) {
    const mo = meydanOrta;
    if (!mo || dt <= 0) return;
    if (!kuslar.length) kuslar = Array.from({ length: 11 }, (_, i) => ({ x: mo.x + Math.cos(i) * 20, y: mo.y + Math.sin(i * 1.7) * 12, vx: Math.cos(i * 2.3) * 20, vy: Math.sin(i * 2.3) * 20 }));
    const t = simdi / 1000;
    const hx = mo.x + Math.cos(t * 0.23) * mo.r * 0.6, hy = mo.y + Math.sin(t * 0.31) * mo.h * 0.5;
    let cx = 0, cy = 0, vx = 0, vy = 0;
    for (const k of kuslar) { cx += k.x; cy += k.y; vx += k.vx; vy += k.vy; }
    const N = kuslar.length; cx /= N; cy /= N; vx /= N; vy /= N;
    for (const k of kuslar) {
      let ax = (cx - k.x) * 0.6 + (vx - k.vx) * 0.8 + (hx - k.x) * 1.4, ay = (cy - k.y) * 0.6 + (vy - k.vy) * 0.8 + (hy - k.y) * 1.4;
      for (const o of kuslar) {
        if (o === k) continue;
        const dx = k.x - o.x, dy = k.y - o.y, d2 = dx * dx + dy * dy;
        if (d2 < 25 && d2 > 0.01) { ax += (dx / d2) * 60; ay += (dy / d2) * 60; }
      }
      k.vx += ax * dt; k.vy += ay * dt;
      const v = Math.hypot(k.vx, k.vy) || 1, vv = Math.max(14, Math.min(26, v));
      k.vx = (k.vx / v) * vv; k.vy = (k.vy / v) * vv;
      k.x += k.vx * dt; k.y += k.vy * dt;
    }
  }
  function kuslarCiz(c: CanvasRenderingContext2D, zaman: number) {
    c.lineWidth = 0.7; c.lineCap = "round";
    kuslar.forEach((k, i) => {
      const a = Math.atan2(k.vy, k.vx), kanat = 1.6 + Math.sin(zaman / 70 + i * 1.9) * 0.9;
      c.save(); c.translate(k.x, k.y); c.rotate(a);
      // Gölge yerde, kuş biraz yukarıda
      c.fillStyle = "rgba(0,0,0,.18)"; c.beginPath(); c.ellipse(3, 4, 1.2, 0.6, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = "#64748b"; c.beginPath(); c.moveTo(-0.6, -kanat); c.lineTo(0.4, 0); c.lineTo(-0.6, kanat); c.stroke();
      c.fillStyle = "#94a3b8"; c.beginPath(); c.ellipse(0, 0, 1.2, 0.55, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    });
  }

  // ------------------------------------------------------------ görünüm: sığdır + parmakla yakınlaştır/kaydır
  let zum = 1, kx = 0, ky = 0;
  const parmaklar = new Map<number, { x: number; y: number }>();
  let sonDokunus = 0;
  function sinirla() {
    zum = Math.max(1, Math.min(5, zum));
    if (!kap) return;
    const W = kap.clientWidth, H = kap.clientHeight;
    const lim = (v: number, boy: number) => Math.max(-boy * (zum - 1) / 2 - 20, Math.min(boy * (zum - 1) / 2 + 20, v));
    kx = zum === 1 ? 0 : lim(kx, W); ky = zum === 1 ? 0 : lim(ky, H);
  }
  function pDown(e: PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    parmaklar.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (parmaklar.size === 1) {
      const simdi = performance.now();
      if (simdi - sonDokunus < 300) {
        if (mod3d && r3d) { const yakin = r3d.uzak > 300; r3d.uzak = yakin ? 220 : r3d.sigdir(); if (!yakin) r3d.hedef.set(plan.W / 2, 0, plan.H / 2); }
        else { zum = zum > 1 ? 1 : 2.5; kx = 0; ky = 0; }
        sonDokunus = 0;
      }
      else sonDokunus = simdi;
    }
  }
  function pMove(e: PointerEvent) {
    const once = parmaklar.get(e.pointerId);
    if (!once) return;
    const simdi = { x: e.clientX, y: e.clientY };
    if (mod3d && r3d) {
      if (parmaklar.size === 1) r3d.kaydir(simdi.x - once.x, simdi.y - once.y);
      else if (parmaklar.size === 2) {
        const diger = [...parmaklar.entries()].find(([id]) => id !== e.pointerId)![1];
        const d0 = Math.hypot(once.x - diger.x, once.y - diger.y), d1 = Math.hypot(simdi.x - diger.x, simdi.y - diger.y);
        if (d0 > 10) r3d.uzak *= d0 / d1;
        // İki parmakla çevirince döner, ikisini birlikte yukarı-aşağı kaydırınca eğim değişir
        const a0 = Math.atan2(once.y - diger.y, once.x - diger.x), a1 = Math.atan2(simdi.y - diger.y, simdi.x - diger.x);
        let da = a1 - a0; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
        r3d.yon -= da;
        r3d.egim += (simdi.y - once.y) * 0.002;
      }
      parmaklar.set(e.pointerId, simdi);
      return;
    }
    if (parmaklar.size === 1) { kx += simdi.x - once.x; ky += simdi.y - once.y; }
    else if (parmaklar.size === 2) {
      const diger = [...parmaklar.entries()].find(([id]) => id !== e.pointerId)![1];
      const d0 = Math.hypot(once.x - diger.x, once.y - diger.y), d1 = Math.hypot(simdi.x - diger.x, simdi.y - diger.y);
      if (d0 > 10) { const o = d1 / d0; zum *= o; kx *= o; ky *= o; }
    }
    parmaklar.set(e.pointerId, simdi);
    sinirla();
  }
  function pUp(e: PointerEvent) { parmaklar.delete(e.pointerId); }
  function teker(e: WheelEvent) { e.preventDefault(); if (mod3d && r3d) { r3d.uzak *= Math.exp(e.deltaY / 400); return; } const o = Math.exp(-e.deltaY / 400); zum *= o; kx *= o; ky *= o; sinirla(); }

  // ------------------------------------------------------------ çizim
  function kutu(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function cokgen(c: CanvasRenderingContext2D, p: PlanNokta[]) { c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); c.closePath(); }
  function icinde(p: PlanNokta, poly: PlanNokta[]) {
    let ic = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i]!, b = poly[j]!;
      if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) ic = !ic;
    }
    return ic;
  }
  // Çatı: düzenli ızgarada ışıklıklar ve klima kutuları (bina içinde kalanlar)
  const catiSusleri = $derived.by(() => {
    const out: { x: number; y: number; tur: "klima" | "isik" }[] = [];
    const ADIM = 30;
    for (const b of plan.binalar) for (let y = ADIM / 2; y < plan.H; y += ADIM) for (let x = ADIM / 2; x < plan.W; x += ADIM) {
      const ok = [[-12, -10], [12, -10], [12, 10], [-12, 10]].every(([a, c2]) => icinde({ x: x + a!, y: y + c2! }, b));
      if (!ok || Math.abs(y - plan.tabela.y) < 16 && Math.abs(x - plan.tabela.x) < 110) continue;
      out.push({ x, y, tur: (Math.round(x / ADIM) + Math.round(y / ADIM)) % 3 === 0 ? "klima" : "isik" });
    }
    return out;
  });

  /** Otobüsün tipi (2+2, 2+1, 1+1, çift katlı): sahnede ayrı görünür. */
  function otobusTipi(otobusId: string): string {
    return world.otobusler.find((b) => b.id === otobusId)?.tip ?? "2+2";
  }
  function otobusCiz(c: CanvasRenderingContext2D, x: number, y: number, aci: number, renk: string, serit: string, harf: string, benim: boolean, isik: { fren: boolean; geri: boolean; sinyal: boolean; bagaj: boolean }, zaman: number, tip = "2+2") {
    const L = OTOBUS_BOY, E = OTOBUS_EN, iki = tip === "cift-katli";
    c.save(); c.translate(x, y); c.rotate(aci);
    // Çift katlı daha yüksek: gölgesi daha uzağa düşer
    c.fillStyle = "rgba(0,0,0,.32)"; kutu(c, -L / 2 + (iki ? 4 : 2), -E / 2 + (iki ? 5.5 : 3), L, E, 3); c.fill();
    if (benim) { c.strokeStyle = "#fbbf24"; c.lineWidth = 2; kutu(c, -L / 2 - 2.5, -E / 2 - 2.5, L + 5, E + 5, 4); c.stroke(); }
    // Aynalar
    c.fillStyle = "#111827"; c.fillRect(L / 2 - 6, -E / 2 - 2.2, 2.2, 2.2); c.fillRect(L / 2 - 6, E / 2, 2.2, 2.2);
    // Gövde ve tavan
    c.fillStyle = renk; kutu(c, -L / 2, -E / 2, L, E, 2.6); c.fill();
    c.fillStyle = "rgba(255,255,255,.14)"; kutu(c, -L / 2 + 3, -E / 2 + 1.6, L - 9, E - 3.2, 2); c.fill();
    // Yan şeritler
    c.fillStyle = serit; c.fillRect(-L / 2 + 4, -E / 2, L - 12, 1.3); c.fillRect(-L / 2 + 4, E / 2 - 1.3, L - 12, 1.3);
    // Ön cam ve arka cam
    c.fillStyle = "#0f172a"; kutu(c, L / 2 - 5, -E / 2 + 0.8, 4.4, E - 1.6, 1.5); c.fill();
    c.fillStyle = "rgba(186,230,253,.55)"; c.fillRect(L / 2 - 4.2, -E / 2 + 2, 1, E - 4);
    c.fillStyle = "#1e293b"; c.fillRect(-L / 2 + 0.6, -E / 2 + 1.5, 1.6, E - 3);
    // Klima ünitesi ve tavan kapakları
    c.fillStyle = "#d1d5db"; kutu(c, -L * 0.08, -E / 2 + 2.4, L * 0.24, E - 4.8, 1.2); c.fill();
    c.fillStyle = "#9ca3af"; c.fillRect(-L * 0.02, -E / 2 + 3.4, L * 0.12, 0.8); c.fillRect(-L * 0.02, E / 2 - 4.2, L * 0.12, 0.8);
    c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(L * 0.24, -1.6, 3, 3.2); c.fillRect(-L * 0.3, -1.6, 3, 3.2);
    // Çift katlı: üst katın panoramik tavan camları ve ön üst cam; lüks (2+1, 1+1): tavanda altın şerit
    if (iki) {
      c.fillStyle = "rgba(15,23,42,.85)"; c.fillRect(-L / 2 + 3, -E / 2 + 0.6, L - 7, 1.6); c.fillRect(-L / 2 + 3, E / 2 - 2.2, L - 7, 1.6);
      c.fillStyle = "#0f172a"; c.fillRect(L / 2 - 9, -E / 2 + 2.4, 3, E - 4.8);
    } else if (tip === "2+1" || tip === "1+1") {
      c.fillStyle = "#d4a017"; c.fillRect(-L / 2 + 3, -0.6, L - 10, 1.2);
      if (tip === "1+1") { c.fillRect(-L / 2 + 3, -2.4, L - 10, 0.6); c.fillRect(-L / 2 + 3, 1.8, L - 10, 0.6); }
    }
    // Bagaj kapağı açık (sağ yan)
    if (isik.bagaj) { c.fillStyle = "#e5e7eb"; c.fillRect(-L * 0.18, E / 2, L * 0.3, 2.6); }
    // Firma harfleri
    c.save(); c.translate(-L * 0.28 + 2, 0.3); if (Math.cos(aci) < -0.01) c.rotate(Math.PI);
    c.fillStyle = "#fff"; c.font = "800 6px system-ui"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(harf, 0, 0); c.restore();
    // Farlar
    c.fillStyle = "#fef9c3"; c.fillRect(L / 2 - 0.8, -E / 2 + 1, 0.8, 2); c.fillRect(L / 2 - 0.8, E / 2 - 3, 0.8, 2);
    // Fren ve geri vites lambaları
    if (isik.fren || isik.geri) {
      c.fillStyle = isik.geri ? "rgba(255,255,255,.95)" : "rgba(239,68,68,.95)";
      c.shadowColor = c.fillStyle; c.shadowBlur = 5;
      c.fillRect(-L / 2 - 0.3, -E / 2 + 0.8, 1.2, 2.4); c.fillRect(-L / 2 - 0.3, E / 2 - 3.2, 1.2, 2.4);
      c.shadowBlur = 0;
    }
    // Sinyal (dörtlü)
    if (isik.sinyal && Math.floor(zaman / 380) % 2 === 0) {
      c.fillStyle = "#f59e0b";
      for (const [a, b] of [[L / 2 - 1, -E / 2], [L / 2 - 1, E / 2 - 1.4], [-L / 2, -E / 2], [-L / 2, E / 2 - 1.4]] as const) c.fillRect(a, b, 1.4, 1.4);
    }
    c.restore();
  }

  function kisiCiz(c: CanvasRenderingContext2D, k: Kisi, yuruyor: boolean, olcek = 1) {
    c.save(); c.translate(k.x, k.y); c.rotate(k.aci); if (olcek !== 1) c.scale(olcek, olcek);
    const sallan = yuruyor ? Math.sin(k.adim) * 0.5 : 0;
    if (k.bagaj) { c.fillStyle = "#334155"; c.fillRect(-3.6 + sallan * 0.3, 1.2, 2, 1.4); }
    c.fillStyle = "rgba(0,0,0,.25)"; c.beginPath(); c.ellipse(0.6, 0.8, 1.6, 2.4, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = k.renk; c.beginPath(); c.ellipse(0, 0, 1.3, 2.3, 0, 0, Math.PI * 2); c.fill();
    if (yuruyor) { c.fillStyle = "#1f2937"; c.fillRect(0.4 + sallan, -1.6, 1, 0.8); c.fillRect(0.4 - sallan, 0.8, 1, 0.8); }
    c.fillStyle = "#3f2a1d"; c.beginPath(); c.arc(0, 0, 1.05, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  /** Kaldırım esnafı: simitçi arabası, tepsiyle dolaşan çaycı, bavul arabası, taksi durağı. Yerleri esnaf.ts'te (3D ile aynı). */
  const esnaf = $derived(esnafYerleri(plan));
  const zemin = $derived(zeminBilgisi(plan));
  const BUYUK = 1.9; // gerçek boyunda ekranda seçilmiyordu: biraz abartılı çizilir
  function esnafCiz(c: CanvasRenderingContext2D, zaman: number) {
    for (const sm of esnaf.simit) {
      kisiCiz(c, { x: sm.satici.x, y: sm.satici.y, yol: [], hiz: 0, renk: "#f8fafc", bagaj: false, sonra: "bekle", aci: sm.aci + Math.PI / 2, adim: 0 }, false, BUYUK);
      c.save(); c.translate(sm.x, sm.y); c.rotate(sm.aci); c.scale(BUYUK, BUYUK);
      c.fillStyle = "rgba(0,0,0,.3)"; c.fillRect(-3.2, -1.6, 7.4, 4.4);
      c.fillStyle = "#b91c1c"; c.fillRect(-3.6, -2.1, 7.2, 4.2);
      c.fillStyle = "#fef3c7"; c.fillRect(-3, -1.5, 6, 3);
      c.strokeStyle = "#b45309"; c.lineWidth = 0.5;
      for (const [x, y] of [[-1.8, -0.5], [0, -0.5], [1.8, -0.5], [-0.9, 0.7], [0.9, 0.7]]) { c.beginPath(); c.arc(x!, y!, 0.6, 0, Math.PI * 2); c.stroke(); }
      c.fillStyle = "#111827"; c.beginPath(); c.arc(-3.9, 2, 0.7, 0, Math.PI * 2); c.arc(3.9, 2, 0.7, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    for (const cy of esnaf.cayci) {
      const { x, y, aci } = cayciNoktasi(cy, zaman);
      kisiCiz(c, { x, y, yol: [], hiz: 0, renk: "#e5e7eb", bagaj: false, sonra: "bekle", aci, adim: zaman / 160 }, true, BUYUK);
      c.save(); c.translate(x, y); c.rotate(aci); c.scale(BUYUK, BUYUK);
      c.fillStyle = "#cbd5e1"; c.beginPath(); c.arc(1.6, 2, 1.4, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#991b1b"; c.beginPath(); c.arc(1.1, 1.6, 0.4, 0, Math.PI * 2); c.arc(2.1, 2.3, 0.4, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    for (const bv of esnaf.bavul) {
      c.save(); c.translate(bv.x, bv.y); c.rotate(bv.aci); c.scale(BUYUK, BUYUK);
      c.strokeStyle = "#94a3b8"; c.lineWidth = 0.5; c.strokeRect(-2.3, -1.4, 4.6, 2.8);
      c.fillStyle = "#1e3a8a"; c.fillRect(-2, -1.1, 2.1, 2.2); c.fillStyle = "#7c2d12"; c.fillRect(0.3, -1, 1.7, 2);
      c.restore();
    }
    // Temizlik görevlisi: turuncu yelek, süpürge; süpürürken süpürge iki yana sallanır
    for (const tm of esnaf.temizlik) {
      const q = temizlikciNoktasi(tm, zaman);
      const sal = q.supuruyor ? Math.sin(zaman / 180) * 0.6 : 0.15;
      c.save(); c.translate(q.x, q.y); c.rotate(q.aci); c.scale(1.5, 1.5);
      c.strokeStyle = "#a16207"; c.lineWidth = 0.45; c.beginPath(); c.moveTo(0.4, 1); c.lineTo(0.4 + Math.cos(sal) * 3.6, 1 + Math.sin(sal) * 3.6); c.stroke();
      c.fillStyle = "#57534e"; c.save(); c.translate(0.4 + Math.cos(sal) * 3.8, 1 + Math.sin(sal) * 3.8); c.rotate(sal); c.fillRect(-0.4, -1.1, 0.8, 2.2); c.restore();
      c.restore();
      kisiCiz(c, { x: q.x, y: q.y, yol: [], hiz: 0, renk: "#f97316", bagaj: false, sonra: "bekle", aci: q.aci, adim: q.adim }, !q.supuruyor, 1.5);
      // Yelekteki gümüş şerit
      c.save(); c.translate(q.x, q.y); c.rotate(q.aci); c.scale(1.5, 1.5); c.fillStyle = "rgba(226,232,240,.85)"; c.fillRect(-0.25, -2.1, 0.5, 4.2); c.restore();
    }
    for (const tk of esnaf.taksi) {
      for (const a of tk.arabalar) arabaCiz(c, a.x, a.y, a.aci, "#facc15", true);
      for (const sr of tk.surucu) kisiCiz(c, { x: sr.x, y: sr.y, yol: [], hiz: 0, renk: "#1f2937", bagaj: false, sonra: "bekle", aci: 0, adim: 0 }, false, 1.4);
      c.save(); c.translate(tk.tabela.x, tk.tabela.y);
      c.fillStyle = "#facc15"; c.strokeStyle = "#111827"; c.lineWidth = 0.8;
      c.beginPath(); c.roundRect(-11, -4.5, 22, 9, 2); c.fill(); c.stroke();
      c.fillStyle = "#111827"; c.font = "900 6px system-ui"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("TAKSİ", 0, 0.4);
      c.restore();
    }
  }

  // Zemin ve avlu ağaçları değişmez: bir kez ayrı tuvale çizilip her karede tek resim olarak basılır (telefonda hız)
  let katman: { c: HTMLCanvasElement; olcek: number; plan: OtogarPlani } | null = null;
  function zeminKatmani(c: CanvasRenderingContext2D, pikselOlcek: number): boolean {
    const yolUst = plan.yol.y - plan.yol.genislik / 2;
    const olcek = Math.min(pikselOlcek, 2400 / plan.W, 2400 / yolUst);
    // Çok yakınlaşınca katman bulanıklaşır: o zaman doğrudan çiz
    if (olcek < pikselOlcek * 0.7) { zeminCiz(c, plan); return false; }
    if (!katman || katman.plan !== plan || Math.abs(katman.olcek - olcek) / olcek > 0.15) {
      const k = katman?.c ?? document.createElement("canvas");
      k.width = Math.ceil(plan.W * olcek); k.height = Math.ceil(yolUst * olcek);
      const x = k.getContext("2d")!;
      x.setTransform(olcek, 0, 0, olcek, 0, 0); x.clearRect(0, 0, plan.W, yolUst);
      zeminCiz(x, plan);
      for (const a of zemin.agaclar) agacCiz(x, a.x, a.y, a.r);
      katman = { c: k, olcek, plan };
    }
    c.drawImage(katman.c, 0, 0, plan.W, yolUst);
    return true;
  }
  let bayrakResmi: HTMLCanvasElement | null = null;
  /** Bayrak direği ve rüzgârda dalgalanan bayrak (dilimlere bölünüp her dilim dalgayla kaydırılır). */
  function bayrakDirek(c: CanvasRenderingContext2D, x: number, y: number, boy: number, zaman: number) {
    if (!bayrakResmi) { bayrakResmi = document.createElement("canvas"); bayrakResmi.width = 120; bayrakResmi.height = 80; bayrakCiz(bayrakResmi.getContext("2d")!, 120, 80); }
    // Direk gölgesi ve tabanı
    c.strokeStyle = "rgba(0,0,0,.28)"; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x, y); c.lineTo(x + boy * 0.35, y + boy * 0.45); c.stroke();
    c.fillStyle = "#e5e7eb"; c.beginPath(); c.arc(x, y, 1.6, 0, Math.PI * 2); c.fill();
    // Bayrak: direğin tepesinden (biraz yukarıda görünür) rüzgâr yönüne
    const w = boy * 0.42, h = w / 1.5, tx = x, ty = y - boy * 0.25, dilim = 10;
    for (let i = 0; i < dilim; i++) {
      const u = i / dilim, dalga = Math.sin(zaman / 260 - u * 5 + x) * h * 0.12 * u;
      c.globalAlpha = 0.92 + 0.08 * Math.cos(zaman / 260 - u * 5 + x);
      c.drawImage(bayrakResmi, (u * 120), 0, 120 / dilim + 0.5, 80, tx + u * w, ty + dalga, w / dilim + 0.3, h);
    }
    c.globalAlpha = 1;
    c.strokeStyle = "#cbd5e1"; c.lineWidth = 0.7; c.beginPath(); c.moveTo(x, y); c.lineTo(x, ty - 1); c.stroke();
  }
  function agacCiz(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
    c.fillStyle = "rgba(0,0,0,.25)"; c.beginPath(); c.arc(x + r * 0.35, y + r * 0.45, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#2f5d34"; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#3f7a45"; c.beginPath(); c.arc(x - r * 0.25, y - r * 0.25, r * 0.6, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#5a9b5f"; c.beginPath(); c.arc(x - r * 0.35, y - r * 0.4, r * 0.25, 0, Math.PI * 2); c.fill();
  }
  function arabaCiz(c: CanvasRenderingContext2D, x: number, y: number, aci: number, renk: string, taksi: boolean) {
    c.save(); c.translate(x, y); c.rotate(aci);
    c.fillStyle = "rgba(0,0,0,.3)"; kutu(c, -6.5, -2.4, 14, 6, 2); c.fill();
    c.fillStyle = taksi ? "#facc15" : renk; kutu(c, -7, -3, 14, 6, 2); c.fill();
    c.fillStyle = "#1e293b"; c.fillRect(1.8, -2.4, 2.2, 4.8); c.fillRect(-4.6, -2.4, 1.6, 4.8);
    if (taksi) { c.fillStyle = "#111"; c.fillRect(-1.2, -1, 2.4, 2); }
    c.restore();
  }

  /** Çiçek tarhı: yeşil yuva üstünde renkli çiçekler (yere göre sabit desen). */
  function cicekCiz(c: CanvasRenderingContext2D, x: number, y: number, en: number, boy: number) {
    c.fillStyle = "#3f6212"; c.beginPath(); c.ellipse(x, y, en, boy, 0, 0, Math.PI * 2); c.fill();
    const renk = ["#f43f5e", "#facc15", "#f8fafc", "#a855f7", "#fb923c"];
    for (let i = 0; i < 9; i++) {
      const t = ((x * 7 + i * 13) % 17) / 17, u = ((x * 3 + i * 11) % 13) / 13;
      c.fillStyle = renk[(((i + Math.round(x)) % renk.length) + renk.length) % renk.length]!;
      c.beginPath(); c.arc(x + (t - 0.5) * en * 1.6, y + (u - 0.5) * boy * 1.4, 0.9, 0, Math.PI * 2); c.fill();
    }
  }
  function giseCiz(c: CanvasRenderingContext2D, gs: OtogarPlani["giseler"][number], acik: number) {
    const dx = Math.cos(gs.aci), dy = Math.sin(gs.aci), rx = -dy, ry = dx;
    // Durma çizgisi
    c.strokeStyle = "rgba(255,255,255,.8)"; c.lineWidth = 1.2; c.beginPath();
    c.moveTo(gs.x - rx * 10 - dx * 3, gs.y - ry * 10 - dy * 3); c.lineTo(gs.x + rx * 10 - dx * 3, gs.y + ry * 10 - dy * 3); c.stroke();
    // Kulübe (sağda) ve önünde çiçeklik
    const kx = gs.x + rx * 17, ky = gs.y + ry * 17;
    c.save(); c.translate(kx, ky); c.rotate(gs.aci);
    c.fillStyle = "rgba(0,0,0,.3)"; c.fillRect(-6, -4, 14, 11);
    c.fillStyle = "#f1f5f9"; c.fillRect(-7, -5, 14, 10);
    c.fillStyle = "#1d4ed8"; c.fillRect(-7, -5, 14, 3);
    c.fillStyle = "#7dd3fc"; c.fillRect(-5, -1, 4, 3); c.fillRect(1, -1, 4, 3);
    c.restore();
    // Yerde GİRİŞ / ÇIKIŞ yazısı (gidiş yönünde okunur)
    const ic = gs.tur === "giris" ? 26 : -26;
    c.save(); c.translate(gs.x + dx * ic, gs.y + dy * ic);
    c.fillStyle = "rgba(255,255,255,.75)"; c.font = "800 6px system-ui"; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText(gs.tur === "giris" ? "GİRİŞ" : "ÇIKIŞ", 0, 0);
    c.restore();
    cicekCiz(c, kx + dx * 12, ky + dy * 12, 5, 3);
    cicekCiz(c, gs.x - rx * 17, gs.y - ry * 17, 5, 3);
    // Bariyer kolu: direkten şeridin karşısına
    const px = gs.x + rx * 11, py = gs.y + ry * 11, boy = 22 * Math.cos(acik * Math.PI * 0.47);
    c.fillStyle = "#334155"; c.beginPath(); c.arc(px, py, 1.6, 0, Math.PI * 2); c.fill();
    c.lineWidth = 1.8; c.setLineDash([3, 3]);
    c.strokeStyle = "#ef4444"; c.beginPath(); c.moveTo(px, py); c.lineTo(px - rx * boy, py - ry * boy); c.stroke();
    c.strokeStyle = "#f8fafc"; c.lineDashOffset = 3; c.beginPath(); c.moveTo(px, py); c.lineTo(px - rx * boy, py - ry * boy); c.stroke();
    c.setLineDash([]); c.lineDashOffset = 0;
  }

  function kare3d(): import("./otogar3d").Kare {
    const otobusler: import("./otogar3d").Otobus3D[] = [];
    const kisiler: import("./otogar3d").Kisi3D[] = [];
    const kisi = (k: Kisi, yuruyor: boolean) => kisiler.push({ x: k.x, y: k.y, aci: k.aci, renk: k.renk, yuruyor, adim: k.adim });
    for (const g of gorseller.values()) {
      for (const k of g.bekleyen) kisi(k, false);
      for (const k of g.hareketli) kisi(k, true);
      const f = firma(g.o.firmaId);
      if (!f) continue;
      let x: number, y: number, aci: number;
      if (g.faz === "park" || !g.yol) { const pk = parkYeri(g.pr); x = pk.merkez.x; y = pk.merkez.y; aci = pk.aci; }
      else ({ x, y, aci } = yolNoktasi(g.yol, g.m));
      const bagaj = g.faz === "park" && ((g.o.hal === "kalkacak" && g.o.dk > 6) || (g.o.hal === "geldi" && g.o.dk < 10));
      otobusler.push({ id: g.o.seferId, x, y, aci, renk: f.kimlik.renk, serit: f.kimlik.serit, harf: firmaBasHarfleri(f), benim: f.id === firmaId, fren: g.frenTut > 0 || (g.faz === "geliyor" && g.v < 25), geri: g.faz === "geri", bagaj, tip: otobusTipi(g.o.otobusId) });
    }
    lottakiler().forEach(({ b, i }) => {
      const f = firma(b.firmaId), y = plan.bekleme.yerler[i]!;
      if (f) otobusler.push({ id: "bekle:" + b.id, x: y.x, y: y.y, aci: y.aci, renk: f.kimlik.renk, serit: f.kimlik.serit, harf: firmaBasHarfleri(f), benim: f.id === firmaId, fren: false, geri: false, bagaj: false, tip: b.tip });
    });
    for (const k of yayalar) kisi(k, true);
    for (const k of meydandakiler) kisi(k, true);
    // Esnaf ve taksiciler de 3D'de birer kişi
    for (const sm of esnaf.simit) kisiler.push({ x: sm.satici.x, y: sm.satici.y, aci: sm.aci, renk: "#f8fafc", yuruyor: false, adim: 0 });
    for (const cy of esnaf.cayci) { const q = cayciNoktasi(cy, performance.now()); kisiler.push({ x: q.x, y: q.y, aci: q.aci, renk: "#e5e7eb", yuruyor: true, adim: performance.now() / 160 }); }
    for (const tk of esnaf.taksi) for (const sr of tk.surucu) kisiler.push({ x: sr.x, y: sr.y, aci: 0, renk: "#1f2937", yuruyor: false, adim: 0 });
    for (const tm of esnaf.temizlik) { const q = temizlikciNoktasi(tm, performance.now()); kisiler.push({ x: q.x, y: q.y, aci: q.aci, renk: "#f97316", yuruyor: !q.supuruyor, adim: q.adim }); }
    const arabalar = arabalar_.map((a) => ({ x: a.x, y: plan.yol.y + (a.yon === 1 ? 8 : -8), aci: a.yon === 1 ? 0 : Math.PI, renk: a.taksi ? "#facc15" : a.renk }));
    const tabelalar: import("./otogar3d").Tabela3D[] = [];
    for (const g of gorseller.values()) {
      if (g.faz !== "park" || g.o.hal !== "kalkacak") continue;
      const ad = (world.sehirler[g.o.nereye]?.ad ?? "").toLocaleUpperCase("tr");
      const son = g.o.dk <= 5;
      tabelalar.push({ peron: plan.peronlar.indexOf(g.pr), ust: ad.length > 10 ? ad.slice(0, 10) : ad, alt: son ? "SON ÇAĞRI" : saatMetni(g.o.saat), kirmizi: son && Math.floor(performance.now() / 500) % 2 === 1 });
    }
    return { otobusler, kisiler, arabalar, saat: saat2dZorla ?? world.dakika % 1440, giseler: giseAciklik, tabelalar };
  }

  let sonZaman = 0;
  let hizlilik = 1;
  function ciz(zaman: number) {
    if (!tuval || !kap) return;
    const dt = Math.min(0.1, sonZaman ? (zaman - sonZaman) / 1000 : 0);
    sonZaman = zaman;
    const simdi = performance.now();
    // Oyun hızlandırılınca sahnedeki hareketler de hızlanır (en çok 3 kat): sahne saatin gerisinde kalmasın
    const adimSayisi = Math.max(1, Math.min(3, Math.round(hiz)));
    hizlilik = adimSayisi;
    if (anim) for (let adim = 0; adim < adimSayisi; adim++) {
      const hepsi = [...gorseller.values()];
      giseleriGuncelle(dt);
      for (const g of hepsi) {
        gorulenFazlar.add(g.faz);
        // Oyun hızlıyken sefer bitmiş ama otobüs daha ekrana bile girmemişse sahneye hiç girmez (kuyruk birikmesin)
        if (g.gitti && g.faz === "geliyor" && !gorunur(durus(g))) { gorseller.delete(g.o.seferId); continue; }
        if (g.faz !== "park") {
          if (onuKapali(g, hepsi)) { g.v = 0; g.frenTut = 0.3; g.bekleme += dt; }
          else { g.bekleme = 0; ilerlet(g, dt); }
        }
        gorulenFazlar.add(g.faz);
        yolcuAdimi(g, dt, simdi);
      }
      ortamAdimi(dt, simdi);
    }
    if (mod3d && r3d) { r3d.kare(kare3d()); return; }
    const Wc = kap.clientWidth, Hc = kap.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (tuval.width !== Math.round(Wc * dpr) || tuval.height !== Math.round(Hc * dpr)) { tuval.width = Math.round(Wc * dpr); tuval.height = Math.round(Hc * dpr); }
    const c = tuval.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = "#56624a"; c.fillRect(0, 0, Wc, Hc);
    const s = Math.min(Wc / plan.W, Hc / plan.H) * zum;
    const ox = (Wc - plan.W * s) / 2 + kx, oy = (Hc - plan.H * s) / 2 + ky;
    c.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
    // Çevre: beton zemin ve çim şeritler
    c.fillStyle = "#8b8d84"; c.fillRect(-200, -200, plan.W + 400, plan.H + 400);
    c.fillStyle = "#6b7a55"; c.fillRect(-200, -200, plan.W + 400, 14 + 200);
    // Yol
    const yol = plan.yol;
    c.fillStyle = "#2b2d31"; c.fillRect(-200, yol.y - yol.genislik / 2, plan.W + 400, yol.genislik);
    c.strokeStyle = "#e5e7eb"; c.lineWidth = 1; c.beginPath();
    c.moveTo(-200, yol.y - yol.genislik / 2 + 1.5); c.lineTo(plan.W + 200, yol.y - yol.genislik / 2 + 1.5);
    c.moveTo(-200, yol.y + yol.genislik / 2 - 1.5); c.lineTo(plan.W + 200, yol.y + yol.genislik / 2 - 1.5); c.stroke();
    c.strokeStyle = "#facc15"; c.setLineDash([10, 8]); c.beginPath(); c.moveTo(-200, yol.y); c.lineTo(plan.W + 200, yol.y); c.stroke(); c.setLineDash([]);
    c.fillStyle = "#6b7a55"; c.fillRect(-200, yol.y + yol.genislik / 2, plan.W + 400, 200);
    // Yolun altındaki çim şeritte çiçek tarhları (ağaçların arasında)
    for (let x = 33; x < plan.W; x += 46) cicekCiz(c, x, yol.y + yol.genislik / 2 + 10, 9, 4);
    for (let x = 10; x < plan.W; x += 46) agacCiz(c, x, yol.y + yol.genislik / 2 + 9, 6);
    // Avlu: çimen, bordürlü asfalt yollar, meydan, taksi yolu, şerit çizgileri
    const katmanVar = zeminKatmani(c, s * dpr);
    // Yolun üst kenarında kaldırım ve bordür (gişe ağızlarında açık)
    {
      const ust = yol.y - yol.genislik / 2;
      const acik = kaldirimAcikliklari(plan);
      let bas = -200;
      const parca = (x0: number, x1: number) => {
        if (x1 <= x0) return;
        c.fillStyle = "#d6d3cb"; c.fillRect(x0, ust - 8, x1 - x0, 8);
        c.fillStyle = "#9ca3af"; c.fillRect(x0, ust - 1.2, x1 - x0, 1.2);
        // Kaldırım üstünde küçük çiçeklikler
        for (let x = Math.ceil((x0 + 20) / 60) * 60; x < x1 - 16; x += 60) cicekCiz(c, x, ust - 4, 7, 2.6);
      };
      for (const x of acik) { parca(bas, x - 22); bas = x + 22; }
      parca(bas, plan.W + 200);
    }
    // Bekleme alanı: çizgili park yerleri ve yazı
    cokgen(c, plan.bekleme.alan); c.fillStyle = "#34373d"; c.fill();
    c.strokeStyle = "rgba(255,255,255,.7)"; c.lineWidth = 0.8; c.beginPath();
    for (const y of plan.bekleme.yerler) { const xx = y.x - (OTOBUS_EN + 7) / 2; c.moveTo(xx, y.y - OTOBUS_BOY / 2 - 3); c.lineTo(xx, y.y + OTOBUS_BOY / 2 + 3); }
    const sonYer = plan.bekleme.yerler[plan.bekleme.yerler.length - 1];
    if (sonYer) { const xx = sonYer.x + (OTOBUS_EN + 7) / 2; c.moveTo(xx, sonYer.y - OTOBUS_BOY / 2 - 3); c.lineTo(xx, sonYer.y + OTOBUS_BOY / 2 + 3); }
    c.stroke();
    // Peron çizgileri ve numaraları
    for (const p of plan.peronlar) {
      const tx = -p.n.y, ty = p.n.x, u = OTOBUS_BOY + 8, yarim = 10.5;
      c.strokeStyle = "rgba(255,255,255,.75)"; c.lineWidth = 0.9; c.beginPath();
      for (const sg of [-1, 1]) { c.moveTo(p.c.x + tx * yarim * sg, p.c.y + ty * yarim * sg); c.lineTo(p.c.x + tx * yarim * sg + p.n.x * u, p.c.y + ty * yarim * sg + p.n.y * u); }
      c.stroke();
      // Peron numarası: koyu yuvarlak üstünde sarı (küçük ekranda da okunsun)
      const nx = p.c.x + p.n.x * (u + 7), ny = p.c.y + p.n.y * (u + 7);
      c.fillStyle = "rgba(15,23,42,.75)"; c.beginPath(); c.arc(nx, ny, 5.6, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#facc15"; c.font = "800 8px system-ui"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(String(p.no), nx, ny + 0.4);
    }
    // Süsler: havuz, cami, taksi
    for (const su of plan.susler) {
      if (su.tur === "havuz") {
        c.fillStyle = "#b7c4a6"; c.beginPath(); c.arc(su.x, su.y, su.r + 8, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#7dd3fc"; c.beginPath(); c.arc(su.x, su.y, su.r, 0, Math.PI * 2); c.fill();
        // Su akışı: ortadaki fıskiyeden dışa yayılan halkalar ve havuzda yavaşça dönen parıltılar
        c.lineWidth = 0.8;
        for (let i = 0; i < 2; i++) {
          const f = ((zaman / 1800 + i / 2) % 1);
          c.strokeStyle = `rgba(255,255,255,${0.55 * (1 - f)})`; c.beginPath(); c.arc(su.x, su.y, su.r * (0.15 + 0.8 * f), 0, Math.PI * 2); c.stroke();
        }
        c.strokeStyle = "rgba(240,249,255,.5)"; c.lineWidth = 0.6;
        for (let i = 0; i < 4; i++) {
          const a = zaman / 4000 + i * 1.57, rr = su.r * (0.45 + 0.12 * (i % 3));
          c.beginPath(); c.arc(su.x, su.y, rr, a, a + 0.5); c.stroke();
        }
        c.fillStyle = "rgba(255,255,255,.8)"; c.beginPath(); c.arc(su.x, su.y, 1.2, 0, Math.PI * 2); c.fill();
      } else if (su.tur === "cami") {
        const r = su.r;
        c.fillStyle = "#6b7a55"; c.fillRect(su.x - r * 1.6, su.y - r * 1.6, r * 3.2, r * 3.2);
        c.fillStyle = "#d6d3cb"; c.fillRect(su.x - r * 1.1, su.y - r * 1.1, r * 2.2, r * 2.2);
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
          c.fillStyle = "#8aa0ad"; c.beginPath(); c.arc(su.x + a * r * 0.75, su.y + b * r * 0.75, r * 0.28, 0, Math.PI * 2); c.fill();
        }
        const gr = c.createRadialGradient(su.x - r * 0.3, su.y - r * 0.3, r * 0.1, su.x, su.y, r * 0.8);
        gr.addColorStop(0, "#cbd5e1"); gr.addColorStop(1, "#64748b");
        c.fillStyle = gr; c.beginPath(); c.arc(su.x, su.y, r * 0.8, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#f8fafc"; c.beginPath(); c.arc(su.x, su.y, r * 0.08, 0, Math.PI * 2); c.fill();
        // Minare ve gölgesi
        const mx = su.x + r * 1.35, my = su.y - r * 1.35;
        c.strokeStyle = "rgba(0,0,0,.3)"; c.lineWidth = 3; c.beginPath(); c.moveTo(mx, my); c.lineTo(mx + r * 1.4, my + r * 1.8); c.stroke();
        c.fillStyle = "#e5e7eb"; c.beginPath(); c.arc(mx, my, 3, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#64748b"; c.beginPath(); c.arc(mx, my, 1.4, 0, Math.PI * 2); c.fill();
      } else if (su.tur === "taksi") { /* taksi durağı esnafCiz içinde, üstte çizilir */
      }
      else if (su.tur === "otopark") {
        c.fillStyle = "#4b4e55"; c.fillRect(su.x - su.r, su.y - su.r * 0.55, su.r * 2, su.r * 1.1);
        c.strokeStyle = "rgba(255,255,255,.5)"; c.lineWidth = 0.6; c.beginPath();
        for (let x = su.x - su.r + 8; x < su.x + su.r; x += 8) { c.moveTo(x, su.y - su.r * 0.55); c.lineTo(x, su.y - 4); c.moveTo(x, su.y + 4); c.lineTo(x, su.y + su.r * 0.55); }
        c.stroke();
        const renk = ["#e5e7eb", "#111827", "#dc2626", "#2563eb", "#9ca3af", "#facc15"];
        let i = 0;
        for (let x = su.x - su.r + 12; x < su.x + su.r; x += 8) for (const yy of [su.y - su.r * 0.3, su.y + su.r * 0.3]) { if ((i++ * 7) % 5 < 3) { c.fillStyle = renk[i % renk.length]!; c.fillRect(x - 3, yy - 6, 6, 12); } }
      } else if (su.tur === "kubbe") {
        const r = su.r;
        c.fillStyle = "#d6d3cb"; c.beginPath(); c.arc(su.x, su.y, r * 1.25, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#94a3b8"; c.beginPath(); c.arc(su.x, su.y, r, 0, Math.PI * 2); c.fill();
        c.strokeStyle = "#e2e8f0"; c.lineWidth = 0.8; c.beginPath();
        for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; c.moveTo(su.x, su.y); c.lineTo(su.x + Math.cos(a) * r, su.y + Math.sin(a) * r); }
        for (const f of [0.35, 0.7]) { c.moveTo(su.x + r * f, su.y); c.arc(su.x, su.y, r * f, 0, Math.PI * 2); }
        c.stroke();
      }
    }
    // Kaldırım
    for (const k of plan.kaldirimlar) {
      cokgen(c, k); c.fillStyle = "#c8c3b8"; c.fill();
      c.strokeStyle = "#f5f5f4"; c.lineWidth = 1.2; c.stroke();
    }
    // Bekleyen ve yürüyen yolcular (saçağın altında)
    for (const g of gorseller.values()) {
      for (const k of g.bekleyen) kisiCiz(c, k, false);
      for (const k of g.hareketli) kisiCiz(c, k, true);
    }
    for (const k of yayalar) kisiCiz(c, k, true);
    for (const k of meydandakiler) kisiCiz(c, k, true);
    // Otobüsler
    for (const g of gorseller.values()) {
      const f = firma(g.o.firmaId);
      if (!f) continue;
      let x: number, y: number, aci: number;
      if (g.faz === "park" || !g.yol) { const pk = parkYeri(g.pr); x = pk.merkez.x; y = pk.merkez.y; aci = pk.aci; }
      else ({ x, y, aci } = yolNoktasi(g.yol, g.m));
      const bagaj = g.faz === "park" && ((g.o.hal === "kalkacak" && g.o.dk > 6) || (g.o.hal === "geldi" && g.o.dk < 10));
      otobusCiz(c, x, y, aci, f.kimlik.renk, f.kimlik.serit, firmaBasHarfleri(f), f.id === firmaId,
        { fren: g.frenTut > 0 || (g.faz === "geliyor" && g.v < 25), geri: g.faz === "geri", sinyal: g.faz === "geri" || (g.faz === "gidiyor" && g.m < 70), bagaj }, zaman, otobusTipi(g.o.otobusId));
      // Bagajcı ve valizler
      if (bagaj) {
        const { bagaj: b } = kapiNoktalari(g.pr);
        c.fillStyle = "#7c2d12"; c.fillRect(b.x - 2, b.y - 2, 2.4, 1.8); c.fillStyle = "#1e3a8a"; c.fillRect(b.x + 0.8, b.y - 0.6, 2.2, 1.6);
        kisiCiz(c, { x: b.x + g.pr.n.x * 3, y: b.y + g.pr.n.y * 3, yol: [], hiz: 0, renk: "#f97316", bagaj: false, sonra: "bekle", aci: Math.atan2(g.pr.n.y, g.pr.n.x), adim: zaman / 200 }, true);
      }
    }
    // Bekleme alanındaki boş otobüsler
    lottakiler().forEach(({ b, i }) => {
      const f = firma(b.firmaId), y = plan.bekleme.yerler[i]!;
      if (f) otobusCiz(c, y.x, y.y, y.aci, f.kimlik.renk, f.kimlik.serit, firmaBasHarfleri(f), f.id === firmaId, { fren: false, geri: false, sinyal: false, bagaj: false }, zaman, b.tip);
    });
    // Gişeler: kulübe ve bariyer kolu (yukarı kalkınca kuşbakışı kısalır)
    plan.giseler.forEach((gs, i) => giseCiz(c, gs, giseAciklik[i] ?? 0));
    // Yoldaki arabalar
    for (const a of arabalar) arabaCiz(c, a.x, yol.y + (a.yon === 1 ? 8 : -8), a.yon === 1 ? 0 : Math.PI, a.renk, a.taksi);
    // Bina çatısı
    for (const b of plan.binalar) {
      c.save(); c.translate(3, 4); cokgen(c, b); c.fillStyle = "rgba(0,0,0,.28)"; c.fill(); c.restore();
      cokgen(c, b); c.fillStyle = plan.catiRenk ?? "#dedad2"; c.fill();
      c.save(); cokgen(c, b); c.clip(); c.strokeStyle = plan.catiRenk ? "rgba(0,0,0,.12)" : "#c9c3b8"; c.lineWidth = 14; c.stroke(); c.restore();
      cokgen(c, b); c.strokeStyle = "#8b857c"; c.lineWidth = 2; c.stroke();
    }
    for (const q of catiSusleri) {
      if (q.tur === "klima") { c.fillStyle = "rgba(0,0,0,.2)"; c.fillRect(q.x - 4, q.y - 2, 9, 7); c.fillStyle = "#a8a29e"; c.fillRect(q.x - 5, q.y - 3, 9, 7); c.fillStyle = "#57534e"; c.beginPath(); c.arc(q.x - 0.5, q.y + 0.5, 2.3, 0, Math.PI * 2); c.fill(); }
      else {
        c.fillStyle = "#7fa9c4"; c.fillRect(q.x - 10, q.y - 7, 20, 14);
        c.fillStyle = "rgba(255,255,255,.35)"; c.fillRect(q.x - 10, q.y - 7, 20, 3);
        c.strokeStyle = "#5b7f97"; c.lineWidth = 0.6; c.beginPath();
        for (let i = -5; i <= 5; i += 5) { c.moveTo(q.x + i, q.y - 7); c.lineTo(q.x + i, q.y + 7); }
        c.stroke();
      }
    }
    // Çatıdaki otogar adı
    c.save(); c.translate(plan.tabela.x, plan.tabela.y); c.rotate(plan.tabela.aci);
    c.font = `900 ${plan.tabela.boy}px system-ui`; c.textAlign = "center"; c.textBaseline = "middle";
    const ad = sehir.ad.toLocaleUpperCase("tr") + " OTOGARI";
    if (plan.catiRenk) {
      // Renkli çatıda yazı okunsun: 3D'deki gibi açık renkli tabela levhası
      const gen = c.measureText(ad).width + plan.tabela.boy * 1.2, yuk = plan.tabela.boy * 1.5;
      c.fillStyle = "rgba(0,0,0,.3)"; c.beginPath(); c.roundRect(-gen / 2 + 1.5, -yuk / 2 + 2, gen, yuk, 3); c.fill();
      c.fillStyle = "#f8fafc"; c.beginPath(); c.roundRect(-gen / 2, -yuk / 2, gen, yuk, 3); c.fill();
    } else { c.fillStyle = "rgba(0,0,0,.25)"; c.fillText(ad, 1, 1.5); }
    c.fillStyle = "#b91c1c"; c.fillText(ad, 0, 0);
    c.restore();
    // Saçak: kaldırımın üstünde yarı saydam (altındaki yolcular görünür)
    for (const k of plan.kaldirimlar) { cokgen(c, k); c.fillStyle = "rgba(241,245,249,.28)"; c.fill(); }
    // Ağaçlar en üstte
    for (const su of plan.susler) if (su.tur === "agac") agacCiz(c, su.x, su.y, su.r);
    if (!katmanVar) for (const a of zemin.agaclar) agacCiz(c, a.x, a.y, a.r);
    for (const b of zemin.bayraklar) bayrakDirek(c, b.x, b.y, b.boy, zaman);
    // Aydınlatma direkleri (gece yanar, ışığı gece katmanında)
    for (const l of zemin.lambalar) { c.fillStyle = "rgba(0,0,0,.3)"; c.beginPath(); c.arc(l.x + 1, l.y + 1, 1.6, 0, Math.PI * 2); c.fill(); c.fillStyle = "#94a3b8"; c.beginPath(); c.arc(l.x, l.y, 1.5, 0, Math.PI * 2); c.fill(); }
    // Esnaf ve taksi durağı çatının ve saçağın üstünde: yoksa görünmüyorlardı
    esnafCiz(c, zaman);
    const saatK = ((saat2dZorla ?? world.dakika % 1440) / 60) % 24;
    if (saatK > 6.5 && saatK < 19.5) kuslarCiz(c, zaman);
    // Gece: sahne kararır, peron ve kaldırım lambaları yanar, otobüs farları yanar (3D'deki gün eğrisiyle aynı)
    const saat = ((saat2dZorla ?? world.dakika % 1440) / 60) % 24;
    const gun = Math.max(0, Math.min(1, (Math.sin(((saat - 6) / 12) * Math.PI) + 0.25) / 0.6));
    if (gun < 0.98) {
      const gece = 1 - gun;
      c.fillStyle = `rgba(8,14,40,${0.42 * gece})`; c.fillRect(-300, -300, plan.W + 600, plan.H + 600);
      c.save(); c.globalCompositeOperation = "lighter";
      const lamba = (x: number, y: number, r: number, a: number) => {
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255,214,140,${a * gece})`); g.addColorStop(1, "rgba(255,214,140,0)");
        c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
      };
      for (const p of plan.peronlar) lamba(p.c.x + p.n.x * 6, p.c.y + p.n.y * 6, 26, 0.32);
      for (const gs of plan.giseler) lamba(gs.x, gs.y, 30, 0.35);
      // Bekleme alanının ortasında direk lambaları
      { const al = plan.bekleme.alan, yy = (al[0]!.y + al[2]!.y) / 2; for (let x = 60; x < plan.W - 30; x += 110) lamba(x, yy, 40, 0.3); }
      for (const l of zemin.lambalar) lamba(l.x, l.y, 30, 0.42);
      // Cadde lambaları ve meydan
      // (gişe ağzında ve taksi cebinde direk olmaz)
      const acik = kaldirimAcikliklari(plan);
      for (let x = 33; x < plan.W; x += 92) if (!acik.some((a) => Math.abs(a - x) < 24)) lamba(x, plan.yol.y - plan.yol.genislik / 2 - 3, 34, 0.4);
      for (const m of plan.meydanlar ?? []) {
        // Dikdörtgen meydanda köşelerden içeride, eğri meydanda kenar boyunca
        if (m.length <= 6) { const xs = m.map((q) => q.x), ys = m.map((q) => q.y), x0 = Math.min(...xs) + 8, x1 = Math.max(...xs) - 8, y0 = Math.min(...ys) + 6, y1 = Math.max(...ys) - 6; for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) lamba(x!, y!, 20, 0.3); }
        else for (const q of m.filter((_, i) => i % 6 === 0)) lamba(q.x, q.y, 24, 0.3);
      }
      // Otobüslerin iç ışığı: gece de rengi ve yeri seçilsin
      for (const g of gorseller.values()) {
        const d = durus(g);
        c.save(); c.translate(d.x, d.y); c.rotate(d.aci);
        c.fillStyle = `rgba(255,240,210,${0.22 * gece})`; c.fillRect(-OTOBUS_BOY / 2, -OTOBUS_EN / 2, OTOBUS_BOY, OTOBUS_EN);
        c.restore();
      }
      for (const g of gorseller.values()) {
        if (g.faz === "park" || !g.yol) continue;
        const { x, y, aci } = yolNoktasi(g.yol, g.m);
        const yon = g.faz === "geri" ? aci + Math.PI : aci;
        const fx = x + Math.cos(yon) * (OTOBUS_BOY / 2 + 10), fy = y + Math.sin(yon) * (OTOBUS_BOY / 2 + 10);
        const fg = c.createRadialGradient(fx, fy, 0, fx, fy, 16);
        fg.addColorStop(0, `rgba(255,250,220,${0.4 * gece})`); fg.addColorStop(1, "rgba(255,250,220,0)");
        c.fillStyle = fg; c.fillRect(fx - 16, fy - 16, 32, 32);
      }
      c.restore();
    }
    // Peron LED tabelaları: kalkacak otobüsün istikameti ve saati, kaldırımda yanıp sönmeden kayar gibi
    c.textAlign = "center"; c.textBaseline = "middle";
    for (const g of gorseller.values()) {
      if (g.faz !== "park" || g.o.hal !== "kalkacak") continue;
      const p = g.pr;
      const lx = p.c.x - p.n.x * 4.5, ly = p.c.y - p.n.y * 4.5;
      const ad = (world.sehirler[g.o.nereye]?.ad ?? "").toLocaleUpperCase("tr");
      // Tabela hep yatay durur (yan duvardaki peronlarda da okunsun); kaldırımın biraz dışına taşar
      c.save(); c.translate(lx - p.n.x * (Math.abs(p.n.x) > 0.6 ? 8 : 0), ly);
      c.fillStyle = "#0b0f19"; c.fillRect(-12, -3.6, 24, 7.2);
      c.strokeStyle = "#475569"; c.lineWidth = 0.5; c.strokeRect(-12, -3.6, 24, 7.2);
      c.fillStyle = g.o.dk <= 5 ? (Math.floor(zaman / 500) % 2 ? "#f87171" : "#fbbf24") : "#fbbf24";
      c.font = "700 3.4px ui-monospace, monospace";
      c.fillText(ad.length > 9 ? ad.slice(0, 9) : ad, 0, -1.2);
      c.fillText(g.o.dk <= 5 ? "SON ÇAĞRI" : saatMetni(g.o.saat), 0, 2.1);
      c.restore();
    }
  }
  let saat2dZorla: number | null = null;

  $effect(() => {
    let id = 0, son = 0;
    const aralik = ayar.pil ? 1000 / 20 : 1000 / 50;
    const dongu = (t: number) => {
      id = requestAnimationFrame(dongu);
      if (t - son < aralik) return;
      son = t;
      ciz(t);
    };
    id = requestAnimationFrame(dongu);
    const durdur = ortamSesi();
    const korna = setInterval(() => { if (Math.random() < 0.15 && !anonsSuruyor()) ses.korna(); }, 12000);
    (window as unknown as { __otogar: unknown }).__otogar = { detay: () => [...gorseller.values()].filter((g) => g.faz !== "park").map((g) => ({ p: g.pr.no, faz: g.faz, m: Math.round(g.m), boy: Math.round(g.yol?.boy ?? 0), v: Math.round(g.v), sira: g.sira, bek: Math.round(g.bekleme), gitti: g.gitti, h: g.hareketli.length, ...durus(g) })), ictice: () => { const h = [...gorseller.values()]; const out: string[] = []; for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) if (gorunur(durus(h[i]!)) && gorunur(durus(h[j]!)) && carpisir(durus(h[i]!), durus(h[j]!))) out.push(`${h[i]!.faz}${h[i]!.pr.no}(m${Math.round(h[i]!.m)},b${Math.round(h[i]!.bekleme)},s${h[i]!.sira},x${Math.round(durus(h[i]!).x)},y${Math.round(durus(h[i]!).y)})-${h[j]!.faz}${h[j]!.pr.no}(m${Math.round(h[j]!.m)},b${Math.round(h[j]!.bekleme)},s${h[j]!.sira},x${Math.round(durus(h[j]!).x)},y${Math.round(durus(h[j]!).y)})`); return out; }, saat3d: (dk: number | null) => { if (r3d) r3d.saatZorla = dk; }, saat2d: (dk: number | null) => { saat2dZorla = dk; }, kamera3d: (x: number, y: number, uzak: number, yon: number, egim: number) => { if (r3d) { r3d.sigdi = true; r3d.hedef.set(x, 0, y); r3d.uzak = uzak; r3d.yon = yon; r3d.egim = egim; } }, fazlar: () => [...gorulenFazlar], zum: () => zum, plan: () => plan, bekleyen: () => bekleyenler.map((b) => b.firmaId), gorseller: () => [...gorseller.values()].map((g) => ({ seferId: g.o.seferId, faz: g.faz, hal: g.o.hal, bekleyen: g.bekleyen.length, hareketli: g.hareketli.length, binen: g.binen, inen: g.inen })) };
    return () => { cancelAnimationFrame(id); durdur(); clearInterval(korna); speechSynthesis?.cancel?.(); };
  });
</script>

<div class="sahne" role="dialog" aria-label={`${sehir.ad} otogarı`}>
  <div class="ust">
    <div class="ad"><strong>{kart?.simge} {sehir.otogarAdi}</strong>
    <span>{BOY_AD[otogarBoyu(sehir)]} · {TIP_AD[otogarTipi(sehir)]} · {n} peron</span></div>
    <div class="oyunSaati" aria-label="Oyun saati">{surum, `G${Math.floor(world.dakika / 1440) + 1} ${saatMetni(world.dakika % 1440)}`}</div>
    <button aria-label="Otogarı kapat" onclick={onKapat}>✕</button>
  </div>
  <div class="tuval" bind:this={kap}>
    <canvas bind:this={tuval} class:gizli={mod3d && !!r3d} aria-label="Otogar peronları" onpointerdown={pDown} onpointermove={pMove} onpointerup={pUp} onpointercancel={pUp} onwheel={teker}></canvas>
    <canvas bind:this={tuval3d} class:gizli={!mod3d} aria-label="Otogar 3D" onpointerdown={pDown} onpointermove={pMove} onpointerup={pUp} onpointercancel={pUp} onwheel={teker}></canvas>
    <button class="mod" aria-label={mod3d ? "2D görünüme geç" : "3D görünüme geç"} onclick={modDegis}>{mod3d ? "2D" : "3D"}{yukleniyor3d ? "…" : ""}</button>
    <div class="bekleme" aria-label="Bekleme alanı">🅿️ Bekleme alanı: {lotSayi.ben || lotSayi.geliyor || lotSayi.rakip ? `${lotSayi.ben ? `${lotSayi.ben} otobüsün` : "senin otobüsün yok"}${lotSayi.geliyor ? ` · ${lotSayi.geliyor} geliyor` : ""}${lotSayi.rakip ? ` · ${lotSayi.rakip} rakip` : ""}` : "boş"}</div>
    <div class="ipucu">{mod3d ? "Kaydır · iki parmakla yakınlaştır, çevir, eğ · çift dokun" : "İki parmakla yakınlaştır · çift dokun"}</div>
  </div>
  <div class="tablo" aria-label="Kalkış tablosu">
    <div class="baslik"><span class="yer">KALKIŞLAR</span><span class="durum">DURUM</span><span class="peron">PERON</span></div>
    {#each tablo as k (k.seferId)}
      {@const f = firma(k.firmaId)}
      <div class="satir" class:benim={k.firmaId === firmaId}>
        <span class="saat">{saatMetni(k.saat)}</span>
        {#if f}<Logo kimlik={f.kimlik} harfler={firmaBasHarfleri(f)} boy={16} />{/if}
        <span class="yer">{world.sehirler[k.nereye]?.ad}</span>
        <span class="durum {k.pano.tur}" class:hareketli={anim}>{k.pano.metin.toLocaleUpperCase("tr")}</span>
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
  .ust .ad { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .ust span { opacity: .75; font-size: 12px; }
  .ust .oyunSaati { font: 700 15px/1 ui-monospace, Menlo, monospace; color: #fbbf24; background: #000; border: 1px solid #374151; border-radius: 6px; padding: 6px 8px; white-space: nowrap; }
  .ust button { width: 36px; height: 36px; padding: 0; font-size: 18px; }
  .tuval { flex: 1; position: relative; min-height: 0; overflow: hidden; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
  canvas.gizli { visibility: hidden; }
  .mod { position: absolute; left: 6px; top: 6px; width: 44px; height: 36px; padding: 0; font-weight: 800; z-index: 2; }
  .bekleme { position: absolute; left: 56px; top: 10px; font-size: 12px; font-weight: 600; color: #fff; background: rgba(15,23,42,.72); padding: 4px 8px; border-radius: 8px; pointer-events: none; z-index: 2; }
  .ipucu { position: absolute; right: 6px; bottom: 4px; font-size: 10px; color: #fff; opacity: .55; pointer-events: none; }
  .tablo { background: #0b0b0b; color: #fbbf24; font-family: ui-monospace, monospace; font-size: 12px; padding: 4px 8px; max-height: 28%; overflow-y: auto; }
  .baslik { display: flex; align-items: baseline; gap: 6px; color: #f9fafb; font-weight: 700; letter-spacing: 2px; }
  .baslik .durum, .baslik .peron { font-size: 10px; letter-spacing: 0; color: #9ca3af; }
  .satir { display: flex; align-items: center; gap: 6px; padding: 1px 0; }
  .satir.benim { color: #4ade80; }
  .yer { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .durum { flex: none; width: 94px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .peron { flex: none; width: 34px; text-align: right; }
  .satir .durum { font-weight: 700; }
  .zamaninda { color: #4ade80; }
  .binis { color: #fde047; }
  .sonCagri { color: #fb923c; }
  .rotar { color: #f87171; }
  .sonCagri.hareketli { animation: yanson 1s steps(1) infinite; }
  @keyframes yanson { 60% { opacity: .2; } }
  @media (prefers-reduced-motion: reduce) { .sonCagri.hareketli { animation: none; } }
  .satir.bos { opacity: .6; }
</style>
