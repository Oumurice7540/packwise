export const boxes = [
  [26, 20, 12],
  [32, 24, 18],
  [40, 30, 24],
  [50, 40, 32],
];
export const volume = ([w, d, h]) => w * d * h;
function orientations({ size: [x, y, z], pad, rotation }) {
  const a = [
    [x, y, z],
    [y, x, z],
    [x, z, y],
    [z, x, y],
    [y, z, x],
    [z, y, x],
  ];
  return a.slice(0, rotation).map((v) => v.map((n) => n + 2 * pad));
}
function overlap(a, b, i) {
  return Math.max(
    0,
    Math.min(a.p[i] + a.s[i], b.p[i] + b.s[i]) - Math.max(a.p[i], b.p[i]),
  );
}
function valid(a, placed) {
  let support = 0;
  for (const b of placed) {
    const area = overlap(a, b, 0) * overlap(a, b, 1);
    if (!area) continue;
    if (overlap(a, b, 2) > 0) return false;
    if (a.p[2] === b.p[2] + b.s[2]) {
      if (!b.stack || b.fragile) return false;
      support += area;
    }
  }
  return !a.p[2] || support === a.s[0] * a.s[1];
}
function attempt(items, box, vertical) {
  const placed = [];
  for (const item of items) {
    const axes = box.map((_, i) =>
      [...new Set([0, ...placed.map((b) => b.p[i] + b.s[i])])].sort(
        (a, b) => a - b,
      ),
    );
    let best = null,
      score = Infinity;
    for (const s of orientations(item)) {
      for (const z of axes[2]) {
        if (z + s[2] > box[2] || z * vertical >= score) break;
        for (const y of axes[1]) {
          if (y + s[1] > box[1]) break;
          for (const x of axes[0]) {
            if (x + s[0] > box[0]) break;
            const cost = z * vertical + y * 100 + x + s[2] * 0.01;
            if (cost >= score) continue;
            const a = { ...item, p: [x, y, z], s };
            if (valid(a, placed)) {
              best = a;
              score = cost;
            }
          }
        }
      }
    }
    if (!best) return null;
    placed.push(best);
  }
  return placed.sort((a, b) => a.p[2] - b.p[2]);
}
export function plan(rows, choice = -1) {
  const items = rows.flatMap((r, id) =>
    Array.from({ length: r.qty }, () => ({
      ...r,
      id,
      v: volume(orientations(r)[0]),
    })),
  );
  if (!items.length) return null;
  const used = items.reduce((v, a) => v + a.v, 0);
  for (const [index, box] of boxes.entries()) {
    if ((choice >= 0 && choice !== index) || used > volume(box)) continue;
    for (const rank of [
      (a) => (a.stack && !a.fragile ? 1e6 : 0) + a.weight,
      (a) => a.v,
      (a) => a.size[0] * a.size[1],
      (a) => -a.id,
    ]) {
      const ordered = [...items].sort((a, b) => rank(b) - rank(a));
      const placed =
        attempt(ordered, box, 10000) || attempt(ordered, box, 0.01);
      if (placed) return { placed, index, box, used };
    }
  }
  return null;
}
