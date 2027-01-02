import { estimate, locate } from "./fulfillment.js";
import { cartonKey, effectiveRates } from "./cartons.js";
import { orientations } from "./packing.js";
import { diagnose, replanThreeState } from "./adjustment.js";
import { safeReadJSON, isPlainObject } from "./storage.js";
const $ = (id) => document.getElementById(id);
const axes = ["px", "py", "pz"];
const format = (a) => a.join(" × ");
export function station(getRows, getPlan, refresh, cartons, hooks = {}) {
  const plan = cartons.solve;
  let fallback = [],
    revision = 0,
    locks = [],
    box = -1,
    observation = null;
  const saved = safeReadJSON("pack-session", null, isPlainObject);
  const restored = saved ? cartons.restore(saved) : -1;
  if (
    restored >= 0 && saved &&
    saved.order === JSON.stringify(getRows()) &&
    Array.isArray(saved.locks) && saved.locks.length > 0 &&
    plan(getRows(), restored, saved.locks, saved.fallback)
  ) {
    locks = saved.locks;
    fallback = saved.fallback || [];
    box = restored;
    $("box").value = box;
  }
  const values = safeReadJSON(
    "pack-rates",
    [15, 5, 200, 6000, 40, 10],
    (v) => Array.isArray(v) && v.length === 6 && v.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0),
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
  const extraLabel = document.createElement("label");
  const extra = document.createElement("input");
  extra.type = "number";
  extra.min = 0;
  extra.step = "any";
  extra.required = true;
  extra.value = localStorage.getItem("pack-extra-grams") || "0";
  extraLabel.append("另加包材重 g", extra);
  $("rates").append(extraLabel);
  extra.oninput = quote;
  function quote() {
    if (!getPlan()) return;
    const c = getPlan().carton;
    const own = !c.builtin;
    $("cartonQuote").hidden = extraLabel.hidden = extra.disabled = !own;
    for (const i of [0, 2]) {
      rates[i].disabled = rates[i].parentElement.hidden = own;
    }
    $("cartonQuote").textContent = own
      ? c.name + " · 空箱 " + c.grams + " g · 單價 NT$ " + c.price.toFixed(2) +
        "。另加包材只填緩衝、膠帶等重量，不含紙箱。"
      : "";
    if (!extra.checkValidity() || rates.some((r) => !r.checkValidity()))
      return ($("quote").textContent = "請確認費率與材積除數。");
    const v = rates.map((r) => +r.value);
    if (v.every(Number.isFinite) && rates.every((r) => r.value)) localStorage.setItem("pack-rates", JSON.stringify(v));
    if (own) localStorage.setItem("pack-extra-grams", extra.value);
    const scaleVal = hooks.getScaleGrams ? hooks.getScaleGrams() : null;
    const effRates = effectiveRates(c, v, +extra.value);
    const { billed, material, shipping } = estimate(getPlan(), effRates, scaleVal);
    const goodsGrams = getPlan().placed.reduce((n, r) => n + r.weight, 0);
    const packGrams =
      scaleVal != null && scaleVal >= goodsGrams
        ? Math.round(scaleVal - goodsGrams)
        : effRates[2];
    $("quote").textContent =
      "計費 " +
      billed +
      " kg · 包材 " +
      material.toFixed(2) +
      " 元（" +
      packGrams +
      " g" +
      (scaleVal != null && scaleVal >= goodsGrams ? "，電子秤實測反推" : "") +
      "）· 運費 " +
      shipping.toFixed(2) +
      " 元 · 合計 " +
      (material + shipping).toFixed(2) +
      " 元";
    hooks.onQuoteUpdated?.({ packGrams, billed, material, shipping });
  }
  function commit(next, index, route = []) {
    locks = next;
    fallback = route.map(({ id, p, s }) => ({ id, p, s }));
    box = index;
    if (locks.length) {
      $("box").value = index;
      localStorage.setItem(
        "pack-session",
        JSON.stringify({ order: JSON.stringify(getRows()), box, cartonKey: cartonKey(getPlan().carton), locks, fallback }),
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
    const up = $("upgradeBox");
    if (up) {
      up.hidden = true;
      up.onclick = null;
    }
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
    const v = rates.map((r) => +r.value);
    const costOf = (p) => {
      if (!p) return null;
      const est = estimate(p, effectiveRates(p.carton, v, +extra.value));
      return est.material + est.shipping;
    };
    const decision = await replanThreeState(
      getRows(),
      result,
      locks,
      item,
      cancelled,
      { solve: plan, cartons: cartons.list ? cartons.list() : [], costOf },
    );
    if (cancelled() || !decision) return;
    const fallbackTarget = decision.state === "adjust" ? decision : { ...current(), label: decision.label };
    const { p, s } = fallbackTarget;
    $("moveHint").textContent = decision.label + (decision.state === "adjust" ? "，起點 (" + p.join(", ") + ") cm。" : "。");
    $("fix").hidden = false;
    $("useFix").textContent = decision.state === "adjust" ? "帶入建議位置" : "回到原規劃位置";
    $("useFix").onclick = () => {
      hideSuggestion();
      axes.forEach((id, i) => ($(id).value = p[i]));
      $("pose").value = s.join(",");
      $("pending").dispatchEvent(new Event("placementpreview"));
      warn("已帶入建議。請先移動實物，核對位置及方向後再確認。");
      $("lock").focus();
    };
    const upBtn = $("upgradeBox");
    const upgradeInfo = decision.state === "upgrade" ? decision : decision.upgrade;
    if (upBtn && upgradeInfo) {
      upBtn.hidden = false;
      upBtn.textContent = `升級改用「${upgradeInfo.nextCarton.name}」`;
      upBtn.onclick = () => {
        hideSuggestion();
        commit([], upgradeInfo.nextIndex);
        $("box").value = upgradeInfo.nextIndex;
        refresh();
        warn(`已自動升級至「${upgradeInfo.nextCarton.name}」，請依新規劃裝箱。`);
      };
    }
  }
  function render() {
    hideSuggestion();
    observation = null;
    $("observed").disabled = true;
    const result = getPlan();
    $("station").hidden = !result;
    $("manageCartons").disabled = $("box").disabled = !!locks.length;
    $("manageCartons").title = locks.length ? "重設進度後可編輯箱型" : "";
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
    $("pending").dispatchEvent(new Event("placementpreview"));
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
    hooks.onItemLocked?.({ step: next.length, total: updated.placed.length, item: a, p, s });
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
    quote,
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
