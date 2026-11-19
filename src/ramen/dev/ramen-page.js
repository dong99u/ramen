import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { dishes, fullBowl } from "../../../shared/dishes.js";
import { createSteam } from "../../vfx/steam.js";
import { button, createHarness, navBar } from "../../vfx/dev/harness.js";
import { createBowl } from "../bowl.js";
import { createNoodleLift } from "../eating.js";
import { createStandinRamen } from "./standins.js";

const TOP = 0.98;
const BOWL_Z = 0.5;
const spacing = 0.29;
const bowlX = (index) => (index - 2) * spacing;

const params = new URLSearchParams(location.search);
const chosen = Math.max(0, dishes.findIndex((dish) => dish.id === params.get("dish")));
const cx = bowlX(chosen);

const views = {
  row: { position: [0, 1.46, 1.56], target: [0, 1.05, 0.46], fov: 40 },
  hero: { position: [cx + 0.2, 1.24, 0.9], target: [cx, 1.035, 0.49], fov: 34 },
  close: { position: [cx, 1.31, 0.87], target: [cx, 1.035, 0.5], fov: 44 },
  side: { position: [cx + 1.25, 1.42, 0.55], target: [cx + 0.05, 1.22, 0.86], fov: 36 },
  top: { position: [cx, 1.42, 0.52], target: [cx, 1.0, 0.5], fov: 36 },
};

const harness = createHarness({ views, defaultView: "row" });
const { scene, camera, quality, renderer } = harness;
if (params.has("clean")) document.body.classList.add("clean");
const view = params.get("view") ?? "row";

scene.background = new THREE.Color(0x070605);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.22;
renderer.shadowMap.enabled = quality !== "low";
renderer.shadowMap.type = THREE.PCFShadowMap;

scene.add(new THREE.HemisphereLight(0x39445e, 0x1a120c, 0.5));
const lantern = new THREE.PointLight(0xffb774, 7.5, 7, 2);
lantern.position.set(0.25, 1.72, 0.95);
scene.add(lantern);
const key = new THREE.SpotLight(0xffc995, 14, 6, 0.75, 0.6, 2);
key.position.set(-0.5, 2.0, 1.25);
key.target.position.set(0, TOP, 0.5);
key.castShadow = quality !== "low";
key.shadow.mapSize.set(1024, 1024);
key.shadow.bias = -0.0004;
key.shadow.radius = 4;
scene.add(key, key.target);
const rim = new THREE.PointLight(0xff8a4a, 3.5, 5, 2);
rim.position.set(0.6, 1.35, -0.25);
scene.add(rim);
const cool = new THREE.PointLight(0x7fa6ff, 2.2, 6, 2);
cool.position.set(-1.6, 1.6, 1.8);
scene.add(cool);

const counterMaterial = new THREE.MeshPhysicalMaterial({
  color: 0x2c170c,
  roughness: 0.32,
  clearcoat: 0.55,
  clearcoatRoughness: 0.22,
});
const counter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 0.62), counterMaterial);
counter.position.set(0, TOP - 0.03, 0.5);
counter.receiveShadow = true;
scene.add(counter);
const wall = new THREE.Mesh(
  new THREE.PlaneGeometry(6, 3),
  new THREE.MeshStandardMaterial({ color: 0x1c130e, roughness: 0.9 }),
);
wall.position.set(0, 1.4, -0.6);
scene.add(wall);

async function loadRamen() {
  if (params.has("standin")) return { ramen: createStandinRamen(), real: false };
  try {
    const head = await fetch("/models/ramen.glb", { method: "HEAD" });
    const type = head.headers.get("content-type") ?? "";
    if (!head.ok || type.includes("text/html")) throw new Error("no ramen.glb yet");
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync("/models/ramen.glb");
    return { ramen: gltf.scene, real: true };
  } catch (error) {
    console.info(`ramen.glb 대신 개발용 그릇을 씁니다: ${error.message}`);
    return { ramen: createStandinRamen(), real: false };
  }
}

const loaded = await loadRamen();
const real = loaded.real;
let ramen = loaded.ramen;
if (!real && params.has("roundtrip")) {
  const { GLTFExporter } = await import("three/addons/exporters/GLTFExporter.js");
  const binary = await new GLTFExporter().parseAsync(ramen, { binary: true });
  ramen = (await new GLTFLoader().parseAsync(binary, "")).scene;
}
ramen.updateMatrixWorld(true);

let library = null;
if (!params.has("nolib")) {
  const found = import.meta.glob("../../materials/index.js");
  const load = Object.values(found)[0];
  try {
    if (load) {
      const module = await load();
      library = module.createMaterialLibrary({ renderer, quality });
      if (real) library.upgrade(ramen);
    }
  } catch (error) {
    console.info(`재질 라이브러리 없이 진행합니다: ${error.message}`);
    library = null;
  }
}

const steam = createSteam({ scene, camera, quality });
const bowls = dishes.map((dish, index) => {
  const bowl = createBowl({ ramen, materials: library, steam, dishId: dish.id });
  bowl.object.position.set(bowlX(index), TOP, BOWL_Z);
  bowl.object.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
  });
  scene.add(bowl.object);
  return { dish, bowl, remaining: fullBowl };
});

const avatar = new THREE.Group();
avatar.position.set(cx, 0, 1.15);
const torso = new THREE.Mesh(
  new THREE.CapsuleGeometry(0.17, 0.5, 6, 16),
  new THREE.MeshStandardMaterial({ color: 0x3f5d7a, roughness: 0.85 }),
);
torso.position.y = 1.05;
const head = new THREE.Mesh(
  new THREE.SphereGeometry(0.11, 24, 18),
  new THREE.MeshStandardMaterial({ color: 0xd9a98a, roughness: 0.6 }),
);
head.position.set(0, 1.5, -0.04);
const mouth = new THREE.Object3D();
mouth.name = "socket_mouth";
mouth.position.set(0, -0.045, -0.1);
mouth.rotation.y = Math.PI;
head.add(mouth);
const hand = new THREE.Mesh(
  new THREE.SphereGeometry(0.035, 16, 12),
  head.material,
);
const handSocket = new THREE.Object3D();
handSocket.name = "socket_hand_R";
handSocket.rotation.set(-0.9, 0.5, 0);
hand.add(handSocket);
avatar.add(torso, head, hand);
avatar.visible = view === "side";
scene.add(avatar);

const handRest = new THREE.Vector3(0.2, 1.08, -0.42);
const handBowl = new THREE.Vector3(0.1, 1.2, -0.52);
const handMouth = new THREE.Vector3(0.1, 1.5, -0.26);
hand.position.copy(handRest);

const lift = createNoodleLift({ ramen, materials: library, scene, steam, quality });
if (view === "side") lift.attach(handSocket);
else lift.attachToCamera(camera);

const current = bowls[chosen];
let bite = null;
const readout = document.createElement("label");

function show() {
  readout.textContent = `${current.dish.name} · 남은 양 ${current.remaining}/${fullBowl}`;
}

function takeBite() {
  if (bite || current.remaining <= 0) return false;
  const next = current.remaining - 1;
  const sip = next === 0;
  bite = { time: 0, sip, next, changed: false, duration: sip ? 3 : 2.6 };
  lift
    .play({
      from: current.bowl.noodleAnchor,
      to: view === "side" ? mouth : null,
      duration: bite.duration,
      sip,
      bowl: current.bowl,
    })
    .then(() => {
      bite = null;
    });
  return true;
}

function refill() {
  if (bite) return;
  current.remaining = fullBowl;
  current.bowl.setRemaining(fullBowl, fullBowl);
  current.bowl.puff(1);
  show();
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

harness.onTick((dt, t) => {
  lantern.intensity = 7.5 * (0.94 + 0.06 * Math.sin(t * 6.1) * Math.sin(t * 2.3));
  if (bite) {
    bite.time += dt;
    const when = bite.sip ? 1.5 : 0.66;
    if (!bite.changed && bite.time >= when) {
      bite.changed = true;
      current.remaining = bite.next;
      current.bowl.setRemaining(bite.next, fullBowl);
      show();
    }
    if (!bite.sip) {
      const down = smoothstep(0, 0.5, bite.time);
      const up = smoothstep(0.62, 1.2, bite.time);
      const back = smoothstep(2.0, 2.6, bite.time);
      hand.position.lerpVectors(handRest, handBowl, down);
      hand.position.lerp(handMouth, up);
      hand.position.lerp(handRest, back);
      head.rotation.x = -0.28 * smoothstep(0.9, 1.3, bite.time) * (1 - back);
    }
  }
  library?.update(dt, t);
  for (const item of bowls) item.bowl.update(dt);
  steam.update(dt, t);
  lift.update(dt, t);
});
harness.setHud(() => `${real ? "ramen.glb" : "개발용 그릇"} · ${library ? "재질 라이브러리" : "내장 국물"} · 김 ${steam.count}`);

show();
navBar(views, { view: "row", q: "high" }, [
  ...dishes.map((dish) => {
    const a = document.createElement("a");
    const next = new URLSearchParams(location.search);
    next.set("dish", dish.id);
    a.href = `?${next}`;
    a.textContent = dish.name;
    if (dish === current.dish) a.className = "on";
    return a;
  }),
  button("한 입 먹기", takeBite),
  button("다시 채우기", refill),
  readout,
]);

window.dev = {
  ...harness,
  modules: { THREE, createBowl, createNoodleLift, createSteam },
  ramen,
  steam,
  bowls,
  lift,
  real,
  library,
  bite: takeBite,
  refill,
  setRemaining(n) {
    for (const item of bowls) {
      item.remaining = n;
      item.bowl.setRemaining(n, fullBowl);
    }
    show();
  },
  get remaining() {
    return current.remaining;
  },
  get biting() {
    return bite !== null;
  },
};
window.dev.ready = true;
