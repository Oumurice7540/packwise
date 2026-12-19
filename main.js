import { initWorkstation } from "./workstation";
import { station } from "./station";
import "./style.css";
import { initCamera } from "./camera";
import { suggestion } from "./catalog";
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
import { plan, volume, boxes } from "./packing";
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
const samples = [
  ["精裝書籍", [25, 18, 4], 800, 0, false, true, 1],
  ["玻璃香水", [10, 6, 15], 500, 2, true, false, 2],
  ["無線耳機", [15, 10, 8], 250, 1, false, true, 6],
  ["純棉上衣", [25, 20, 5], 300, 0, false, true, 1],
  ["陶瓷馬克杯", [12, 10, 12], 400, 2, true, false, 2],
].map(([name, size, weight, pad, fragile, stack, rotation]) => ({
  name,
  size,
  weight,
  pad,
  fragile,
  stack,
  rotation,
  qty: 1,
}));
let rows =
    JSON.parse(localStorage.getItem("pack-v1") || "null") || samples.slice(),
  result,
  step = 0,
  timer,
  edit;
let angle = 0.59,
  tilt = 0.64,
  zoom = 1;
const fmt = (v) => v.join(" × ");
const escapeName = (n) => n.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const sizes = ["S", "M", "L", "XL"];
boxes.forEach((b, i) =>
  $("box").add(new Option(sizes[i] + "　" + fmt(b) + " cm", i)),
);
const scene = $("scene");
const render = () => draw(scene, result, step, angle, tilt, zoom);
function stop() {
  clearInterval(timer);
  timer = null;
}
const work = station(
  () => rows,
  () => result,
  update,
);
const inventory = new Map(
  JSON.parse(localStorage.getItem("pack-skus") || "[]"),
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
  result = plan(rows, +$("box").value, work.locks);
  if (work.locks.length && result && work.locks.length < result.placed.length)
    step = work.locks.length + 1;
  work.render();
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
        ["建議紙箱", sizes[result.index] + " · " + fmt(result.box) + " cm"],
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
      ]
        .map(([k, v]) => "<div>" + k + "<b>" + v + "</b></div>")
        .join("")
    : rows.length
      ? "找不到可行擺法，請改用更大的紙箱或分批裝箱。"
      : "尚無商品";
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
    $("box").value = -1;
    update();
  }
};
$("reset").onclick = () => {
  if (confirm("用範例取代目前清單？")) {
    if (!work.guard()) return;
    rows = samples.slice();
    $("box").value = -1;
    update();
  }
};
const modal = document.querySelector("dialog"),
  form = document.querySelector("form"),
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
const presets = JSON.parse(localStorage.getItem("pack-presets") || "[]");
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
  f.fragile.checked = !!r.fragile;
  f.stack.checked = r.stack;
  f.stack.disabled = !!r.fragile;
}
f.fragile.onchange = () => {
  f.stack.disabled = f.fragile.checked;
  if (f.fragile.checked) {
    f.stack.checked = false;
    if (!+f.n5.value) f.n5.value = 2;
  }
};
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
  if (!f.product.value.trim()) return alert("請輸入商品名稱");
  if (rows.reduce((v, r, i) => v + (i === edit ? 0 : r.qty), qty) > 20)
    return alert("單次最多計算 20 件");
  const item = {
    sku: f.sku.value.trim(),
    name: f.product.value.trim(),
    size: [x, y, z],
    weight,
    qty,
    pad,
    rotation: +f.rotation.value,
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
initWorkstation(() => [result, step]);
initCamera(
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
update();
