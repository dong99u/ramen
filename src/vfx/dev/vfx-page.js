import * as THREE from "three";
import { createSteam } from "../steam.js";
import { createWeather } from "../weather.js";
import { button, createHarness, navBar } from "./harness.js";

const canopy = { minX: -3, maxX: 3, minZ: -1.9, maxZ: 2.4, eaveY: 2.25 };

const views = {
  overview: { position: [4.6, 2.0, 10.2], target: [0.2, 1.25, 1.6] },
  rain: { position: [0.2, 1.55, 9.4], target: [1.8, 1.75, 2.6], fov: 40 },
  ground: { position: [0.6, 0.55, 6.3], target: [1.9, 0.1, 3.0], fov: 42 },
  drips: { position: [-2.4, 1.45, 4.3], target: [0.6, 1.2, 2.45], fov: 42 },
  shelter: { position: [0.3, 1.42, 0.95], target: [0.9, 1.25, 6.5], fov: 55 },
  steam: { position: [0.15, 1.5, 2.25], target: [-0.1, 1.27, 0], fov: 40 },
  bowl: { position: [-0.2, 1.3, 1.12], target: [-0.35, 1.13, 0.5], fov: 38 },
  breath: { position: [2.5, 1.6, 6.9], target: [1.5, 1.5, 5.55], fov: 30 },
  burst: { position: [1.55, 1.42, 1.7], target: [1.05, 1.22, 0.5], fov: 40 },
  pot: { position: [-0.55, 1.55, 1.1], target: [-0.95, 1.55, -0.6], fov: 44 },
  top: { position: [0, 13, 2.01], target: [0, 0, 2], fov: 50 },
};

const harness = createHarness({ views, defaultView: "overview" });
const { scene, camera, quality, params } = harness;
if (params.has("clean")) document.body.classList.add("clean");

scene.background = new THREE.Color(0x05060b);
scene.fog = new THREE.FogExp2(0x070912, 0.028);
scene.add(new THREE.HemisphereLight(0x33405f, 0x0d0c0e, 1.1));

const wet = new THREE.MeshStandardMaterial({
  color: 0x23262d,
  roughness: 0.3,
  metalness: 0.05,
});
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), wet);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const plaster = new THREE.MeshStandardMaterial({ color: 0x6b6058, roughness: 0.9 });
const wood = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.7 });
const steel = new THREE.MeshStandardMaterial({
  color: 0x9aa0a6,
  roughness: 0.35,
  metalness: 0.9,
});
const roofMaterial = new THREE.MeshStandardMaterial({
  color: 0x2a2d31,
  roughness: 0.5,
  metalness: 0.6,
});

function box(w, h, d, material, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  scene.add(mesh);
  return mesh;
}

box(14, 6, 0.3, plaster, 0, 3, -3.3);
box(0.3, 6, 30, plaster, -6.2, 3, 10);
box(0.3, 6, 30, plaster, 6.2, 3, 10);
const roof = box(6.3, 0.08, 4.5, roofMaterial, 0, 2.3, 0.25);
roof.visible = !params.has("noroof");
for (const x of [-2.9, 2.9])
  for (const z of [-1.8, 2.3]) box(0.09, 2.3, 0.09, wood, x, 1.15, z);
box(4.8, 0.06, 0.5, wood, 0, 0.95, 0.5);
box(4.8, 0.9, 0.08, wood, 0, 0.45, 0.72);
box(1.6, 0.9, 0.7, steel, -0.95, 0.45, -0.75);

function practical(color, intensity, distance, x, y, z, radius = 0.09) {
  const light = new THREE.PointLight(color, intensity, distance, 2);
  light.position.set(x, y, z);
  scene.add(light);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 20, 14),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.2) }),
  );
  light.add(bulb);
  return light;
}

const lantern = practical(0xff6238, 14, 9, 2.25, 1.85, 2.75, 0.16);
practical(0xffc37d, 9, 8, 0, 2.02, 0.35, 0.05);
practical(0xffb468, 7, 6, -1.6, 2.02, 0.2, 0.05);
practical(0x4fd8ff, 12, 11, -5.6, 2.7, 5.2, 0.07);
practical(0xff4fa2, 10, 10, 5.6, 2.3, 8.2, 0.07);
practical(0xc4d2ff, 40, 18, -1.2, 4.6, 12.5, 0.1);

const bowlStand = new THREE.Mesh(
  new THREE.CylinderGeometry(0.11, 0.06, 0.09, 32, 1, true),
  new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.3, side: THREE.DoubleSide }),
);
bowlStand.position.set(-0.35, 1.025, 0.5);
scene.add(bowlStand);
const broth = new THREE.Mesh(
  new THREE.CircleGeometry(0.1, 32),
  new THREE.MeshStandardMaterial({ color: 0x6a3c16, roughness: 0.2 }),
);
broth.rotation.x = -Math.PI / 2;
broth.position.y = 0.03;
bowlStand.add(broth);

const secondBowl = bowlStand.clone();
secondBowl.position.set(1.05, 1.025, 0.5);
scene.add(secondBowl);

const pot = new THREE.Mesh(
  new THREE.CylinderGeometry(0.19, 0.19, 0.3, 32, 1, true),
  steel.clone(),
);
pot.material.side = THREE.DoubleSide;
pot.position.set(-0.95, 1.05, -0.6);
scene.add(pot);
const potSteam = new THREE.Object3D();
potSteam.position.set(0, 0.12, 0);
pot.add(potSteam);

const kettle = new THREE.Mesh(
  new THREE.SphereGeometry(0.1, 24, 16),
  new THREE.MeshStandardMaterial({ color: 0xb08a3c, roughness: 0.3, metalness: 0.9 }),
);
kettle.position.set(0.75, 1.0, -0.6);
scene.add(kettle);
const spout = new THREE.Object3D();
spout.position.set(0.13, 0.06, 0);
spout.rotation.z = -0.7;
kettle.add(spout);
const spoutMesh = new THREE.Mesh(
  new THREE.CylinderGeometry(0.008, 0.016, 0.1, 10),
  kettle.material,
);
spoutMesh.position.y = -0.05;
spout.add(spoutMesh);

function dummy(x, z, yaw, coat) {
  const root = new THREE.Group();
  root.position.set(x, 0, z);
  root.rotation.y = yaw;
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.19, 0.95, 6, 16),
    new THREE.MeshStandardMaterial({ color: coat, roughness: 0.85 }),
  );
  body.position.y = 0.72;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.115, 24, 18),
    new THREE.MeshStandardMaterial({ color: 0xd9a98a, roughness: 0.6 }),
  );
  head.position.y = 1.52;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.04, 10), head.material);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0, 0.125);
  head.add(nose);
  const mouth = new THREE.Object3D();
  mouth.name = "socket_mouth";
  mouth.position.set(0, -0.045, 0.108);
  head.add(mouth);
  root.add(body, head);
  scene.add(root);
  return { root, head, mouth };
}

const walker = dummy(1.25, 5.6, 1.75, 0x3f5d7a);
const watcher = dummy(-1.7, 7.4, 0.5, 0x7a4a3c);

const dripPoints = [];
for (let x = canopy.minX; x <= canopy.maxX + 1e-3; x += 0.22)
  dripPoints.push([x, canopy.eaveY, canopy.maxZ + 0.04]);
for (let z = canopy.minZ; z < canopy.maxZ; z += 0.6) {
  dripPoints.push([canopy.minX - 0.04, canopy.eaveY, z]);
  dripPoints.push([canopy.maxX + 0.04, canopy.eaveY, z]);
}

scene.updateMatrixWorld(true);

const weather = createWeather({
  scene,
  camera,
  quality,
  shelter: canopy,
  dripPoints,
});
const steam = createSteam({ scene, camera, quality });

const emitters = {
  bowl: steam.emitter({ parent: bowlStand, offset: [0, 0.04, 0], kind: "bowl" }),
  pot: steam.emitter({ parent: potSteam, kind: "pot" }),
  kettle: steam.emitter({ parent: spout, kind: "kettle" }),
  breathA: steam.emitter({ parent: walker.mouth, kind: "breath" }),
  breathB: steam.emitter({ parent: watcher.mouth, kind: "breath" }),
  burst: steam.emitter({ parent: secondBowl, offset: [0, 0.05, 0], kind: "burst" }),
  after: steam.emitter({ parent: secondBowl, offset: [0, 0.04, 0], kind: "bowl", rate: 0.8 }),
};

let burstIn = 1.2;
const autoBurst = !params.has("noburst");
harness.onTick((dt, t) => {
  lantern.intensity = 14 * (0.92 + 0.08 * Math.sin(t * 7.3) * Math.sin(t * 2.9));
  walker.head.rotation.y = Math.sin(t * 0.4) * 0.2;
  weather.update(dt, t);
  if (autoBurst) {
    burstIn -= dt;
    if (burstIn <= 0) {
      burstIn = 4.2;
      emitters.burst.puff(1);
    }
  }
  steam.update(dt, t);
});
harness.setHud(
  () => `김 ${steam.count}/${steam.capacity} · 돌풍 ${weather.gust.toFixed(2)}`,
);

const range = document.createElement("label");
range.textContent = "비 ";
const slider = document.createElement("input");
slider.type = "range";
slider.min = "0";
slider.max = "1";
slider.step = "0.05";
slider.value = params.get("rain") ?? "1";
slider.addEventListener("input", () => weather.setIntensity(Number(slider.value)));
range.append(slider);
weather.setIntensity(Number(slider.value));

navBar(views, { view: "overview", q: "high" }, [
  button("김 터뜨리기", () => emitters.burst.puff(1)),
  button("숨 내쉬기", () => {
    emitters.breathA.puff(1);
    emitters.breathB.puff(1);
  }),
  range,
]);

window.dev = {
  ...harness,
  modules: { THREE, createSteam, createWeather },
  weather,
  steam,
  emitters,
  views,
};
window.dev.ready = true;
