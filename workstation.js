import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { colors } from "./view";

const $ = (id) => document.getElementById(id);
function dispose(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    o.material?.map?.dispose();
    o.material?.dispose();
  });
  root.clear();
}
function badge(number, locked, scale) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const c = canvas.getContext("2d");
  c.fillStyle = locked ? "#99f6d0" : "white";
  c.beginPath();
  c.arc(48, 48, 42, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#19375b";
  c.textAlign = "center";
  c.font = "bold 48px system-ui";
  c.fillText(number, 48, 65);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const label = new T.Sprite(
    new T.SpriteMaterial({ map: texture, depthTest: false }),
  );
  label.scale.setScalar(scale);
  label.renderOrder = 10;
  return label;
}
function cube(size, color, outline, alpha) {
  const geometry = new T.BoxGeometry(...size);
  const mesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      color,
      transparent: alpha < 1,
      opacity: alpha,
      roughness: 0.72,
      depthWrite: alpha === 1,
    }),
  );
  mesh.add(
    new T.LineSegments(
      new T.EdgesGeometry(geometry),
      new T.LineBasicMaterial({
        color: outline,
        transparent: true,
        opacity: 0.8,
      }),
    ),
  );
  return mesh;
}
export function initWorkstation(getGuide) {
  const canvas = $("gl");
  if (!canvas.getContext("webgl2")) {
    $("glArea").hidden = $("layers").hidden = true;
    $("engine").textContent = "SVG 備援 · 此瀏覽器未提供 WebGL 2";
    return null;
  }
  $("scene").style.display = "none";
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
  });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.autoClear = false;
  const scene = new T.Scene(),
    world = new T.Group();
  const sun = new T.DirectionalLight(0xffffff, 2.2);
  sun.position.set(2, 6, 4);
  scene.add(world, sun, new T.HemisphereLight(0xffffff, 0xc1d4f0, 2.1));
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minZoom = 0.45;
  controls.maxZoom = 4;
  const views = [
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 0],
  ].map(([x, y, z]) => {
    const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
    cam.position.set(x * 150, y * 150, z * 150);
    if (y) cam.up.set(0, 0, -1);
    cam.lookAt(0, 0, 0);
    return cam;
  });
  let size = [40, 30, 24],
    animation,
    dirty = false;
  const rendererSize = new T.Vector2();
  function draw() {
    dirty = false;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.getSize(rendererSize);
    if (rendererSize.x !== w || rendererSize.y !== h)
      renderer.setSize(w, h, false);
    const strip = Math.floor(h * 0.28);
    function render(cam, x, y, W, H, span, bg) {
      cam.top = span / 2;
      cam.bottom = -span / 2;
      cam.left = (-span * W) / H / 2;
      cam.right = -cam.left;
      cam.updateProjectionMatrix();
      renderer.setViewport(x, y, W, H);
      renderer.setScissor(x, y, W, H);
      renderer.setScissorTest(true);
      renderer.setClearColor(bg);
      renderer.clear();
      renderer.render(scene, cam);
    }
    const [a, b, c] = size;
    render(
      camera,
      0,
      strip,
      w,
      h - strip,
      Math.hypot(a, b, c) * 1.09 * Math.max(1, (h - strip) / w),
      0xf1f6fd,
    );
    const spans = [
      [a, b],
      [a, c],
      [b, c],
    ];
    views.forEach((cam, i) => {
      const [l, d] = spans[i],
        x = Math.floor((i * w) / 3),
        W = Math.floor(((i + 1) * w) / 3) - x;
      render(
        cam,
        x,
        0,
        W,
        strip,
        Math.max(d, (l * strip) / W) * 1.32,
        i === 1 ? 0xeaf0f9 : 0xf8faff,
      );
    });
  }
  function request() {
    if (!dirty) {
      dirty = true;
      requestAnimationFrame(draw);
    }
  }
  controls.addEventListener("change", request);
  new ResizeObserver(request).observe(canvas);
  function orient(top = false) {
    camera.position.set(...(top ? [0, 160, 0.001] : [88, 86, 130]));
    camera.zoom = 1;
    controls.update();
    request();
  }
  orient();
  $("home").onclick = () => orient();
  $("top").onclick = () => orient(true);
  function rebuild(animate = false) {
    cancelAnimationFrame(animation);
    dispose(world);
    const [plan, step] = getGuide();
    $("empty").hidden = !!plan;
    if (!plan) {
      request();
      return;
    }
    size = plan.box;
    const [w, d, h] = size;
    const layer = $("layer");
    const all = layer.value === layer.max;
    layer.max = h;
    if (all || animate) layer.value = h;
    $("cut").textContent =
      layer.value === layer.max ? "所有層" : layer.value + " cm 以下";
    const gap = +$("spread").value;
    if ($("shell").checked)
      world.add(cube([w, h, d], 0x88b7f0, 0x4673ad, 0.085));
    const floor = new T.GridHelper(1, 10, 0xb4c7e3, 0xd5e2f2);
    floor.scale.set(w, 1, d);
    floor.position.y = -h / 2;
    world.add(floor);
    plan.placed
      .slice(0, step || undefined)
      .forEach(({ id, p: [x, y, z], s: [a, b, c], locked }, i) => {
        if (z >= +layer.value) return;
        const block = cube(
          [a, c, b],
          colors[id % colors.length],
          i + 1 === step ? 0xffa621 : 0xffffff,
          1,
        );
        block.position.set(
          x + a / 2 - w / 2,
          z + c / 2 - h / 2 + (gap * z) / 25,
          y + b / 2 - d / 2,
        );
        const label = badge(i + 1, locked, Math.min(w * 0.1, 4.5));
        label.position.y = 0;
        block.add(label);
        world.add(block);
        if (
          animate &&
          step === i + 1 &&
          !locked &&
          !matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
          const start = performance.now(),
            target = block.position.y;
          function drop(now) {
            const t = Math.max(0, Math.min(1, (now - start) / 730));
            block.position.y = target + (h - z + 1) * (1 - t * t);
            request();
            if (t < 1) animation = requestAnimationFrame(drop);
          }
          drop(start);
        }
      });
    request();
  }
  for (const id of ["shell", "layer", "spread"])
    $(id).oninput = () => rebuild();
  document.addEventListener("guidechange", () => rebuild(true));
  rebuild.renderNow = draw;
  return rebuild;
}
