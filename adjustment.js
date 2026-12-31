import { plan, placementIssue } from "./packing.js";

const explanations = {
  coordinate: "請輸入完整的整公分座標。",
  orientation: "方向不符合商品規格。",
  bounds: "外框超出紙箱內徑，請檢查緩衝和方向。",
  overlap: "這個位置與已放商品重疊。",
  fragile: "下方有易碎或禁疊商品。",
  support: "底面缺少完整支撐，請複核底高。",
};

export function diagnose(item, result, count) {
  const issue = placementIssue(item, result.box, result.placed.slice(0, count));
  return explanations[issue] || "目前位置可放，但還沒找到其餘商品的擺法。";
}

// Search in Manhattan-distance order. Keep the entered height and orientation.
// Yield between batches so a stale suggestion can be cancelled while editing.
export async function adjustment(rows, result, locks, item, cancelled, solve = plan) {
  if (!item.p.every(Number.isSafeInteger)) return null;
  const fixed = result.placed.slice(0, locks.length);
  let start = performance.now();
  for (let d = 1; d <= 3; d++) {
    for (let dx = -d; dx <= d; dx++) {
      const dy = d - Math.abs(dx);
      for (const offset of dy ? [-dy, dy] : [0]) {
        if (performance.now() - start > 8) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          start = performance.now();
        }
        if (cancelled()) return null;
        const p = [item.p[0] + dx, item.p[1] + offset, item.p[2]];
        if (placementIssue({ ...item, p }, result.box, fixed)) continue;
        if (solve(rows, result.index, [...locks, { id: item.id, p, s: item.s }])) {
          const directions = [
            dx ? (dx < 0 ? "左" : "右") + Math.abs(dx) + " cm" : "",
            offset ? (offset < 0 ? "上" : "下") + Math.abs(offset) + " cm" : "",
          ].filter(Boolean);
          return { p, s: item.s, label: "俯視方向往" + directions.join("、往") };
        }
      }
    }
  }
  return null;
}
