import { expect, test, devices } from "@playwright/test";
import { fitView, project, zoomAt } from "../src/geo-view";

test.use({ ...devices["iPhone 13"], browserName: "chromium", launchOptions: { executablePath: "/usr/bin/google-chrome" } });

test.setTimeout(90_000);
test("firma kur, otobüs al, sefer aç, sefer tamamlanınca para gelsin", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Test Turizm");
  await page.locator("select").selectOption("34");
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
  const box = (await page.locator("canvas").boundingBox())!;
  const ilk = fitView(box.width, box.height);
  const nokta = (lat: number, lon: number) => { const [x, y] = project(ilk, lat, lon); return { x, y }; };
  await page.locator("canvas").click({ position: nokta(41.01, 28.98) });
  await page.locator("canvas").click({ position: nokta(39.93, 32.86) });
  await expect(page.locator(".duraklar")).toContainText("İstanbul → Ankara");

  // Yakınlaştır düğmesi: yakınlaşmış haritada şehre dokunmak yine doğru şehri seçer
  await page.getByRole("button", { name: "Yakınlaştır" }).click();
  const yakin = zoomAt(ilk, box.width / 2, box.height / 2, 1.6, ilk.olcek);
  const [kx, ky] = project(yakin, 39.93, 32.86);
  await page.locator("canvas").click({ position: { x: kx, y: ky } });
  await expect(page.locator(".duraklar")).toContainText("İstanbul");
  await expect(page.locator(".duraklar")).not.toContainText("Ankara");
  await page.locator("canvas").click({ position: { x: kx, y: ky } });
  await expect(page.locator(".duraklar")).toContainText("İstanbul → Ankara");
  await page.getByRole("button", { name: "Türkiye'ye dön" }).click();
  await page.locator("label", { hasText: "Otobüs" }).locator("select").selectOption({ index: 1 });
  await expect(page.getByText(/Gişe tahmini: \d+-\d+ yolcu/)).toBeVisible();
  await page.getByRole("button", { name: "Seferi aç" }).click();
  await expect(page.getByText("Sefer açıldı")).toBeVisible();
  await page.screenshot({ path: "e2e/sonuc-sefer.png" });

  // Zamanı hızlandırmak için 4x ve sefer listesine bak
  await page.getByRole("button", { name: "4x" }).click();
  await page.getByRole("button", { name: "Seferler" }).click();
  await expect(page.getByText(/Satışta|Yolda/)).toBeVisible();
  // 4x hızda saniyede 4 oyun dakikası: kalkışa 6 saat var, ~30 sn içinde bilet satılmalı
  await expect(page.locator(".kart").first()).toContainText(/[1-9]\d* bilet/, { timeout: 40_000 });
  await page.screenshot({ path: "e2e/sonuc-seferler.png" });

  // Kayıt: sayfa yenilenince oyun devam eder
  await page.reload();
  await expect(page.getByText("Test Turizm")).toBeVisible();
  expect(hatalar).toEqual([]);
});

test("iki parmakla yakınlaştırma ve tek parmakla kaydırma çalışır", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  const once = await page.locator("canvas").screenshot();
  // İki parmak açılarak yakınlaştırma (pointer olaylarıyla)
  await page.locator("canvas").evaluate((c) => {
    const r = c.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const ev = (type: string, id: number, x: number, y: number) =>
      c.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: "touch", isPrimary: id === 1 }));
    ev("pointerdown", 1, cx - 20, cy); ev("pointerdown", 2, cx + 20, cy);
    for (let i = 1; i <= 10; i++) { ev("pointermove", 1, cx - 20 - i * 10, cy); ev("pointermove", 2, cx + 20 + i * 10, cy); }
    ev("pointerup", 1, cx - 120, cy); ev("pointerup", 2, cx + 120, cy);
  });
  await page.waitForTimeout(200);
  await page.locator("canvas").screenshot({ path: "e2e/sonuc-yakin.png" });
  const sonra = await page.locator("canvas").screenshot();
  expect(Buffer.compare(once, sonra)).not.toBe(0);
  // Yakınlaştırma sonrası parmak kaldırılınca şehir seçilmemiş olmalı
  await expect(page.locator(".duraklar")).toHaveCount(0);
});

test("menüden oyun sonlandırılıp silinir, yeni oyun başlar", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Eski Turizm");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await expect(page.getByText("Eski Turizm")).toBeVisible();
  await page.getByRole("button", { name: "Menü" }).click();
  await page.getByRole("button", { name: "Oyunu sonlandır ve sil" }).click();
  // Tek dokunuş silmez, onay ister
  await page.getByRole("button", { name: "Vazgeç" }).click();
  await expect(page.getByText("Eski Turizm")).toBeVisible();
  await page.getByRole("button", { name: "Oyunu sonlandır ve sil" }).click();
  await page.getByRole("button", { name: /Emin misin/ }).click();
  await expect(page.getByRole("button", { name: "Oyuna başla" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Oyuna başla" })).toBeVisible();
});
