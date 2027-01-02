import { drawTarget } from "./registration.js";
const $ = (id) => document.getElementById(id);

export function project(matrix, x, y) {
  const [a, b, z] = matrix.map(([u, v, t]) => u * x * 500 + v * y * 500 + t);
  return [a / z, b / z];
}

// Compare only similarly sized footprints. Ambiguity must not signal success.
export function compare(objects, box, item) {
  const [w, h] = box;
  const [x, y] = item.p,
    [a, b] = item.s;
  const candidates = objects
    .map(([u, v, s, t]) => [u * w, v * h, s * w, t * h])
    .filter(
      ([, , l, d]) =>
        Math.abs(l - a) <= Math.max(1, a * 0.15) &&
        Math.abs(d - b) <= Math.max(1, b * 0.15),
    );
  if (candidates.length !== 1) return "無法唯一比對輪廓，請人工確認。";
  const [u, v, l, d] = candidates[0];
  const dx = x + a / 2 - u - l / 2,
    dy = y + b / 2 - v - d / 2;
  const moves = [];
  if (Math.abs(dx) > 1)
    moves.push((dx > 0 ? "右" : "左") + Math.abs(dx).toFixed(1) + " cm");
  if (Math.abs(dy) > 1)
    moves.push((dy > 0 ? "下" : "上") + Math.abs(dy).toFixed(1) + " cm");
  return moves.length
    ? "偏移警示 · 建議往" + moves.join("、")
    : "輪廓中心接近目標，請核對商品與層高。";
}

export function overlay(canvas, data, plan, step) {
  if (data.error) return data.error;
  const ctx = canvas.getContext("2d");
  function shape(points, color, fill = false) {
    ctx.beginPath();
    points.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.closePath();
    ctx.lineWidth = 3;
    ctx.strokeStyle = color;
    if (fill) {
      ctx.fillStyle = color + "55";
      ctx.fill();
    }
    ctx.stroke();
  }
  if (data.size) {
    shape(data.marker, "#2563eb");
    shape(data.contour, "#00e5ad", true);
    shape(data.corners, "#ffbd36");
    return "水平 × 垂直估計值　" + data.size.join(" × ") + " cm · 請確認輪廓";
  }
  if (!plan) return "請先建立可行的裝箱配置。";
  const [w, h] = plan.box;
  function rect([x, y, a, b], color, fill) {
    shape(
      [
        [x, y],
        [x + a, y],
        [x + a, y + b],
        [x, y + b],
      ].map(([u, v]) => project(data.transform, u, v)),
      color,
      fill,
    );
  }
  if (data.fixture_quad) {
    shape(data.fixture_quad, "#6366f1");
  }
  rect([0, 0, 1, 1], "#2583ff");
  data.objects.forEach((r) => rect(r, "#ff9920"));
  const index = step || 1;
  const item = plan.placed[index - 1];
  const pose = data.pose?.box.every((n, i) => plan.box[i] === n)
    ? data.pose
    : null;
  const measured = pose && drawTarget(ctx, pose, item, shape);
  if (!pose)
    rect(
      [item.p[0] / w, item.p[1] / h, item.s[0] / w, item.s[1] / h],
      "#00e5ad",
      true,
    );
  const lockBadge =
    data.fixture === "l_bracket"
      ? `L 型靠板鎖定 (${Math.round((data.rim_edge_score || 0) * 100)}%) ｜ `
      : "";
  return (
    lockBadge +
    "第 " +
    index +
    " 件 · " +
    item.name +
    " · 底高 " +
    item.p[2] +
    " cm ｜ " +
    (measured ||
      (pose ? "3D 目標" : "平面目標") +
        " · 未量得高度 ｜ " +
        compare(data.objects, plan.box, item))
  );
}

export function initTools(onNew) {
  let top = null,
    height = null;
  const display = () => {
    $("measurements").textContent = top
      ? "長寬高約 " + [...top, height ?? "待測"].join(" × ") + " cm"
      : "尚未記錄頂面";
    $("applySize").hidden =
      $("newMeasured").disabled =
      $("discard").disabled =
        !top;
  };
  $("discard").onclick = () => {
    top = null;
    height = null;
    display();
  };
  $("applySize").onclick = () => {
    if (top)
      [...top, height ?? ""].forEach(
        (n, i) =>
          (document.querySelector("[name=n" + i + "]").value = n
            ? Math.ceil(n)
            : ""),
      );
  };
  $("newMeasured").onclick = () => {
    onNew();
    document.querySelector("[name=n3]").value = "";
    $("applySize").click();
  };
  display();
  return (mode, size) => {
    if (mode === "top") {
      top = size;
      height = null;
    } else {
      if (!top) return "請先記錄同一件商品的頂面。";
      if (Math.abs(top[0] - size[0]) > Math.max(1, 0.1 * top[0]))
        return "側面水平長度和頂面不符，請確認商品及方向。";
      height = size[1];
    }
    display();
    return mode === "top"
      ? "已記錄頂面。請切換至側面量高，或直接新增並手填高度。"
      : "已記錄高度，請新增商品或在商品表單套用。";
  };
}
