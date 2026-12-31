import { estimate, locate } from "./fulfillment.js";
import { plan, orientations } from "./packing.js";
import { adjustment, diagnose } from "./adjustment.js";
const $ = (id) => document.getElementById(id);
const axes = ["px", "py", "pz"];
const format = (a) => a.join(" × ");
export function station(getRows, getPlan, refresh) {
  let fallback = [],
    revision = 0,
    locks = [],
    box = -1,
    observation = null;
  const saved = JSON.parse(localStorage.getItem("pack-session") || "null");
  if (
    saved &&
    saved.order === JSON.stringify(getRows()) &&
    Array.isArray(saved.locks) && saved.locks.length > 0 &&
    plan(getRows(), saved.box, saved.locks, saved.fallback)
  ) {
    locks = saved.locks;
    fallback = saved.fallback || [];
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
  function commit(next, index, route = []) {
    locks = next;
    fallback = route.map(({ id, p, s }) => ({ id, p, s }));
    box = index;
    if (locks.length) {
      $("box").value = index;
      localStorage.setItem(
        "pack-session",
        JSON.stringify({ order: JSON.stringify(getRows()), box, locks, fallback }),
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
  function hideSuggestion() {
    revision++;
    $("fix").hidden = true;
    $("useFix").onclick = null;
    $("audit").removeAttribute("data-problem");
  }
  $("pending").addEventListener("input", () => {
    if (!$("fix").hidden || $("audit").dataset.problem) {
      hideSuggestion();
      warn("位置已修改，請核對實物後再確認。");
    }
  });
  async function propose(item, result) {
    const version = revision;
    const cancelled = () => version !== revision;
    $("audit").dataset.problem = "true";
    warn("未變更進度。" + diagnose(item, result, locks.length));
    const alternative = await adjustment(getRows(), result, locks, item, cancelled);
    if (cancelled()) return;
    const { p, s, label } = alternative || {
      ...current(),
      label: "回到原規劃的位置與方向",
    };
    $("moveHint").textContent = label + "，起點 (" + p.join(", ") + ") cm。";
    $("fix").hidden = false;
    $("useFix").onclick = () => {
      hideSuggestion();
      axes.forEach((id, i) => ($(id).value = p[i]));
      $("pose").value = s.join(",");
      warn("已帶入建議。請先移動實物，核對位置及方向後再確認。");
      $("lock").focus();
    };
  }
  function render() {
    hideSuggestion();
    observation = null;
    $("observed").disabled = true;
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
    if (!observation || !current()) return;
    hideSuggestion();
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
    hideSuggestion();
    if (a.sku && $("check").value.trim() !== a.sku)
      return warn("SKU 不符或尚未掃描，請核對本件商品。");
    const p = axes.map((id) => $(id).valueAsNumber),
      s = $("pose").value.split(",").map(Number);
    const next = [...locks, { id: a.id, p, s }];
    const tail = result.placed.slice(next.length);
    const updated = plan(getRows(), result.index, next, tail);
    if (!updated) return propose({ ...a, p, s }, result);
    commit(next, result.index, updated.placed.slice(next.length));
  };
  $("undo").onclick = () =>
    commit(locks.slice(0, -1), box, getPlan().placed.slice(locks.length - 1));
  $("restart").onclick = () => {
    if (confirm("解除全部固定位置並重算？")) commit([], -1);
  };
  function guard() {
    if (!locks.length) return true;
    if (!confirm("修改訂單將解除所有已固定的位置，是否繼續？")) return false;
    locks = [];
    fallback = [];
    box = -1;
    localStorage.removeItem("pack-session");
    return true;
  }
  return {
    render,
    guard,
    observe,
    get fallback() {
      return fallback;
    },
    get locks() {
      return locks;
    },
  };
}
