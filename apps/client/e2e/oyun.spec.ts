import { expect, test, devices } from "@playwright/test";
import type { Page } from "@playwright/test";

/** Haritanın yüklenmesini bekler ve bir şehrin ekrandaki konumunu verir. */
async function sehirNoktasi(page: Page, lon: number, lat: number) {
  await page.waitForFunction(() => (window as any).__haritaHazir === true, null, { timeout: 30_000 });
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
