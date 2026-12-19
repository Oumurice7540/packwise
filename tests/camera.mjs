import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 950 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  page.on("dialog", (d) => d.accept());
  page.setDefaultTimeout(10000);
  await page.goto("http://127.0.0.1:8765/");
  await page.click("#cam");
  await page.click("#demo");
  const cup = '#matches button[data-id="41"]';
  await page.waitForSelector(cup);
  if (process.env.SCREENSHOT)
    await page.screenshot({ path: process.env.SCREENSHOT, fullPage: true });
  await page.click("#clear");
  await page.click(cup);
  assert.equal(await page.inputValue("[name=n0]"), "");
  assert.equal(await page.inputValue("[name=n5]"), "2");
  assert.equal(await page.isChecked("[name=fragile]"), true);
  assert.equal(await page.isDisabled("[name=stack]"), true);
  for (const [i, n] of [12, 10, 12, 400].entries())
    await page.fill("[name=n" + i + "]", String(n));
  await page.fill("[name=product]", "陶瓷杯 A");
  await page.check("#remember");
  await page.click("form .primary");
  assert.equal(await page.innerText("#count"), "1 件");
  assert.ok(await page.isDisabled(cup));
  await page.click("#model");
  assert.match(await page.innerText("#stats"), /0.4 kg/);
  assert.ok((await page.locator("#scene polygon").count()) > 0);
  await page.reload();
  await page.click("#cam");
  await page.setInputFiles("#file", "tests/coffee.png");
  await page.click(cup);
  await page.selectOption("#presets", "0");
  assert.equal(await page.inputValue("[name=product]"), "陶瓷杯 A");
  assert.equal(await page.inputValue("[name=n3]"), "400");
  await page.click("#cancel");
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));

  // Simulate a camera with a known subject; the server still runs real inference.
  await page.evaluate(async () => {
    const photo = await createImageBitmap(
      await (await fetch("/api/sample")).blob(),
    );
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement("canvas");
      canvas.width = photo.width;
      canvas.height = photo.height;
      const stream = canvas.captureStream(10);
      const timer = setInterval(() => {
        if (stream.active) canvas.getContext("2d").drawImage(photo, 0, 0);
        else clearInterval(timer);
      }, 100);
      window.testStream = stream;
      return stream;
    };
  });
  let calls = 0;
  page.on("request", (req) => {
    if (req.url().endsWith("/api/detect")) calls++;
  });
  await page.click("#toggle");
  await page.waitForFunction(
    () => document.querySelector("video").readyState >= 2,
  );
  assert.equal(calls, 0);
  await page.click("#scan");
  await page.waitForSelector(cup);
  await page.waitForResponse((res) => res.url().endsWith("/api/detect"));
  assert.ok(calls >= 2);
  await page.click(cup);
  assert.equal(await page.innerText("#mode"), "已暫停");
  await page.selectOption("#presets", "0");
  await page.click("form .primary");
  assert.equal(await page.innerText("#count"), "2 件");
  await page.click("#scan");
  await page.waitForSelector(cup);
  await page.click("#model");
  assert.ok(await page.evaluate(() => !window.testStream.active));
  assert.equal(await page.innerText("#count"), "2 件");
  assert.match(await page.innerText("#stats"), /0.8 kg/);
  assert.deepEqual(errors, []);
  console.log(
    "Passed: sample, photo, presets, simulated camera, pause/resume, 3D and camera shutdown",
  );
} finally {
  await browser.close();
}
