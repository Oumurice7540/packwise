import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 1100 },
  });
  page.setDefaultTimeout(6000);
  page.on("pageerror", console.error);
  page.on("dialog", (d) => d.accept());
  await page.goto("http://127.0.0.1:8765/");
  await page.click("#cam");
  await page.selectOption("#task", "ar");
  await page.click("#demo");
  await page.click("#observed");
  assert.equal(await page.inputValue("#px"), "6");
  await page.click("#model");
  await page.reload();
  for (let i = 1; i <= 5; i++) {
    await page.click("#lock");
    console.log(await page.innerText("#audit"));
    assert.match(await page.innerText("#progress"), new RegExp(i + " / 5"));
  }
  await page.click("#clear");
  await page.click("#cam");
  await page.selectOption("#task", "barcode");
  await page.click("#demo");
  await page.click("#matches button");
  assert.equal(await page.inputValue("[name=sku]"), "PW-001");
  await page.fill("[name=product]", "測試商品");
  await page.fill("[name=n4]", "2");
  await page.click("form .primary");
  await page.click("#model");
  await page.click("#lock");
  assert.match(await page.innerText("#audit"), /SKU/);
  await page.fill("#check", "PW-001");
  await page.fill("#px", "12");
  await page.click("#lock");
  assert.equal(await page.innerText("#progress"), "已放置 1 / 2 件");
  await page.reload();
  assert.equal(await page.innerText("#progress"), "已放置 1 / 2 件");
  await page.fill("#check", "PW-001");
  await page.fill("#px", "12");
  await page.click("#lock");
  assert.match(await page.innerText("#audit"), /未變更/);
  await page.fill("#px", "0");
  await page.reload();
  await page.fill("#check", "PW-001");
  await page.click("#station details:last-child summary");
  if (process.env.SCREENSHOT)
    await page.screenshot({ path: process.env.SCREENSHOT, fullPage: true });
  await page.click("#lock");
  assert.match(await page.innerText("#audit"), /通過/);
  await page.click("#undo");
  assert.equal(await page.innerText("#progress"), "已放置 1 / 2 件");
  await page.click("#clear");
  await page.fill("#lookup", "PW-001");
  await page.click("#find");
  assert.equal(await page.inputValue("[name=product]"), "測試商品");
} finally {
  await browser.close();
}
