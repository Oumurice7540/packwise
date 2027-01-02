import { escapeHtml, isPlainObject, isPositiveRows } from "./storage.js";

/**
 * 100% offline workstation backup/restore (JSON export/import of all localStorage tables)
 * and internal barcode label printing for white-label / non-EAN products.
 */

const STORAGE_KEYS = [
  "pack-v1",
  "pack-skus",
  "pack-cartons-v1",
  "pack-presets",
  "pack-rates",
  "pack-extra-grams",
  "pack-trials-v1",
  "pack-esg-log-v1",
];

const KEY_VALIDATORS = {
  "pack-v1": (raw) => isPositiveRows(JSON.parse(raw)),
  "pack-skus": (raw) => {
    const p = JSON.parse(raw);
    return (
      Array.isArray(p) &&
      p.every((e) => Array.isArray(e) && e.length === 2 && typeof e[0] === "string" && isPlainObject(e[1]))
    );
  },
  "pack-cartons-v1": (raw) => isPlainObject(JSON.parse(raw)),
  "pack-presets": (raw) => Array.isArray(JSON.parse(raw)),
  "pack-rates": (raw) => {
    const p = JSON.parse(raw);
    return Array.isArray(p) && p.length === 6 && p.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0);
  },
  "pack-extra-grams": (raw) => {
    const n = Number(raw);
    return raw.trim() !== "" && Number.isFinite(n) && n >= 0;
  },
  "pack-trials-v1": (raw) => Array.isArray(JSON.parse(raw)),
  "pack-esg-log-v1": (raw) => Array.isArray(JSON.parse(raw)),
};

export function exportWorkstationJSON(storage = localStorage) {
  const data = {};
  for (const k of STORAGE_KEYS) {
    const v = storage.getItem(k);
    if (v !== null) data[k] = v;
  }
  return JSON.stringify(
    {
      app: "Packwise",
      version: "6.0",
      exportedAt: new Date().toISOString(),
      data,
    },
    null,
    2,
  );
}

export function importWorkstationJSON(rawText, storage = localStorage) {
  const parsed = JSON.parse(rawText);
  if (!isPlainObject(parsed) || parsed.app !== "Packwise" || !isPlainObject(parsed.data)) {
    throw new Error("無效的 Packwise 備份檔格式。");
  }
  const validated = [];
  for (const k of STORAGE_KEYS) {
    const val = parsed.data[k];
    if (val === undefined) continue;
    if (typeof val !== "string") {
      throw new Error(`備份欄位 ${k} 型別無效。`);
    }
    let ok = false;
    try {
      ok = KEY_VALIDATORS[k](val);
    } catch {
      ok = false;
    }
    if (!ok) {
      throw new Error(`備份欄位 ${k} 內容損毀或格式不符。`);
    }
    validated.push([k, val]);
  }
  for (const [k, val] of validated) {
    storage.setItem(k, val);
  }
  return validated.length;
}

/** Generate a printable internal SKU code for white-label / non-EAN items */
export function generateInternalSku(prefix = "PW") {
  const now = new Date();
  const stamp =
    String(now.getFullYear()).slice(-2) +
    String(now.getMonth() + 1).padStart(2, "0") +
    String(now.getDate()).padStart(2, "0");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${stamp}-${rand}`;
}

/** Build a safe printable barcode label HTML string (for testing or safe static rendering). */
export function buildBarcodeLabelHtml(sku, name, dimsText = "") {
  const safeSku = escapeHtml(String(sku || "").trim() || generateInternalSku());
  const rawSku = String(sku || "").trim() || "PW-001";
  const safeName = escapeHtml(String(name || "未命名商品"));
  const safeDims = escapeHtml(String(dimsText || ""));
  const imgUrl = `/api/barcode?code=${encodeURIComponent(rawSku)}`;
  return `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><title>內部條碼貼紙 ${safeSku}</title>
<style>
body{font-family:"Microsoft JhengHei",sans-serif;margin:0;padding:16px;text-align:center}
.label{border:2px dashed #333;padding:12px 16px;display:inline-block;border-radius:8px;min-width:260px}
img{max-width:260px;height:auto;display:block;margin:8px auto}
.sku{font:700 18px/1.2 monospace;letter-spacing:1px}
.meta{font-size:13px;color:#444;margin-top:4px}
@media print{.noprint{display:none}.label{border:1px solid #000}}
</style></head><body>
<div class="label">
  <div><strong>${safeName}</strong></div>
  <img src="${escapeHtml(imgUrl)}" alt="${safeSku}" />
  <div class="sku">${safeSku}</div>
  <div class="meta">${safeDims}</div>
</div>
<div class="noprint" style="margin-top:14px">
  <button type="button" id="printBtn">列印貼紙</button>
</div>
</body></html>`;
}

/** Open a clean printable barcode label window using safe DOM APIs (no raw HTML interpolation). */
export function printBarcodeLabel(sku, name, dimsText = "") {
  const rawSku = String(sku || "").trim() || generateInternalSku();
  const rawName = String(name || "未命名商品");
  const rawDims = String(dimsText || "");
  const win = window.open("", "_blank", "width=420,height=320");
  if (!win) return false;
  const doc = win.document;
  doc.open();
  doc.write("<!doctype html><html lang=\"zh-Hant\"><head><meta charset=\"utf-8\"></head><body></body></html>");
  doc.close();
  doc.title = `內部條碼貼紙 ${rawSku}`;
  const style = doc.createElement("style");
  style.textContent =
    'body{font-family:"Microsoft JhengHei",sans-serif;margin:0;padding:16px;text-align:center}' +
    ".label{border:2px dashed #333;padding:12px 16px;display:inline-block;border-radius:8px;min-width:260px}" +
    "img{max-width:260px;height:auto;display:block;margin:8px auto}" +
    ".sku{font:700 18px/1.2 monospace;letter-spacing:1px}" +
    ".meta{font-size:13px;color:#444;margin-top:4px}" +
    "@media print{.noprint{display:none}.label{border:1px solid #000}}";
  doc.head.appendChild(style);

  const label = doc.createElement("div");
  label.className = "label";

  const titleWrap = doc.createElement("div");
  const strong = doc.createElement("strong");
  strong.textContent = rawName;
  titleWrap.appendChild(strong);

  const img = doc.createElement("img");
  img.src = `/api/barcode?code=${encodeURIComponent(rawSku)}`;
  img.alt = rawSku;
  img.onerror = () => {
    img.style.display = "none";
  };

  const skuDiv = doc.createElement("div");
  skuDiv.className = "sku";
  skuDiv.textContent = rawSku;

  const metaDiv = doc.createElement("div");
  metaDiv.className = "meta";
  metaDiv.textContent = rawDims;

  label.append(titleWrap, img, skuDiv, metaDiv);
  doc.body.appendChild(label);

  const actions = doc.createElement("div");
  actions.className = "noprint";
  actions.style.marginTop = "14px";
  const btn = doc.createElement("button");
  btn.type = "button";
  btn.textContent = "列印貼紙";
  btn.onclick = () => win.print();
  actions.appendChild(btn);
  doc.body.appendChild(actions);
  return true;
}
