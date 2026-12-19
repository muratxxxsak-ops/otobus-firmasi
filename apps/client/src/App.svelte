<script lang="ts">
  import { balance, busType, type BusTypeId, type FuelType, type IkramId } from "@otobus/data";
  import {
    adaylar, applyCommand, bakimBilgisi, calisanlar, createWorld, formatZaman, giseTahmini, otobusFiyati, otobusMusaitlik,
    step, subeFiyati, type Command, type SpeedRule, type World,
  } from "@otobus/sim-core";
  import MapView from "./MapView.svelte";
  import { kaydet, sil, yukle } from "./save";
  import { SURUM } from "./surum";

  const tl = (n: number) => `${Math.round(n).toLocaleString("tr-TR")} ₺`;
  const sureYaz = (dk: number) => `${Math.floor(dk / 60)} sa ${dk % 60} dk`;

  let world: World | null = $state.raw(yukle());
  let surum = $state(0); // her adımda artar; arayüz bu sayede yenilenir
  let hiz = $state(1);
  let sekme: "sefer" | "filo" | "personel" | "sube" | "seferler" | "kasa" | "menu" = $state("sefer");
  let acikOtobus = $state("");
  let ikram: IkramId = $state("su");
  const KATEGORI: Record<string, string> = {
    bilet: "Bilet satışı", iade: "İadeler", "otobus-alim": "Otobüs alımı", "sube-acilis": "Şube açılışı", yakit: "Yakıt, aşınma, yol",
    personel: "Maaşlar", bakim: "Bakım", "yol-ucreti": "Yol ücreti", ikram: "İkram", eklenti: "Eklentiler", odul: "Ödüller", diger: "Diğer",
  };
  const yildiz = (n: number) => "★".repeat(Math.round(n)) + "☆".repeat(5 - Math.round(n));
  let mesaj = $state("");
  let mesajTuru: "hata" | "bilgi" = $state("hata");

  // Başlangıç ekranı
  let firmaAdi = $state("");
  let ilkSube = $state("42");

  // Sefer planlama
  let duraklar: string[] = $state([]);
  let seciliOtobus = $state("");
  let kalkisSaat = $state(6);
  let hizKurali: SpeedRule = $state("normal");

  // Otobüs alma
  let yeniTip: BusTypeId = $state("2+2");
  let yeniYakit: FuelType = $state("dizel");
  let ikinciEl = $state(true);
  let teslimSehir = $state("");

  const benimId = $derived(world?.firmalar.find((f) => f.insan)?.id ?? "");
  // Dünya yerinde değiştiği için her türetilmiş değer yeni bir kopya döndürür; yoksa Svelte değişikliği görmez.
  const ben = $derived.by(() => { surum; const f = world?.firmalar.find((x) => x.id === benimId); return f ? { ...f, ledger: { ...f.ledger, toplam: { ...f.ledger.toplam } } } : undefined; });
  const seferlerim = $derived.by(() => { surum; return (world?.seferler ?? []).filter((t) => t.firmaId === benimId).reverse().slice(0, 30).map((t) => ({ ...t, adet: t.biletler.length })); });
  const otobuslerim = $derived.by(() => { surum; return (world?.otobusler.filter((b) => b.firmaId === benimId) ?? []).map((b) => ({ ...b })); });
  const personelim = $derived.by(() => { surum; return world ? calisanlar(world, benimId).map((p) => ({ ...p })) : []; });
  const ilan = $derived.by(() => { surum; return world ? adaylar(world).map((p) => ({ ...p })).sort((a, b) => b.yildiz - a.yildiz) : []; });
  const haberler = $derived.by(() => { surum; return (world?.haberler ?? []).slice(0, 6).map((h) => ({ ...h })); });
  const kisi = (id?: string) => (id ? world?.personel.find((p) => p.id === id) : undefined);
  const sehirListesi = $derived(world ? Object.values(world.sehirler).sort((a, b) => a.ad.localeCompare(b.ad, "tr")) : []);

  function komut(c: Command): boolean {
    if (!world) return false;
    const r = applyCommand(world, c);
    mesaj = r.ok ? "" : r.hata;
    mesajTuru = r.ok ? "bilgi" : "hata";
    surum++;
    kaydet(world);
    return r.ok;
  }

  function oyunuKur() {
    const w = createWorld(Math.floor(Math.random() * 2 ** 31));
    const r = applyCommand(w, { tip: "firmaKur", ad: firmaAdi || "Benim Turizm", insan: true, ilkSube });
    if (!r.ok) { mesaj = r.hata; return; }
    world = w;
    teslimSehir = ilkSube;
    kaydet(w);
  }

  function yeniOyun() {
    if (!confirmYeni) { confirmYeni = true; return; }
    sil(); world = null; confirmYeni = false; sekme = "sefer"; duraklar = []; seciliOtobus = ""; mesaj = ""; hiz = 1;
  }
  let confirmYeni = $state(false);

  // Oyun döngüsü: 1x hızda saniyede 1 oyun dakikası
  $effect(() => {
    if (!world || hiz === 0) return;
    const w = world;
    let sayac = 0;
    const id = setInterval(() => {
      step(w);
      surum++;
      if (++sayac % 15 === 0) kaydet(w);
    }, 1000 / hiz);
    return () => clearInterval(id);
  });

  // Sefer önizlemesi
  const onizleme = $derived.by(() => {
    surum;
    if (!world || duraklar.length < 2) return null;
    return giseTahmini(world, { firmaId: benimId, otobusId: seciliOtobus, duraklar, kalkisDk: kalkisDakikasi(), hiz: hizKurali, ikram });
  });
  const seciliHostesVar = $derived.by(() => { surum; return !!world?.otobusler.find((b) => b.id === seciliOtobus)?.hostesId; });

  function kalkisDakikasi(): number {
    if (!world) return 0;
    return world.dakika + kalkisSaat * 60;
  }

  function sehreDokun(id: string) {
    if (sekme !== "sefer") { sekme = "sefer"; }
    if (duraklar.includes(id)) duraklar = duraklar.filter((x) => x !== id);
    else duraklar = [...duraklar, id];
  }

  function seferAc() {
    if (!world) return;
    if (komut({ tip: "seferAc", firmaId: benimId, otobusId: seciliOtobus, duraklar, kalkisDk: kalkisDakikasi(), hiz: hizKurali, ikram: seciliHostesVar ? ikram : "yok" })) {
      mesaj = "Sefer açıldı, biletler satışta."; mesajTuru = "bilgi";
      duraklar = [];
    }
  }

  const uygunOtobusler = $derived.by(() => {
    surum;
    if (!world || duraklar.length === 0) return otobuslerim;
    return otobuslerim.filter((b) => otobusMusaitlik(world!, b).sehirId === duraklar[0]);
  });
</script>

{#if !world}
  <main class="baslangic">
    <h1>Otobüs Firması</h1>
    <p>Firmanı kur, ilk yazıhaneni seç. İlk yazıhane ücretsiz, kasanda {tl(balance.baslangic.para)} var.</p>
    <label>Firma adı <input bind:value={firmaAdi} placeholder="Örnek: Kardeşler Turizm" maxlength="30" /></label>
    <label>İlk yazıhane
      <select bind:value={ilkSube}>
        {#each Object.values(createWorld(1).sehirler).filter((c) => !c.yurtDisi).sort((a, b) => a.ad.localeCompare(b.ad, "tr")) as c}
          <option value={c.id}>{c.ad}</option>
        {/each}
      </select>
    </label>
    <button class="primary" onclick={oyunuKur}>Oyuna başla</button>
    {#if mesaj}<p class="hata">{mesaj}</p>{/if}
  </main>
{:else}
  <header>
    <div><strong>{ben?.ad}</strong> <span class="puan" title="Firma puanı">★ {(ben?.puan ?? 3).toFixed(1)}</span><br /><span class="kasa">{tl(ben?.kasa ?? 0)}</span></div>
    <div class="zaman">{(surum, formatZaman(world.dakika))}</div>
    <div class="hizlar">
      {#each [0, 1, 2, 4] as h}
        <button class:aktif={hiz === h} onclick={() => (hiz = h)}>{h === 0 ? "❚❚" : `${h}x`}</button>
      {/each}
      <button aria-label="Menü" class:aktif={sekme === "menu"} onclick={() => { sekme = sekme === "menu" ? "sefer" : "menu"; confirmYeni = false; }}>☰</button>
    </div>
  </header>

  <section class="harita">
    <MapView {world} firmaId={benimId} secili={sekme === "sefer" ? duraklar : []} onSehir={sehreDokun} />
    {#if haberler.length}
      <div class="bant" aria-label="Haber bandı"><div class="kayan">{#each haberler as h}<span>{h.metin}</span>{/each}</div></div>
    {/if}
  </section>

  <nav>
    {#each [["sefer", "Sefer aç"], ["seferler", "Seferler"], ["filo", "Filo"], ["personel", "Personel"], ["sube", "Şubeler"], ["kasa", "Kasa"]] as [k, ad]}
      <button class:aktif={sekme === k} onclick={() => (sekme = k as typeof sekme)}>{ad}</button>
    {/each}
  </nav>

  <section class="panel">
    {#if mesaj}<p class={mesajTuru}>{mesaj}</p>{/if}

    {#if sekme === "sefer"}
      {#if duraklar.length === 0}
        <p>Haritada kalkış şehrine, sonra varış şehrine dokun. Araya şehir eklersen sefer duraklı olur.</p>
      {:else}
        <p class="duraklar">{duraklar.map((id) => world!.sehirler[id]!.ad).join(" → ")}
          <button onclick={() => (duraklar = [])}>Temizle</button></p>
      {/if}
      {#if onizleme}
        <p>{onizleme.tur === "direkt" ? "Direkt" : onizleme.tur === "ekspres" ? "Ekspres" : "Normal (duraklı)"} sefer · {Math.round(onizleme.km)} km · {sureYaz(onizleme.sureDk)}</p>
        {#if seciliOtobus}<p>Gişe tahmini: {onizleme.min}-{onizleme.max} yolcu · uçtan uca bilet {tl(onizleme.fiyat)}</p>{/if}
      {/if}
      <label>Otobüs
        <select bind:value={seciliOtobus}>
          <option value="">Seç</option>
          {#each uygunOtobusler as b}
            <option value={b.id}>{b.id} · {busType(b.tip).ad} · {world.sehirler[otobusMusaitlik(world, b).sehirId]?.ad}{b.soforId ? "" : " · şoför yok"}</option>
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
      <div class="satir">
        <label>Kaç saat sonra kalksın <input type="number" min="1" max="48" bind:value={kalkisSaat} /></label>
        <label>Sürüş
          <select bind:value={hizKurali}><option value="yavas">Yavaş ve dikkatli</option><option value="normal">Normal</option><option value="hizli">Hızlı</option></select>
        </label>
      </div>
      <button class="primary" disabled={duraklar.length < 2 || !seciliOtobus} onclick={seferAc}>Seferi aç</button>

    {:else if sekme === "seferler"}
      {#each seferlerim as t (t.id)}
        <div class="kart">
          <strong>{t.duraklar.map((id) => world!.sehirler[id]!.ad).join(" → ")}</strong>
          <span>{(surum, t.durum === "satista" ? `Satışta · kalkış ${formatZaman(t.kalkisDk)}` : t.durum === "yolda" ? "Yolda" : t.durum === "tamamlandi" ? "Tamamlandı" : "İptal")}</span>
          <span>{t.adet} bilet · gelir {tl(t.gelir)}{t.durum === "tamamlandi" ? ` · gider ${tl(t.gider)}` : ""}</span>
          {#if t.memnuniyet}<span>Yolcu memnuniyeti: <span class="puan">{yildiz(t.memnuniyet)}</span> {t.memnuniyet.toFixed(1)}</span>{/if}
          {#if t.durum === "satista"}<button onclick={() => komut({ tip: "seferIptal", firmaId: benimId, seferId: t.id })}>İptal et (biletler iade)</button>{/if}
        </div>
      {:else}<p>Henüz sefer yok.</p>{/each}

    {:else if sekme === "filo"}
      <p>{otobuslerim.length} / {balance.filo.maxOtobus} otobüs</p>
      {#each otobuslerim as b (b.id)}
        {@const bk = bakimBilgisi(b)}
        <div class="kart">
          <button class="kart-baslik" onclick={() => (acikOtobus = acikOtobus === b.id ? "" : b.id)}>
            <strong>{b.id} · {busType(b.tip).ad}</strong>
            <span>{b.bakimBitisDk ? `Bakımda, ${formatZaman(b.bakimBitisDk)} biter` : `durum %${Math.round(b.durum)}`} · {world.sehirler[b.sehirId]?.ad}</span>
          </button>
          <span>{b.yakit} · {Math.round(b.toplamKm).toLocaleString("tr-TR")} km · şoför {kisi(b.soforId)?.ad ?? "yok"} · host {kisi(b.hostesId)?.ad ?? "yok"}</span>
          {#if b.eklentiler.length}<span>Eklentiler: {b.eklentiler.map((e) => balance.eklentiler.find((x) => x.id === e)?.ad).join(", ")}</span>{/if}
          {#if acikOtobus === b.id}
            {#if !b.bakimBitisDk && bk.kayip >= 1}
              <button onclick={() => komut({ tip: "bakimYap", firmaId: benimId, otobusId: b.id })}>Bakıma al · {tl(bk.ucret)} · {sureYaz(bk.sureDk)}</button>
            {/if}
            {#if b.durum < 60}<p class="ipucu">Durum %60'ın altında: yolcu şikâyet eder, arıza riski artar.</p>{/if}
            <h4>Eklenti tak</h4>
            {#each balance.eklentiler.filter((e) => !b.eklentiler.includes(e.id)) as e}
              <button class="eklenti" onclick={() => komut({ tip: "eklentiTak", firmaId: benimId, otobusId: b.id, eklenti: e.id })}>
                <span>{e.ad} · {tl(e.fiyat)}</span><small>{e.aciklama}</small>
              </button>
            {/each}
          {/if}
        </div>
      {/each}
      <h3>Otobüs al</h3>
      <div class="satir">
        <select bind:value={yeniTip}>{#each balance.filo.tipler as t}<option value={t.id}>{t.ad} ({t.koltuk} koltuk)</option>{/each}</select>
        <select bind:value={yeniYakit}><option value="dizel">Dizel</option><option value="lpg">LPG</option><option value="benzin">Benzin</option></select>
      </div>
      <div class="satir">
        <label><input type="checkbox" bind:checked={ikinciEl} style="width:auto;min-height:auto" /> İkinci el</label>
        <select bind:value={teslimSehir}>{#each ben?.subeler ?? [] as id}<option value={id}>{world.sehirler[id]?.ad}</option>{/each}</select>
      </div>
      <p>Fiyat: {ikinciEl ? `${tl(otobusFiyati(yeniTip, yeniYakit, true, 0.55))} - ${tl(otobusFiyati(yeniTip, yeniYakit, true, 0.7))}` : tl(otobusFiyati(yeniTip, yeniYakit, false))}</p>
      <button class="primary" onclick={() => komut({ tip: "otobusAl", firmaId: benimId, otobusTipi: yeniTip, yakit: yeniYakit, ikinciEl, sehirId: teslimSehir || ben!.subeler[0]! })}>Satın al</button>

    {:else if sekme === "personel"}
      <p>{personelim.length} çalışan · günlük maaş toplamı {tl(personelim.reduce((s, p) => s + p.maas, 0))} (her gün 00:00'da ödenir)</p>
      {#each personelim as p (p.id)}
        <div class="kart">
          <strong>{p.ad} · {p.rol === "sofor" ? "Şoför" : "Host/hostes"} <span class="puan">{yildiz(p.yildiz)}</span></strong>
          <span>Maaş {tl(p.maas)}/gün · moral %{Math.round(p.moral)}{p.moral < 30 ? " · yorgun, istifa edebilir" : ""}</span>
          <div class="satir">
            <select value={p.otobusId ?? ""} onchange={(e) => komut({ tip: "personelAta", firmaId: benimId, personelId: p.id, otobusId: (e.currentTarget as HTMLSelectElement).value || null })}>
              <option value="">Boşta</option>
              {#each otobuslerim as b}<option value={b.id}>{b.id} · {busType(b.tip).ad}</option>{/each}
            </select>
            <button onclick={() => komut({ tip: "personelCikar", firmaId: benimId, personelId: p.id })}>İşten çıkar</button>
          </div>
        </div>
      {/each}
      <h3>İş ilanı</h3>
      <p class="ipucu">Tecrübeli şoför ve hostes yolcu memnuniyetini artırır ama maaşı yüksektir. Adayların yarısı her gün başka iş bulur.</p>
      {#each ilan as p (p.id)}
        <div class="kart satir">
          <span><strong>{p.ad}</strong><br />{p.rol === "sofor" ? "Şoför" : "Host/hostes"} <span class="puan">{yildiz(p.yildiz)}</span> · {tl(p.maas)}/gün</span>
          <button onclick={() => komut({ tip: "personelAl", firmaId: benimId, personelId: p.id })}>İşe al</button>
        </div>
      {/each}

    {:else if sekme === "sube"}
      <p>Şubeler: {(ben?.subeler ?? []).map((id) => world!.sehirler[id]?.ad).join(", ")}</p>
      <label>Yeni şube
        <select bind:value={teslimSehir}>
          {#each sehirListesi.filter((c) => !ben?.subeler.includes(c.id)) as c}<option value={c.id}>{c.ad} · {tl(subeFiyati(world, ben!, c))}</option>{/each}
        </select>
      </label>
      <button class="primary" onclick={() => komut({ tip: "subeAc", firmaId: benimId, sehirId: teslimSehir })}>Şube aç</button>

    {:else if sekme === "kasa"}
      {#each Object.entries(ben?.ledger.toplam ?? {}) as [k, v]}<div class="satir"><span>{KATEGORI[k] ?? k}</span><span>{tl(v ?? 0)}</span></div>{/each}
      <p>Taşınan yolcu: {ben?.tasinanYolcu}</p>
      <h3>Firma puanı <span class="puan">{yildiz(ben?.puan ?? 3)}</span> {(ben?.puan ?? 3).toFixed(2)}</h3>
      <p class="ipucu">Puan yolcunun seni seçmesini etkiler. Konforlu otobüs, ikram, iyi personel ve makul fiyat puanı yükseltir.</p>
      {#each (ben?.yorumlar ?? []).slice(0, 10) as y}
        <div class="kart"><span class="puan">{yildiz(y.yildiz)}</span><span>“{y.metin}”</span></div>
      {:else}<p>Henüz yorum yok. İlk seferin varınca yolcular yorum bırakır.</p>{/each}

    {:else if sekme === "menu"}
      <h3>Menü</h3>
      <p class="surum">Sürüm: {SURUM}</p>
      <p>Oyun her dakika telefona kaydediliyor. Oyunu bitirip baştan başlamak istersen aşağıdaki düğmeyi kullan.</p>
      <button class:tehlike={confirmYeni} onclick={yeniOyun}>{confirmYeni ? "Emin misin? Firma ve kayıt silinecek. Silmek için tekrar dokun" : "Oyunu sonlandır ve sil"}</button>
      {#if confirmYeni}<button onclick={() => (confirmYeni = false)}>Vazgeç</button>{/if}
    {/if}
  </section>
{/if}

<style>
  .baslangic { padding: 24px; display: flex; flex-direction: column; gap: 14px; max-width: 480px; margin: auto; }
  label { display: flex; flex-direction: column; gap: 4px; font-size: 14px; color: #94a3b8; flex: 1; }
  header { display: flex; justify-content: space-between; align-items: center; padding: calc(env(safe-area-inset-top) + 6px) 10px 6px; gap: 8px; background: #111827; }
  .kasa { color: #fbbf24; font-weight: 600; white-space: nowrap; }
  .zaman { font-variant-numeric: tabular-nums; font-size: 14px; }
  .hizlar { display: flex; gap: 4px; }
  .hizlar button { padding: 0 8px; min-width: 40px; }
  .aktif { background: #f59e0b !important; color: #111827 !important; }
  .harita { flex: 1 1 45%; min-height: 200px; }
  nav { display: flex; overflow-x: auto; gap: 4px; padding: 6px; background: #111827; }
  nav button { flex: 1 0 auto; }
  .panel { flex: 1 1 40%; overflow-y: auto; padding: 10px 12px calc(env(safe-area-inset-bottom) + 12px); display: flex; flex-direction: column; gap: 10px; }
  .satir { display: flex; gap: 8px; justify-content: space-between; align-items: flex-end; }
  .kart { display: flex; flex-direction: column; gap: 4px; padding: 10px; border-radius: 10px; background: #1e293b; font-size: 14px; }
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
  .bant { position: absolute; left: 0; right: 0; bottom: 0; background: rgba(17, 24, 39, 0.85); color: #fde68a; font-size: 13px; overflow: hidden; white-space: nowrap; padding: 4px 0; pointer-events: none; }
  .kayan { display: inline-block; padding-left: 100%; animation: kay 40s linear infinite; }
  .kayan span { margin-right: 48px; }
  .kayan span::before { content: "● "; color: #f59e0b; }
  @keyframes kay { from { transform: translateX(0); } to { transform: translateX(-100%); } }
</style>
