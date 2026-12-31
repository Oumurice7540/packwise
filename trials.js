// Keep only physical order properties, not product names, SKUs or camera data.
export function orderKey(rows) {
  return rows.flatMap(({ size, weight, rotation, fragile, stack, pad, qty }) =>
    Array(Number(qty)).fill(JSON.stringify([size, weight, rotation, !!fragile, !!stack, pad])),
  ).sort().join(";");
}

function byPair(records) {
  const groups = new Map();
  for (const r of records) {
    if (!groups.has(r.pair)) groups.set(r.pair, {});
    groups.get(r.pair)[r.group] = r;
  }
  return groups.values();
}

const matches = (a, b) => a && b && a.order === b.order && a.skill === b.skill;

// Failed or unfinished attempts belong in the denominator for carton retention.
export function retention(records) {
  const result = { pairs: 0, static: 0, guided: 0 };
  const kept = (r) => r.status === "通過" && r.kept === "是";
  for (const { B, C } of byPair(records)) {
    if (!matches(B, C)) continue;
    result.pairs++;
    if (kept(B)) result.static++;
    if (kept(C)) result.guided++;
  }
  return result;
}

export function compareTrials(records) {
  let pairs = 0, a = 0, c = 0, seconds = 0;
  for (const { A, C } of byPair(records)) {
    if (!matches(A, C) || A.status !== "通過" || C.status !== "通過") continue;
    pairs++;
    a += A.grams;
    c += C.grams;
    seconds += C.seconds - A.seconds;
  }
  return {
    pairs, a, c, reduction: a ? 100 * (a - c) / a : null,
    seconds: pairs ? seconds / pairs : null,
  };
}

export function trialCSV(records) {
  const header = "配對碼,組別,熟練程度,狀態,紙箱g,緩衝材g,膠帶g,另計重包廢料g,合計g,耗時秒,重包次數,沿用首箱,錯漏件數,試包異常";
  const rows = records.map((r) =>
    [r.pair, r.group, r.skill, r.status, r.carton, r.padding, r.tape,
     r.scrap, r.grams, r.seconds, r.repack, r.kept, r.errors, r.reason || ""]
      .map((v) => {
        const s = String(v);
        const safe = typeof v === "string" && /^[\s=+@-]/.test(s) ? "'" + s : s;
        return '"' + safe.replaceAll('"', '""') + '"';
      }).join(","),
  );
  return "\uFEFF" + [header, ...rows].join("\r\n");
}

export function initTrials(getRows, getLibrary = () => "") {
  const trialKey = () => getRows().length ? JSON.stringify([orderKey(getRows()), getLibrary()]) : "";
  const key = "pack-trials-v1";
  const $ = (id) => document.getElementById(id);
  const form = $("trialForm"), fields = form.elements;
  const tell = (msg) => ($("trialMessage").textContent = msg);
  let last = localStorage.getItem(key);
  let records;
  try {
    records = JSON.parse(last || "[]");
    if (!Array.isArray(records) || records.some((r) => !r || !["A", "B", "C"].includes(r.group)))
      throw new Error("Invalid trial data");
  } catch {
    form.hidden = true;
    tell("試包資料格式異常，已暫停寫入。請先備份此瀏覽器的本機資料。");
    return;
  }
  let started = null, timer, timedOrder;
  function save(next, message) {
    try {
      if (localStorage.getItem(key) !== last) {
        tell("其他分頁已更新紀錄。請先保留未存內容並重新整理，以免覆蓋。");
        return false;
      }
      const value = JSON.stringify(next);
      localStorage.setItem(key, value);
      last = value;
    } catch {
      tell("無法寫入本機。請先匯出現有紀錄並檢查儲存空間。");
      return false;
    }
    records = next;
    render();
    tell(message);
    return true;
  }

  function render() {
    $("trialExport").disabled = records.length === 0;
    const { pairs, a, c, reduction, seconds } = compareTrials(records);
    const summary = $("comparison");
    summary.textContent = records.length + " 筆試包，" + pairs + " 組可比較的 A／C 配對。";
    if (pairs) {
      summary.textContent +=
        "人工 " + a.toFixed(1) + " g，逐件引導 " + c.toFixed(1) + " g。" +
        (reduction === null ? "基準為零，無法計算比例。" :
          Math.abs(a - c) < 1e-8 ? "用量持平。" :
          (reduction < 0 ? "增耗 " : "減量 ") + Math.abs(reduction).toFixed(1) + "%。") +
         (Math.abs(seconds) < 1e-8 ? "平均耗時持平。" : "平均每單" + (seconds > 0 ? "多用 " : "少用 ") +
        Math.abs(seconds).toFixed(1) + " 秒。");
    }
    const bc = retention(records);
    if (bc.pairs) {
      summary.textContent += "原箱完成且通過防護的配對結果（含未完成的試包）" +
        "　靜態圖 " + bc.static + "/" + bc.pairs +
        "，逐件引導 " + bc.guided + "/" + bc.pairs + "。";
    }
    const list = $("trialHistory");
    list.replaceChildren();
    for (const r of records.slice().reverse()) {
      const row = document.createElement("div"), info = document.createElement("span");
      row.className = "scanrow";
      info.textContent = [r.pair, r.group, r.skill, r.status, r.grams + " g", r.seconds + " 秒"].join(" · ");
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "刪除";
      remove.onclick = () => {
        if (confirm("刪除 " + r.pair + " 的 " + r.group + " 組紀錄？"))
          save(records.filter((v) => v !== r), "紀錄已刪除。");
      };
      row.append(info, remove);
      list.append(row);
    }
  }
  $("trialClock").onclick = () => {
    if (started === null) {
      if (!getRows().length) return tell("請先建立商品清單。");
      if (fields.seconds.value && !confirm("重新計時會取代目前秒數，繼續嗎？")) return;
      timedOrder = trialKey();
      started = performance.now();
      fields.seconds.readOnly = true;
      $("recordTrial").disabled = true;
      $("trialClock").textContent = "結束計時";
      const tick = () => { fields.seconds.value = ((performance.now() - started) / 1000).toFixed(1); };
      tick();
      timer = setInterval(tick, 100);
      tell("計時中，封箱後請按結束。");
    } else {
      clearInterval(timer);
      fields.seconds.value = ((performance.now() - started) / 1000).toFixed(1);
      fields.seconds.readOnly = false;
      $("trialClock").textContent = "開始計時";
      $("recordTrial").disabled = false;
      started = null;
      tell("請核對耗時、秤重及防護結果。");
    }
  };
  fields.seconds.oninput = () => { timedOrder = null; };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (started !== null) return;
    const order = trialKey();
    if (!order) return tell("請先建立商品清單。");
    if (timedOrder && timedOrder !== order)
      return tell("計時後商品或箱型庫已變更，請還原清單或重新計時。");
    const r = { ...Object.fromEntries(new FormData(form)), order };
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/.test(r.pair))
      return tell("請使用 1 至 24 位英數配對碼，可含底線與連字號。");
    for (const name of ["carton", "padding", "tape", "scrap", "seconds", "repack", "errors"]) {
      r[name] = fields[name].valueAsNumber;
      if (!Number.isFinite(r[name]) || r[name] < 0 || r[name] > 1e9)
        return tell("請檢查耗材、秒數與件數。");
    }
    r.grams = Math.round((r.carton + r.padding + r.tape + r.scrap) * 10) / 10;
    if (r.status === "通過" && (!r.carton || r.errors))
      return tell("通過的試包需填入紙箱重量，且不能有錯漏件。");
    if ((r.status === "未完成") !== (r.kept === "未完成"))
      return tell("請確認完成狀態與沿用首箱欄一致。");
    const same = records.filter((v) => v.pair === r.pair);
    if (same.some((v) => v.group === r.group))
      return tell("該配對已有相同組別。請使用新碼，或先刪除錯誤紀錄。");
    if (same.some((v) => v.order !== order || v.skill !== r.skill))
      return tell("相同配對碼必須使用相同商品規格、可用箱型及熟練程度。");
    if (!save([...records, r], "已儲存 " + r.pair + " 的 " + r.group + " 組。")) return;
    form.reset();
    timedOrder = null;
    fields.pair.value = r.pair;
    fields.skill.value = r.skill;
    fields.group.value = ["A", "B", "C"].find((g) =>
      g !== r.group && !same.some((v) => v.group === g)) || "A";
  };
  $("trialExport").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([trialCSV(records)], { type: "text/csv;charset=utf-8" }));
    a.download = "Packwise-trials.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  render();
}
