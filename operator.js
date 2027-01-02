import { placementIssue } from "./packing.js";

const $ = (id) => document.getElementById(id);
const unit = (a) => a.join(" × ") + " cm";
const ns = "http://www.w3.org/2000/svg";
function svgNode(type, attrs, label) {
  const el = document.createElementNS(ns, type);
  for (const [k, value] of Object.entries(attrs)) el.setAttribute(k, value);
  if (label != null) el.textContent = label;
  return el;
}

// Use the same fields and confirmation path as the full station.
// The diagram previews edits, but never locks an unconfirmed placement.
export function initOperator(getPlan, getCount, stop) {
  let active = localStorage.getItem("pack-operator") === "true";
  function preview() {
    const result = getPlan();
    if (!active || !result) return;
    const n = getCount(), item = result.placed[n];
    const [w, d] = result.box;
    const scale = Math.min(455 / w, 320 / d);
    const left = (530 - w * scale) / 2, top = (394 - d * scale) / 2;
    const map = svgNode("svg", {
      viewBox: "0 0 530 394", role: "img",
      "aria-label": "紙箱俯視圖，左上角為原點。藍灰為已放商品，綠色為本件預覽。",
    });
    const put = (type, attr, text) => map.append(svgNode(type, attr, text));
    put("rect", { x: left, y: top, width: w*scale, height: d*scale, rx: 3,
      stroke: "#133c58", "stroke-width": 3, fill: "#fff" });
    const line = (x1, y1, x2, y2) =>
      put("line", { x1, y1, x2, y2, stroke: "#dce9f0" });
    const pitch = Math.max(1, Math.ceil(Math.max(w, d) / 10 / 5) * 5);
    for (let x = pitch; x < w; x += pitch)
      line(left+x*scale, top, left+x*scale, top+d*scale);
    for (let y = pitch; y < d; y += pitch)
      line(left, top+y*scale, left+w*scale, top+y*scale);
    function label(x, y, text, fill = "#2d5367", size = 16) {
      put("text", { x, y, fill, "font-size": size, "text-anchor": "middle",
        "font-weight": 700 }, text);
    }
    label(265, top - 13, "X　" + w + " cm　→");
    label(left - 19, 191, "Y");
    label(left - 19, 212, d, "#2d5367", 14);
    label(left - 19, 232, "↓");
    function block(p, s, text, selected) {
      const x = left + p[0]*scale, y = top + p[1]*scale;
      const width = s[0]*scale, height = s[1]*scale;
      put("rect", { x, y, width, height,
        fill: selected ? "#0c8377" : "#d3e1ed",
        stroke: selected ? "#004f49" : "#7796ab", "stroke-width": 1.6 });
      if (width > 21 && height > 21)
        label(x+width/2, y+height/2+6, text, selected ? "#fff" : "#264961", 17);
    }
    const fixed = result.placed.slice(0, n);
    fixed.forEach((a, i) => block(a.p, a.s, i + 1, false));
    if (item) {
      const p = ["px", "py", "pz"].map((key) => $(key).valueAsNumber);
      const s = $("pose").value.split(",").map(Number);
      const issue = placementIssue({ ...item, p, s }, result.box, fixed);
      $("pickPosition").textContent = issue ? "位置或支撐待檢查，請核對欄位。" :
        "距左 " + p[0] + "　距上 " + p[1] + "　底高 " + p[2] + " cm";
      if (!issue) block(p, s, n + 1, true);
    }
    put("circle", { cx: left, cy: top, r: 5, fill: "#f6a02e", stroke: "#fff" });
    $("pickMap").replaceChildren(map);
  }
  function render() {
    const plan = getPlan();
    if (!plan) active = false;
    $("simple").disabled = !plan;
    $("simple").title = plan ? "" : "請先建立可用的裝箱配置";
    $("simple").textContent = active ? "返回完整工作站" : "簡易作業員模式";
    $("simple").setAttribute("aria-pressed", String(active));
    document.body.classList.toggle("operator", active);
    $("pickView").hidden = $("pickCard").hidden = $("pickPosition").hidden = !active;
    if (!active) return;
    const n = getCount(), total = plan.placed.length, a = plan.placed[n];
    const hasFragile = plan.placed.some((x) => x.fragile || x.loadTier === "fragile");
    const hintEl = $("operatorHint");
    if (hintEl) {
      hintEl.textContent =
        total <= 3 && !hasFragile
          ? "【簡單單分級】僅 " + total + " 件非易碎品，熟手看 1 秒箱號與合規綠燈即可直接封箱。"
          : "【複合單引導】共 " + total + " 件" + (hasFragile ? "（含易碎品）" : "") + "，建議依序對照下方俯視圖或區塊群組放入。";
    }
    const blockEl = $("blockSummary");
    if (blockEl) {
      const multiBlocks = (plan.blocks || []).filter((b) => b.count >= 2);
      blockEl.hidden = !multiBlocks.length;
      blockEl.textContent = multiBlocks.length
        ? "同款區塊快速擺放：" + multiBlocks.map((b) => b.label).join(" ｜ ")
        : "";
    }
    $("pickBox").textContent = plan.carton.name + "　內徑 " + unit(plan.box);
    $("pickStep").textContent = a ? "第 " + (n + 1) + " 件　／　共 " + total + " 件" : "核對完成";
    $("pickName").textContent = a ? a.name : "請檢查防護並封箱";
    $("pickCare").textContent = a ? [
      a.sku ? "核對 " + a.sku : "人工核對",
      a.fragile ? "易碎" : "", a.rotation === 1 ? "方向固定" : a.rotation === 2 ? "保持直立" : "",
      !a.stack || a.fragile ? "上方禁疊" : "",
      a.pad ? "每面緩衝 " + a.pad + " cm" : "",
    ].filter(Boolean).join("　·　") : "逐件對照明細後，確認實物數量與箱蓋。";
    preview();
  }
  $("simple").onclick = () => {
    stop();
    active = !active;
    if (active && $("cam").classList.contains("active")) $("model").click();
    localStorage.setItem("pack-operator", String(active));
    render();
    window.scrollTo(0, 0);
    window.dispatchEvent(new Event("resize"));
  };
  $("pending").addEventListener("input", preview);
  $("pending").addEventListener("placementpreview", preview);
  return { render };
}
