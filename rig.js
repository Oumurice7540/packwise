import { safeReadJSON, isPlainObject } from "./storage.js";

const $ = (id) => document.getElementById(id);
const side = () => $("sideVideo");
export function deviceKey(v) {
  const id = v.srcObject?.getVideoTracks()[0]?.getSettings()?.deviceId;
  return id && "pack-cal-" + id + "-" + v.videoWidth + "x" + v.videoHeight;
}
export function profile(v) {
  const key = deviceKey(v);
  return key && safeReadJSON(key, null, isPlainObject);
}
export function rig(video, close) {
  const primary = $("primary"),
    secondary = $("secondary"),
    selector = $("rig"),
    status = $("rigStatus");
  const chosen = safeReadJSON("pack-devices", {}, isPlainObject);
  selector.value = chosen.mode || "one";
  secondary.hidden = selector.value !== "two";
  const api = navigator.mediaDevices;
  const streamFor = (id) =>
    api.getUserMedia({
      video: id ? { deviceId: { exact: id } } : { facingMode: "environment" },
      audio: false,
    });
  async function list() {
    if (!api?.enumerateDevices) return;
    const devices = (await api.enumerateDevices()).filter(
      (d) => d.kind === "videoinput" && d.deviceId,
    );
    for (const el of [primary, secondary]) {
      el.replaceChildren(
        new Option(el === primary ? "預設主鏡頭" : "自動選第二台", ""),
      );
      devices.forEach((d, i) =>
        el.add(new Option(d.label || "鏡頭 " + (i + 1), d.deviceId)),
      );
      if (devices.some((d) => d.deviceId === chosen[el.id]))
        el.value = chosen[el.id];
    }
    return devices;
  }
  function enumerate() {
    list().catch(
      () => (status.textContent = "設備清單不可用，請檢查相機權限。"),
    );
  }
  $("refresh").onclick = enumerate;
  api?.addEventListener?.("devicechange", enumerate);
  enumerate();
  function release() {
    side()
      .srcObject?.getTracks()
      .forEach((t) => t.stop());
    side().srcObject = null;
    $("aux").hidden = true;
    $("sideFrame").width = 1;
    status.textContent = "";
  }
  function fallback() {
    release();
    status.textContent = "輔助鏡頭不可用，已降級為單鏡頭。";
  }
  for (const el of [primary, secondary, selector])
    el.onchange = () => {
      close();
      secondary.hidden = selector.value !== "two";
      Object.assign(chosen, {
        mode: selector.value,
        primary: primary.value,
        secondary: secondary.value,
      });
      localStorage.setItem("pack-devices", JSON.stringify(chosen));
    };
  function assign(stream) {
    video.srcObject = stream;
    stream.getVideoTracks()[0].onended = () => {
      if (video.srcObject !== stream) return;
      const backup = side().srcObject;
      if (backup?.active) {
        side().srcObject = null;
        close();
        assign(backup);
        $("toggle").textContent = "關閉攝影機";
        $("scan").disabled = $("task").disabled;
        video.hidden = false;
        $("welcome").hidden = true;
        status.textContent = "主鏡頭斷線，已改用輔助鏡頭。請重新開始辨識。";
      } else close();
    };
  }
  async function start(signal) {
    const stream = await streamFor(primary.value);
    if (signal.aborted) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    assign(stream);
    if (selector.value !== "two") {
      enumerate();
      return;
    }
    try {
      const devices = await list();
      if (signal.aborted) return;
      const id = stream.getVideoTracks()[0].getSettings().deviceId;
      const other =
        secondary.value || devices.find((d) => d.deviceId !== id)?.deviceId;
      if (!other || other === id) return fallback();
      const aux = await streamFor(other);
      if (signal.aborted) {
        aux.getTracks().forEach((t) => t.stop());
        return;
      }
      side().srcObject = aux;
      $("aux").hidden = false;
      status.textContent = "雙鏡頭 · 主鏡頭分析，輔助鏡頭同步預覽";
      aux.getVideoTracks()[0].onended = () => {
        if (side().srcObject === aux) fallback();
      };
    } catch {
      if (!signal.aborted) fallback();
    }
  }
  return { start, release };
}
