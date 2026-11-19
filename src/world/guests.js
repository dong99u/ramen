import * as THREE from "three";
import { disposeTree, material, mesh } from "./geometry.js";

function createGuest(color) {
  const root = new THREE.Group();
  const coat = material(color || "#819784");
  const skin = material("#dfb59a");
  const hair = material("#34322d");
  const trousers = material("#393e3e");
  const sphere = new THREE.SphereGeometry(1, 18, 12);
  mesh(root, sphere, coat, [0, 0.94, 0], [0.28, 0.44, 0.2]);
  mesh(root, sphere, skin, [0, 1.53, 0], [0.205, 0.23, 0.2]);
  mesh(root, sphere, hair, [0, 1.64, -0.027], [0.21, 0.15, 0.195]);
  const scarf = mesh(
    root,
    new THREE.TorusGeometry(0.16, 0.065, 8, 20),
    material("#e0bf87"),
    [0, 1.29, 0],
  );
  scarf.rotation.x = Math.PI / 2;
  const eyes = material("#35352e");
  for (const x of [-0.072, 0.072])
    mesh(root, sphere, eyes, [x, 1.55, 0.18], [0.015, 0.02, 0.012]);
  const limbs = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.28, 1.18, 0);
    mesh(
      arm,
      new THREE.CapsuleGeometry(0.075, 0.31, 4, 10),
      coat,
      [0, -0.17, 0],
    );
    mesh(arm, sphere, skin, [0, -0.39, 0], [0.065, 0.075, 0.065]);
    root.add(arm);
    const leg = new THREE.Group();
    leg.position.set(side * 0.12, 0.65, 0);
    mesh(
      leg,
      new THREE.CapsuleGeometry(0.09, 0.39, 4, 10),
      trousers,
      [0, -0.24, 0],
    );
    mesh(leg, sphere, hair, [0, -0.53, 0.04], [0.11, 0.07, 0.18]);
    root.add(leg);
    limbs.push({ arm, leg, side });
  }
  const marker = mesh(
    root,
    new THREE.RingGeometry(0.3, 0.33, 32),
    new THREE.MeshBasicMaterial({
      color: coat.color,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    [0, 0.01, 0],
  );
  marker.rotation.x = -Math.PI / 2;
  root.userData = { coat, limbs, target: new THREE.Vector3(), phase: "street" };
  return root;
}

export function createGuests() {
  const root = new THREE.Group();
  const guests = new Map();
  return {
    root,
    setGuests(array) {
      const ids = new Set(array.map((guest) => guest.id));
      for (const [id, object] of guests) {
        if (ids.has(id)) continue;
        root.remove(object);
        disposeTree(object);
        guests.delete(id);
      }
      for (const guest of array) {
        if (!Number.isFinite(guest.x) || !Number.isFinite(guest.z)) continue;
        let object = guests.get(guest.id);
        if (!object) {
          object = createGuest(guest.color);
          object.position.set(guest.x, 0, guest.z);
          root.add(object);
          guests.set(guest.id, object);
        }
        if (guest.color) object.userData.coat.color.set(guest.color);
        if (guest.phase === "street")
          object.userData.target.set(guest.x, 0, guest.z);
        else {
          const side = guest.stool % 2 ? -1 : 1;
          object.userData.target.set(
            side * (1.9 + Math.floor((guest.stool % 6) / 2) * 0.65),
            0,
            1.45,
          );
        }
        object.userData.phase = guest.phase;
      }
    },
    update(time, dt) {
      for (const object of guests.values()) {
        const data = object.userData;
        const dx = data.target.x - object.position.x;
        const dz = data.target.z - object.position.z;
        const walking = Math.hypot(dx, dz) > 0.035;
        if (walking) object.rotation.y = Math.atan2(dx, dz);
        object.position.lerp(data.target, 1 - Math.exp(-dt * 9));
        object.position.y = walking
          ? Math.abs(Math.sin(time * 8)) * 0.035
          : Math.sin(time * 1.7 + object.id) * 0.008;
        for (const { arm, leg, side } of data.limbs) {
          leg.rotation.x = walking ? Math.sin(time * 8) * side * 0.33 : 0;
          arm.rotation.x = walking
            ? -Math.sin(time * 8) * side * 0.22
            : data.phase === "served"
              ? -0.8
              : 0;
        }
      }
    },
  };
}
