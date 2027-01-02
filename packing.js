export const boxes = [
  [26, 20, 12],
  [32, 24, 18],
  [40, 30, 24],
  [50, 40, 32],
];
export const volume = ([w, d, h]) => w * d * h;

export function effectiveTier(item) {
  if (item?.loadTier === "heavy" || item?.loadTier === "standard" || item?.loadTier === "fragile") {
    return item.loadTier;
  }
  return item?.fragile || item?.stack === false ? "fragile" : "standard";
}

export function orientations({ size: [x, y, z], pad = 0, rotation = 6, compressible = 1, clearance = 0 }) {
  const ratio = Number.isFinite(compressible) && compressible > 0 && compressible < 1 ? compressible : 1;
  const cx = Math.max(1, Math.round(x * ratio));
  const cy = Math.max(1, Math.round(y * ratio));
  const cz = Math.max(1, Math.round(z * ratio));
  const extra = Math.max(0, Number(pad) || 0) * 2 + Math.max(0, Number(clearance) || 0);
  const a = [
    [cx, cy, cz],
    [cy, cx, cz],
    [cx, cz, cy],
    [cz, cx, cy],
    [cy, cz, cx],
    [cz, cy, cx],
  ];
  return a
    .slice(0, rotation)
    .filter((v, i) => !a.slice(0, i).some((u) => same(v, u)))
    .map((v) => v.map((n) => n + extra));
}
function overlap(a, b, i) {
  return Math.max(
    0,
    Math.min(a.p[i] + a.s[i], b.p[i] + b.s[i]) - Math.max(a.p[i], b.p[i]),
  );
}
const same = (a, b) => a.every((v, i) => v === b[i]);

// The same predicate checks both the search and user-confirmed placements.
function conflict(a, placed) {
  let support = 0;
  const aTier = effectiveTier(a);
  for (const b of placed) {
    const area = overlap(a, b, 0) * overlap(a, b, 1);
    if (!area) continue;
    if (overlap(a, b, 2) > 0) return "overlap";
    if (a.p[2] === b.p[2] + b.s[2]) {
      const bTier = effectiveTier(b);
      if (!b.stack || b.fragile || bTier === "fragile") return "fragile";
      if (aTier === "heavy" && bTier === "standard" && a.weight > b.weight * 1.5)
        return "crush";
      support += area;
    }
  }
  return a.p[2] && support !== a.s[0] * a.s[1] ? "support" : null;
}

export function centerOfGravity(placed, box) {
  if (!placed?.length) return { x: box[0] / 2, y: box[1] / 2, z: 0, offsetPct: 0, balanced: true };
  let totalW = 0, wx = 0, wy = 0, wz = 0;
  for (const a of placed) {
    const w = Math.max(1, Number(a.weight) || 1);
    totalW += w;
    wx += w * (a.p[0] + a.s[0] / 2);
    wy += w * (a.p[1] + a.s[1] / 2);
    wz += w * (a.p[2] + a.s[2] / 2);
  }
  const x = wx / totalW, y = wy / totalW, z = wz / totalW;
  const dx = Math.abs(x - box[0] / 2) / (box[0] / 2);
  const dy = Math.abs(y - box[1] / 2) / (box[1] / 2);
  const offsetPct = Math.round(Math.hypot(dx, dy) * 1000) / 10;
  return {
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    z: Math.round(z * 10) / 10,
    offsetPct,
    balanced: offsetPct <= 30,
  };
}

export function groupBlocks(placed) {
  const groups = [];
  const used = new Set();
  for (let i = 0; i < placed.length; i++) {
    if (used.has(i)) continue;
    const base = placed[i];
    const members = [i];
    for (let j = i + 1; j < placed.length; j++) {
      if (used.has(j)) continue;
      const other = placed[j];
      if (
        other.id === base.id &&
        other.p[2] === base.p[2] &&
        same(other.s, base.s)
      ) {
        members.push(j);
      }
    }
    members.forEach((idx) => used.add(idx));
    if (members.length >= 2) {
      const xs = new Set(members.map((idx) => placed[idx].p[0])).size;
      const ys = new Set(members.map((idx) => placed[idx].p[1])).size;
      groups.push({
        id: base.id,
        name: base.name,
        sku: base.sku || "",
        indices: members,
        count: members.length,
        layerZ: base.p[2],
        grid: `${xs} × ${ys}`,
        label: `${base.name}（${xs} × ${ys} 區塊共 ${members.length} 件，底高 ${base.p[2]} cm）`,
      });
    } else {
      groups.push({
        id: base.id,
        name: base.name,
        sku: base.sku || "",
        indices: members,
        count: 1,
        layerZ: base.p[2],
        grid: "1 × 1",
        label: `${base.name}（單件，起點 (${base.p.join(", ")}) cm）`,
      });
    }
  }
  return groups;
}

export function placementIssue(a, box, placed) {
  if (!a || !Array.isArray(a.p) || a.p.length !== 3 ||
      !a.p.every(Number.isSafeInteger))
    return "coordinate";
  if (!Array.isArray(a.s) || a.s.length !== 3 ||
      !orientations(a).some((s) => same(s, a.s))) return "orientation";
  if (a.p.some((p, i) => p < 0 || p + a.s[i] > box[i])) return "bounds";
  return conflict(a, placed);
}

const sorted = (values) => [...new Set(values)].sort((a, b) => a - b);

// Also try aligning either edge to a wall or to either edge of a parcel.
// A valid support plane can only be the floor or the top of a placed item.
function anchors(placed, box, size, axis) {
  const limit = box[axis] - size;
  const values = [0, limit];
  for (const b of placed) {
    const lo = b.p[axis], hi = lo + b.s[axis];
    values.push(lo, hi, lo - size, hi - size);
  }
  return sorted(values.filter((n) => n >= 0 && n <= limit));
}

function attempt(items, box, vertical, fixed, align, side = false, cgWeight = 0) {
  const [inner, outer] = side ? [1, 0] : [0, 1];
  const placed = fixed.slice();
  for (const item of items) {
    const axes = box.map((_, i) =>
      sorted([0, ...placed.map((b) => b.p[i] + b.s[i])]),
    );
    let best = null,
      score = Infinity;
    for (const s of item.shapes) {
      const xs = align ? anchors(placed, box, s[inner], inner) : axes[inner];
      const ys = align ? anchors(placed, box, s[outer], outer) : axes[outer];
      for (const z of axes[2]) {
        if (z + s[2] > box[2] || z * vertical >= score) break;
        for (const y of ys) {
          if (y + s[outer] > box[outer] || z * vertical + y * 100 >= score) break;
          for (const x of xs) {
            if (x + s[inner] > box[inner] || z * vertical + y * 100 + x >= score) break;
            const p = side ? [y, x, z] : [x, y, z];
            const a = { ...item.row, p, s };
            let cost = z * vertical + y * 100 + x + s[2] * 0.01;
            if (cgWeight > 0) {
              const cx = p[0] + s[0] / 2 - box[0] / 2;
              const cy = p[1] + s[1] / 2 - box[1] / 2;
              cost += cgWeight * (item.row.weight / 1000) * Math.hypot(cx, cy);
            }
            if (cost >= score) {
              if (!cgWeight) break;
              continue;
            }
            if (!conflict(a, placed)) {
              best = { p, s };
              score = cost;
              if (!cgWeight) break;
            }
          }
        }
      }
    }
    if (!best) return null;
    placed.push({ ...item.row, ...best });
  }
  return fixed.concat(
    placed.slice(fixed.length).sort((a, b) => a.p[2] - b.p[2]),
  );
}

function search(remaining, box, fixed, options = {}) {
  if (!remaining.length) return fixed;
  const prepared = remaining.map((row) => ({
    row,
    shapes: orientations(row).filter((s) => s.every((v, i) => v <= box[i])),
  }));
  if (prepared.some((it) => !it.shapes.length)) return null;
  const cgWeight = options.balanceCg ? 18 : 0;
  const tierRank = (a) => {
    const t = effectiveTier(a);
    return t === "heavy" ? 2e6 : t === "standard" ? 1e6 : 0;
  };
  const orders = [];
  for (const rank of [
    (a) => tierRank(a) + a.weight,
    (a) => (a.stack && !a.fragile ? 1e6 : 0) + a.weight,
    (a) => a.v,
    (a) => a.size[0] * a.size[1],
    (a) => -a.id,
  ]) {
    const order = [...prepared].sort((a, b) => rank(b.row) - rank(a.row));
    if (orders.some((prev) => prev.every((item, i) => item.row.id === order[i].row.id)))
      continue;
    orders.push(order);
  }
  // Preserve existing successful plans before paying for the wider search.
  for (const align of [false, true]) {
    for (const order of orders) {
      const result =
        attempt(order, box, 10000, fixed, align, false, cgWeight) ||
        attempt(order, box, 0.01, fixed, align, false, cgWeight);
      if (result) return result;
    }
  }
  // A long strip can be lost when rows always grow across X first.
  for (const order of orders) {
    const result =
      attempt(order, box, 10000, fixed, true, true, cgWeight) ||
      attempt(order, box, 0.01, fixed, true, true, cgWeight);
    if (result) return result;
  }
  return null;
}

// Keep a previously verified route as a fallback. Never trust persisted entries:
// a full replay checks every size, count, support, orientation and box boundary.
export function plan(rows, choice = -1, locks = [], fallback = [], sizes = boxes, options = {}) {
  const items = rows.flatMap((r, id) =>
    Array.from({ length: r.qty }, () => ({
      ...r,
      id,
      v: volume(orientations(r)[0]),
    })),
  );
  if (!items.length || !Array.isArray(locks) || locks.length > items.length)
    return null;
  const used = items.reduce((v, a) => v + a.v, 0);
  for (const [index, box] of sizes.entries()) {
    if (!box) continue;
    if ((choice >= 0 && choice !== index) || used > volume(box)) continue;
    const remaining = items.slice(),
      fixed = [];
    for (const lock of locks) {
      const at = remaining.findIndex((it) => it.id === lock?.id);
      if (at < 0) break;
      const [item] = remaining.splice(at, 1);
      const a = { ...item, p: lock.p, s: lock.s, locked: true };
      if (placementIssue(a, box, fixed)) break;
      fixed.push(a);
    }
    if (fixed.length !== locks.length) continue;
    const placed = search(remaining, box, fixed, options);
    if (placed) {
      const cg = centerOfGravity(placed, box);
      return { placed, index, box, used, cg, blocks: groupBlocks(placed) };
    }
    if (remaining.length && Array.isArray(fallback) && fallback.length === remaining.length) {
      const replay = plan(rows, index, [...locks, ...fallback], [], sizes, options);
      if (replay) {
        for (const a of replay.placed.slice(fixed.length)) delete a.locked;
        return replay;
      }
    }
  }
  return null;
}

/**
 * Multi-box automatic splitting when a single carton cannot fit or exceeds maxWeightGrams
 * (e.g., 5,000 g for Taiwan CVS 7-11 / FamilyMart).
 */
export function planMultiBox(rows, sizes = boxes, { maxWeightGrams = Infinity, maxBoxes = 4, options = {} } = {}) {
  const units = rows.flatMap((r, id) =>
    Array.from({ length: r.qty }, () => ({ ...r, qty: 1, originId: id, v: volume(orientations(r)[0]) })),
  );
  if (!units.length) return null;
  units.sort((a, b) => b.weight - a.weight || b.v - a.v);
  const buckets = [];
  for (const unit of units) {
    let placedInto = null;
    for (const bucket of buckets) {
      if (bucket.weight + unit.weight > maxWeightGrams) continue;
      const candidate = [...bucket.rows, unit];
      const solved = plan(candidate, -1, [], [], sizes, options);
      if (solved) {
        bucket.rows = candidate;
        bucket.weight += unit.weight;
        bucket.plan = solved;
        placedInto = bucket;
        break;
      }
    }
    if (!placedInto) {
      if (buckets.length >= maxBoxes || unit.weight > maxWeightGrams) return null;
      const solved = plan([unit], -1, [], [], sizes, options);
      if (!solved) return null;
      buckets.push({ rows: [unit], weight: unit.weight, plan: solved });
    }
  }
  return buckets.map((b, i) => ({
    parcel: i + 1,
    weightGrams: b.weight,
    rows: b.rows,
    plan: b.plan,
  }));
}
