import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 1050 },
  });
  page.setDefaultTimeout(7000);
  page.on("pageerror", console.error);
  await page.goto("http://127.0.0.1:8765/");
  await page.click("#cam");
  await page.waitForSelector("#task:enabled");
  await page.selectOption("#task", "ar");
  await page.click("#demo");
  await page.waitForFunction(() =>
    document.querySelector("#status").textContent.includes("第 1 件"),
  );
  console.log(await page.innerText("#status"));
  if (process.env.SCREENSHOT)
    await page.screenshot({ path: process.env.SCREENSHOT, fullPage: true });
  await page.click("#next");
  await page.click("#next");
  assert.match(await page.innerText("#status"), /第 2 件/);
  for (const mode of ["top", "side"]) {
    await page.selectOption("#task", mode);
    await page.click("#demo");
    await page.click("#saveMeasure");
    console.log(await page.innerText("#measurements"));
  }
  await page.click("#newMeasured");
  for (const [i, n] of [15, 10, 5].entries())
    assert.equal(await page.inputValue("[name=n" + i + "]"), String(n));
  await page.fill("[name=product]", "測試商品");
  await page.fill("[name=n3]", "300");
  await page.click("form .primary");
  assert.match(await page.innerText("#list"), /15 × 10 × 5/);
  await page.goto("http://127.0.0.1:8765/markers");
  assert.equal(await page.locator("svg").count(), 5);
} finally {
  await browser.close();
}
