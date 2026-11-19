import * as THREE from "three";
import { createAtmosphere, createBowlShadow } from "./atmosphere.js";
import { createControls } from "./controls.js";
import { disposeTree } from "./geometry.js";
import { createGuests } from "./guests.js";
import { createRamen } from "./ramen.js";

const PHASES = new Set(["street", "menu", "cooking", "served", "finished"]);
const DISHES = new Set(["shoyu", "miso", "tantan"]);

export function createWorld(
  canvas,
  { backgroundUrl, counterUrl, onEnter, onMove } = {},
) {
  const savedStyle = canvas.getAttribute("style");
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0);
  Object.assign(canvas.style, {
    width: "100%",
    height: "100%",
    display: "block",
    backgroundColor: "#c9c4ad",
    backgroundSize: "cover",
    backgroundPosition: "60% center",
  });
  if (backgroundUrl)
    canvas.style.backgroundImage = `url(${JSON.stringify(backgroundUrl)})`;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog("#9e9b87", 14, 34);
  scene.add(new THREE.HemisphereLight("#fff0cb", "#58402c", 1.45));
  const keyLight = new THREE.DirectionalLight("#ffe1b4", 2.4);
  keyLight.position.set(-3, 7, 4);
  scene.add(keyLight);
  const glow = new THREE.PointLight("#ffac54", 18, 11, 2);
  glow.position.set(1, 4, -0.2);
  scene.add(glow);
  const camera = new THREE.PerspectiveCamera(46, 1, 0.05, 70);
  const entrance = new THREE.Vector3(0, 1.65, 7);
  const player = new THREE.Vector3(0, 1.65, 7);
  const targetPosition = new THREE.Vector3();
  const targetLook = new THREE.Vector3();
  const viewTarget = new THREE.Vector3(0, 1.55, -2);
  camera.position.copy(player);
  camera.lookAt(viewTarget);

  const backdrop = new THREE.Scene();
  const backdropCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const backgroundMaterial = new THREE.MeshBasicMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    transparent: true,
  });
  const backgroundPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    backgroundMaterial,
  );
  backgroundPlane.visible = false;
  backdrop.add(backgroundPlane);
  let backgroundTexture;
  let loaded = false;
  let disposed = false;
  let width = 1;
  let height = 1;
  if (backgroundUrl) {
    backgroundTexture = new THREE.TextureLoader().load(
      backgroundUrl,
      (texture) => {
        if (disposed) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        backgroundMaterial.map = texture;
        backgroundMaterial.needsUpdate = true;
        backgroundPlane.visible = true;
        loaded = true;
        fitBackdrop();
      },
      undefined,
      (error) => {
        if (!disposed) {
          canvas.dataset.worldError = "background-load";
          console.error("라멘 가게 배경을 불러오지 못했습니다.", error);
        }
      },
    );
  }

  const insideMaterial = new THREE.MeshBasicMaterial({
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 0,
    toneMapped: false,
  });
  const insidePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    insideMaterial,
  );
  insidePlane.renderOrder = 1;
  insidePlane.visible = false;
  backdrop.add(insidePlane);
  const insideTexture = new THREE.TextureLoader().load(
    counterUrl,
    (texture) => {
      if (disposed) {
        texture.dispose();
        return;
      }
      texture.colorSpace = THREE.SRGBColorSpace;
      insideMaterial.map = texture;
      insideMaterial.needsUpdate = true;
      fitBackdrop();
    },
  );
  const counter = createBowlShadow();
  const ramen = createRamen();
  ramen.root.position.y = 1.2;
  const interior = new THREE.Group();
  interior.add(counter, ramen.root);
  interior.visible = false;
  scene.add(interior);
  const atmosphere = createAtmosphere();
  scene.add(atmosphere.root);
  const guests = createGuests();
  scene.add(guests.root);
  const controls = createControls(canvas);
  let phase = "street";
  let enterAmount = 0;
  let remaining = 1;

  let elapsed = 0;
  let lastTime;
  let lastMove = -1;
  let entered = false;
  let frame;

  function fitBackdrop() {
    for (const texture of [backgroundTexture, insideTexture]) {
      if (!texture?.image?.width) continue;
      const imageAspect = texture.image.width / texture.image.height;
      const aspect = width / height;
      const repeatX = Math.min(1, aspect / imageAspect);
      const repeatY = Math.min(1, imageAspect / aspect);
      texture.repeat.set(repeatX, repeatY);
      texture.offset.set(
        (1 - repeatX) * (texture === insideTexture ? 0.68 : 0.65),
        (1 - repeatY) * 0.5,
      );
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width || window.innerWidth);
    height = Math.max(1, rect.height || window.innerHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    fitBackdrop();
  }

  function setPhase(next) {
    if (disposed || !PHASES.has(next) || next === phase) return;
    const wasStreet = phase === "street";
    phase = next;
    if (next === "street") {
      player.copy(entrance);
      entered = false;
      controls.reset();
      onMove?.({ x: player.x, z: player.z });
    } else if (wasStreet) {
      player.set(0, 1.65, 1.8);
      entered = true;
      controls.reset();
      onMove?.({ x: player.x, z: player.z });
    }
    if (next === "menu") {
      remaining = 1;

      ramen.bite(1, -100);
    }
    if (next === "finished") {
      remaining = 0;
      ramen.bite(0, -100);
    }
  }

  function animate(timestamp) {
    if (disposed) return;
    const dt =
      lastTime === undefined
        ? 0
        : Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;
    elapsed += dt;
    const moving = controls.movement();
    let didMove = false;
    if (phase === "street" && (moving.x || moving.z)) {
      const yaw = controls.look.x;
      player.x = THREE.MathUtils.clamp(
        player.x +
          (moving.x * Math.cos(yaw) + moving.z * Math.sin(yaw)) * dt * 2.4,
        -5,
        5,
      );
      player.z = THREE.MathUtils.clamp(
        player.z +
          (moving.z * Math.cos(yaw) - moving.x * Math.sin(yaw)) * dt * 2.4,
        1.6,
        11,
      );
      didMove = true;
      if (Math.abs(player.x) < 1.7 && player.z < 2.5 && !entered) {
        setPhase("menu");
        onEnter?.();
      }
    }
    if (didMove && (elapsed - lastMove > 0.09 || phase !== "street")) {
      lastMove = elapsed;
      onMove?.({ x: player.x, z: player.z });
    } else if (!didMove && lastMove >= 0) {
      lastMove = -1;
      onMove?.({ x: player.x, z: player.z });
    }
    enterAmount = THREE.MathUtils.damp(
      enterAmount,
      phase === "street" ? 0 : 1,
      2.8,
      dt,
    );
    const mobile = width <= 640 || width / height < 0.9;
    const sway = Math.sin(elapsed * 1.3) * 0.014;
    const bob = didMove ? Math.sin(elapsed * 9) * 0.028 : sway;
    const framingX = mobile ? 0 : -1.25;
    targetPosition.set(
      framingX + controls.look.x * 0.13,
      mobile ? 4.9 : 4.65,
      mobile ? 5.35 : 5.65,
    );
    camera.position.copy(player).lerp(targetPosition, enterAmount);
    camera.position.y += bob * (1 - enterAmount * 0.6);
    targetLook.set(framingX, mobile ? 2.48 : 2.52, 0);
    viewTarget.set(
      player.x + Math.sin(controls.look.x) * 6,
      1.55 + controls.look.y * 4,
      player.z - Math.cos(controls.look.x) * 6,
    );
    viewTarget.lerp(targetLook, enterAmount);
    camera.lookAt(viewTarget);
    interior.visible = enterAmount > 0.26;
    interior.position.y = -(1 - enterAmount) * 3.2;
    insidePlane.visible = Boolean(insideMaterial.map) && enterAmount > 0.005;
    insideMaterial.opacity = enterAmount;
    if (loaded) {
      const zoom = 1 + Math.max(0, 7 - player.z) * 0.025 + enterAmount * 0.06;
      backgroundPlane.scale.setScalar(zoom);
      backgroundPlane.position.x = -player.x * 0.012 + controls.look.x * 0.045;
      backgroundPlane.position.y = controls.look.y * 0.035;
      backgroundMaterial.color.setRGB(
        1 - enterAmount * 0.33,
        1 - enterAmount * 0.37,
        1 - enterAmount * 0.4,
      );
    }
    glow.intensity = 9 + Math.sin(elapsed * 1.4) * 0.35;
    ramen.update(elapsed, phase);
    atmosphere.update(elapsed, camera, enterAmount, phase, remaining);
    guests.update(elapsed, dt);
    renderer.clear();
    renderer.render(backdrop, backdropCamera);
    renderer.clearDepth();
    renderer.render(scene, camera);
    frame = requestAnimationFrame(animate);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  window.addEventListener("resize", resize);
  resize();
  frame = requestAnimationFrame(animate);
  return {
    setPhase,
    setSpawn({ x, z }) {
      entrance.set(x, 1.65, z);
      if (phase === "street") player.copy(entrance);
    },
    setDish(id) {
      if (disposed || !DISHES.has(id)) return;
      ramen.setDish(id);
      remaining = 1;

      ramen.bite(1, -100);
    },
    bite(value) {
      if (disposed || !Number.isFinite(value)) return;
      remaining = THREE.MathUtils.clamp(value, 0, 1);
      ramen.bite(remaining, elapsed);
    },
    setGuests(array) {
      if (!disposed && Array.isArray(array)) guests.setGuests(array);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      controls.dispose();
      disposeTree(scene);
      disposeTree(backdrop);
      if (!loaded) backgroundTexture?.dispose();
      if (!insideMaterial.map) insideTexture.dispose();
      renderer.dispose();
      if (savedStyle === null) canvas.removeAttribute("style");
      else canvas.setAttribute("style", savedStyle);
      delete canvas.dataset.worldError;
    },
  };
}
