import { boxes, plan, volume } from "./packing.js";
import { TAIWAN_CARTON_PRESETS } from "./compliance.js";

export const defaults = boxes.map((size, i) => ({
  name: ["S", "M", "L", "XL"][i], size, builtin: true,
}));

const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
export function validCarton(c) {
  return typeof c?.name === "string" && c.name.trim() === c.name &&
    c.name.length > 0 && c.name.length <= 24 && !c.builtin &&
    Array.isArray(c.size) && c.size.length === 3 && c.size.every((n) => integer(n, 1, 200)) &&
    integer(c.grams, 1, 1000000) && integer(c.stock, 0, 999999) &&
    Number.isFinite(c.price) && c.price >= 0 && c.price <= 1000000 &&
    Math.abs(c.price * 100 - Math.round(c.price * 100)) < 1e-6;
}
const label = (c) => c.name.normalize("NFKC").toUpperCase().trim();
export function validLibrary(lib) {
  if (typeof lib?.include !== "boolean" || !Array.isArray(lib.custom) ||
      !lib.custom.every(validCarton)) return false;
  const all = defaults.concat(lib.custom);
  return new Set(all.map(label)).size === all.length;
}

// Compute a stable index for each available carton within this library snapshot.
// Prefer merchant cartons at equal volume. Price is an estimate, not a sorting key.
export function available(lib) {
  return lib.custom.filter((c) => c.stock > 0)
    .concat(lib.include ? defaults : [])
    .sort((a, b) => volume(a.size) - volume(b.size));
}

export const cartonKey = (carton) => JSON.stringify(carton);
export function planWith(cartons, rows, choice = -1, locks = [], fallback = []) {
  const out = plan(rows, choice, locks, fallback, cartons.map((c) => c.size));
  return out && { ...out, carton: cartons[out.index] };
}

// Empty carton weight is added exactly once. The separate materials field
// is the operator's estimate for cushioning, tape etc. in this order.
export function effectiveRates(carton, rates, extras) {
  if (!carton || carton.builtin) return rates;
  const copy = rates.slice();
  copy[0] = carton.price;
  copy[2] = carton.grams + extras;
  return copy;
}

const key = "pack-cartons-v1";
const $ = (id) => document.getElementById(id);
export function initCartons(refresh) {
  let last = localStorage.getItem(key);
  let library = { include: true, custom: [] };
  let invalid = false;
  if (last !== null) {
    try {
      library = JSON.parse(last);
      if (!validLibrary(library)) throw new Error("Invalid library");
    } catch {
      invalid = true;
      library = { include: true, custom: [] };
    }
  }
  let cartons = available(library);
  const dialog = $("cartonDialog");
  const form = $("cartonForm");
  const tell = (msg) => ($("cartonMessage").textContent = msg);
  let editing = -1;
  const specs = (c) => c.name + "　" + c.size.join(" × ") + " cm";
  function populate() {
    const select = $("box");
    select.replaceChildren(new Option("自動選箱 · 依內部容積從小到大", "-1"));
    cartons.forEach((c, i) => select.add(new Option(specs(c), i)));
    $("cartonInfo").textContent = invalid ? "無法讀取自訂資料，暫用預設箱型。" :
      cartons.length ? "可選 " + cartons.length + " 種箱型" +
        (library.include ? "，含 4 種預設箱。" : "，僅使用自訂箱。") :
        "無可用紙箱，請補登庫存或啟用預設箱型。";
  }
  function reset() {
    form.reset();
    editing = -1;
    $("cartonSave").textContent = "新增箱型";
    $("cartonCancel").hidden = true;
    tell("");
  }
  function edit(i) {
    const c = library.custom[i];
    reset();
    editing = i;
    const [length, width, height] = c.size;
    for (const [name, val] of Object.entries({
      title: c.name, length, width, height, grams: c.grams, price: c.price, stock: c.stock,
    })) form.elements.namedItem(name).value = val;
    $("cartonSave").textContent = "儲存變更";
    $("cartonCancel").hidden = false;
    form.elements.namedItem("title").focus();
  }
  function commit(next, message) {
    if ($("box").disabled) return tell("已開始裝箱，請先重設進度。");
    if (!validLibrary(next)) return tell("箱名不可重複或使用預設名稱，請核對欄位。");
    if (invalid || localStorage.getItem(key) !== last) {
      tell(invalid ? "資料異常，暫停覆寫。請先備份本機資料。" : "另一個分頁已更新箱型，請重新整理。");
      return;
    }
    const encoded = JSON.stringify(next);
    try {
      localStorage.setItem(key, encoded);
    } catch {
      tell("儲存空間不足，未更新紙箱。");
      return;
    }
    last = encoded;
    library = next;
    cartons = available(library);
    reset();
    populate();
    render();
    refresh();
    tell(message + " 已切回自動選箱。");
  }
  function render() {
    $("includeDefaults").checked = library.include;
    const list = $("cartonList");
    list.replaceChildren();
    if (!library.custom.length) list.textContent = "尚未建立自訂箱型。";
    library.custom.forEach((c, i) => {
      const row = document.createElement("div");
      row.className = "cartonRow";
      const text = document.createElement("div");
      const info = document.createElement("small");
      info.textContent = c.grams + " g　NT$ " + c.price.toFixed(2) +
        "　" + (c.stock ? "庫存 " + c.stock : "缺貨，暫停選用");
      text.append(specs(c), info);
      const change = document.createElement("button");
      change.textContent = "編輯";
      change.onclick = () => edit(i);
      const remove = document.createElement("button");
      remove.textContent = "刪除";
      remove.onclick = () => {
        if (confirm("刪除「" + c.name + "」？"))
          commit({ ...library, custom: library.custom.filter((_, j) => i !== j) }, "已刪除。");
      };
      row.append(text, change, remove);
      list.append(row);
    });
  }
  $("manageCartons").onclick = () => {
    reset();
    render();
    dialog.showModal();
    if (invalid) tell("箱型資料異常，暫停覆寫。請先備份本機資料。");
  };
  $("cartonClose").onclick = () => dialog.close();
  $("cartonCancel").onclick = reset;
  $("includeDefaults").onchange = (e) => {
    const include = e.target.checked;
    commit({ ...library, include }, include ? "已啟用預設箱型。" : "只使用自訂箱型。");
    e.target.checked = library.include;
  };
  const twBtn = $("loadTaiwanCartons");
  if (twBtn) {
    twBtn.onclick = () => {
      const existingNames = new Set(
        defaults.concat(library.custom).map(label),
      );
      const toAdd = TAIWAN_CARTON_PRESETS.filter(
        (p) => !existingNames.has(label(p)),
      );
      if (!toAdd.length) {
        return tell("已內建台灣超商與黑貓 60～150 cm 紙箱範本。");
      }
      commit(
        { ...library, custom: library.custom.concat(toAdd) },
        `已加入 ${toAdd.length} 種台灣超商／黑貓箱型。`,
      );
    };
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    const val = (k) => form.elements.namedItem(k).valueAsNumber;
    const c = {
      name: form.elements.namedItem("title").value.trim(),
      size: ["length", "width", "height"].map(val),
      grams: val("grams"), price: val("price"), stock: val("stock"),
    };
    if (!validCarton(c)) return tell("請填入箱名及有效的內徑、空箱重量、單價與庫存。");
    const custom = library.custom.slice();
    custom[editing < 0 ? custom.length : editing] = c;
    commit({ ...library, custom }, "已儲存「" + c.name + "」。");
  };
  populate();
  return {
    solve: (...args) => planWith(cartons, ...args),
    list: () => cartons.slice(),
    snapshot: () => JSON.stringify(cartons.map((c) => [c.name, c.size])),
    restore(saved) {
      // V5.6 only had the four fixed indices. Migrate by identity, not current index.
      const identity = saved.cartonKey ?? cartonKey(defaults[saved.box]);
      return cartons.findIndex((c) => cartonKey(c) === identity);
    },
  };
}
