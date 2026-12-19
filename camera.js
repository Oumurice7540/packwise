import { cloudView } from "./cloud";
import { profile } from "./rig";
import { rig } from "./rig";
import { calibration } from "./calibrate";
import { tracker } from "./fulfillment";
import { overlay, initTools } from "./overlay";
import { groupFrame } from "./catalog";

const $ = (id) => document.getElementById(id);
const percent = (score) => Math.round(score * 100) + "%";
const offline =
  "請在專案目錄執行 python start.py，並從 http://127.0.0.1:8765 開啟 AI 版。";

function capture(source, width, height) {
  const ratio = Math.min(1, 960 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function paint(canvas, source, hits, live) {
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext("2d");
  if (!live) ctx.drawImage(source, 0, 0);
  const font = Math.max(12, Math.round(canvas.width / 42));
  ctx.font = "bold " + font + "px system-ui";
  ctx.lineWidth = 3;
  for (const {
    name,
    track,
    score,
    box: [x, y, w, h],
  } of hits) {
    ctx.strokeStyle = "#4df5c2";
    ctx.strokeRect(x, y, w, h);
    const text = (track ? "#" + track + " " : "") + name + " " + percent(score);
    const width = ctx.measureText(text).width + 16;
    const left = Math.max(0, Math.min(x, canvas.width - width));
    const top = y > font + 10 ? y - font - 10 : y;
    ctx.fillStyle = "#06584e";
    ctx.fillRect(left, top, width, font + 10);
    ctx.fillStyle = "white";
    ctx.fillText(text, left + 8, top + font + 2);
  }
}

export function initCamera(onChoose, getGuide, observe, onCode) {
  let track = tracker();
  let cloud, auxFrame;
  const task = $("task");
  const record = initTools(() => onChoose(null, null));
  function updateMode() {
    $("instructions").textContent = {
      detect: "",
      depth:
        "本機 Depth Anything V2 · 首次使用會下載約 27 MB 模型。每幀相對遠近，不能換算公分。",
      barcode: "對準單一條碼。待放商品有 SKU 時用於核對，其他情況可帶入商品。",
      top: "0 號黑框邊長須為 5 cm。與頂面同高、平行，鏡頭垂直。素色背景只放一件，長邊橫放。",
      side: "沿用 0 號標記，轉向商品正側面，長度仍水平、高度垂直。標記與量測面共平面。",
      ar: "箱口外側由左上順時針放 1～4 號，黑框內角對齊箱口。藍框為箱口，綠框為目標，橘框為輪廓。按下方箭頭換步。完成校正後疊加立體目標。量高請將 5 cm 的 0 號標記平放於商品頂面中心。",
    }[task.value];
    $("depthTools").hidden = task.value !== "depth";
    const visible = task.value === "depth" && !$("video").hidden;
    if (visible) cloud ??= cloudView();
    $("virtual").hidden = $("lab").hidden = !visible || !cloud?.supported;
    $("toolsPanel").hidden = !["top", "side"].includes(task.value);
    $("print").hidden =
      !ready || ["detect", "barcode", "depth"].includes(task.value);
  }
  task.onchange = () => {
    cancel();
    last = null;
    matches.replaceChildren();
    controls();
    updateMode();
    message("請開始辨識、選擇照片或試用範例圖。");
  };
  function showGeometry() {
    observe(last?.geometry?.objects, last?.geometry?.pose);
    if (!last?.geometry) return;
    paint(frame, last.source, last.hits || [], live);
    message(
      (last.simulated ? "模擬校正 · " : "") +
        overlay(frame, last.geometry, ...getGuide()),
    );
    if (auxFrame) renderAux();
  }
  document.addEventListener("guidechange", showGeometry);
  $("saveMeasure").onclick = () => {
    if (live) pause();
    if (last?.geometry?.size) message(record(task.value, last.geometry.size));
  };
  const video = document.querySelector("video");
  const frame = $("frame"),
    matches = $("matches");
  const devices = rig(video, close);
  calibration(capture);
  let ready = false,
    live = false,
    last = null,
    job = new AbortController();
  const message = (text) => ($("status").textContent = text);
  function cancel() {
    job.abort();
    job = new AbortController();
    live = false;
    return job.signal;
  }
  function controls() {
    if (!last) {
      auxFrame = null;
      $("sideFrame").width = 1;
      cloud?.clear();
      $("timing").textContent = "";
      observe(null);
      track = tracker();
    }
    task.disabled = !ready;
    $("saveMeasure").disabled = !last?.geometry?.size;
    updateMode();
    const camera = !!video.srcObject;
    $("scan").disabled = !camera || !ready;
    $("scan").textContent = live
      ? "暫停辨識"
      : last && camera
        ? "繼續辨識"
        : "開始辨識";
    $("toggle").textContent = camera ? "關閉攝影機" : "開啟攝影機";
    $("demo").disabled = $("photo").disabled = !ready;
    $("welcome").hidden = !!last || camera;
    video.hidden = !camera || (!live && !!last);
    frame.hidden = !last;
    $("mode").textContent = live
      ? "即時辨識"
      : last
        ? camera
          ? "已暫停"
          : "照片辨識"
        : camera
          ? "即時預覽"
          : "待機";
  }
  function close() {
    cancel();
    video.srcObject?.getTracks().forEach((t) => t.stop());
    devices.release();
    video.srcObject = null;
    last = null;
    frame.width = 1;
    matches.replaceChildren();
    controls();
    message(ready ? "開啟攝影機後按「開始辨識」，或直接選擇照片。" : offline);
  }
  async function connect() {
    ready = false;
    close();
    if (!["127.0.0.1", "localhost"].includes(location.hostname)) return;
    const signal = job.signal;
    message("正在檢查本機 AI 服務…");
    try {
      const res = await fetch("/api/vision", { signal, redirect: "error" });
      const data = await res.json();
      if (signal.aborted) return;
      if (data.model !== "YOLOX-S") throw Error();
      $("service").textContent =
        data.model + " · 支援 " + data.categories.length + " 種商品類別";
      $("classes").textContent = data.categories.join("、");
      ready = true;
      controls();
      message("開啟攝影機後按「開始辨識」，或直接選擇照片。");
    } catch {
      if (!signal.aborted) message(offline);
    }
  }
  function heat() {
    if (!last?.depth) return;
    const { source, map, depth } = last;
    frame.width = source.width;
    frame.height = source.height;
    const ctx = frame.getContext("2d");
    ctx.drawImage(source, 0, 0);
    ctx.globalAlpha = +$("blend").value / 100;
    ctx.drawImage(map, 0, 0, source.width, source.height);
    $("timing").textContent =
      "CPU 推論 " +
      depth.ms +
      " ms · " +
      depth.width +
      " × " +
      depth.height +
      " · 相對深度";
  }
  $("blend").oninput = heat;
  function pause() {
    cancel();
    if (last?.depth) {
      controls();
      heat();
      message("深度已定格");
      return;
    }
    if (last?.geometry) {
      controls();
      showGeometry();
      return;
    }
    if (last) paint(frame, last.source, last.hits, false);
    controls();
    message(
      last?.hits.length
        ? "請確認同類商品是否同款，再加入清單。"
        : "已暫停，按下辨識即可重試。",
    );
  }
  function show(source, hits) {
    last = { source, hits };
    paint(frame, source, hits, live);
    controls();
    message(
      hits.length
        ? "偵測到 " + hits.length + " 件 · 請核對品名、數量與實際規格。"
        : "未偵測到支援的商品，請調整光線、角度或改用手動新增。",
    );
    // Keep buttons stable between frames so a pointer-down isn't lost.
    const groups = groupFrame(hits);
    const ids = new Set(groups.map((g) => String(g.category)));
    for (const child of [...matches.children])
      if (!ids.has(child.dataset.id)) child.remove();
    for (const group of groups) {
      const id = String(group.category);
      let btn = matches.querySelector('[data-id="' + id + '"]');
      if (!btn) {
        btn = document.createElement("button");
        btn.dataset.id = id;
        matches.append(btn);
      }
      btn.textContent =
        group.name +
        " × " +
        group.qty +
        "　" +
        percent(group.score) +
        "　確認加入 ＋";
      btn.onclick = () => {
        if (live) pause();
        onChoose(group, () => {
          btn.disabled = true;
          btn.textContent = group.name + "　已加入 ✓";
          message("已更新裝箱清單。切換至「3D 裝箱」查看配置。");
        });
      };
    }
  }
  const aux = $("sideVideo");
  function renderAux() {
    const { source, data } = auxFrame;
    paint($("sideFrame"), source, [], false);
    overlay($("sideFrame"), data, ...getGuide());
    $("aux").querySelector("span").textContent =
      data.error || (data.pose ? "輔助視角 · 3D" : "輔助視角 · 平面");
  }
  function headers(v, simulated = false) {
    const box = getGuide()[0]?.box;
    // Fixture is an orthogonal fronto-parallel 40 x 30 cm rim resampled to 616 x 356 pixels.
    const camera = simulated
      ? {
          size: [900, 540],
          k: [
            [924, 0, 450],
            [0, 712, 270],
            [0, 0, 1],
          ],
          d: [0, 0, 0, 0, 0],
        }
      : live && profile(v);
    return box && camera
      ? { "X-Registration": JSON.stringify({ box, camera }) }
      : {};
  }
  async function secondary(signal) {
    if (!live || task.value !== "ar" || !aux.srcObject || aux.readyState < 2)
      return;
    const stream = aux.srcObject;
    const source = capture(aux, aux.videoWidth, aux.videoHeight);
    const body = await new Promise((r) => source.toBlob(r, "image/jpeg", 0.88));
    const response = await fetch("/api/detect?mode=ar", {
      method: "POST",
      signal,
      body,
      headers: { ...headers(aux), "X-Aux": "1" },
    });
    const data = await response.json();
    if (!signal.aborted && stream === aux.srcObject && response.ok) {
      auxFrame = { source, data };
      renderAux();
    }
  }
  async function infer(source, signal, simulated = false) {
    const body = await new Promise((resolve) =>
      source.toBlob(resolve, "image/jpeg", 0.86),
    );
    if (signal.aborted) return;
    if (!body) throw Error();
    const response = await fetch(
      "/api/detect" + (task.value === "detect" ? "" : "?mode=" + task.value),
      {
        method: "POST",
        headers: task.value === "ar" ? headers(video, simulated) : {},
        body,
        signal,
        redirect: "error",
      },
    );
    const data = await response.json();
    if (!response.ok) throw Error(data.detail || "辨識失敗");
    if (signal.aborted) return;
    if (task.value === "detect") show(source, track(data.detections));
    else if (task.value === "depth") {
      const map = new Image();
      map.src = "data:image/jpeg;base64," + data.heat;
      await map.decode();
      if (signal.aborted) return;
      last = { source, map, depth: data };
      cloud ??= cloudView();
      cloud.show(source, data, live ? profile(video) : null);
      controls();
      heat();
      message("相對深度 · 亮黃較近，暗紫較遠。");
    } else if (task.value === "barcode") {
      last = { source, hits: [] };
      if (data.codes.length === 1) {
        cancel();
        const code = data.codes[0];
        const btn = document.createElement("button");
        btn.textContent = "使用條碼 " + code;
        btn.onclick = () => {
          btn.disabled = true;
          onCode(code);
        };
        matches.replaceChildren(btn);
        message("已定格，請確認條碼。");
      } else message("請讓一個清晰條碼入鏡。");
      controls();
      paint(frame, source, [], live);
    } else {
      last = {
        source,
        geometry: data,
        simulated: simulated && task.value === "ar",
        hits: track(data.visible || []),
      };
      controls();
      showGeometry();
    }
  }
  // Browsers can suspend off-screen video rendering while its camera track
  // remains active. Never send the same cached image as new measurements.
  let lastTime = -1;
  async function currentFrame() {
    if (video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      return capture(video, video.videoWidth, video.videoHeight);
    }
    if (typeof ImageCapture !== "undefined") {
      try {
        const image = await new ImageCapture(
          video.srcObject.getVideoTracks()[0],
        ).grabFrame();
        try {
          return capture(image, image.width, image.height);
        } finally {
          image.close();
        }
      } catch {
        /* no new sample */
      }
    }
    return null;
  }
  async function loop(signal) {
    if (signal.aborted) return;
    const start = performance.now();
    try {
      const source = video.readyState >= 2 ? await currentFrame() : null;
      if (signal.aborted) return;
      if (!source && last) {
        observe(null);
        message("等待鏡頭更新，請讓預覽回到畫面中。");
      }
      if (source)
        await Promise.all([
          infer(source, signal),
          secondary(signal).catch(() => {
            if (!signal.aborted) {
              auxFrame = null;
              $("sideFrame").width = 1;
            }
          }),
        ]);
      if (!signal.aborted)
        setTimeout(
          () => loop(signal),
          Math.max(0, 400 - (performance.now() - start)),
        );
    } catch (e) {
      if (signal.aborted) return;
      close();
      if (task.value === "depth") return message(e.message);
      message("辨識服務無法回應，請檢查 Python 服務後重試。");
    }
  }
  $("toggle").onclick = async () => {
    if (video.srcObject) return close();
    close();
    const signal = job.signal;
    message("請允許瀏覽器使用攝影機。");
    try {
      await devices.start(signal);
      if (signal.aborted) return;
      controls();
      message(ready ? "預覽中，按「開始辨識」才會分析影像。" : offline);
    } catch {
      if (!signal.aborted) message("無法開啟攝影機，請確認裝置與瀏覽器權限。");
    }
  };
  $("scan").onclick = () => {
    if (live) return pause();
    const signal = cancel();
    live = true;
    last = null;
    matches.replaceChildren();
    controls();
    message("分析中…");
    loop(signal);
  };
  async function photo(file) {
    close();
    const signal = job.signal;
    message("分析照片中…");
    try {
      const blob =
        file ||
        (await (
          await fetch("/api/sample?mode=" + task.value, { signal })
        ).blob());
      const bitmap = await createImageBitmap(blob);
      try {
        if (!signal.aborted)
          await infer(
            capture(bitmap, bitmap.width, bitmap.height),
            signal,
            !file,
          );
      } finally {
        bitmap.close();
      }
    } catch (e) {
      if (!signal.aborted && task.value === "depth") return message(e.message);
      if (!signal.aborted) message("無法辨識照片，請檢查圖片格式與本機服務。");
    }
  }
  $("photo").onclick = () => $("file").click();
  $("file").onchange = () => {
    const file = $("file").files[0];
    $("file").value = "";
    if (file) photo(file);
  };
  $("demo").onclick = () => photo();
  function tab(cam) {
    $("desk").classList.toggle("split", cam);
    $("video").hidden = !cam;
    $("cam").classList.toggle("active", cam);
    $("model").classList.toggle("active", !cam);
    if (cam) connect();
    else close();
  }
  $("cam").onclick = () => tab(true);
  $("model").onclick = () => tab(false);
  window.addEventListener("pagehide", close);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !$("video").hidden) close();
  });
}
