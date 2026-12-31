import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 1100 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(process.env.PACKWISE_URL || "http://127.0.0.1:8765/");

  await page.fill("#px", "2");
  await page.click("#lock");
  await page.waitForSelector("#useFix");
  assert.match(await page.innerText("#moveHint"), /左1 cm/);
  assert.match(await page.innerText("#progress"), /0 \/ 5/);
  // A stale suggestion must not be applied after another edit.
  await page.fill("#py", "1");
  assert.equal(await page.isVisible("#useFix"), false);
  await page.fill("#py", "0");
  await page.click("#lock");
  await page.click("#useFix");
  assert.equal(await page.inputValue("#px"), "1");
  assert.match(await page.innerText("#progress"), /0 \/ 5/);
  await page.click("#lock");
  await page.reload();
  assert.match(await page.innerText("#progress"), /1 \/ 5/);
  for (let i = 2; i <= 5; i++) await page.click("#lock");
  assert.match(await page.innerText("#progress"), /5 \/ 5/);
  assert.match(await page.innerText("#audit"), /通過/);

  // Isolated fixtures for form validation, never written to user storage.
  await page.click("#trials summary");
  const field = (name) => page.locator('#trialForm [name="' + name + '"]');
  assert.equal(await page.isDisabled("#trialExport"), true);
  await page.click("#trialClock");
  assert.equal(await page.isDisabled("#recordTrial"), true);
  await page.click("#trialClock");
  assert.equal(await page.isDisabled("#recordTrial"), false);
  async function submit(group, status, grams, missing = "0") {
    await field("pair").fill("test-01");
    await field("group").selectOption(group);
    await field("skill").selectOption("新手");
    await field("status").selectOption(status);
    await field("kept").selectOption("是");
    const input = { carton: grams, padding: "5", tape: "3", scrap: "2",
      seconds: "70", repack: "1", errors: missing };
    for (const [key, value] of Object.entries(input)) await field(key).fill(value);
    await page.click("#recordTrial");
  }
  await submit("A", "通過", "90", "1");
  assert.match(await page.innerText("#trialMessage"), /錯漏件/);
  await submit("A", "通過", "90");
  assert.match(await page.innerText("#trialMessage"), /已儲存/);
  await submit("A", "通過", "90");
  assert.match(await page.innerText("#trialMessage"), /相同組別/);
  await submit("C", "防護未過", "70");
  assert.match(await page.innerText("#comparison"), /0 組/);
  await page.locator("#trialHistory button").first().click();
  await submit("C", "通過", "70");
  assert.match(await page.innerText("#comparison"), /減量 20.0%/);
  // Remove the active locks, change the catalog, then try to reuse a pair.
  await page.click("#restart");
  await page.click("#manageCartons");
  const sample = { title: "測試庫存", length: 36, width: 25, height: 21,
    grams: 1, price: 0, stock: 1 };
  for (const [name, value] of Object.entries(sample))
    await page.fill('#cartonForm [name="' + name + '"]', String(value));
  await page.click("#cartonSave");
  await page.click("#cartonClose");
  await submit("B", "防護未過", "80");
  assert.match(await page.innerText("#trialMessage"), /可用箱型/);
  await page.click("#manageCartons");
  await page.locator("#cartonList button").last().click();
  await page.click("#cartonClose");
  await field("reason").selectOption("防護不足");
  await submit("B", "防護未過", "80");
  assert.match(await page.innerText("#comparison"), /靜態圖 0\/1，逐件引導 1\/1/);
  await page.reload();
  await page.locator("#trials").evaluate((e) => { e.open = true; });
  assert.match(await page.innerText("#comparison"), /耗時持平/);
  const [download] = await Promise.all([
    page.waitForEvent("download"), page.click("#trialExport"),
  ]);
  const csv = await readFile(await download.path(), "utf8");
  assert.equal(csv.split("\r\n").length, 4);
  assert.ok(csv.includes('"test-01","A"'));
  assert.match(csv, /防護不足/);
  assert.doesNotMatch(csv, /上衣|書籍|香水|測試庫存/);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.locator("#trialForm").evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  assert.deepEqual(errors, []);
  console.log("Replan, recovery, confirmation, reload, paired trial and CSV checks passed.");
} finally {
  await browser.close();
}
