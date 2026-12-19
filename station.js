import { estimate, locate } from "./fulfillment.js";
import { plan, orientations } from "./packing.js";
const $ = (id) => document.getElementById(id);
const axes = ["px", "py", "pz"];
const format = (a) => a.join(" × ");
export function station(getRows, getPlan, refresh) {
  let locks = [],
    box = -1,
    observation = null;
  const saved = JSON.parse(localStorage.getItem("pack-session") || "null");
  if (
    saved &&
    saved.order === JSON.stringify(getRows()) &&
    plan(getRows(), saved.box, saved.locks)
  ) {
    locks = saved.locks;
    box = saved.box;
    $("box").value = box;
  }
  const values = JSON.parse(
    localStorage.getItem("pack-rates") || "[15,5,200,6000,40,10]",
  );
  const rates = [
    "紙箱",
    "每件緩衝",
    "包材總重 g",
    "材積除數",
    "基本運費",
    "每 kg",
  ].map((label, i) => {
    const field = document.createElement("label"),
      input = document.createElement("input");
    field.append(label, input);
    $("rates").append(field);
    input.type = "number";
    input.min = i === 3 ? 1 : 0;
    input.step = "any";
    input.required = true;
    input.value = values[i];
    input.oninput = quote;
    return input;
  });
  function quote() {
    if (!getPlan()) return;
    if (rates.some((r) => !r.checkValidity()))
      return ($("quote").textContent = "請確認費率與材積除數。");
    const v = rates.map((r) => +r.value);
    localStorage.setItem("pack-rates", JSON.stringify(v));
    const { billed, material, shipping } = estimate(getPlan(), v);
    $("quote").textContent =
      "計費 " +
      billed +
      " kg · 包材 " +
      material.toFixed(2) +
      " 元 · 運費 " +
      shipping.toFixed(2) +
      " 元 · 合計 " +
      (material + shipping).toFixed(2) +
      " 元";
  }
  function commit(next, index) {
    locks = next;
    box = index;
    if (locks.length) {
      $("box").value = index;
      localStorage.setItem(
        "pack-session",
        JSON.stringify({ order: JSON.stringify(getRows()), box, locks }),
      );
    } else localStorage.removeItem("pack-session");
    refresh();
  }
  function current() {
    return getPlan()?.placed[locks.length];
  }
  function warn(msg) {
    $("audit").textContent = msg;
  }
  function observe(objects, step, pose) {
    observation =
      (!step || step === locks.length + 1) && getPlan()
        ? locate(objects, getPlan().box, current())
        : null;
    if (
      current() &&
      (!step || step === locks.length + 1) &&
      pose?.observed &&
      pose.box.every((n, i) => n === getPlan().box[i])
    ) {
      observation = pose.observed.map((v, i) =>
        Math.round(v - current().s[i] / (i === 2 ? 1 : 2)),
      );
    }
    $("observed").disabled = !observation;
  }
  function render() {
    const result = getPlan();
    $("station").hidden = !result;
    $("box").disabled = !!locks.length;
    $("undo").disabled = $("restart").disabled = !locks.length;
    if (!result) return;
    quote();
    const a = current(),
      n = locks.length,
      total = result.placed.length;
    $("progress").textContent = "已放置 " + n + " / " + total + " 件";
    $("meter").max = total;
    $("meter").value = n;
    $("log").replaceChildren(
      ...result.placed.slice(0, n).map((r) => {
        const li = document.createElement("li");
        li.textContent =
          r.name +
          " · " +
          (r.sku || "人工核對") +
          " · (" +
          r.p.join(", ") +
          ") · " +
          format(r.s) +
          " cm";
        return li;
      }),
    );
    $("pending").hidden = !a;
    $("check").value = "";
    if (!a) {
      const counts = getRows().map(() => 0);
      locks.forEach((l) => counts[l.id]++);
      const ok =
        getRows().every((r, i) => counts[i] === r.qty) &&
        plan(getRows(), box, locks);
      return warn(
        ok
          ? "清單數量與位置檢查通過。請人工確認實物、防護及封箱。"
          : "核對失敗，請重新確認清單。",
      );
    }
    warn("請核對實物與位置。若位置不同，修改起點後再確認。");
    $("target").textContent =
      "待放第 " +
      (n + 1) +
      " 件 · " +
      a.name +
      (a.sku ? " · " + a.sku : " · 人工核對") +
      " ｜ 左上角為原點，單位 cm";
    axes.forEach((id, i) => ($(id).value = a.p[i]));
    $("pose").replaceChildren(
      ...[...new Set(orientations(a).map((s) => s.join(",")))].map(
        (v) => new Option(format(v.split(",")), v),
      ),
    );
    $("pose").value = a.s.join(",");
    $("check").hidden = !a.sku;
  }
  $("observed").onclick = () => {
    if (!observation) return;
    $("px").value = observation[0];
    $("py").value = observation[1];
    if (observation.length === 3) $("pz").value = observation[2];
    $("pose").value = current().s.join(",");
    warn(
      observation.length === 3
        ? "已帶入頂面標記估計座標，請複核底高與方向。"
        : "已帶入輪廓中心推算的 X、Y。底高與方向請人工核實。",
    );
  };
  $("lock").onclick = () => {
    const result = getPlan(),
      a = current();
    if (!a) return;
    if (a.sku && $("check").value.trim() !== a.sku)
      return warn("SKU 不符或尚未掃描，請核對本件商品。");
    const p = axes.map((id) => $(id).valueAsNumber),
      s = $("pose").value.split(",").map(Number);
    const next = [...locks, { id: a.id, p, s }];
    if (!plan(getRows(), result.index, next))
      return warn(
        "未變更進度。請檢查整公分座標、箱界、重疊及底面支撐，或調整位置讓剩餘商品放得下。",
      );
    commit(next, result.index);
  };
  $("undo").onclick = () => commit(locks.slice(0, -1), box);
  $("restart").onclick = () => {
    if (confirm("解除全部固定位置並重算？")) commit([], -1);
  };
  function guard() {
    if (!locks.length) return true;
    if (!confirm("修改訂單將解除所有已固定的位置，是否繼續？")) return false;
    locks = [];
    box = -1;
    localStorage.removeItem("pack-session");
    return true;
  }
  return {
    render,
    guard,
    observe,
    get locks() {
      return locks;
    },
  };
}
