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
  function refresh() {
    if (dirty) return;
    dirty = true;
    requestAnimationFrame(() => {
      dirty = false;
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      if (
        renderer.getSize(new T.Vector2()).x !== w ||
        renderer.getSize(new T.Vector2()).y !== h
      )
        renderer.setSize(w, h, false);
      const ratio = w / h;
      perspective.aspect = ratio;
      parallel.top = 0.65;
      parallel.bottom = -0.65;
      parallel.right = 0.65 * ratio;
      parallel.left = -0.65 * ratio;
      camera.updateProjectionMatrix();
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
  function clear() {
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
    const data = backProject(
      width,
      height,
      near,
      ctx.getImageData(0, 0, width, height).data,
      source.width / source.height,
      cal,
    );
    release();
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.BufferAttribute(data.positions, 3));
    geometry.setAttribute("color", new T.BufferAttribute(data.colors, 3, true));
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
    scene.add(cloud);
    $("cloudInfo").textContent =
      width * height +
      " 點 · " +
      (cal ? "使用已校正內參" : "估計視角") +
      " · 相對尺度";
    refresh();
  }
  return { show, clear };
}
