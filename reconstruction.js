// Inverse radial distortion for zero-tangential checkerboard calibration.
// Camera faces -Z with +Y up. Distances are only visualization units.
export function backProject(width, height, near, rgba, aspect, calibration) {
  const n = width * height;
  const positions = new Float32Array(n * 3),
    colors = new Uint8Array(n * 3);
  const { size = [aspect, 1], k, d } = calibration || {};
  const [w, h] = size;
  const fx = k?.[0][0] ?? Math.max(w, h) * 0.9,
    fy = k?.[1][1] ?? fx;
  const cx = k?.[0][2] ?? w / 2,
    cy = k?.[1][2] ?? h / 2;
  for (let i = 0; i < n; i++) {
    const u = ((((i % width) + 0.5) * w) / width - cx) / fx;
    const v = (((Math.floor(i / width) + 0.5) * h) / height - cy) / fy;
    let x = u,
      y = v;
    if (d)
      for (let j = 0; j < 5; j++) {
        const r = x * x + y * y,
          f = 1 + d[0] * r + d[1] * r * r;
        if (f < 0.25) break;
        x = u / f;
        y = v / f;
      }
    const z = 1 / (0.8 + (0.48 * near[i]) / 255);
    positions[3 * i] = x * z;
    positions[3 * i + 1] = -y * z;
    positions[3 * i + 2] = 1 - z;
    for (let j = 0; j < 3; j++) colors[3 * i + j] = rgba[4 * i + j];
  }
  return { width, height, positions, colors };
}
