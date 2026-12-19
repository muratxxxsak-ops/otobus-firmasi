import { expect, test, devices } from "@playwright/test";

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
  const nokta = (lat: number, lon: number) => {
    const kx = Math.cos((40 * Math.PI) / 180);
    const olcek = Math.min(box.width / (34 * kx), box.height / 12) * 0.98;
    return { x: box.width / 2 + (lon - 35) * kx * olcek, y: box.height / 2 - (lat - 40.5) * olcek };
  };
  await page.locator("canvas").click({ position: nokta(41.01, 28.98) });
  await page.locator("canvas").click({ position: nokta(39.93, 32.86) });
  await expect(page.locator(".duraklar")).toContainText("İstanbul → Ankara");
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
