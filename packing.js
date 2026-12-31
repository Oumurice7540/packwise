export const boxes = [
  [26, 20, 12],
  [32, 24, 18],
  [40, 30, 24],
  [50, 40, 32],
];
export const volume = ([w, d, h]) => w * d * h;
export function orientations({ size: [x, y, z], pad, rotation }) {
  const a = [
    [x, y, z],
    [y, x, z],
    [x, z, y],
    [z, x, y],
    [y, z, x],
    [z, y, x],
  ];
  return a
    .slice(0, rotation)
    .filter((v, i) => !a.slice(0, i).some((u) => same(v, u)))
    .map((v) => v.map((n) => n + 2 * pad));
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
  for (const b of placed) {
    const area = overlap(a, b, 0) * overlap(a, b, 1);
    if (!area) continue;
    if (overlap(a, b, 2) > 0) return "overlap";
    if (a.p[2] === b.p[2] + b.s[2]) {
      if (!b.stack || b.fragile) return "fragile";
      support += area;
    }
  }
  return a.p[2] && support !== a.s[0] * a.s[1] ? "support" : null;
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

function attempt(items, box, vertical, fixed, align, side = false) {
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
            if (x + s[inner] > box[inner]) break;
            const cost = z * vertical + y * 100 + x + s[2] * 0.01;
            if (cost >= score) break;
            const a = { p: side ? [y, x, z] : [x, y, z], s };
            if (!conflict(a, placed)) {
              best = a;
              score = cost;
              break;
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

function search(remaining, box, fixed) {
  if (!remaining.length) return fixed;
  const prepared = remaining.map((row) => ({
    row,
    shapes: orientations(row).filter((s) => s.every((v, i) => v <= box[i])),
  }));
  if (prepared.some((it) => !it.shapes.length)) return null;
  const orders = [];
  for (const rank of [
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
        attempt(order, box, 10000, fixed, align) ||
        attempt(order, box, 0.01, fixed, align);
      if (result) return result;
    }
  }
  // A long strip can be lost when rows always grow across X first.
  for (const order of orders) {
    const result =
      attempt(order, box, 10000, fixed, true, true) ||
      attempt(order, box, 0.01, fixed, true, true);
    if (result) return result;
  }
  return null;
}

// Keep a previously verified route as a fallback. Never trust persisted entries:
// a full replay checks every size, count, support, orientation and box boundary.
export function plan(rows, choice = -1, locks = [], fallback = [], sizes = boxes) {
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
    const placed = search(remaining, box, fixed);
    if (placed) return { placed, index, box, used };
    if (remaining.length && Array.isArray(fallback) && fallback.length === remaining.length) {
      const replay = plan(rows, index, [...locks, ...fallback], [], sizes);
      if (replay) {
        for (const a of replay.placed.slice(fixed.length)) delete a.locked;
        return replay;
      }
    }
  }
  return null;
}
