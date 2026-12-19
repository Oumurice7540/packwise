import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await b.newPage({ viewport: { width: 1536, height: 1120 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.text().includes("Shader Error")) errors.push(m.text());
  });
  page.setDefaultTimeout(15000);
  await page.goto("http://127.0.0.1:8765/");
  await page.click("#cam");
  await page.selectOption("#task", "depth");
  await page.click("#demo");
  await page.waitForFunction(() =>
    document.querySelector("#cloudInfo").textContent.includes("點"),
  );
  console.log(await page.innerText("#timing"));
  const first = await page.locator("#cloud").screenshot();
  await page.selectOption("#projection", "parallel");
  const second = await page.locator("#cloud").screenshot();
  assert.notDeepEqual(first, second);
  await page.selectOption("#medium", "gaussian");
  await page.waitForFunction(() =>
    document.querySelector("#cloudInfo").textContent.includes("高斯"),
  );
  const gaussian = await page.locator("#cloud").screenshot();
  assert.ok(gaussian.length > 15000);
  assert.notDeepEqual(second, gaussian);
  await page.evaluate(() => scrollTo(0, 0));
  if (process.env.SCREENSHOT)
    await page.screenshot({ path: process.env.SCREENSHOT, fullPage: true });
  await page.click("#sequence");
  await page.waitForFunction(() =>
    document.querySelector("#cloudInfo").textContent.includes("合成 RGB-D"),
  );
  assert.match(await page.innerText("#experiment"), /變動區/);
  await page.click("#sequence");
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const img = await createImageBitmap(
        await (await fetch("/api/sample")).blob(),
      );
      const canvas = document.createElement("canvas");
      canvas.width = 600;
      canvas.height = 400;
      const ctx = canvas.getContext("2d");
      const stream = canvas.captureStream(8);
      const timer = setInterval(() => {
        if (!stream.active) {
          clearInterval(timer);
          return;
        }
        ctx.drawImage(img, 0, 0);
        if (window.parcel) {
          ctx.fillStyle = "lime";
          ctx.fillRect(10, 20, 180, 100);
        }
      }, 120);
      return stream;
    };
  });
  await page.click("#toggle");
  await page.click("#scan");
  await page.waitForFunction(() =>
    document.querySelector("#cloudInfo").textContent.includes("高斯"),
  );
  await page.click("#freezeBG");
  await page.evaluate(() => (window.parcel = true));
  await page.waitForFunction(() =>
    /變動區 [1-9]\d{3,}/.test(
      document.querySelector("#experiment").textContent,
    ),
  );
  await page.click("#model");
  assert.ok(await page.isHidden("#virtual"));
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
