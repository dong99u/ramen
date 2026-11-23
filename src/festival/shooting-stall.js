// 사격 판: what the cork-gun stall shows, for the guest who shoots and for
// everyone watching. The prizes of festival.glb rock and go off the back of
// their shelves (shooting-sim.js), corks fly on a low arc and bounce off, and
// a guest at the counter holds a cork gun up to the shoulder. The play kind
// mounts it (play/shooting.js) and the guest's own round drives it
// (festival/shooting.js): `fire` and `aimAt` are the same for both.
import * as THREE from "three";
import contract from "../../shared/contract.json" with { type: "json" };
import { CORK, PRIZES } from "../../shared/shooting.js";
import { fall as fallSound, pop, thud, tok } from "../audio/shooting-sound.js";
import { CORK_FLIGHT, corkAt, flightSeconds, knock, prizeBody, rock, still, topples } from "./shooting-sim.js";

const stall = contract.world.festival.shooting;
const BAY = { minZ: stall.walk.minZ, maxZ: stall.walk.maxZ };
/** Where a cork that misses can land on the curtain: over the shelves, a little above and below them. */
const CURTAIN = { x: stall.curtain, minY: stall.shelves[0].y - 0.25, maxY: stall.shelves.at(-1).y + 0.45 };
/** The middle of the shelves, where a gun points while its guest is not aiming anywhere in particular. */
export const SHELF_MIDDLE = Object.freeze([stall.shelves[0].minX, stall.shelves[1].y + 0.05, (BAY.minZ + BAY.maxZ) / 2]);

/**
 * Game feel: the hit-stop a cork on a prize holds everything for, the
 * seconds a felled prize takes to drop out of sight, the seconds a prize
 * takes to pop back up when the shelves are stocked again, and the kick of
 * the gun (metres back, radians up, seconds to settle).
 */
const FEEL = Object.freeze({ hitStop: 0.06, drop: 0.7, restock: 0.3, kick: [0.05, 0.12, 0.18] });
/**
 * The rifle hold, in metres from the shoulder: the right hand forward of it,
 * up by the cheek and in toward the middle, the left hand this far down the
 * barrel; and the blend in and out of the pose, in seconds.
 */
const HOLD = Object.freeze({ forward: 0.2, lift: 0.1, inward: 0.06, reach: 0.3, blend: 0.25 });

const up = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const identity = new THREE.Quaternion();
const matrix = new THREE.Matrix4();
const localRay = new THREE.Ray();
const box = new THREE.Box3();
const hitPoint = new THREE.Vector3();

/** Turns a bone so that the line `from` (world) comes to lie along `to`, by `weight` of the way. */
function swing(bone, from, to, weight) {
  q1.setFromUnitVectors(v1.copy(from).normalize(), v2.copy(to).normalize());
  if (weight < 1) q1.copy(identity).slerp(q1, weight);
  bone.getWorldQuaternion(q2).premultiply(q1);
  bone.parent.getWorldQuaternion(q1).invert();
  bone.quaternion.copy(q1.multiply(q2));
  bone.updateMatrixWorld(true);
}

/** Two-bone reach: puts the hand of `upper`-`lower`-`hand` at `target` with the elbow toward `pole`. */
function reach(upper, lower, hand, target, pole, weight) {
  const shoulder = upper.getWorldPosition(new THREE.Vector3());
  const elbow = lower.getWorldPosition(new THREE.Vector3());
  const wrist = hand.getWorldPosition(new THREE.Vector3());
  const a = elbow.distanceTo(shoulder);
  const b = wrist.distanceTo(elbow);
  const toward = target.clone().sub(shoulder);
  const d = THREE.MathUtils.clamp(toward.length(), 0.02, (a + b) * 0.999);
  toward.normalize();
  const x = (a * a - b * b + d * d) / (2 * d);
  const y = Math.sqrt(Math.max(0, a * a - x * x));
  const side = pole.clone().addScaledVector(toward, -pole.dot(toward));
  if (side.lengthSq() < 1e-6) side.set(0, -1, 0);
  side.normalize();
  const bend = shoulder.clone().addScaledVector(toward, x).addScaledVector(side, y);
  swing(upper, elbow.sub(shoulder), bend.sub(shoulder), weight);
  const elbowNow = lower.getWorldPosition(new THREE.Vector3());
  const wristNow = hand.getWorldPosition(new THREE.Vector3());
  swing(lower, wristNow.sub(elbowNow), shoulder.addScaledVector(toward, d).sub(elbowNow), weight);
}

function makeGun() {
  const gun = new THREE.Group();
  gun.name = "cork_gun";
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.7, metalness: 0 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.45, metalness: 0.7 });
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.055, 0.3), wood);
  stock.position.set(0, -0.012, -0.12);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.44, 8), steel);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.006, 0.23);
  const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.0105, 0.016, 8), new THREE.MeshStandardMaterial({ color: 0xc89a62, roughness: 0.9 }));
  plug.rotation.x = Math.PI / 2;
  plug.position.set(0, 0.006, 0.455);
  gun.add(stock, barrel, plug);
  for (const part of [stock, barrel, plug]) part.castShadow = true;
  return { gun, muzzle: new THREE.Vector3(0, 0.006, 0.47), materials: [wood, steel, plug.material] };
}

/**
 * scene, world   the scene, and the assembled world whose `festival` holds the prize nodes
 * actorOf(id)    a guest's body
 * voice          audio.js `voice`: a sound made on the spot
 */
export function createStall({ scene, world, actorOf, voice = () => false }) {
  const root = world.festival;
  const prizes = new Map(
    PRIZES.map((prize) => {
      const node = root.getObjectByName(prize.node);
      return [prize.id, { prize, node, base: node?.position.clone() ?? null, body: prizeBody(prize), state: "stand", age: 0, drop: 0, onFall: null }];
    }),
  );
  const corkGeometry = new THREE.CylinderGeometry(0.0095, 0.011, 0.02, 8);
  const corkMaterial = new THREE.MeshStandardMaterial({ color: 0xc8a172, roughness: 0.95, metalness: 0 });
  /** Corks in the air or bouncing: { mesh, from, to, age, seconds, land, velocity, landed }. */
  const corks = [];
  /** Guns by guest id: { gun, muzzle, materials, aim: Vector3, k, kick, on }. */
  const guns = new Map();
  let freeze = 0;
  let camera = null;

  /** How loud and where a sound at a point of the stall is for this listener. */
  function heard(point) {
    if (!camera) return { volume: 0.6, pan: 0 };
    camera.getWorldPosition(v3);
    const distance = v3.distanceTo(point);
    v1.set(1, 0, 0).applyQuaternion(camera.quaternion);
    return { volume: THREE.MathUtils.clamp(2.2 / (1.2 + distance), 0.08, 1), pan: THREE.MathUtils.clamp(v1.dot(v2.copy(point).sub(v3).normalize()), -0.8, 0.8) };
  }

  function place(entry) {
    const { node, base, body } = entry;
    if (!node) return;
    // Rocking back about the rear bottom edge: the turn is about +z, top toward +x.
    const half = body.d / 2;
    node.rotation.set(0, 0, -body.tilt);
    node.position.set(base.x + half - half * Math.cos(body.tilt), base.y + half * Math.sin(body.tilt) - entry.drop, base.z);
  }

  function gunOf(id) {
    let held = guns.get(id);
    if (!held) {
      held = { ...makeGun(), aim: new THREE.Vector3().fromArray(SHELF_MIDDLE), k: 0, kick: 0, on: false };
      held.gun.visible = false;
      scene.add(held.gun);
      guns.set(id, held);
    }
    return held;
  }

  /** Poses a guest's arms round the gun and puts the gun in their hands, aimed at `held.aim`. */
  function hold(actor, held) {
    const { bones } = actor.rig;
    const body = actor.rig.object;
    const forward = v1.set(Math.sin(body.rotation.y), 0, Math.cos(body.rotation.y)).clone();
    const right = forward.clone().cross(up).normalize();
    const shoulder = bones["UpperArm.R"].getWorldPosition(new THREE.Vector3());
    const grip = shoulder.clone().addScaledVector(forward, HOLD.forward).addScaledVector(up, HOLD.lift).addScaledVector(right, -HOLD.inward);
    const along = held.aim.clone().sub(grip).normalize();
    const [back, lift] = FEEL.kick;
    const kick = held.kick * held.kick;
    grip.addScaledVector(along, -back * kick);
    const k = held.k * held.k * (3 - 2 * held.k);
    reach(bones["UpperArm.R"], bones["LowerArm.R"], bones["Hand.R"], grip, right.clone().multiplyScalar(0.8).addScaledVector(up, -0.6), k);
    const support = grip.clone().addScaledVector(along, HOLD.reach).addScaledVector(up, -0.03);
    reach(bones["UpperArm.L"], bones["LowerArm.L"], bones["Hand.L"], support, right.clone().multiplyScalar(-0.3).addScaledVector(up, -1), k);
    held.gun.position.copy(grip);
    held.gun.lookAt(v2.copy(grip).add(along));
    held.gun.rotateX(-lift * kick);
    held.gun.visible = k > 0.05;
  }

  function landCork(cork) {
    cork.landed = true;
    const at = cork.mesh.position;
    const sound = heard(at);
    if (cork.prize) {
      freeze = Math.max(freeze, FEEL.hitStop);
      voice(tok, sound);
      hit(cork.prize, cork.height, cork.fell, cork.onFall);
      cork.velocity.set(-1.4, 0.9, (Math.random() - 0.5) * 0.8);
    } else {
      voice(thud, sound);
      cork.velocity.set(-0.2, -0.3, 0);
    }
  }

  /**
   * A cork reaches a prize `height` above its base. `fell` true or false
   * makes it go over or only rock, as the guest who fired it saw it; null
   * lets the prize take the knock as it comes. `onFall` runs if it goes over.
   */
  function hit(id, height, fell = null, onFall = null) {
    const entry = prizes.get(id);
    if (!entry || entry.state !== "stand") return;
    const { body } = entry;
    if (fell === null) knock(body, height);
    else {
      knock(body, fell ? body.h : body.h * 0.3);
      // Seen from a page that was not aiming: the knock is made to come out as it did for the shooter.
      if (fell && !topples(entry.prize, body.h)) body.spin *= 2;
    }
    entry.onFall = onFall;
  }

  return {
    /** The prize under a ray (THREE.Ray, world): { prize, height, point } or, past every prize, { prize: null, cell, point } on the curtain. */
    target(ray) {
      let best = null;
      for (const entry of prizes.values()) {
        if (entry.state !== "stand" || !entry.node) continue;
        const { d, h } = entry.body;
        const w = entry.prize.size[2];
        entry.node.updateWorldMatrix(true, false);
        localRay.copy(ray).applyMatrix4(matrix.copy(entry.node.matrixWorld).invert());
        box.min.set(-d / 2, 0, -w / 2);
        box.max.set(d / 2, h, w / 2);
        if (!localRay.intersectBox(box, hitPoint)) continue;
        const height = hitPoint.y;
        const distance = hitPoint.applyMatrix4(entry.node.matrixWorld).distanceTo(ray.origin);
        if (!best || distance < best.distance) best = { prize: entry.prize.id, height, point: hitPoint.toArray(), distance };
      }
      if (best) return { prize: best.prize, height: best.height, point: best.point };
      const t = ray.direction.x > 1e-4 ? (CURTAIN.x - ray.origin.x) / ray.direction.x : 4;
      const point = ray.at(Math.max(0.5, t), new THREE.Vector3());
      point.x = Math.min(point.x, CURTAIN.x);
      point.y = THREE.MathUtils.clamp(point.y, CURTAIN.minY, CURTAIN.maxY);
      point.z = THREE.MathUtils.clamp(point.z, BAY.minZ + 0.05, BAY.maxZ - 0.05);
      const col = Math.floor(((point.z - BAY.minZ) / (BAY.maxZ - BAY.minZ)) * CORK.missCols);
      const row = Math.floor(((point.y - CURTAIN.minY) / (CURTAIN.maxY - CURTAIN.minY)) * CORK.missRows);
      return { prize: null, cell: THREE.MathUtils.clamp(row, 0, CORK.missRows - 1) * CORK.missCols + THREE.MathUtils.clamp(col, 0, CORK.missCols - 1), point: point.toArray() };
    },
    /** Where a cork that went into curtain cell `cell` landed (`target` the other way round). */
    cellPoint(cell) {
      const col = cell % CORK.missCols;
      const row = Math.floor(cell / CORK.missCols);
      return [CURTAIN.x, CURTAIN.minY + ((row + 0.5) / CORK.missRows) * (CURTAIN.maxY - CURTAIN.minY), BAY.minZ + ((col + 0.5) / CORK.missCols) * (BAY.maxZ - BAY.minZ)];
    },
    /** The point of a prize a cork that hit it is drawn landing on. */
    prizePoint(id, share = 0.7) {
      const entry = prizes.get(id);
      if (!entry?.node) return SHELF_MIDDLE;
      const { d, h } = entry.body;
      return [entry.base.x - d / 2, entry.base.y + h * share, entry.base.z];
    },
    /** Whether a cork landing `height` up a prize, as it stands right now, sends it over. */
    predict(id, height) {
      const entry = prizes.get(id);
      if (!entry || entry.state !== "stand") return false;
      const body = { ...entry.body };
      knock(body, height);
      for (let t = 0; t < 3; t += 1 / 120) {
        if (rock(body, 1 / 120)) return true;
        if (still(body)) return false;
      }
      return false;
    },
    /** Where the muzzle of `id`'s gun is, in the world. */
    muzzle(id, out = new THREE.Vector3()) {
      const held = guns.get(id);
      if (held?.gun.visible) return held.gun.localToWorld(out.copy(held.muzzle));
      const actor = actorOf(id);
      return actor ? actor.headPosition(out).add(v1.set(0, -0.2, 0)) : out.fromArray(SHELF_MIDDLE);
    },
    /**
     * A cork from `from` (Vector3) to `to` ([x, y, z]) fired by guest `by`.
     * `prize` and `height`: what it hits, with `fell` as `hit` takes it;
     * `onFall` runs when the prize it hit goes over.
     */
    fire({ by = null, from, to, prize = null, height = 0, fell = null, onFall = null }) {
      const mesh = new THREE.Mesh(corkGeometry, corkMaterial);
      mesh.name = "cork";
      mesh.position.copy(from);
      scene.add(mesh);
      const start = from.toArray();
      corks.push({ mesh, from: start, to, age: 0, seconds: Math.max(0.05, flightSeconds(start, to)), prize, height, fell, onFall, velocity: new THREE.Vector3(), landed: false, after: 0 });
      voice(pop, by && guns.get(by) ? { ...heard(from), volume: 1 } : heard(from));
      const held = by ? guns.get(by) : null;
      if (held) held.kick = 1;
    },
    /** Points `id`'s gun at `point` ([x, y, z] or Vector3), or puts it down with null. */
    aimAt(id, point) {
      if (point === null && !guns.has(id)) return;
      const held = gunOf(id);
      held.on = point !== null;
      if (point) Array.isArray(point) ? held.aim.fromArray(point) : held.aim.copy(point);
    },
    /** Whether anybody is at the counter with the gun up. */
    get busy() {
      return [...guns.values()].some((held) => held.on);
    },
    /** Sets every prize back on its shelf, the ones that fell popping up. */
    restock() {
      for (const entry of prizes.values()) {
        const wasDown = entry.state !== "stand";
        Object.assign(entry, { body: prizeBody(entry.prize), state: wasDown ? "back" : "stand", age: 0, drop: 0, onFall: null });
        if (!entry.node) continue;
        entry.node.visible = true;
        if (wasDown) entry.node.scale.setScalar(0.01);
        place(entry);
      }
    },
    update({ dt, camera: eye }) {
      camera = eye ?? camera;
      const stopped = freeze > 0;
      freeze = Math.max(0, freeze - dt);
      for (const entry of prizes.values()) {
        if (!entry.node) continue;
        if (entry.state === "stand" && !stopped && !still(entry.body)) {
          if (rock(entry.body, dt)) {
            entry.state = "fall";
            entry.age = 0;
            voice(fallSound, heard(entry.node.position));
            entry.onFall?.(entry.prize.id);
          }
        } else if (entry.state === "fall") {
          entry.age += dt;
          entry.body.spin += 14 * dt;
          entry.body.tilt += entry.body.spin * dt;
          entry.drop = 4.9 * entry.age * entry.age;
          if (entry.age >= FEEL.drop) {
            entry.state = "gone";
            entry.node.visible = false;
          }
        } else if (entry.state === "back") {
          entry.age += dt;
          const k = Math.min(1, entry.age / FEEL.restock);
          const s = 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
          entry.node.scale.setScalar(Math.max(0.01, s));
          if (k >= 1) {
            entry.node.scale.setScalar(1);
            entry.state = "stand";
          }
        }
        place(entry);
      }
      for (let n = corks.length - 1; n >= 0; n -= 1) {
        const cork = corks[n];
        if (!cork.landed) {
          if (stopped) continue;
          cork.age += dt;
          const k = Math.min(1, cork.age / cork.seconds);
          cork.mesh.position.fromArray(corkAt(cork.from, cork.to, k));
          cork.mesh.lookAt(v1.fromArray(cork.to));
          cork.mesh.rotateX(Math.PI / 2);
          if (k >= 1) landCork(cork);
          continue;
        }
        cork.after += dt;
        if (!stopped) {
          cork.velocity.y -= 9.8 * dt;
          cork.mesh.position.addScaledVector(cork.velocity, dt);
          cork.mesh.rotation.x += dt * 9;
        }
        if (cork.after >= CORK_FLIGHT.linger || cork.mesh.position.y < 0.02) {
          scene.remove(cork.mesh);
          corks.splice(n, 1);
        }
      }
      for (const [id, held] of guns) {
        const actor = actorOf(id);
        held.k = THREE.MathUtils.clamp(held.k + (held.on && actor ? dt : -dt) / HOLD.blend, 0, 1);
        held.kick = Math.max(0, held.kick - dt / FEEL.kick[2]);
        if (!actor || held.k === 0) {
          held.gun.visible = false;
          // A guest who left the cart takes their gun with them.
          if (!actor) {
            scene.remove(held.gun);
            held.gun.traverse((part) => part.geometry?.dispose());
            for (const material of held.materials) material.dispose();
            guns.delete(id);
          }
          continue;
        }
        hold(actor, held);
      }
    },
    /** What the stall shows, for the browser test. */
    describe: () => ({
      prizes: [...prizes.values()].map(({ prize, state, body }) => ({ id: prize.id, state, tilt: Math.round(body.tilt * 100) / 100 })),
      corks: corks.length,
      guns: [...guns].filter(([, held]) => held.gun.visible).map(([id]) => id),
    }),
    dispose() {
      for (const cork of corks) scene.remove(cork.mesh);
      corks.length = 0;
      for (const held of guns.values()) {
        scene.remove(held.gun);
        held.gun.traverse((part) => part.geometry?.dispose());
        for (const material of held.materials) material.dispose();
      }
      guns.clear();
      corkGeometry.dispose();
      corkMaterial.dispose();
      for (const entry of prizes.values()) {
        if (!entry.node) continue;
        entry.node.visible = true;
        entry.node.scale.setScalar(1);
        entry.body = prizeBody(entry.prize);
        entry.drop = 0;
        place(entry);
      }
    },
  };
}
