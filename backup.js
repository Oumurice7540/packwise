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
  if (!parsed || parsed.app !== "Packwise" || typeof parsed.data !== "object") {
    throw new Error("無效的 Packwise 備份檔格式。");
  }
  let count = 0;
  for (const k of STORAGE_KEYS) {
    if (typeof parsed.data[k] === "string") {
      storage.setItem(k, parsed.data[k]);
      count++;
    }
  }
  return count;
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

/** Open a clean printable barcode label window using local /api/barcode or Code39 SVG fallback */
export function printBarcodeLabel(sku, name, dimsText = "") {
  const safeSku = String(sku || "").trim() || generateInternalSku();
  const safeName = String(name || "未命名商品").replaceAll("<", "&lt;");
  const safeDims = String(dimsText || "").replaceAll("<", "&lt;");
  const win = window.open("", "_blank", "width=420,height=320");
  if (!win) return false;
  const imgUrl = `/api/barcode?code=${encodeURIComponent(safeSku)}`;
  win.document.write(`<!doctype html>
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
  <img src="${imgUrl}" alt="${safeSku}" onerror="this.style.display='none'" />
  <div class="sku">${safeSku}</div>
  <div class="meta">${safeDims}</div>
</div>
<div class="noprint" style="margin-top:14px">
  <button onclick="window.print()">列印貼紙</button>
</div>
</body></html>`);
  win.document.close();
  return true;
}
