import { expect, test, devices } from "@playwright/test";
import type { Page } from "@playwright/test";

/** Haritanın yüklenmesini bekler ve bir şehrin ekrandaki konumunu verir. */
async function sehirNoktasi(page: Page, lon: number, lat: number) {
  await page.waitForFunction(() => (window as any).__haritaHazir === true, null, { timeout: 30_000 });
  // Sekme değişince harita boyutu değişir: kabın boyu ile haritanın boyu eşitlenene kadar bekle
  await page.waitForFunction(() => { const m = (window as any).__harita; const c = m.getContainer(); return Math.abs(m.getCanvas().clientHeight - c.clientHeight) < 2; }, null, { timeout: 5_000 });
  await page.waitForTimeout(150);
  return page.evaluate(([lo, la]) => { const p = (window as any).__harita.project([lo, la]); return { x: p.x, y: p.y }; }, [lon, lat]);
}
async function zoom(page: Page): Promise<number> { return page.evaluate(() => (window as any).__harita.getZoom()); }

test.use({ ...devices["iPhone 13"], browserName: "chromium", launchOptions: { executablePath: "/usr/bin/google-chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

test.setTimeout(90_000);
test("firma kur, otobüs al, sefer aç, sefer tamamlanınca para gelsin", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Test Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await expect(page.getByText("Test Turizm")).toBeVisible();
  await expect(page.locator(".kasa")).toHaveText("300.000 ₺");

  // Filo: ikinci el otobüs al
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();
  await expect(page.getByText("1 / 81 otobüs")).toBeVisible();
  // Kasa düşmüş olmalı (ikinci el 2+2: 77.000-98.000 ₺)
  const kasa = Number((await page.locator(".kasa").innerText()).replace(/[^0-9]/g, ""));
  expect(kasa).toBeGreaterThan(300_000 - 98_000 - 1);
  expect(kasa).toBeLessThan(300_000 - 77_000 + 1);

  // Sefer: İstanbul → Ankara (seçimi uygulamanın kendi fonksiyonuyla değil, haritaya dokunarak)
  await page.getByRole("button", { name: "Sefer aç" }).click();
  const harita = page.locator("div.harita");
  await harita.click({ position: await sehirNoktasi(page, 28.98, 41.01) });
  await harita.click({ position: await sehirNoktasi(page, 32.86, 39.93) });
  await expect(page.locator(".duraklar")).toContainText("İstanbul → Ankara");

  // Yakınlaştır düğmesi çalışır; yakınlaşmış haritada şehre dokunmak yine doğru şehri seçer
  const z0 = await zoom(page);
  await page.getByRole("button", { name: "Yakınlaştır" }).click();
  await expect.poll(() => zoom(page)).toBeGreaterThan(z0 + 0.5);
  await page.waitForFunction(() => !(window as any).__harita.isMoving());
  await harita.click({ position: await sehirNoktasi(page, 32.86, 39.93) });
  await expect(page.locator(".duraklar")).not.toContainText("Ankara");
  await harita.click({ position: await sehirNoktasi(page, 32.86, 39.93) });
  await expect(page.locator(".duraklar")).toContainText("İstanbul → Ankara");
  await page.getByRole("button", { name: "Türkiye'ye dön" }).click();
  await page.locator("label", { hasText: "Otobüs" }).locator("select").selectOption({ index: 1 });
  await expect(page.getByText(/Gişe tahmini: \d+-\d+ yolcu/)).toBeVisible();
  await page.getByRole("button", { name: "Seferi aç" }).click();
  await expect(page.getByText(/sefer(i)? açıldı/i)).toBeVisible();
  await page.screenshot({ path: "e2e/sonuc-sefer.png" });

  // Zamanı hızlandırmak için 4x ve sefer listesine bak
  await page.getByRole("button", { name: "4x" }).click();
  await page.getByRole("button", { name: "Seferler" }).click();
  await expect(page.getByText(/Satışta|Yolda/).first()).toBeVisible();
  // 4x hızda saniyede 4 oyun dakikası: kalkışa 6 saat var, ~30 sn içinde bilet satılmalı
  await expect(page.locator(".kart").first()).toContainText(/[1-9]\d* bilet/, { timeout: 40_000 });
  await page.screenshot({ path: "e2e/sonuc-seferler.png" });

  // Kayıt: sayfa yenilenince oyun devam eder
  await page.reload();
  await expect(page.getByText("Test Turizm")).toBeVisible();
  expect(hatalar).toEqual([]);
});

test("uzaklaştır ve Türkiye'ye dön düğmeleri çalışır", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await sehirNoktasi(page, 32.86, 39.93);
  const z0 = await zoom(page);
  await page.getByRole("button", { name: "Uzaklaştır" }).click();
  await expect.poll(() => zoom(page)).toBeLessThan(z0 - 0.5);
  await page.getByRole("button", { name: "Türkiye'ye dön" }).click();
  await expect.poll(() => zoom(page)).toBeCloseTo(z0, 0);
});

test("menüden oyun sonlandırılıp silinir, yeni oyun başlar", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Eski Turizm");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await expect(page.locator("header").getByText("Eski Turizm")).toBeVisible();
  await page.getByRole("button", { name: "Menü" }).click();
  await page.getByRole("button", { name: "Oyunu sonlandır ve sil" }).click();
  // Tek dokunuş silmez, onay ister
  await page.getByRole("button", { name: "Vazgeç" }).click();
  await expect(page.locator("header").getByText("Eski Turizm")).toBeVisible();
  await page.getByRole("button", { name: "Oyunu sonlandır ve sil" }).click();
  await page.getByRole("button", { name: /Emin misin/ }).click();
  await expect(page.getByRole("button", { name: "Oyuna başla" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Oyuna başla" })).toBeVisible();
});

test("yoldaki otobüs ve hattı gerçek karayolunu izler", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Yol Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();
  await page.getByRole("button", { name: "Sefer aç" }).click();
  const harita = page.locator("div.harita");
  await harita.click({ position: await sehirNoktasi(page, 28.98, 41.01) });
  await harita.click({ position: await sehirNoktasi(page, 32.86, 39.93) });
  await page.locator("label", { hasText: "Otobüs" }).locator("select").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Seferi aç" }).click();
  await expect(page.getByText(/sefer(i)? açıldı/i)).toBeVisible();
  // Beklememek için kayıttaki kalkış saatini hemen sonraya çek
  await page.evaluate(() => {
    const k = "otobus-firmasi-kayit-v1";
    const w = JSON.parse(localStorage.getItem(k)!);
    const t = w.seferler[0];
    const fark = t.kalkisDk - (w.dakika + 3);
    t.kalkisDk -= fark;
    for (const b of t.biletler ?? []) if (typeof b.dk === "number") b.dk = Math.min(b.dk, w.dakika);
    localStorage.setItem(k, JSON.stringify(w)); localStorage.setItem("otobus-firmasi-kayit-zaman", String(Date.now())); (window as any).__kayitKilit = true;
  });
  await page.reload();
  await page.getByRole("button", { name: "4x" }).click();
  await page.waitForFunction(() => (window as any).__haritaHazir === true, null, { timeout: 30_000 });
  await page.waitForFunction(() => {
    const m = (window as any).__harita;
    const d = m.getSource("otobusler")?.serialize().data;
    return d?.features?.length === 1;
  }, null, { timeout: 30_000 });
  await page.waitForTimeout(8000);
  const { otobus, hat } = await page.evaluate(() => {
    const m = (window as any).__harita;
    return { otobus: m.getSource("otobusler").serialize().data.features[0].geometry.coordinates, hat: m.getSource("hatlar").serialize().data.features[0].geometry.coordinates };
  });
  // Hat düz çizgi değil, yol boyunca yüzlerce nokta
  expect(hat.length).toBeGreaterThan(100);
  // Otobüs hat çizgisinin üstünde (en yakın hat noktasına 1 km'den yakın)
  const enYakin = Math.min(...hat.map(([x, y]: number[]) => Math.hypot((x! - otobus[0]) * 76, (y! - otobus[1]) * 111)));
  expect(enYakin).toBeLessThan(1);
  // Otobüs, İstanbul-Ankara kuş uçuşu doğrusundan belirgin şekilde sapabilir; ama Türkiye içinde ve iki şehir arasında
  expect(otobus[0]).toBeGreaterThan(28.5);
  expect(otobus[0]).toBeLessThan(33);
  await page.evaluate(([lo, la]) => (window as any).__harita.jumpTo({ center: [lo, la], zoom: 12 }), otobus);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: "e2e/sonuc-yolda.png" });
});

test("personel al, hostes ata, eklenti tak, ikramlı sefer aç", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Ekip Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();

  // Personel: 3 şoförle başlanır, iş ilanından hostes alınır ve boştaki otobüse atanır
  await page.getByRole("button", { name: "Personel" }).click();
  await expect(page.getByText(/^3 çalışan/)).toBeVisible();
  await page.getByRole("tab", { name: /İş ilanı/ }).click();
  const hostesKart = page.locator(".kart", { hasText: "Host/hostes" }).filter({ has: page.getByRole("button", { name: "İşe al" }) }).first();
  await hostesKart.getByRole("button", { name: "İşe al" }).click();
  await expect(page.getByRole("tab", { name: "Çalışanlar (4)" })).toBeVisible();
  await page.getByRole("tab", { name: /Çalışanlar/ }).click();

  // Filo: otobüsü aç, klima tak
  await page.getByRole("button", { name: "Filo" }).click();
  await page.locator(".kart-baslik").first().click();
  const kasa0 = Number((await page.locator(".kasa").innerText()).replace(/[^0-9]/g, ""));
  await page.getByRole("button", { name: /Klima/ }).click();
  await expect(page.getByText("Eklentiler: Klima")).toBeVisible();
  const kasa1 = Number((await page.locator(".kasa").innerText()).replace(/[^0-9]/g, ""));
  expect(kasa0 - kasa1).toBe(8000);

  // Sefer: hostes olduğu için ikram seçilebilir
  await page.getByRole("button", { name: "Sefer aç" }).click();
  const harita = page.locator("div.harita");
  await harita.click({ position: await sehirNoktasi(page, 28.98, 41.01) });
  await harita.click({ position: await sehirNoktasi(page, 32.86, 39.93) });
  await page.locator("label", { hasText: "Otobüs" }).locator("select").selectOption({ index: 1 });
  await expect(page.locator(".ekip")).toContainText("Host:");
  await expect(page.locator(".ekip")).not.toContainText("Host: yok");
  const ikram = page.locator("label", { hasText: "İkram" }).locator("select");
  await expect(ikram).toBeEnabled();
  await ikram.selectOption("yemek");
  await page.getByRole("button", { name: "Seferi aç" }).click();
  await expect(page.getByText(/sefer(i)? açıldı/i)).toBeVisible();

  // Kasa sekmesinde puan ve yorum alanı
  await page.getByRole("button", { name: "Kasa" }).click();
  await expect(page.getByText(/Firma puanı/)).toBeVisible();
  await page.screenshot({ path: "e2e/sonuc-personel.png" });
  expect(hatalar).toEqual([]);
});

test("gidiş-dönüş ve tekrarlı hat açılır, olay kartı seçilebilir", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Hat Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();
  await page.getByRole("button", { name: "Sefer aç" }).click();
  const harita = page.locator("div.harita");
  await harita.click({ position: await sehirNoktasi(page, 28.98, 41.01) });
  await harita.click({ position: await sehirNoktasi(page, 32.509, 37.95) });
  await expect(page.locator(".duraklar")).toContainText("İstanbul → Konya");
  await page.locator("label", { hasText: "Otobüs" }).locator("select").selectOption({ index: 1 });
  // Konya'da şube yok: tek yön seçilemez
  const donus = page.getByRole("combobox", { name: "Dönüş türü" });
  await expect(donus.locator("option[value=tek]")).toHaveAttribute("disabled", "");
  await donus.selectOption("hat");
  await expect(page.getByLabel("Sefer planı")).toContainText("Konya");
  await expect(page.getByLabel("Sefer planı")).toContainText("Dönüş");
  await page.getByLabel("Sefer planı").screenshot({ path: "e2e/sonuc-plan.png" });
  await page.getByRole("button", { name: "Seferi aç" }).click();
  await expect(page.getByText(/Hat açıldı/)).toBeVisible();
  await page.getByRole("button", { name: "Seferler" }).click();
  await expect(page.getByText(/İstanbul ⇄ Konya/)).toBeVisible();
  const hatKarti = page.getByLabel("Tekrarlı hat");
  // Otobüsün kartında gidiş ve dönüş tek satır; satıra dokununca ayrıntı açılır
  await expect(hatKarti.locator(".sefer", { hasText: "Konya → İstanbul" })).toBeVisible();
  const gidis = hatKarti.locator(".sefer", { hasText: "İstanbul → Konya" });
  await gidis.locator(".sefer-satir").click();
  await expect(gidis).toContainText(/Kalkış Gün 1, \d\d:\d\d · tahmini varış Gün/);
  await expect(gidis).toContainText(/bilet [\d.]+ ₺/);
  await hatKarti.screenshot({ path: "e2e/sonuc-hat-kart.png" });

  // Olay kartı: kaydı düzenleyip yoldaki sefere kart ekle
  await page.evaluate(() => {
    const k = "otobus-firmasi-kayit-v1";
    const w = JSON.parse(localStorage.getItem(k)!);
    const t = w.seferler[0];
    for (const id of ["Cx", "Cy"]) w.kartlar.push({ id, firmaId: t.firmaId, seferId: t.id, tur: "kapanma", baslik: "Yol kapandı", metin: "Deneme", secenekler: [{ id: "bekle", ad: "Bekle", aciklama: "" }, { id: "sap", ad: "Alternatif yoldan sap", aciklama: "" }], varsayilan: "bekle", sonDk: w.dakika + 500 });
    localStorage.setItem(k, JSON.stringify(w)); localStorage.setItem("otobus-firmasi-kayit-zaman", String(Date.now())); (window as any).__kayitKilit = true;
  });
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Yol kapandı" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Yol kapandı" })).toContainText("1 karar daha bekliyor");
  // "Bunu bir daha sorma": seçim kaydedilir, bekleyen aynı tür kart da kapanır
  await page.getByLabel("Bunu bir daha sorma").check();
  await page.getByRole("dialog").screenshot({ path: "e2e/sonuc-oto-karar.png" });
  await page.getByRole("button", { name: /Alternatif yoldan sap/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.screenshot({ path: "e2e/sonuc-hat.png" });
  await page.getByRole("button", { name: "Menü" }).click();
  await expect(page.getByLabel("Otomatik karar: Yol kapandı")).toHaveValue("sap");
  await expect(page.getByLabel("Otomatik karar: Mola zamanı")).toHaveValue("ver");
  await page.getByLabel("Otomatik karar: Yol kapandı").selectOption("");
  await expect(page.getByLabel("Otomatik karar: Yol kapandı")).toHaveValue("");
  await page.getByLabel("Otomatik kararlar").screenshot({ path: "e2e/sonuc-oto-kararlar.png" });
  expect(hatalar).toEqual([]);
});

test("rakip firmalar sefer açar ve sıralamada görünür", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Rekabet Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("5");
  await page.getByLabel("Rakiplerin zorluğu").selectOption("zor");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("button", { name: "4x" }).click();
  await page.waitForTimeout(12_000);
  await page.getByRole("button", { name: "Kasa" }).click();
  await expect(page.locator(".satir.benim")).toContainText("Rekabet Turizm");
  await expect(page.getByText(/^[1-6]\. /)).toHaveCount(6);
  const rakipSefer = await page.evaluate(() => {
    const k = "otobus-firmasi-kayit-v1";
    const w = JSON.parse(localStorage.getItem(k)!);
    return w.seferler.filter((t: { firmaId: string }) => w.firmalar.find((f: { id: string; insan: boolean }) => f.id === t.firmaId && !f.insan)).length;
  });
  expect(rakipSefer).toBeGreaterThan(0);
  expect(hatalar).toEqual([]);
});

test("görev listesi açılır, günlük görev değiştirilir", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Görev Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("button", { name: "Görevler" }).click();
  await expect(page.getByText("Bugünün görevleri")).toBeVisible();
  await expect(page.getByText("Başarımlar")).toBeVisible();
  await expect(page.getByText("İlk seferini tamamla")).toBeVisible();
  await page.getByRole("button", { name: /Bu görevi değiştir/ }).first().click();
  await expect(page.getByRole("button", { name: /Bu görevi değiştir/ })).toHaveCount(0);
  await page.screenshot({ path: "e2e/sonuc-gorev.png" });
});

test("otobüslerin plakası var, boştakiler ayrı görünür, boştaki otobüse sefer ayarlanır", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Kardeşler Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();
  await page.getByRole("tab", { name: "Otobüs al" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();
  await expect(page.getByRole("tab", { name: "Otobüslerim (2)" })).toBeVisible();
  await expect(page.locator(".plaka").first()).toHaveText("34 KT 101");
  await expect(page.getByRole("button", { name: "🟡 Boşta 2" })).toBeVisible();
  // Birinciye sefer ayarla: Sefer aç ekranına geçer, otobüs ve kalkış şehri seçili gelir
  await page.getByLabel("Otobüs 34 KT 101").getByRole("button", { name: /Sefer ayarla/ }).click();
  await expect(page.locator(".duraklar")).toContainText("İstanbul");
  await expect(page.locator("label", { hasText: "Otobüs" }).locator("select")).toHaveValue(/.+/);
  await page.locator("div.harita").click({ position: await sehirNoktasi(page, 32.86, 39.93) });
  await page.getByRole("button", { name: "Seferi aç" }).click();
  await expect(page.getByText(/açıldı/)).toBeVisible();
  await page.getByRole("button", { name: "Filo" }).click();
  await expect(page.getByRole("button", { name: "🟡 Boşta 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "🟢 Çalışıyor 1" })).toBeVisible();
  await page.getByRole("button", { name: "🟡 Boşta 1" }).click();
  await expect(page.locator(".plaka")).toHaveText(["34 KT 102"]);
  await page.screenshot({ path: "e2e/sonuc-filo.png" });
  expect(hatalar).toEqual([]);
});

test("şoförsüz otobüs ayrı görünür; otobüse Filo'dan şoför atanır", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Ekip Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();
  // Şoförü boşa al: otobüs şoförsüz kalır
  await page.getByRole("button", { name: "Personel" }).click();
  await page.getByLabel(/^Çalışan /).filter({ has: page.locator("span.plaka", { hasText: "34 ET 101" }) }).getByLabel("Otobüse ata").selectOption("");
  await expect(page.getByRole("button", { name: "🟡 Boşta 3" })).toBeVisible();
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "⚠️ Şoförsüz 1" }).click();
  const kart = page.getByLabel("Otobüs 34 ET 101");
  await expect(kart).toContainText("Şoför yok");
  await kart.locator(".kart-baslik").click();
  await kart.getByLabel("Şoför ata").selectOption({ index: 1 });
  await expect(page.getByRole("button", { name: "⚠️ Şoförsüz 0" })).toBeVisible();
  await page.getByRole("button", { name: "Hepsi 1" }).click();
  await expect(kart).not.toContainText("Şoför yok");
});

test("borsa: rakip hissesi alınır, kredi çekilir", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Borsa Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("2");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("button", { name: "Borsa" }).click();
  const hisseler = page.getByLabel(/^Hisse /);
  await expect(hisseler).toHaveCount(3);
  await expect(hisseler.first()).toContainText("(sen)");
  // Liste firma değerine göre sıralanır, rakiplerin sırası oyun akarken değişebilir: kartı sırasıyla değil adıyla tut
  const rakip = page.getByLabel((await hisseler.nth(1).getAttribute("aria-label"))!, { exact: true });
  await rakip.locator(".kart-baslik").click();
  await rakip.getByRole("button", { name: "10.000", exact: true }).click();
  await rakip.getByRole("button", { name: "Al", exact: true }).click();
  await expect(rakip).toContainText("Sende 10.000");
  // Hemen satılamaz
  await rakip.getByRole("button", { name: "Sat", exact: true }).click();
  await expect(page.getByText("1 oyun saati dolmadan")).toBeVisible();
  await page.screenshot({ path: "e2e/sonuc-borsa.png" });
  // Kredi
  await page.getByRole("button", { name: "Kasa" }).click();
  await page.getByLabel("Banka").getByRole("button", { name: "+50.000 ₺" }).click();
  await expect(page.getByLabel("Banka")).toContainText("Borç: 50.000 ₺");
  await page.getByLabel("Banka").getByRole("button", { name: "Hepsini öde" }).click();
  await expect(page.getByLabel("Banka")).toContainText("Borç: 0 ₺");
  expect(hatalar).toEqual([]);
});

test("yurt dışı: izin alınır, Sofya seferi açılır, sınırda kimlik kontrolü yapılır", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Sınır Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();
  // İzinsiz sefer açılmaz
  await page.getByRole("button", { name: "Sefer aç" }).click();
  const harita = page.locator("div.harita");
  await sehirNoktasi(page, 0, 0);
  await page.evaluate(() => (window as any).__harita.jumpTo({ center: [26.5, 41.5] }));
  await page.waitForTimeout(500);
  await harita.click({ position: await sehirNoktasi(page, 28.98, 41.01) });
  await harita.click({ position: await sehirNoktasi(page, 23.32, 42.70) });
  await expect(page.locator(".duraklar")).toContainText("İstanbul → Sofya");
  await page.locator("label", { hasText: "Otobüs" }).locator("select").selectOption({ index: 1 });
  await page.getByRole("combobox", { name: "Dönüş türü" }).selectOption("donus");
  await page.getByRole("button", { name: "Seferi aç" }).click();
  await expect(page.getByText(/Uluslararası sefer izni gerekiyor: Bulgaristan/)).toBeVisible();
  // Şubeler: izin al
  await page.getByRole("button", { name: "Şubeler" }).click();
  await page.locator("label", { hasText: "İzin al" }).locator("select").selectOption("Bulgaristan");
  await page.getByRole("button", { name: "İzni al" }).click();
  await expect(page.getByText("İzinler: Bulgaristan")).toBeVisible();
  // Personel ilanında evrak memuru görünür
  await page.getByRole("button", { name: "Personel" }).click();
  await page.getByRole("tab", { name: /İş ilanı/ }).click();
  await expect(page.getByText("Evrak memuru").first()).toBeVisible();
  // Sefer artık açılır
  await page.getByRole("button", { name: "Sefer aç" }).click();
  await expect(page.locator(".duraklar")).toContainText("İstanbul → Sofya");
  await page.locator("label", { hasText: "Otobüs" }).locator("select").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Seferi aç" }).click();
  await expect(page.getByText(/Gidiş ve dönüş seferi açıldı/)).toBeVisible();

  // Sınır kartı: kayda bir kimlik kontrolü ekle (biri sahte belgeli)
  await page.evaluate(() => {
    const k = "otobus-firmasi-kayit-v1";
    const w = JSON.parse(localStorage.getItem(k)!);
    const t = w.seferler[0];
    const y = (ad: string, ek: object = {}) => ({ ad, biletAdi: ad, dogum: "01.01.1990", pasaportBitis: "01.01.2030", vize: "var", foto: "👨", belgeFoto: "👨", ...ek });
    w.kartlar.push({ id: "Ks", firmaId: t.firmaId, seferId: t.id, tur: "sinir", baslik: "Kapıkule sınır kapısı: kimlik kontrolü", metin: "Deneme", secenekler: [{ id: "hepsi", ad: "Hepsini geçir", aciklama: "" }], varsayilan: "hepsi", sonDk: w.dakika + 500,
      sinir: { kapi: "Kapıkule", ulke: "Bulgaristan", bugun: "01.06.2026", yolcular: [y("Ali Kaya"), y("Ayşe Demir", { belgeFoto: "👩", foto: "👵", sorun: "sahte" }), y("Can Ak")] } });
    localStorage.setItem(k, JSON.stringify(w)); localStorage.setItem("otobus-firmasi-kayit-zaman", String(Date.now())); (window as any).__kayitKilit = true;
  });
  await page.reload();
  const kart = page.getByRole("dialog", { name: /kimlik kontrolü/ });
  await expect(kart).toBeVisible();
  await expect(kart.getByRole("button", { name: /^Yolcu / })).toHaveCount(3);
  await kart.getByRole("button", { name: "Yolcu Ayşe Demir" }).click();
  await expect(kart.getByRole("button", { name: "Yolcu Ayşe Demir" })).toContainText("Reddedilecek");
  await kart.screenshot({ path: "e2e/sonuc-sinir.png" });
  await kart.getByRole("button", { name: /Kararı onayla \(1 red\)/ }).click();
  await expect(page.getByText("Kontrol hatasız geçti")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(hatalar).toEqual([]);
});

test("otogar sahnesi, peronlar, şehir kartı, albüm, firma kimliği ve takip", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Peron Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("3");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();
  // Konya seferi, kalkışa yakın: otobüs perona yanaşmış olsun
  await page.getByRole("button", { name: "Sefer aç" }).click();
  const harita = page.locator("div.harita");
  await harita.click({ position: await sehirNoktasi(page, 28.98, 41.01) });
  await harita.click({ position: await sehirNoktasi(page, 32.509, 37.95) });
  await page.locator("label", { hasText: "Otobüs" }).locator("select").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Seferi aç" }).click();
  await expect(page.getByText(/seferi açıldı/)).toBeVisible();
  await page.evaluate(() => {
    const k = "otobus-firmasi-kayit-v1";
    const w = JSON.parse(localStorage.getItem(k)!);
    const t = w.seferler.find((s: any) => s.duraklar[0] === "34" && s.firmaId === w.firmalar.find((f: any) => f.insan).id);
    w.dakika = t.kalkisDk - 20;
    localStorage.setItem(k, JSON.stringify(w)); localStorage.setItem("otobus-firmasi-kayit-zaman", String(Date.now())); (window as any).__kayitKilit = true;
  });
  await page.reload();
  // İstanbul otogarına yakınlaş: peronlar haritada görünür
  await page.waitForFunction(() => (window as any).__haritaHazir === true, null, { timeout: 30_000 });
  const ist = await page.evaluate(() => { const w = JSON.parse(localStorage.getItem("otobus-firmasi-kayit-v1")!); return [w.sehirler["34"].lon, w.sehirler["34"].lat]; });
  await page.evaluate((c) => (window as any).__harita.jumpTo({ center: c, zoom: 16.5 }), ist);
  const say = (tur: string) => page.evaluate((t) => (window as any).__harita.querySourceFeatures("peronlar").filter((f: any) => f.properties.tur === t).length, tur);
  await expect.poll(() => say("peron"), { timeout: 15_000 }).toBeGreaterThanOrEqual(22);
  await expect.poll(() => say("otobus"), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await page.screenshot({ path: "e2e/sonuc-peron-harita.png" });
  // Otogar sahnesi
  await page.getByRole("button", { name: /İstanbul otogarı/ }).click();
  const sahne = page.getByRole("dialog", { name: "İstanbul otogarı" });
  await expect(sahne).toBeVisible();
  await expect(sahne).toContainText("peron");
  await expect(sahne.getByLabel("Kalkış tablosu")).toContainText("Konya");
  await page.waitForTimeout(2500);
  await sahne.screenshot({ path: "e2e/sonuc-otogar.png" });
  await sahne.getByRole("button", { name: "Otogarı kapat" }).click();
  await expect(sahne).toHaveCount(0);

  // Şehir kartı: Konya'ya ilk varış
  await page.evaluate(() => {
    const k = "otobus-firmasi-kayit-v1";
    const w = JSON.parse(localStorage.getItem(k)!);
    w.firmalar.find((f: any) => f.insan).ziyaret.push("42");
    localStorage.setItem(k, JSON.stringify(w)); localStorage.setItem("otobus-firmasi-kayit-zaman", String(Date.now())); (window as any).__kayitKilit = true;
  });
  await page.reload();
  const kart = page.getByRole("dialog", { name: "Konya şehir kartı" });
  await expect(kart).toBeVisible();
  await expect(kart).toContainText("Mevlânâ");
  await kart.screenshot({ path: "e2e/sonuc-sehir-karti.png" });
  await kart.getByRole("button", { name: "Albüme ekle" }).click();
  await expect(kart).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Konya şehir kartı" })).toHaveCount(0);

  // Menü: albüm ve kimlik
  await page.getByRole("button", { name: "Menü" }).click();
  await page.getByRole("tab", { name: /Albüm/ }).click();
  await expect(page.getByRole("button", { name: "Konya kartı" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Sofya kartı (kapalı)" })).toBeDisabled();
  await page.getByRole("tab", { name: "Firma kimliği" }).click();
  await page.getByRole("button", { name: "Renk #dc2626" }).click();
  await page.getByRole("button", { name: "Şekil yildiz" }).click();
  await page.getByPlaceholder("Örnek: Yolunuz açık olsun").fill("Hep ileri");
  await page.getByRole("button", { name: "Sloganı kaydet" }).click();
  await expect(page.locator(".kimlik-onizleme")).toContainText("Hep ileri");
  await expect(page.locator(".kimlik-onizleme path")).toHaveAttribute("fill", "#dc2626");
  await page.screenshot({ path: "e2e/sonuc-kimlik.png" });
  await page.getByRole("tab", { name: "Ses" }).click();
  await expect(page.getByRole("button", { name: /Anonsu dene/ })).toBeVisible();
  expect(hatalar).toEqual([]);
});

test("ilk açılış rehberi ilerler; reklam ve sadakat kartı alınır", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Rehber Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  const rehber = page.getByRole("note", { name: "Rehber" });
  await expect(rehber).toContainText("1/6");
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();
  await expect(rehber).toContainText("2/6");
  await rehber.getByRole("button", { name: "Rehberi kapat" }).click();
  await expect(rehber).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("note", { name: "Rehber" })).toHaveCount(0);
  await page.getByRole("button", { name: "Şubeler" }).click();
  await page.getByRole("button", { name: /Billboard as/ }).click();
  await expect(page.getByText("Billboard asıldı.")).toBeVisible();
  await expect(page.getByText(/Süren kampanyalar: İstanbul billboardı/)).toBeVisible();
  await page.getByRole("button", { name: /Sadakat kartı kur/ }).click();
  await expect(page.getByText(/Sadakat kartın var/)).toBeVisible();
  expect(hatalar).toEqual([]);
});

test("yoldaki otobüse eklenti seçilir, varınca takılmak üzere sırada bekler", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Eklenti Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("note", { name: "Rehber" }).getByRole("button", { name: "Rehberi kapat" }).click();
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();
  await page.getByRole("button", { name: "Sefer aç" }).click();
  const harita = page.locator("div.harita");
  await harita.click({ position: await sehirNoktasi(page, 28.98, 41.01) });
  await harita.click({ position: await sehirNoktasi(page, 32.86, 39.93) });
  await page.locator("label", { hasText: "Otobüs" }).locator("select").selectOption({ index: 1 });
  await page.getByRole("combobox", { name: "Dönüş türü" }).selectOption("tek");
  await page.getByRole("button", { name: "Seferi aç" }).click();
  await page.evaluate(() => {
    const k = "otobus-firmasi-kayit-v1";
    const w = JSON.parse(localStorage.getItem(k)!);
    w.dakika = w.seferler[0].kalkisDk - 1;
    localStorage.setItem(k, JSON.stringify(w)); localStorage.setItem("otobus-firmasi-kayit-zaman", String(Date.now())); (window as any).__kayitKilit = true;
  });
  await page.reload();
  await page.getByRole("button", { name: "Filo" }).click();
  await expect(page.locator(".kart-baslik").first()).toContainText(/yolda|Yolda/, { timeout: 15_000 });
  await page.locator(".kart-baslik").first().click();
  await expect(page.getByText("Otobüs yolda: seçtiğin eklentiler otobüs varınca takılır")).toBeVisible();
  await page.locator("button.eklenti", { hasText: "Klima" }).click();
  await expect(page.getByText(/eklenti sıraya alındı/)).toBeVisible();
  await expect(page.locator(".bekleyen-eklenti")).toContainText("Klima");
  await expect(page.locator("button.eklenti", { hasText: "Klima" })).toHaveCount(0);
  await page.locator(".bekleyen-eklenti").getByRole("button", { name: "Vazgeç" }).click();
  await expect(page.locator(".bekleyen-eklenti")).toHaveCount(0);
  expect(hatalar).toEqual([]);
});

test("otogarda otobüs yoldan gelip perona yanaşır, yolcular biner, geri manevrayla çıkıp gider", async ({ page }) => {
  test.setTimeout(200_000);
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Peron Turizm");
  await page.locator("select").first().selectOption("42");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();
  await page.getByRole("button", { name: "Sefer aç" }).click();
  const harita = page.locator("div.harita");
  await harita.click({ position: await sehirNoktasi(page, 32.509, 37.95) });
  await harita.click({ position: await sehirNoktasi(page, 32.86, 39.93) });
  await page.locator("label", { hasText: "Otobüs" }).locator("select").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Seferi aç" }).click();
  await expect(page.getByText(/seferi açıldı/)).toBeVisible();
  // Peron vaktinden 2 dakika önceye al: otobüs sahne açıkken gelsin
  await page.evaluate(() => {
    const k = "otobus-firmasi-kayit-v1";
    const w = JSON.parse(localStorage.getItem(k)!);
    const t = w.seferler.find((s: any) => s.duraklar[0] === "42");
    w.dakika = t.kalkisDk - 75;
    localStorage.setItem(k, JSON.stringify(w)); localStorage.setItem("otobus-firmasi-kayit-zaman", String(Date.now())); (window as any).__kayitKilit = true;
  });
  await page.reload();
  await page.waitForFunction(() => (window as any).__haritaHazir === true, null, { timeout: 30_000 });
  const konya = await page.evaluate(() => { const w = JSON.parse(localStorage.getItem("otobus-firmasi-kayit-v1")!); return [w.sehirler["42"].lon, w.sehirler["42"].lat]; });
  await page.evaluate((c) => (window as any).__harita.jumpTo({ center: c, zoom: 16.5 }), konya);
  // Hareket mantığı 2D'de denenir (test tarayıcısında 3D çizim yavaş, zamanlama kayar); 3D ayrı testte
  await page.evaluate(() => localStorage.setItem("otobus-otogar-3d", "0"));
  await page.getByRole("button", { name: /Konya otogarı/ }).click();
  const sahne = page.getByRole("dialog", { name: "Konya otogarı" });
  await expect(sahne).toContainText("yarım halka");
  expect(await page.evaluate(() => (window as any).__otogar.gorseller().length)).toBe(0);
  // Sahne açıkken oyunu hızlandır (hız düğmeleri sahnenin altında kalıyor); 2x: yavaş makinede de yolcular binmeye yetişsin
  await page.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>(".hizlar button")].find((b) => b.textContent === "2x")!.click());
  // Fazları izle
  const gorulen = new Set<string>();
  let binen = 0, icIce = 0;
  const bas = Date.now();
  while (Date.now() - bas < 110_000 && !(gorulen.has("gidiyor") && gorulen.size >= 4)) {
    const g = await page.evaluate(() => (window as any).__otogar.gorseller());
    for (const x of g) { gorulen.add(x.faz); binen = Math.max(binen, x.binen); }
    icIce = Math.max(icIce, (await page.evaluate(() => (window as any).__otogar.ictice())).length);
    for (const f of await page.evaluate(() => (window as any).__otogar.fazlar())) gorulen.add(f);
    if (gorulen.has("geliyor") && gorulen.size === 1) await sahne.screenshot({ path: "e2e/sonuc-otogar-gelis.png" });
    await page.waitForTimeout(150);
  }
  expect([...gorulen].sort()).toEqual(["geliyor", "geri", "gidiyor", "park"]);
  expect(binen).toBeGreaterThan(0);
  // Otobüsler birbirinin içinden geçmez
  expect(icIce).toBe(0);
  await sahne.screenshot({ path: "e2e/sonuc-otogar-cikis.png" });
  expect(hatalar).toEqual([]);
});

test("adetli otobüs alımı, toplu eklenti ve otobüs otobüs sefer listesi", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Toplu Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("tab", { name: "Otobüs al" }).click();
  await page.getByRole("group", { name: "Adet" }).getByRole("button", { name: "3", exact: true }).click();
  // İkinci el fiyatı rastgele: 3 pahalı otobüs kasayı eklentiye yetmeyecek kadar azaltabilir, 2 alınır
  await page.getByRole("group", { name: "Adet" }).getByRole("button", { name: "Bir azalt" }).click();
  await page.getByRole("button", { name: "2 otobüs satın al" }).click();
  await expect(page.getByText("2 otobüs alındı")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Otobüslerim (2)" })).toBeVisible();
  // Toplu eklenti: klima üçüne birden
  await page.getByRole("tab", { name: "Toplu eklenti" }).click();
  await page.getByLabel("Toplu eklenti").selectOption("klima");
  await page.getByRole("button", { name: /Hepsini seç \(2\)/ }).click();
  const kasa0 = Number((await page.locator(".kasa").innerText()).replace(/[^0-9]/g, ""));
  await page.getByRole("button", { name: /2 otobüse tak/ }).click();
  await expect(page.getByText(/Klima: 2 otobüse takıldı/)).toBeVisible();
  const kasa1 = Number((await page.locator(".kasa").innerText()).replace(/[^0-9]/g, ""));
  expect(kasa0 - kasa1).toBe(2 * 8_000);
  await expect(page.getByText("Bütün otobüslerinde Klima var.")).toBeVisible();
  await page.screenshot({ path: "e2e/sonuc-toplu.png" });
  // İki otobüse sefer aç: Seferler'de her otobüs tek kart
  for (const i of [1, 2]) {
    await page.getByRole("button", { name: "Sefer aç" }).click();
    const harita = page.locator("div.harita");
    await harita.click({ position: await sehirNoktasi(page, 28.98, 41.01) });
    await harita.click({ position: await sehirNoktasi(page, 32.86, 39.93) });
    await page.locator("label", { hasText: "Otobüs" }).locator("select").selectOption({ index: i });
    await page.getByRole("button", { name: "Seferi aç" }).click();
    await expect(page.getByText(/seferi açıldı|Hat açıldı/)).toBeVisible();
  }
  await page.getByRole("button", { name: "Seferler" }).click();
  await expect(page.getByRole("tab", { name: /Açık seferler \(2 otobüs\)/ })).toBeVisible();
  const kartlar = page.locator(".kart.grup");
  await expect(kartlar).toHaveCount(2);
  // Kapalı kart: seferler görünmez; dokununca açılır
  await expect(kartlar.first().locator(".sefer")).toHaveCount(0);
  await kartlar.first().locator(".kart-baslik").click();
  await expect(kartlar.first().locator(".sefer").first()).toBeVisible();
  await page.screenshot({ path: "e2e/sonuc-seferler-grup.png" });
  expect(hatalar).toEqual([]);
});

test("ilçeler yakınlaşınca görünür, ilçeye sefer açılır, ilçe ilk yazıhane olabilir", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("İlçe Turizm");
  const ilk = page.locator("select").first();
  await expect(ilk.locator("option", { hasText: "Alanya (Antalya)" })).toHaveCount(1);
  await ilk.selectOption("7");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();
  await page.getByRole("button", { name: "Sefer aç" }).click();
  const harita = page.locator("div.harita");
  // Uzaktan ilçeler görünmez
  await page.waitForFunction(() => (window as any).__haritaHazir === true, null, { timeout: 30_000 });
  await page.evaluate(() => (window as any).__harita.jumpTo({ center: [31.3, 36.8], zoom: 5 }));
  await page.waitForTimeout(400);
  const uzak = await page.evaluate(() => (window as any).__harita.queryRenderedFeatures({ layers: ["ilceler"] }).length);
  expect(uzak).toBe(0);
  // Yakınlaşınca Alanya, Manavgat görünür
  await page.evaluate(() => (window as any).__harita.jumpTo({ center: [31.3, 36.8], zoom: 7.6 }));
  await page.waitForFunction(() => { const m = (window as any).__harita; return !m.isMoving(); }, null, { timeout: 15_000 });
  await expect.poll(() => page.evaluate(() => (window as any).__harita.queryRenderedFeatures({ layers: ["ilceler"] }).map((f: any) => f.properties.ad).join(","))).toContain("Alanya");
  await harita.click({ position: await sehirNoktasi(page, 30.66629, 36.92218) });
  await harita.click({ position: await sehirNoktasi(page, 31.97777, 36.55387) });
  await expect(page.locator(".duraklar")).toContainText("Antalya → Alanya");
  await page.screenshot({ path: "e2e/sonuc-ilce.png" });
  await page.locator("label", { hasText: "Otobüs" }).locator("select").selectOption({ index: 1 });
  await expect(page.getByText(/Gişe tahmini: \d+-\d+ yolcu/)).toBeVisible();
  await page.getByRole("button", { name: "Seferi aç" }).click();
  await page.getByRole("button", { name: "Seferler" }).click();
  await expect(page.locator(".sefer").first()).toContainText("Alanya");
  expect(hatalar).toEqual([]);
});

test("otomatik İK: alınan otobüslere şoför ve hostes kendiliğinden alınıp yerleştirilir", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Robot Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("tab", { name: "Otobüs al" }).click();
  await page.getByRole("group", { name: "Adet" }).getByRole("button", { name: "3", exact: true }).click();
  await page.getByRole("button", { name: "3 otobüs satın al" }).click();
  await page.getByRole("button", { name: "Personel" }).click();
  await page.getByRole("tab", { name: /Otomatik İK açık/ }).click();
  await expect(page.getByLabel("Otomatik İK")).toBeChecked();
  await page.getByRole("button", { name: "4x" }).click();
  // Haber bandı kayarken metin ekrandan çıkabilir: içeriğine bakılır. İlanda o an uygun
  // hostes olmayabilir (ilan rastgele), bu yüzden en az şoförlerin alınıp yerleştiği beklenir.
  // Haber bandında son 6 haber durur; başka haberler İK haberini itebilir, o yüzden sonuca (otobüsteki çalışan) bakılır
  await page.getByRole("tab", { name: /Çalışanlar/ }).click();
  await expect(page.getByRole("button", { name: /Otobüste [3-6]/ })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("tab", { name: /Otomatik İK/ }).click();
  await page.getByLabel("Otomatik İK").uncheck();
  await expect(page.getByRole("tab", { name: /Otomatik İK kapalı/ })).toBeVisible();
  await page.getByLabel("Otomatik İK").check();
  await page.getByLabel("En az yıldız").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "e2e/sonuc-ik.png" });
  expect(hatalar).toEqual([]);
});

test("localStorage dolu olsa da kayıt IndexedDB'ye yazılır, yenileyince geri dönülmez; yedekten dönülür", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Yedek Turizm");
  await page.locator("select").first().selectOption("34");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  // Aynı adresteki başka sayfalar localStorage'ı doldurmuş gibi yap
  await page.evaluate(() => {
    let parca = "x".repeat(1 << 20);
    for (let i = 0; parca.length > 16; i++) {
      try { localStorage.setItem(`cop-${i}`, parca); } catch { parca = parca.slice(parca.length / 2); }
    }
  });
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();
  await page.getByRole("button", { name: "Menü" }).click();
  await expect(page.getByLabel("Kayıt durumu")).toContainText("Son kayıt: G1");
  await expect(page.getByLabel("Kayıt yedekleri")).toContainText("Yedek Turizm · 0 otobüs · 300.000 ₺ · oyun G1");
  await expect(page.getByRole("alert")).toHaveCount(0);
  const kasa = await page.locator(".kasa").textContent();
  expect(kasa).not.toBe("300.000 ₺");
  // Eski sürümde burada kayıt yazılamıyor, yenileyince oyun başa dönüyordu
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator("header")).toContainText("Yedek Turizm");
  await expect(page.locator(".kasa")).toHaveText(kasa!);
  // Oyunu silince yedekler kalır, başlangıç ekranından geri yüklenir
  await page.getByRole("button", { name: "Menü" }).click();
  await page.getByRole("button", { name: "Oyunu sonlandır ve sil" }).click();
  await page.getByRole("button", { name: /Emin misin/ }).click();
  await page.getByText(/Kayıt yedekleri \(1\)/).click();
  await page.getByRole("button", { name: "Geri yükle" }).click();
  await expect(page.locator("header")).toContainText("Yedek Turizm");
  await expect(page.locator(".kasa")).toHaveText("300.000 ₺");
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator("header")).toContainText("Yedek Turizm");
  expect(hatalar).toEqual([]);
});

test("otogar 3D çizilir: Konya, otobüsler ve yolcular; 2D'ye geçilir", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Üç Boyut Turizm");
  await page.locator("select").first().selectOption("42");
  await page.getByLabel("Rakip firma sayısı").selectOption("5");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await page.waitForFunction(() => (window as any).__haritaHazir === true, null, { timeout: 30_000 });
  const konya = await page.evaluate(() => { const w = JSON.parse(localStorage.getItem("otobus-firmasi-kayit-v1")!); return [w.sehirler["42"].lon, w.sehirler["42"].lat]; });
  await page.evaluate((c) => (window as any).__harita.jumpTo({ center: c, zoom: 16.5 }), konya);
  await page.getByRole("button", { name: /Konya otogarı/ }).click();
  const sahne = page.getByRole("dialog", { name: "Konya otogarı" });
  await expect(sahne.getByRole("button", { name: "2D görünüme geç" })).toBeVisible();
  await page.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>(".hizlar button")].find((b) => b.textContent === "4x")!.click());
  await page.waitForTimeout(6000);
  await sahne.screenshot({ path: "e2e/sonuc-otogar-3d-gece.png" });
  await page.evaluate(() => (window as any).__otogar.saat3d(11 * 60));
  await page.waitForTimeout(800);
  await sahne.screenshot({ path: "e2e/sonuc-otogar-3d.png" });
  // Yakınlaş ve çevir
  const tuval = sahne.getByLabel("Otogar 3D");
  await tuval.dblclick();
  await page.waitForTimeout(1500);
  await sahne.screenshot({ path: "e2e/sonuc-otogar-3d-yakin.png" });
  await sahne.getByRole("button", { name: "2D görünüme geç" }).click();
  await expect(sahne.getByRole("button", { name: "3D görünüme geç" })).toBeVisible();
  await expect(sahne.getByLabel("Otogar peronları")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("otobus-otogar-3d"))).toBe("0");
  expect(hatalar).toEqual([]);
});
