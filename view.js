export const colors = [
  "#6489ed",
  "#f6ac58",
  "#44c0ac",
  "#ad87e8",
  "#ef7981",
  "#86bce7",
];
export function draw(svg, plan, step, angle, tilt, zoom) {
  if (!plan) {
    svg.innerHTML =
      '<text text-anchor="middle" fill="#607088">尚無可顯示的配置</text>';
    return;
  }
  const {
    box: [W, D, H],
    placed,
  } = plan;
  const items = placed.slice(0, step || placed.length);
  const c = Math.cos(angle),
    s = Math.sin(angle),
    t = Math.sin(tilt),
    u = Math.cos(tilt);
  const k =
    Math.min(
      565 / (Math.abs(c) * W + Math.abs(s) * D),
      350 / ((Math.abs(s) * W + Math.abs(c) * D) * t + H * u),
    ) * zoom;
  function project([x, y, z]) {
    x -= W / 2;
    y -= D / 2;
    z -= H / 2;
    return [(x * c - y * s) * k, ((x * s + y * c) * t - z * u) * k];
  }
  const dims = [Math.sign(s), Math.sign(c), 1];
  let out = "";
  function face(p, size, i, high, color, stroke, opacity = 1, dash = "") {
    const pts = [0, 1, 3, 2].map((n) =>
      project(
        p.map(
          (v, j) =>
            v + size[j] * (j === i ? high : (n >> ((j - i + 2) % 3)) & 1),
        ),
      ),
    );
    out +=
      '<polygon points="' +
      pts.join(" ") +
      '" fill="' +
      color +
      '" stroke="' +
      stroke +
      '" stroke-width="1.4" stroke-linejoin="round" opacity="' +
      opacity +
      '" stroke-dasharray="' +
      dash +
      '"/>';
  }
  const origin = [0, 0, 0];
  for (let i = 0; i < 3; i++)
    face(
      origin,
      plan.box,
      i,
      +(dims[i] < 0),
      i === 2 ? "#d6e1ed" : "#e3ecf6",
      "#879fbd",
      0.7,
    );
  // Draw farther cuboids before any nearer cuboid on a separating axis.
  const remaining = [...items],
    labels = [],
    positions = [];
  while (remaining.length) {
    const idx = remaining.findIndex(
      (a) =>
        !remaining.some(
          (b) =>
            b !== a &&
            dims.some((d, i) =>
              d > 0
                ? b.p[i] + b.s[i] <= a.p[i]
                : d < 0 && a.p[i] + a.s[i] <= b.p[i],
            ),
        ),
    );
    const [a] = remaining.splice(Math.max(0, idx), 1);
    const n = items.indexOf(a) + 1;
    for (let i = 0; i < 3; i++) {
      const side = +(dims[i] > 0);
      face(a.p, a.s, i, side, colors[a.id % 6], "white");
      if (i !== 2) face(a.p, a.s, i, side, "#102c56", "white", i ? 0.13 : 0.25);
    }
    let [x, y] = project(a.p.map((v, j) => v + a.s[j] * (j === 2 ? 1 : 0.5)));
    const start = [x, y];
    while (positions.some(([a, b]) => Math.hypot(x - a, y - b) < 29))
      x += x > 0 ? 30 : -30;
    positions.push([x, y]);
    if (x !== start[0])
      labels.push(`<path d="M${start} L${x},${y}" stroke="#294266"/>`);
    labels.push(
      '<g transform="translate(' +
        x +
        " " +
        y +
        ')"><circle r="13" fill="' +
        (a.locked ? "#95edcd" : "white") +
        '" stroke="' +
        (n === step ? "#182e56" : "#ffffffaa") +
        '" stroke-width="2"/><text text-anchor="middle" y="5" font-size="14" font-weight="700" fill="#203451">' +
        n +
        "</text></g>",
    );
  }
  for (let i = 0; i < 3; i++)
    face(origin, plan.box, i, +(dims[i] > 0), "none", "#6984a7", 0.85, "5 4");
  svg.innerHTML = out + labels.join("");
}
