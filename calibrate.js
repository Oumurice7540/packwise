import { deviceKey, profile } from "./rig";
const $ = (id) => document.getElementById(id);
export function calibration(capture) {
  const samples = new Map(),
    note = $("calStatus");
  const video = () =>
    $("which").value === "main"
      ? document.querySelector("video")
      : $("sideVideo");
  function info() {
    const v = video(),
      data = profile(v);
    note.textContent = !deviceKey(v)
      ? "請先開啟指定鏡頭。"
      : data
        ? "此解析度已校正 · RMS " + data.rms + " px"
        : "此解析度尚未校正";
  }
  $("which").onchange = info;
  $("calibration").ontoggle = info;
  for (const v of document.querySelectorAll("video"))
    v.addEventListener("loadedmetadata", info);
  $("forget").onclick = () => {
    const key = deviceKey(video());
    if (key) {
      samples.delete(key);
      localStorage.removeItem(key);
    }
    info();
  };
  $("take").onclick = async () => {
    const v = video(),
      key = deviceKey(v);
    if (!key || v.readyState < 2) return info();
    $("take").disabled = true;
    try {
      const body = await new Promise((r) =>
        capture(v, v.videoWidth, v.videoHeight).toBlob(r, "image/jpeg", 0.95),
      );
      const { size, points, error } = await (
        await fetch("/api/detect?mode=board", { method: "POST", body })
      ).json();
      if (error) throw Error(error);
      if (deviceKey(v) !== key) return;
      const list = samples.get(key) || [];
      if (
        list.some((p) =>
          p.every(
            ([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]) < 12,
          ),
        )
      )
        throw Error("取景過於相近，請移動或傾斜棋盤。");
      list.push(points);
      samples.set(key, list);
      note.textContent = "已擷取 " + list.length + " / 6 張";
      if (list.length >= 6) {
        const res = await fetch("/api/calibrate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ size, samples: list }),
        });
        const data = await res.json();
        if (!res.ok) {
          list.shift();
          throw Error(data.detail || "校正失敗");
        }
        localStorage.setItem(key, JSON.stringify(data));
        samples.delete(key);
        info();
      }
    } catch (e) {
      note.textContent = e.message;
    } finally {
      $("take").disabled = false;
    }
  };
}
