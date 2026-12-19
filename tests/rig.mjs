import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => {
    const devices = ["a", "b"].map((deviceId) => ({
      deviceId,
      label: deviceId,
      kind: "videoinput",
    }));
    navigator.mediaDevices.enumerateDevices = async () => devices;
    navigator.mediaDevices.getUserMedia = async (opts) => {
      const canvas = document.createElement("canvas");
      const img = await createImageBitmap(
        await (await fetch("/api/sample?mode=ar")).blob(),
      );
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      const stream = canvas.captureStream(12);
      const id = opts.video.deviceId?.exact || "a";
      const t = stream.getVideoTracks()[0];
      t.getSettings = () => ({ deviceId: id });
      const draw = setInterval(() => {
        if (stream.active) ctx.drawImage(img, 0, 0);
        else clearInterval(draw);
      }, 90);
      localStorage.setItem(
        "pack-cal-" + id + "-900x540",
        JSON.stringify({
          size: [900, 540],
          k: [
            [924, 0, 450],
            [0, 712, 270],
            [0, 0, 1],
          ],
          d: [0, 0, 0, 0, 0],
        }),
      );
      return stream;
    };
  });
  await p.goto("http://127.0.0.1:8765/");
  await p.waitForSelector("#gl");
  await p.click("#next");
  await p.uncheck("#shell");
  await p.click("#cam");
  await p.selectOption("#rig", "two");
  await p.selectOption("#primary", "a");
  await p.selectOption("#secondary", "b");
  await p.click("#toggle");
  await p.waitForSelector("#aux");
  assert.ok(await p.isVisible("#gl"));
  await p.selectOption("#task", "ar");
  await p.click("#scan");
  await p.waitForFunction(
    () =>
      document.querySelector("#status").textContent.includes("3D 目標") &&
      document.querySelector("#aux span").textContent.includes("3D"),
  );
  assert.match(await p.innerText("#status"), /未量得高度/);
  await p.click("#scan");
  await p.evaluate(() =>
    document
      .querySelector("#sideVideo")
      .srcObject.getVideoTracks()[0]
      .dispatchEvent(new Event("ended")),
  );
  assert.match(await p.innerText("#rigStatus"), /降級/);
  assert.ok(
    await p.evaluate(() => document.querySelector("video").srcObject.active),
  );
  await p.click("#toggle");
  await p.click("#toggle");
  await p.waitForSelector("#aux");
  await p.evaluate(() =>
    document
      .querySelector("video")
      .srcObject.getVideoTracks()[0]
      .dispatchEvent(new Event("ended")),
  );
  assert.match(await p.innerText("#rigStatus"), /改用/);
  await p.click("#model");
  assert.ok(
    await p.evaluate(() =>
      [...document.querySelectorAll("video")].every((v) => !v.srcObject),
    ),
  );
  assert.deepEqual(errors, []);
  console.log("雙鏡頭、斷線降級、關閉串流通過");
} finally {
  await b.close();
}
