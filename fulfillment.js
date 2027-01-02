import { volume } from "./packing.js";
export function estimate(plan, [carton, wrap, extra, divisor, base, rate], scaleGrams = null) {
  const goodsGrams = plan.placed.reduce((n, r) => n + r.weight, 0);
  const packGrams =
    scaleGrams != null && Number.isFinite(scaleGrams) && scaleGrams >= goodsGrams
      ? Math.round(scaleGrams - goodsGrams)
      : extra;
  const kg = (packGrams + goodsGrams) / 1000;
  const billed = Math.ceil(Math.max(kg, volume(plan.box) / divisor));
  const material = carton + wrap * plan.placed.filter((x) => x.pad > 0).length;
  return { billed, material, shipping: base + billed * rate };
}

function iou([x, y, w, h], [u, v, a, b]) {
  const area =
    Math.max(0, Math.min(x + w, u + a) - Math.max(x, u)) *
    Math.max(0, Math.min(y + h, v + b) - Math.max(y, v));
  return area / (w * h + a * b - area);
}
export function tracker() {
  let next = 1,
    previous = [];
  return (hits) => {
    const remaining = new Set(previous);
    const tracks = hits.map((hit) => {
      let best,
        score = 0.25;
      for (const prior of remaining) {
        if (prior.category !== hit.category) continue;
        const overlap = iou(prior.box, hit.box);
        if (overlap > score) {
          best = prior;
          score = overlap;
        }
      }
      remaining.delete(best);
      return { ...hit, track: best?.track ?? next++ };
    });
    previous = tracks;
    return tracks;
  };
}

export function locate(objects, box, item) {
  if (!item || !objects) return null;
  const [a, b] = item.s;
  const candidates = objects
    .map(([x, y, w, h]) => [x * box[0], y * box[1], w * box[0], h * box[1]])
    .filter(
      ([, , w, h]) =>
        Math.abs(w - a) <= Math.max(1, a * 0.15) &&
        Math.abs(h - b) <= Math.max(1, b * 0.15),
    );
  if (candidates.length !== 1) return null;
  const [x, y, w, h] = candidates[0];
  return [Math.round(x + (w - a) / 2), Math.round(y + (h - b) / 2)];
}
