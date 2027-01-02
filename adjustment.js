import { plan, placementIssue, volume } from "./packing.js";

const explanations = {
  coordinate: "請輸入完整的整公分座標。",
  orientation: "方向不符合商品規格。",
  bounds: "外框超出紙箱內徑，請檢查緩衝和方向。",
  overlap: "這個位置與已放商品重疊。",
  fragile: "下方有易碎或禁疊商品。",
  crush: "重物不可壓在較輕的一般盒裝上方，避免壓扁外盒。",
  support: "底面缺少完整支撐，請複核底高。",
};

export function diagnose(item, result, count) {
  const issue = placementIssue(item, result.box, result.placed.slice(0, count));
  return explanations[issue] || "目前位置可放，但還沒找到其餘商品的擺法。";
}

function overlapAxis(a, b, i) {
  return Math.max(
    0,
    Math.min(a.p[i] + a.s[i], b.p[i] + b.s[i]) - Math.max(a.p[i], b.p[i]),
  );
}

/** Identify which already-placed items directly block or conflict with `item`. */
export function findBlockers(item, fixed) {
  const blockers = [];
  for (let i = 0; i < fixed.length; i++) {
    const b = fixed[i];
    const xy = overlapAxis(item, b, 0) * overlapAxis(item, b, 1);
    const z = overlapAxis(item, b, 2);
    if (xy > 0 && (z > 0 || item.p[2] === b.p[2] + b.s[2])) {
      blockers.push({ step: i + 1, name: b.name, sku: b.sku || "", p: b.p });
    }
  }
  return blockers;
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

/**
 * Three-state dynamic replanning:
 * 1) adjust: local 1–3 cm shift keeping current carton
 * 2) blocker: identify conflicting locked item(s) to remove & re-place
 * 3) upgrade: automatically suggest the next larger available carton + shipping cost delta
 */
export async function replanThreeState(
  rows,
  result,
  locks,
  item,
  cancelled,
  { solve = plan, cartons = [], costOf = null } = {},
) {
  const local = await adjustment(rows, result, locks, item, cancelled, solve);
  if (cancelled()) return null;
  if (local) return { state: "adjust", ...local };

  const fixed = result.placed.slice(0, locks.length);
  const blockers = findBlockers(item, fixed);

  // Try State 3: upgrade to next larger carton keeping current locks + new placement if valid, or fresh plan
  const currentVol = volume(result.box);
  let upgrade = null;
  for (let idx = 0; idx < cartons.length; idx++) {
    if (idx === result.index) continue;
    const c = cartons[idx];
    if (!c || volume(c.size) <= currentVol) continue;
    const nextPlan =
      solve(rows, idx, [...locks, { id: item.id, p: item.p, s: item.s }]) ||
      solve(rows, idx, []);
    if (nextPlan) {
      const prevCost = costOf ? costOf(result) : null;
      const nextCost = costOf ? costOf(nextPlan) : null;
      const costDelta =
        prevCost != null && nextCost != null
          ? Math.round((nextCost - prevCost) * 100) / 100
          : null;
      upgrade = {
        state: "upgrade",
        nextIndex: idx,
        nextCarton: c,
        nextPlan,
        costDelta,
        blockers,
        label:
          `原箱無解，建議升級為「${c.name}」(${c.size.join(" × ")} cm)` +
          (costDelta != null
            ? `，預估運費／包材差額 ${costDelta >= 0 ? "+" : ""}NT$ ${costDelta.toFixed(0)}`
            : ""),
      };
      break;
    }
  }

  if (blockers.length) {
    const names = blockers.map((b) => `第 ${b.step} 件「${b.name}」`).join("、");
    return {
      state: "blocker",
      blockers,
      upgrade,
      label: `被 ${names} 阻擋，請先取出重放或改回原規劃` + (upgrade ? `；亦可${upgrade.label}` : ""),
    };
  }
  if (upgrade) return upgrade;
  return {
    state: "fallback",
    label: "原箱與其餘箱型皆無可行微調，請回到原規劃位置與方向",
  };
}
