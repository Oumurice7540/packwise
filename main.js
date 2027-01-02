import { initWorkstation } from "./workstation";
import { initTrials } from "./trials.js";
import { samples } from "./samples.js";
import { station } from "./station";
import "./style.css";
import { initCamera } from "./camera";
import { suggestion } from "./catalog";
import {
  evaluateMoenv,
  compareCarriers,
  esgReportCSV,
} from "./compliance.js";
import { initScale } from "./scale.js";
import {
  exportWorkstationJSON,
  importWorkstationJSON,
  generateInternalSku,
  printBarcodeLabel,
} from "./backup.js";
import { escapeHtml, safeReadJSON, isPositiveRows, isPlainObject } from "./storage.js";
import {
  createIcons,
  PackageOpen,
  RotateCcw,
  Plus,
  Box,
  ShieldCheck,
  Video,
  Scan,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
} from "lucide";
import { volume } from "./packing";
import { initCartons } from "./cartons.js";
import { initOperator } from "./operator.js";
import { draw, colors } from "./view";
const icons = () =>
  createIcons({
    icons: {
      PackageOpen,
      RotateCcw,
      Plus,
      Box,
      ShieldCheck,
      Video,
      Scan,
      Pencil,
      ChevronLeft,
      ChevronRight,
      Play,
      Pause,
    },
  });
const $ = (id) => document.getElementById(id);
let rows = safeReadJSON("pack-v1", null, isPositiveRows) || samples.slice(),
  result,
  step = 0,
  timer,
  edit;
let angle = 0.59,
  tilt = 0.64,
  zoom = 1;
const fmt = (v) => v.join(" × ");
const escapeName = escapeHtml;
const MAX_PROOF_SHOTS = 30;
let wsApi = null;
let complianceRenderedInPass = false;
let toastTimer = null;

function notify(message, isError = false) {
  const el = $("toastBanner");
  if (!el) return;
  el.textContent = message;
  el.dataset.error = isError ? "true" : "false";
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 4500);
}
const cartons = initCartons(update);
const scene = $("scene");
const render = () => draw(scene, result, step, angle, tilt, zoom);
function stop() {
  clearInterval(timer);
  timer = null;
}
let lastPackGrams = 200;
let lastCarrierSummary = null;
let lastMoenv = null;
let cameraApi = null;
const proofShots = [];
const esgLog = safeReadJSON("pack-esg-log-v1", [], Array.isArray);

function renderProofs() {
  const countEl = $("proofCount");
  const gallery = $("proofGallery");
  const expBtn = $("exportProof");
  if (!gallery) return;
  if (countEl) countEl.textContent = `${proofShots.length} 張`;
  if (expBtn) expBtn.disabled = proofShots.length === 0;
  gallery.replaceChildren(
    ...proofShots.map((shot, idx) => {
      const card = document.createElement("div");
      card.className = "proofCard";
      const img = document.createElement("img");
      img.src = shot.dataUrl;
      img.alt = shot.label;
      const meta = document.createElement("div");
      meta.textContent = `#${idx + 1} ${shot.label} (${shot.kb} KB)`;
      card.append(img, meta);
      return card;
    }),
  );
}

function captureProof(label) {
  if (!cameraApi) return;
  const orderNo = ($("orderNo")?.value || "").trim() || "未填單號";
  wsApi?.renderNow?.();
  const shot = cameraApi.captureLayerProof(`${orderNo} · ${label}`);
  if (proofShots.length >= MAX_PROOF_SHOTS) proofShots.shift();
  proofShots.push(shot);
  renderProofs();
}

const scale = initScale((grams, source) => {
  const input = $("scaleGrams");
  if (input && source === "usb" && grams != null) input.value = grams;
  work.quote();
  renderCompliance();
});

function renderCompliance() {
  const panel = $("compliancePanel");
  if (!panel) return;
  const goodsGrams = rows.reduce((n, r) => n + r.qty * r.weight, 0);
  const packGrams =
    scale.grams != null && scale.grams >= goodsGrams
      ? Math.round(scale.grams - goodsGrams)
      : lastPackGrams;
  lastMoenv = evaluateMoenv(goodsGrams, packGrams);
  const badge = $("moenvBadge");
  if (badge) {
    badge.dataset.status = lastMoenv.status;
    badge.textContent = `環境部包材重量比：${lastMoenv.statusLabel} ｜ ${lastMoenv.band} ｜ 預估減碳 ${lastMoenv.savedCo2Kg} kg CO₂e`;
  }
  const notice = $("moenvNotice");
  if (notice) notice.textContent = lastMoenv.notice;

  const carrier = compareCarriers(rows, result, cartons.list(), packGrams);
  lastCarrierSummary = carrier;
  const grid = $("carrierPanel");
  if (grid) {
    const cards = [];
    if (carrier.softBag) {
      cards.push(
        `<div class="carrierCard softbag"><strong>${escapeName(carrier.softBag.label)}</strong><div>${escapeName(carrier.softBag.reason)}</div></div>`,
      );
    }
    carrier.options.forEach((opt, i) => {
      const isBest = i === 0;
      const saveTag =
        isBest && carrier.saving > 0
          ? `（比最高價省 NT$ ${carrier.saving}）`
          : "";
      cards.push(
        `<div class="carrierCard${isBest ? " best" : ""}"><strong>${isBest ? "★ 最省方案 · " : ""}${escapeName(opt.carrier)} · NT$ ${opt.price}</strong><div>${escapeName(opt.detail)} ${saveTag}</div></div>`,
      );
    });
    if (!cards.length) {
      cards.push(`<div class="carrierCard">請新增商品以計算台灣超商／黑貓物流方案。</div>`);
    }
    grid.innerHTML = cards.join("");
  }
}

const work = station(
  () => rows,
  () => result,
  update,
  cartons,
  {
    getScaleGrams: () => scale.grams,
    onQuoteUpdated: ({ packGrams }) => {
      lastPackGrams = packGrams;
      complianceRenderedInPass = true;
      renderCompliance();
    },
    onItemLocked: ({ step, total, item }) => {
      captureProof(`第 ${step}/${total} 件 ${item.name}`);
    },
  },
);
const operator = initOperator(() => result, () => work.locks.length, stop);
const inventory = new Map(
  safeReadJSON(
    "pack-skus",
    [],
    (v) =>
      Array.isArray(v) &&
      v.every((e) => Array.isArray(e) && e.length === 2 && typeof e[0] === "string" && isPlainObject(e[1])),
  ),
);
function suggestions() {
  $("skus").replaceChildren(
    ...Array.from(inventory, ([code, item]) => new Option(item.name, code)),
  );
}
suggestions();
function lookup(code) {
  if (!code) return;
  open(-1);
  const saved = inventory.get(code);
  if (saved) fill({ ...saved, qty: 1 });
  else {
    f.sku.value = code;
    f.product.focus();
  }
  $("lookup").value = "";
}
$("find").onclick = () => lookup($("lookup").value.trim());
$("lookup").onkeydown = (e) => {
  if (e.key === "Enter") $("find").click();
};
function update() {
  stop();
  step = 0;
  localStorage.setItem("pack-v1", JSON.stringify(rows));
  result = cartons.solve(rows, +$("box").value, work.locks, work.fallback);
  if (work.locks.length && result && work.locks.length < result.placed.length)
    step = work.locks.length + 1;
  complianceRenderedInPass = false;
  work.render();
  operator.render();
  $("count").textContent = rows.reduce((n, r) => n + r.qty, 0) + " 件";
  $("clear").hidden = !rows.length;
  $("list").innerHTML =
    rows
      .map(
        (r, i) =>
          `<button class="row"><span class="tile" style="color:${colors[i % 6]}"><i data-lucide="box"></i></span><div>${escapeName(r.name)}${r.sku ? " · " + escapeName(r.sku) : ""} ${r.fragile ? "<em>易碎</em>" : ""}<small>${fmt(r.size)} cm · ${r.weight} g</small></div>×${r.qty}<i data-lucide="pencil"></i></button>`,
      )
      .join("") || "請新增商品";
  Array.from($("list").children).forEach((b, i) => (b.onclick = () => open(i)));
  $("tips").textContent =
    rows
      .filter((r) => r.pad || r.fragile)
      .map(
        (r) =>
          r.name +
          (r.pad
            ? " 每面預留 " + r.pad + " cm 緩衝。"
            : " 尚未預留緩衝，請確認防護。"),
      )
      .join(" ") + " 封箱前請確認空隙與承重。";
  $("stats").innerHTML = result
    ? [
        [$("box").value === "-1" ? "建議紙箱" : "使用紙箱", escapeName(result.carton.name) + " · " + fmt(result.box) + " cm"],
        [
          "空間利用率（含包材）",
          ((100 * result.used) / volume(result.box)).toFixed(1) + "%",
        ],
        [
          "剩餘空間",
          ((volume(result.box) - result.used) / 1000).toFixed(2) + " L",
        ],
        [
          "商品總重",
          rows.reduce((n, r) => n + r.qty * r.weight, 0) / 1000 + " kg",
        ],
        [
          "重心偏移",
          result.cg
            ? `${result.cg.offsetPct}%${result.cg.balanced ? "（穩定）" : "（偏側）"}`
            : "—",
        ],
      ]
        .map(([k, v]) => "<div>" + k + "<b>" + v + "</b></div>")
        .join("")
    : rows.length && $("box").options.length === 1
      ? "沒有可用箱型。請更新庫存或啟用預設紙箱。"
      : rows.length
      ? "單箱無法容納。請查看下方「自動拆箱與台灣物流比價」方案，或改用較大箱型。"
      : "尚無商品";
  if (!complianceRenderedInPass) renderCompliance();
  guide();
}
function guide() {
  document.dispatchEvent(new Event("guidechange"));
  render();
  const g = $("guide");
  if (!result) {
    g.innerHTML = "";
    icons();
    return;
  }
  const a = result.placed[step - 1],
    total = result.placed.length;
  g.innerHTML = `<div><small>${step ? "步驟 " + step + " / " + total : "裝箱引導"}</small><strong>${step ? escapeName(a.name) : "完整配置 · 共 " + total + " 件"}</strong><small>${step ? "起點 (" + a.p.join(", ") + ") cm　含包材 " + fmt(a.s) + " cm" + (a.pad ? "　每面緩衝 " + a.pad + " cm" : "") : "點選播放，依序查看每件商品的位置"}</small></div>
 <button id="prev" aria-label="上一步" ${step ? "" : "disabled"}><i data-lucide="chevron-left"></i></button><button class="primary" id="play"><i data-lucide="${timer ? "pause" : "play"}"></i>${timer ? "暫停" : "播放"}</button><button id="next" aria-label="下一步"><i data-lucide="chevron-right"></i></button>`;
  $("prev").onclick = () => {
    stop();
    step--;
    guide();
  };
  $("next").onclick = () => {
    stop();
    step = (step + 1) % (total + 1);
    guide();
  };
  $("play").onclick = () => {
    if (timer) stop();
    else {
      const advance = () => {
        step = (step % total) + 1;
        if (step === total) stop();
        guide();
      };
      timer = setInterval(advance, 2400);
      advance();
    }
    guide();
  };
  icons();
}
$("box").onchange = update;
$("clear").onclick = () => {
  if (confirm("清空本次商品清單？已記住的規格會保留。")) {
    if (!work.guard()) return;
    rows = [];
    proofShots.length = 0;
    renderProofs();
    $("box").value = -1;
    update();
  }
};
$("reset").onclick = () => {
  if (confirm("用範例取代目前清單？")) {
    if (!work.guard()) return;
    rows = samples.slice();
    proofShots.length = 0;
    renderProofs();
    $("box").value = -1;
    update();
  }
};
const modal = document.querySelector("dialog"),
  form = modal.querySelector("form"),
  f = form.elements;
$("numbers").innerHTML = [
  "長 cm",
  "寬 cm",
  "高 cm",
  "重量 g",
  "數量",
  "單面緩衝 cm",
]
  .map(
    (v, i) =>
      `<label>${v}<input type="number" required min="${i === 5 ? 0 : 1}" max="${[200, 200, 200, 99999, 20, 20][i]}" name="n${i}"></label>`,
  )
  .join("");
const presets = safeReadJSON("pack-presets", [], Array.isArray);
let selection;
function open(i, group = null, done = null) {
  selection = group ? { group, done } : null;
  $("recognition").hidden = $("rememberRow").hidden = !group;
  $("remember").checked = false;
  form.querySelector(".primary").textContent = group ? "加入清單" : "儲存";
  edit = i;
  const r = rows[i] || {
    name: "",
    size: [10, 10, 10],
    weight: 100,
    qty: 1,
    pad: 0,
    rotation: 6,
    stack: true,
  };
  $("title").textContent = i < 0 ? "新增商品" : "編輯商品";
  $("delete").hidden = i < 0;
  if (group) {
    $("title").textContent = "確認辨識商品";
    const defaults = suggestion(group.category);
    $("advice").textContent =
      defaults.note + " 尺寸、重量須實測，若同類商品規格不同，請分開掃描。";
    const options = $("presets");
    const choices = presets.filter((p) => p.category === group.category);
    options.replaceChildren(new Option("手動輸入尺寸與重量", ""));
    choices.forEach((p, index) =>
      options.add(
        new Option(
          p.name + " · " + fmt(p.size) + " cm · " + p.weight + " g",
          index,
        ),
      ),
    );
    options.onchange = () => {
      const item = choices[options.value] || {
        ...defaults,
        name: group.name,
        size: ["", "", ""],
        weight: "",
      };
      fill({ ...item, qty: group.qty });
    };
    options.onchange();
  } else fill(r);
  modal.showModal();
}
function fill(r) {
  f.sku.value = r.sku || "";
  f.product.value = r.name;
  [...r.size, r.weight, r.qty, r.pad].forEach((v, j) => (f["n" + j].value = v));
  f.rotation.value = r.rotation;
  if (f.loadTier) {
    f.loadTier.value =
      r.loadTier || (r.fragile || r.stack === false ? "fragile" : "standard");
  }
  if (f.compressible) {
    f.compressible.value = String(r.compressible || 1);
  }
  f.fragile.checked = !!r.fragile;
  f.stack.checked = r.stack;
  f.stack.disabled = !!r.fragile;
}
f.fragile.onchange = () => {
  f.stack.disabled = f.fragile.checked;
  if (f.fragile.checked) {
    f.stack.checked = false;
    if (f.loadTier) f.loadTier.value = "fragile";
    if (!+f.n5.value) f.n5.value = 2;
  } else if (f.loadTier && f.loadTier.value === "fragile") {
    f.loadTier.value = "standard";
  }
};
if (f.loadTier) {
  f.loadTier.onchange = () => {
    if (f.loadTier.value === "fragile") {
      f.fragile.checked = true;
      f.stack.checked = false;
      f.stack.disabled = true;
    } else {
      f.fragile.checked = false;
      f.stack.disabled = false;
      f.stack.checked = true;
    }
  };
}
if ($("genSku")) {
  $("genSku").onclick = () => {
    f.sku.value = generateInternalSku("PW");
  };
}
if ($("printSku")) {
  $("printSku").onclick = () => {
    if (!f.sku.value.trim()) f.sku.value = generateInternalSku("PW");
    const dims = [f.n0.value, f.n1.value, f.n2.value].filter(Boolean).join("×");
    printBarcodeLabel(
      f.sku.value.trim(),
      f.product.value.trim() || "白牌商品",
      dims ? `${dims} cm · ${f.n3.value || 0} g` : "",
    );
  };
}
$("add").onclick = () => open(-1);
$("cancel").onclick = () => modal.close();
$("delete").onclick = () => {
  if (!work.guard()) return;
  rows.splice(edit, 1);
  modal.close();
  update();
};
form.onsubmit = (e) => {
  e.preventDefault();
  const [x, y, z, weight, qty, pad] = Array.from(
    { length: 6 },
    (_, i) => +f["n" + i].value,
  );
  if (!f.product.value.trim()) return notify("請輸入商品名稱", true);
  if (rows.reduce((v, r, i) => v + (i === edit ? 0 : r.qty), qty) > 20)
    return notify("單次最多計算 20 件", true);
  const item = {
    sku: f.sku.value.trim(),
    name: f.product.value.trim(),
    size: [x, y, z],
    weight,
    qty,
    pad,
    rotation: +f.rotation.value,
    loadTier: f.loadTier ? f.loadTier.value : f.fragile.checked ? "fragile" : "standard",
    compressible: f.compressible ? +f.compressible.value : 1,
    stack: f.stack.checked,
    fragile: f.fragile.checked,
  };
  if (item.sku && inventory.has(item.sku)) {
    const previous = inventory.get(item.sku);
    if (
      JSON.stringify({ ...previous, qty: 1 }) !==
        JSON.stringify({ ...item, qty: 1 }) &&
      !confirm("更新此 SKU 的本機規格？既有訂單列會保留原規格。")
    )
      return;
  }
  if (!work.guard()) return;
  if (item.sku) {
    inventory.set(item.sku, item);
    localStorage.setItem("pack-skus", JSON.stringify([...inventory]));
    suggestions();
  }
  rows[edit < 0 ? rows.length : edit] = item;
  if (selection) {
    const category = selection.group.category;
    if ($("remember").checked) {
      const index = presets.findIndex(
        (p) => p.category === category && p.name === item.name,
      );
      presets[index < 0 ? presets.length : index] = { ...item, category };
      localStorage.setItem("pack-presets", JSON.stringify(presets));
    }
    selection.done();
  }
  modal.close();
  update();
};
scene.onpointerdown = (e) => scene.setPointerCapture(e.pointerId);
scene.onpointermove = (e) => {
  if (scene.hasPointerCapture(e.pointerId)) {
    angle += e.movementX * 0.01;
    tilt = Math.min(1.57, Math.max(0.1, tilt + e.movementY * 0.01));
    render();
  }
};
scene.onwheel = (e) => {
  e.preventDefault();
  zoom = Math.min(3, Math.max(0.5, zoom - e.deltaY * 0.001));
  render();
};
$("top").onclick = () => {
  angle = 0;
  tilt = Math.PI / 2;
  zoom = 1;
  render();
};
$("home").onclick = () => {
  angle = 0.59;
  tilt = 0.64;
  zoom = 1;
  render();
};
initTrials(() => rows, cartons.snapshot);
wsApi = initWorkstation(() => [result, step]);
cameraApi = initCamera(
  (group, done) => open(-1, group, done),
  () => [result, step],
  (objects, pose) => work.observe(objects, step, pose),
  (code) => {
    if (result?.placed[work.locks.length]?.sku) {
      $("check").value = code;
      $("audit").textContent =
        code === result.placed[work.locks.length].sku
          ? "條碼符合，請核對位置。"
          : "條碼不符合待放商品。";
      $("station").scrollIntoView({ block: "center" });
    } else lookup(code);
  },
);

// Three-lane separation: High-Speed Shipping vs. 3-Sec Onboarding vs. 3D Visual Lab
function setLane(id, mode, openCam = true) {
  ["laneShip", "laneOnboard", "laneLab"].forEach((k) =>
    $(k)?.classList.toggle("active", k === id),
  );
  if (openCam) {
    cameraApi?.tab(true);
    cameraApi?.setTask(mode);
  }
}
if ($("laneShip")) $("laneShip").onclick = () => setLane("laneShip", "l_bracket", true);
if ($("laneOnboard")) $("laneOnboard").onclick = () => setLane("laneOnboard", "top", true);
if ($("laneLab")) $("laneLab").onclick = () => setLane("laneLab", "depth", true);

// USB digital scale & manual weight entry
if ($("connectScale")) {
  $("connectScale").onclick = async () => {
    try {
      if (scale.connected) {
        await scale.disconnect();
        $("connectScale").textContent = "連接 USB 電子秤";
      } else {
        await scale.connect();
        $("connectScale").textContent = "已連線（中斷電子秤）";
      }
    } catch (e) {
      notify(e.message || "無法連接 USB 電子秤，請改用手動輸入實測總重。", true);
    }
  };
}
if ($("scaleGrams")) {
  $("scaleGrams").oninput = (e) => {
    scale.setManual(e.target.value === "" ? null : e.target.valueAsNumber);
  };
}

// ESG compliance log & CSV export
if ($("logEsg")) {
  $("logEsg").onclick = () => {
    if (!lastMoenv || !result) return notify("請先建立可行配置再記錄 ESG。", true);
    const entry = {
      timestamp: new Date().toISOString(),
      orderNo: ($("orderNo")?.value || "").trim(),
      cartonName: result.carton?.name || "",
      goodsGrams: lastMoenv.goodsGrams,
      packGrams: lastMoenv.packGrams,
      ratioPct: lastMoenv.ratioPct,
      limitPct: lastMoenv.limitPct,
      statusLabel: lastMoenv.statusLabel,
      savedCo2Kg: lastMoenv.savedCo2Kg,
      carrier: lastCarrierSummary?.best?.carrier || "",
      freight: lastCarrierSummary?.best?.price ?? "",
    };
    esgLog.push(entry);
    localStorage.setItem("pack-esg-log-v1", JSON.stringify(esgLog));
    notify(`已記錄第 ${esgLog.length} 筆 ESG 合規資料。`);
  };
}
if ($("exportEsg")) {
  $("exportEsg").onclick = () => {
    const entries = esgLog.length
      ? esgLog
      : lastMoenv && result
        ? [
            {
              timestamp: new Date().toISOString(),
              orderNo: ($("orderNo")?.value || "").trim(),
              cartonName: result.carton?.name || "",
              goodsGrams: lastMoenv.goodsGrams,
              packGrams: lastMoenv.packGrams,
              ratioPct: lastMoenv.ratioPct,
              limitPct: lastMoenv.limitPct,
              statusLabel: lastMoenv.statusLabel,
              savedCo2Kg: lastMoenv.savedCo2Kg,
              carrier: lastCarrierSummary?.best?.carrier || "",
              freight: lastCarrierSummary?.best?.price ?? "",
            },
          ]
        : [];
    if (!entries.length) return notify("尚無可匯出的 ESG 紀錄。", true);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([esgReportCSV(entries)], { type: "text/csv;charset=utf-8" }),
    );
    a.download = "Packwise-MOENV-ESG.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
}

// Offline workstation backup export / import
if ($("exportBackup")) {
  $("exportBackup").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([exportWorkstationJSON()], { type: "application/json" }),
    );
    a.download = "Packwise-workstation-backup.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
}
if ($("importBackup")) {
  $("importBackup").onclick = () => $("backupFile").click();
}
if ($("backupFile")) {
  $("backupFile").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const count = importWorkstationJSON(await file.text());
      notify(`已還原 ${count} 項本機設定，即將重新整理頁面…`);
      setTimeout(() => location.reload(), 900);
    } catch (err) {
      notify(err.message || "匯入失敗，請確認備份 JSON 格式。", true);
    }
  };
}

// Layer-by-Layer Proof Snapshot controls
if ($("snapProof")) $("snapProof").onclick = () => captureProof("手動留證");
if ($("clearProof")) {
  $("clearProof").onclick = () => {
    proofShots.length = 0;
    renderProofs();
  };
}
if ($("exportProof")) {
  $("exportProof").onclick = () => {
    const orderNo = ($("orderNo")?.value || "").trim() || "未填單號";
    const safeFileOrder = orderNo.replace(/[^\w\u4e00-\u9fff-]/g, "_").slice(0, 40) || "proof";
    const safeOrder = escapeName(orderNo);
    const html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><title>Packwise 分層留證 ${safeOrder}</title><style>body{font-family:"Microsoft JhengHei",sans-serif;max-width:960px;margin:20px auto;padding:0 16px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px}.card{border:1px solid #cbd5e1;border-radius:10px;overflow:hidden}img{width:100%;display:block}.meta{padding:8px 10px;font-size:13px}</style></head><body><h1>Packwise 封箱前分層防客訴留證</h1><p>物流單號：${safeOrder} ｜ 匯出時間：${escapeName(new Date().toLocaleString("zh-TW"))}</p><div class="grid">${proofShots.map((s, i) => `<div class="card"><img src="${escapeName(s.dataUrl)}"/><div class="meta">#${i + 1} ${escapeName(s.label)} (${s.kb} KB)</div></div>`).join("")}</div></body></html>`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    a.download = `Packwise-proof-${safeFileOrder}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
}
renderProofs();
update();
