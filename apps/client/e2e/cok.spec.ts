import { expect, test, devices } from "@playwright/test";

test.use({ ...devices["iPhone 13"], browserName: "chromium", launchOptions: { executablePath: "/usr/bin/google-chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

test.setTimeout(180_000);

test("iki telefon aynı odada oynar; kurucu çıkınca diğeri devralır", async ({ context }) => {
  const hatalar: string[] = [];
  const abi = await context.newPage();
  const kardes = await context.newPage();
  for (const p of [abi, kardes]) p.on("pageerror", (e) => hatalar.push(e.message));

  // Abi odayı kurar
  await abi.goto("/?yerel=1&ad=Abi");
  await abi.getByRole("tab", { name: "Oda kur" }).click();
  await abi.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Abi Turizm");
  await abi.locator("select").first().selectOption("34");
  await abi.getByLabel("Rakip firma sayısı").selectOption("2");
  await abi.getByRole("button", { name: "Odayı kur" }).click();
  const kod = (await abi.locator(".oda-kodu").innerText()).trim();
  expect(kod).toMatch(/^[A-Z0-9]{6}$/);
  await abi.getByRole("button", { name: "Tamam" }).click();

  // Kardeş kodla katılır ve kendi firmasını kurar
  await kardes.goto("/?yerel=1&ad=Kardes");
  await kardes.getByRole("tab", { name: "Odaya katıl" }).click();
  await kardes.getByLabel("Oda kodu").fill(kod.toLowerCase());
  await kardes.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Kardeş Turizm");
  await kardes.locator("select").first().selectOption("42");
  await kardes.getByRole("button", { name: "Odaya katıl" }).click();
  await expect(kardes.locator("header")).toContainText("Kardeş Turizm", { timeout: 15000 });
  await expect(kardes.getByLabel("Oda bilgisi")).toContainText("Abi");
  await expect(abi.getByLabel("Oda bilgisi")).toContainText("Kardes", { timeout: 15000 });

  // Kardeş otobüs alır: komut kurucuya gider, iki telefonda da görünür
  await kardes.getByRole("button", { name: "Filo" }).click();
  await kardes.getByRole("button", { name: "Satın al" }).click();
  await expect(kardes.getByRole("tab", { name: "Otobüslerim (1)" })).toBeVisible({ timeout: 10000 });
  await expect(kardes.locator(".plaka").first()).toHaveText(/^42 KT 1\d\d$/); // rastgele bir bot da KT harfli olabilir, numara kayar
  await abi.getByRole("button", { name: "Kasa" }).click();
  await expect(abi.getByText("Kardeş Turizm").first()).toBeVisible();
  // Kardeş abinin dünyasına göre aynı zamanı görür (en fazla birkaç dakika geride)
  const dk = async (p: typeof abi) => p.evaluate(() => document.querySelector(".zaman")!.textContent!);
  const dakika = (s: string) => { const m = /G(\d+) (\d+):(\d+)/.exec(s)!; return (Number(m[1]) - 1) * 1440 + Number(m[2]) * 60 + Number(m[3]); };
  await expect.poll(async () => Math.abs(dakika(await dk(abi)) - dakika(await dk(kardes))), { timeout: 10000 }).toBeLessThanOrEqual(3);

  // Duraklatma: sadece biri isterse olmaz, ikisi de isterse olur
  await abi.getByRole("button", { name: "❚❚" }).click();
  await expect(abi.getByText("Durması için ikiniz de")).toBeVisible();
  await kardes.getByRole("button", { name: "❚❚" }).click();
  await expect(kardes.locator(".hizlar button.aktif")).toHaveText("❚❚", { timeout: 10000 });
  await kardes.waitForTimeout(2500); // son adımlara yetişsin
  const durdu = await dk(kardes);
  await kardes.waitForTimeout(3000);
  expect(await dk(kardes)).toBe(durdu);
  await abi.getByRole("button", { name: "1x" }).click();
  await kardes.getByRole("button", { name: "1x" }).click();

  // Abi çıkar: kardeşin telefonu oyunu devralır ve oyun sürer
  await abi.close();
  await expect(kardes.getByLabel("Oda bilgisi")).toContainText("Kardes ⭐", { timeout: 25000 });
  const once = await dk(kardes);
  await expect.poll(() => dk(kardes), { timeout: 10000 }).not.toBe(once);
  // Çevrimdışı kalan abinin firması uyur: listede 💤 görünür, haber bandına düşer
  await expect(kardes.getByLabel("Oda bilgisi")).toContainText("💤 Abi", { timeout: 50000 });
  await expect(kardes.getByLabel("Haber bandı")).toContainText("Abi Turizm çevrimdışı");
  await kardes.screenshot({ path: "e2e/sonuc-cok.png" });
  expect(hatalar).toEqual([]);
});

test("telefonda eski tek kişilik kayıt varken odada oynayan oyuncu sayfa yenilenince odaya döner", async ({ page }) => {
  const hatalar: string[] = [];
  page.on("pageerror", (e) => hatalar.push(e.message));
  // Önce tek kişilik bir oyun (eski kayıt)
  await page.goto("/?yerel=1&ad=Abi");
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Eski Turizm");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Oyuna başla" }).click();
  await expect(page.locator("header")).toContainText("Eski Turizm");
  await page.getByRole("button", { name: "Filo" }).click();
  await page.getByRole("button", { name: "Satın al" }).click();
  // Bu telefon artık bir odada oynuyor sayılsın (kod geçersiz: başlangıç ekranına düşer)
  await page.evaluate(() => { sessionStorage.setItem("otobus-oda", JSON.stringify({ kod: "ZZZZZZ" })); sessionStorage.removeItem("otobus-son-mod"); });
  await page.reload();
  await expect(page.getByRole("button", { name: /Tek kişilik kayda devam et \(Eski Turizm, 1 otobüs\)/ })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("tab", { name: "Oda kur" }).click();
  await page.getByPlaceholder("Örnek: Kardeşler Turizm").fill("Oda Turizm");
  await page.getByLabel("Rakip firma sayısı").selectOption("0");
  await page.getByRole("button", { name: "Odayı kur" }).click();
  await page.getByRole("button", { name: "Tamam" }).click();
  await expect(page.getByLabel("Oda bilgisi")).toBeVisible();
  // Güncelleme gibi sayfa yenilenir: eski tek kişilik kayıt değil oda açılmalı
  await page.reload();
  await expect(page.getByLabel("Oda bilgisi")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("header")).toContainText("Oda Turizm");
  expect(hatalar).toEqual([]);
});
