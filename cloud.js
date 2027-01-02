import { splats } from "./splats";
import { separate, synthetic } from "./dynamic";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { backProject } from "./reconstruction";

const $ = (id) => document.getElementById(id);
export function cloudView() {
  const canvas = $("cloud");
  if (!canvas.getContext("webgl2", { antialias: true })) {
    $("virtual").hidden = true;
    return { clear() {}, show() {} };
  }
  const renderer = new T.WebGLRenderer({ canvas });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setClearColor(0x111e35);
  const scene = new T.Scene();
  const perspective = new T.PerspectiveCamera(52, 1, 0.02, 40);
  const parallel = new T.OrthographicCamera(-1, 1, 1, -1, 0.02, 40);
  const rgb = document.createElement("canvas"),
    ctx = rgb.getContext("2d", { willReadFrequently: true });
  let camera,
    controls,
    cloud,
    dirty = false;
  const rendererSize = new T.Vector2();
  function refresh() {
    if (dirty) return;
    dirty = true;
    requestAnimationFrame(() => {
      dirty = false;
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      renderer.getSize(rendererSize);
      if (rendererSize.x !== w || rendererSize.y !== h)
        renderer.setSize(w, h, false);
      const ratio = w / h;
      perspective.aspect = ratio;
      parallel.top = 0.65;
      parallel.bottom = -0.65;
      parallel.right = 0.65 * ratio;
      parallel.left = -0.65 * ratio;
      camera.updateProjectionMatrix();
      cloud?.sortView?.(camera, renderer);
      renderer.render(scene, camera);
    });
  }
  function project(reset) {
    const position =
      !reset && camera
        ? camera.position.clone().normalize()
        : new T.Vector3(0.28, 0.15, 1).normalize();
    controls?.dispose();
    camera = $("projection").value === "parallel" ? parallel : perspective;
    camera.position.copy(position.multiplyScalar(1.55));
    camera.zoom = 1;
    controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.minDistance = 0.4;
    controls.maxDistance = 6;
    controls.minZoom = 0.25;
    controls.maxZoom = 5;
    controls.addEventListener("change", refresh);
    controls.update();
    refresh();
  }
  $("projection").onchange = () => project(false);
  $("cloudHome").onclick = () => project(true);
  project(true);
  new ResizeObserver(refresh).observe(canvas);
  function release() {
    if (cloud) {
      scene.remove(cloud);
      cloud.geometry.dispose();
      cloud.material.dispose();
      cloud = null;
    }
  }
  let current, background, calibrated, timer, syntheticBackground;
  function stop() {
    clearInterval(timer);
    timer = null;
    syntheticBackground = null;
    $("sequence").textContent = "合成動態實驗";
    $("freezeBG").disabled = false;
  }
  function clear() {
    stop();
    current = null;
    background = null;
    $("experiment").textContent = "";
    release();
    rgb.width = 1;
    $("cloudInfo").textContent = "等待深度資料";
    refresh();
  }
  function show(source, depth, cal) {
    const { width, height } = depth;
    rgb.width = width;
    rgb.height = height;
    ctx.drawImage(source, 0, 0, width, height);
    const near = Uint8Array.from(atob(depth.near), (c) => c.charCodeAt(0));
    current = backProject(
      width,
      height,
      near,
      ctx.getImageData(0, 0, width, height).data,
      source.width / source.height,
      cal,
    );
    calibrated = !!cal;
    if (
      background &&
      (background.width !== width || background.height !== height)
    )
      background = null;
    if (!timer) render(current, background);
  }
  function render(frame, base) {
    release();
    const data = base ? separate(base, frame, $("layerType").value) : frame;
    if ($("medium").value === "gaussian") {
      cloud = splats(data);
    } else {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute(
        "position",
        new T.BufferAttribute(data.positions, 3),
      );
      geometry.setAttribute(
        "color",
        new T.BufferAttribute(data.colors, 3, true),
      );
      const material = new T.PointsMaterial({
        size: 2.3,
        sizeAttenuation: false,
        vertexColors: true,
      });
      // Inputs are sRGB from the video canvas; skip a second gamma encoding.
      material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <colorspace_fragment>",
          "",
        );
      };
      cloud = new T.Points(geometry, material);
    }
    scene.add(cloud);
    $("cloudInfo").textContent =
      data.positions.length / 3 +
      ($("medium").value === "gaussian" ? " 高斯" : " 點") +
      " · " +
      (timer ? "合成 RGB-D" : calibrated ? "已校正視角" : "估計視角") +
      " · 相對尺度";
    $("experiment").textContent = base
      ? data.unstable
        ? "場景變化過大，請重拍空景。"
        : "變動區 " + data.moving + " 點 · 保留初始空景"
      : "固定主鏡頭，先擷取空景，再放入商品。";
    refresh();
  }
  function redraw() {
    if (!timer && current) render(current, background);
  }
  $("medium").onchange = $("layerType").onchange = redraw;
  $("freezeBG").onclick = () => {
    if (current) {
      background = current;
      redraw();
    } else $("experiment").textContent = "請先啟動深度辨識。";
  };
  $("resetBG").onclick = () => {
    stop();
    background = null;
    if (current) redraw();
    else clear();
  };
  $("sequence").onclick = () => {
    if (timer) {
      stop();
      if (current) redraw();
      else clear();
      return;
    }
    $("medium").value = "gaussian";
    $("layerType").value = "both";
    $("sequence").textContent = "停止合成實驗";
    $("freezeBG").disabled = true;
    syntheticBackground = synthetic();
    let t = 0;
    const tick = () => {
      render(synthetic(t), syntheticBackground);
      t += 0.13;
    };
    timer = setInterval(tick, 150);
    tick();
  };
  return { show, clear, supported: true };
}
