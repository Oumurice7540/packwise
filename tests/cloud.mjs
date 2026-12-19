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
  if (process.env.SCREENSHOT)
    await page.screenshot({ path: process.env.SCREENSHOT });
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
