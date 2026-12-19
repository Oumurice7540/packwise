import { backProject } from "./reconstruction.js";

// Fixed-camera RGB differencing. Keep an immutable empty reference; never
// accumulate old foreground locations. Align relative inverse depth using
// the unchanged pixels before composing a replacement foreground.
export function separate(background, frame, layer = "both") {
  const { width: w, height: h } = frame;
  const n = w * h,
    mask = new Uint8Array(n);
  const a = background.colors,
    b = frame.colors;
  let sx = 0,
    sy = 0,
    sxx = 0,
    sxy = 0,
    N = 0;
  for (let i = 0; i < n; i++) {
    const j = i * 3;
    if (
      Math.abs(a[j] - b[j]) +
        Math.abs(a[j + 1] - b[j + 1]) +
        Math.abs(a[j + 2] - b[j + 2]) >
      85
    ) {
      mask[i] = 1;
      continue;
    }
    const x = 1 / (1 - frame.positions[j + 2]),
      y = 1 / (1 - background.positions[j + 2]);
    sx += x;
    sy += y;
    sxx += x * x;
    sxy += x * y;
    N++;
  }
  const variance = N * sxx - sx * sx;
  const slope =
    variance > 1e-4
      ? Math.min(2, Math.max(0.5, (N * sxy - sx * sy) / variance))
      : 1;
  const offset = N ? (sy - slope * sx) / N : 0;
  const positions = background.positions.slice(),
    colors = a.slice();
  let moving = 0;
  const hidden = [];
  for (let i = 0; i < n; i++) {
    const j = 3 * i;
    if (!mask[i] || !(mask[i - 1] || mask[i + 1] || mask[i - w] || mask[i + w]))
      continue;
    moving++;
    if (layer === "static") continue;
    const z = 1 - frame.positions[j + 2],
      distance = 1 / Math.max(0.35, slope / z + offset);
    // Retain previously observed rays behind occluders for novel viewpoints.
    if (distance < 1 - background.positions[j + 2] - 0.01) hidden.push(j);
    positions[j] = (frame.positions[j] * distance) / z;
    positions[j + 1] = (frame.positions[j + 1] * distance) / z;
    positions[j + 2] = 1 - distance;
    colors.set(b.subarray(j, j + 3), j);
  }
  function extend(array, original) {
    if (!hidden.length) return array;
    const expanded = new array.constructor(array.length + 3 * hidden.length);
    expanded.set(array);
    hidden.forEach((j, i) =>
      expanded.set(original.subarray(j, j + 3), array.length + 3 * i),
    );
    return expanded;
  }
  return {
    width: w,
    height: h,
    positions: extend(positions, background.positions),
    colors: extend(colors, background.colors),
    moving,
    unstable: N < n * 0.4,
  };
}

// A deterministic RGB-D sequence from pinhole rays hitting a moving parcel
// and a checkerboard plane. Separate from real inference and never used as
// a fallback when a camera or model is unavailable.
export function synthetic(t = null) {
  const width = 180,
    height = 120,
    n = width * height;
  const rgba = new Uint8Array(4 * n),
    near = new Float32Array(n);
  const center = t === null ? 8 : 0.325 * Math.sin(t);
  for (let i = 0; i < n; i++) {
    const x = ((i % width) + 0.5 - width / 2) / (0.9 * width),
      y = (Math.floor(i / width) + 0.5 - height / 2) / (0.9 * width);
    const left = (center - 0.14) / x,
      right = (center + 0.14) / x;
    const entry = Math.max(0.85, Math.min(left, right));
    const hit =
      entry <= Math.min(1.19, Math.max(left, right)) &&
      Math.abs(entry * y) < 0.135;
    const z = hit ? entry : 1.22;
    const grid = (Math.floor(x * z * 11) + Math.floor(y * z * 11)) & 1;
    const color = !hit
      ? grid
        ? [86, 132, 168]
        : [164, 194, 213]
      : entry > 0.85
        ? [170, 83, 43]
        : Math.abs(x * z - center) < 0.021
          ? [255, 224, 151]
          : [236, 145, 72];
    rgba.set(color, 4 * i);
    near[i] = ((1 / z - 0.8) * 255) / 0.48;
  }
  return backProject(width, height, near, rgba, width / height, null);
}
