import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export function createHarness({ views, defaultView }) {
  const params = new URLSearchParams(location.search);
  const quality = params.get("q") ?? "high";
  const manual = params.has("manual");
  const canvas = document.querySelector("#view");
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: quality !== "low",
    powerPreference: "high-performance",
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = Number(params.get("exposure")) || 1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const pixelRatio =
    Number(params.get("dpr")) ||
    Math.min(window.devicePixelRatio, quality === "low" ? 1 : 2);
  renderer.setPixelRatio(pixelRatio);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.03, 120);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;

  function setView(name) {
    const view = views[name] ?? views[defaultView];
    camera.position.fromArray(view.position);
    controls.target.fromArray(view.target);
    camera.fov = view.fov ?? 45;
    camera.updateProjectionMatrix();
    controls.update();
    camera.updateMatrixWorld(true);
  }

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();
  setView(params.get("view") ?? defaultView);

  const ticks = [];
  const hud = document.querySelector("#hud");
  let time = 0;
  let last = performance.now();
  let smoothed = 16.7;
  let hudIn = 0;
  let extra = () => "";

  function advance(dt) {
    time += dt;
    controls.update();
    scene.updateMatrixWorld();
    for (const tick of ticks) tick(dt, time);
    renderer.render(scene, camera);
  }

  function frame(now) {
    const real = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!manual) {
      advance(real);
      smoothed += (real * 1000 - smoothed) * 0.05;
      hudIn -= real;
      if (hud && hudIn <= 0) {
        hudIn = 0.4;
        hud.textContent = `${quality} · ${smoothed.toFixed(1)} ms · 드로콜 ${renderer.info.render.calls} · ${extra()}`;
      }
    }
    requestAnimationFrame(frame);
  }
  document.addEventListener("visibilitychange", () => {
    last = performance.now();
  });
  requestAnimationFrame(frame);

  const api = {
    params,
    quality,
    renderer,
    scene,
    camera,
    controls,
    setView,
    onTick(fn) {
      ticks.push(fn);
    },
    setHud(fn) {
      extra = fn;
    },
    step(dt = 1 / 30, count = 1) {
      for (let i = 0; i < count; i++) advance(dt);
      return time;
    },
    bench(count = 240) {
      const gl = renderer.getContext();
      const pixel = new Uint8Array(4);
      for (let i = 0; i < 30; i++) advance(1 / 60);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      const samples = [];
      for (let i = 0; i < count; i++) {
        const start = performance.now();
        advance(1 / 60);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        samples.push(performance.now() - start);
      }
      const scriptStart = performance.now();
      for (let i = 0; i < count; i++) {
        time += 1 / 60;
        scene.updateMatrixWorld();
        for (const tick of ticks) tick(1 / 60, time);
      }
      const script = (performance.now() - scriptStart) / count;
      samples.sort((a, b) => a - b);
      const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      return {
        quality,
        buffer: `${size.x}x${size.y}`,
        mean: +mean.toFixed(2),
        median: +samples[Math.floor(samples.length / 2)].toFixed(2),
        p95: +samples[Math.floor(samples.length * 0.95)].toFixed(2),
        script: +script.toFixed(3),
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        renderer: gl.getParameter(gl.VERSION),
        gpu:
          gl.getExtension("WEBGL_debug_renderer_info") &&
          gl.getParameter(
            gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL,
          ),
      };
    },
  };
  return api;
}

export function navBar(views, current, extraLinks = []) {
  const bar = document.querySelector("#bar");
  if (!bar) return;
  const params = new URLSearchParams(location.search);
  const link = (label, key, value) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    const a = document.createElement("a");
    a.href = `?${next}`;
    a.textContent = label;
    if ((params.get(key) ?? current[key]) === value) a.className = "on";
    return a;
  };
  for (const name of Object.keys(views)) bar.append(link(name, "view", name));
  for (const q of ["low", "medium", "high"]) bar.append(link(q, "q", q));
  for (const item of extraLinks) bar.append(item);
}

export function button(label, onClick) {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.addEventListener("click", onClick);
  return element;
}
