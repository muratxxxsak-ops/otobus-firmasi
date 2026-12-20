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
  await expect(kardes.locator(".plaka").first()).toHaveText("42 KT 101");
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
