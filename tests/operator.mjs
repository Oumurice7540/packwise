import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 950 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (dialog) => dialog.accept());
  p.setDefaultTimeout(7000);
  await p.goto(process.env.PACKWISE_URL || "http://127.0.0.1:8765/");
  const field = (name) => p.locator('#cartonForm [name="' + name + '"]');
  const values = { title: "試用箱", length: 40, width: 30, height: 22, grams: 275, price: 19.5, stock: 12 };
  async function add(c) {
    for (const [key, value] of Object.entries(c)) await field(key).fill(String(value));
    await p.click("#cartonSave");
  }
  assert.match(await p.innerText("#stats"), /L · 40/);
  await p.click("#manageCartons");
  await add({ ...values, title: "L" });
  assert.match(await p.innerText("#cartonMessage"), /重複/);
  await add(values);
  assert.match(await p.innerText("#cartonList"), /庫存 12/);
  await p.uncheck("#includeDefaults");
  await p.click("#cartonClose");
  await p.reload();
  assert.equal(await p.locator("#box option").count(), 2);
  assert.match(await p.innerText("#stats"), /試用箱 · 40 × 30 × 22/);
  await p.click("#station details:last-child summary");
  assert.match(await p.innerText("#cartonQuote"), /275 g/);
  assert.match(await p.innerText("#quote"), /34.50/);
  await p.click("#simple");
  assert.equal(await p.isVisible("#desk"), false);
  assert.match(await p.innerText("#pickName"), /上衣/);
  await p.fill("#px", "2");
  await p.click("#lock");
  await p.waitForSelector("#useFix");
  assert.match(await p.innerText("#moveHint"), /左1 cm/);
  await p.click("#useFix");
  assert.match(await p.innerText("#pickPosition"), /距左 1/);
  assert.match(await p.innerText("#progress"), /0 \/ 5/);
  await p.click("#lock");
  await p.reload();
  assert.match(await p.innerText("#pickName"), /玻璃香水/);
  assert.match(await p.innerText("#pickBox"), /試用箱/);
  assert.match(await p.innerText("#pickCare"), /禁疊/);
  await p.click("#simple");
  assert.ok(await p.isDisabled("#manageCartons"));
  assert.ok(await p.isDisabled("#box"));
  await p.click("#simple");
  await p.click("#undo");
  assert.match(await p.innerText("#progress"), /0 \/ 5/);
  await p.fill("#px", "1");
  await p.click("#lock");
  await p.setViewportSize({ width: 390, height: 844 });
  for (let i = 1; i < 5; i++) {
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await p.click("#lock");
  }
  assert.match(await p.innerText("#audit"), /通過/);
  await p.click("#restart");
  await p.click("#simple");
  await p.click("#manageCartons");
  await p.click("#cartonList button");
  await add({ stock: 0 });
  assert.match(await p.innerText("#cartonList"), /缺貨/);
  await p.click("#cartonClose");
  assert.ok(await p.isDisabled("#simple"));
  await p.click("#manageCartons");
  await p.check("#includeDefaults");
  await p.locator("#cartonList button").last().click();
  await p.click("#cartonClose");
  assert.match(await p.innerText("#stats"), /L · 40/);
  await p.setViewportSize({ width: 1300, height: 960 });
  await p.click("#clear");
  await p.click("#add");
  await p.fill("[name=product]", "測試品");
  await p.fill("[name=sku]", "CHECK-1");
  await p.click("form .primary");
  await p.click("#simple");
  await p.fill("#check", "WRONG");
  await p.click("#lock");
  assert.match(await p.innerText("#audit"), /SKU/);
  await p.fill("#check", "CHECK-1");
  await p.click("#lock");
  assert.match(await p.innerText("#audit"), /通過/);
  assert.deepEqual(errors, []);
  console.log("Carton library, costs, locks, operator, recovery, mobile and SKU checks passed.");
} finally {
  await browser.close();
}
