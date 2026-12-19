// Pinhole plus radial distortion. Packing Z increases from floor to rim.
export function reproject({ box, r, t, k, d }, [x, y, z]) {
  const [a, b, c] = r.map(
    ([i, j, l], n) => i * x + j * y + l * (box[2] - z) + t[n],
  );
  const u = a / c,
    v = b / c,
    rr = u * u + v * v;
  const gain = 1 + rr * (d[0] + rr * (d[1] + rr * d[4]));
  return [k[0][0] * u * gain + k[0][2], k[1][1] * v * gain + k[1][2]];
}
export function drawTarget(ctx, pose, item, shape) {
  const [x, y, z] = item.p,
    [l, w, h] = item.s;
  const ring = (alt) =>
    [
      [x, y],
      [x + l, y],
      [x + l, y + w],
      [x, y + w],
    ].map(([i, j]) => reproject(pose, [i, j, alt]));
  const base = ring(z),
    top = ring(z + h);
  shape(base, "#09d6b0", true);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    shape([base[i], base[j], top[j], top[i]], "#04b6a0", true);
  }
  shape(top, "#49ffb5", true);
  if (!pose.observed) return null;
  const center = [x + l / 2, y + w / 2, z + h],
    delta = center.map((v, i) => v - pose.observed[i]);
  const from = reproject(pose, pose.observed),
    to = reproject(pose, center);
  ctx.beginPath();
  ctx.moveTo(...from);
  ctx.lineTo(...to);
  ctx.strokeStyle = "#ff5b39";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(...from, 6, 0, 2 * Math.PI);
  ctx.fillStyle = "#ff5b39";
  ctx.fill();
  const words = [
    ["左", "右"],
    ["上", "下"],
    ["降低", "升高"],
  ];
  return (
    "頂面標記估計 · " +
    (delta
      .map((v, i) =>
        Math.abs(v) > 1
          ? words[i][Number(v > 0)] + Math.abs(v).toFixed(1) + " cm"
          : "",
      )
      .filter(Boolean)
      .join("、") || "接近目標，請複核")
  );
}
