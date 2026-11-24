// 사격 판: what the cork-gun stall shows, for the guest who shoots and for
// everyone watching. The prizes of festival.glb rock and go off the back of
// their shelves (shooting-sim.js), corks fly on a low arc and bounce off, and
// a guest at the counter holds a cork gun up to the shoulder. The play kind
// mounts it (play/shooting.js) and the guest's own round drives it
// (festival/shooting.js): `fire` and `aimAt` are the same for both.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import contract from "../../shared/contract.json" with { type: "json" };
import { CORK, PRIZES, SHOOTING } from "../../shared/shooting.js";
import { fall as fallSound, pop, thud, tok } from "../audio/shooting-sound.js";
import { CORK_FLIGHT, corkAt, flightSeconds, knock, prizeBody, rock, still } from "./shooting-sim.js";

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
const FEEL = Object.freeze({ hitStop: 0.06, drop: 0.7, restock: 0.3, kick: [0.06, 0.16, 0.2] });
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

/** Whether a prize, as it is moving now, goes over the edge before it comes to rest. */
function goesOver(body) {
  const copy = { ...body };
  for (let t = 0; t < 3; t += 1 / 120) {
    if (rock(copy, 1 / 120)) return true;
    if (still(copy)) return false;
  }
  return false;
}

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

/**
 * The festival cork rifle, in metres, its local +z down the barrel and its
 * origin where the right hand holds the wrist: a honey-coloured wooden stock
 * whose butt comes back to the shoulder and whose fore-end runs under the
 * barrel, a gunmetal barrel with a brass band at the muzzle, and the cocking
 * lever under it all, the way the guns at a 射的 stall look. `profile` is the
 * wood's side outline as [z, y] points, `wood` its width; `barrel` the
 * barrel's [radius, rear z, front z, height]; `cork` how far the loaded
 * cork stands out of the muzzle.
 */
const RIFLE = Object.freeze({
  profile: [
    [-0.275, -0.07], [-0.275, 0.02], [-0.07, 0.012], [0.03, 0.006], [0.31, 0.006],
    [0.325, -0.008], [0.31, -0.026], [0.03, -0.028], [-0.035, -0.03], [-0.08, -0.036],
  ],
  wood: 0.04,
  barrel: [0.0135, -0.06, 0.47, 0.019],
  cork: 0.02,
});
/**
 * The rifle's colours, sRGB: the stock, its darker grain band, the barrel
 * and its muzzle lip (dark, so the pale cork in it stands out), the brass
 * bands set back from the muzzle, the butt plate.
 */
const RIFLE_TINT = Object.freeze({ wood: 0x9a6232, grain: 0x6e3f1e, steel: 0x464c55, lip: 0x1d2024, brass: 0xc29a45, butt: 0x3a2818 });
/** The puff of air at the muzzle when it pops: its width in metres at the start and the end, its seconds and its opacity. */
const PUFF = Object.freeze({ from: 0.02, to: 0.09, seconds: 0.22, opacity: 0.6 });

/** A geometry painted one colour (vertex colours), non-indexed so the parts merge. */
function painted(geometry, hex) {
  const part = geometry.index ? geometry.toNonIndexed() : geometry;
  const colour = new THREE.Color(hex);
  const colours = new Float32Array(part.attributes.position.count * 3);
  for (let i = 0; i < colours.length; i += 3) colours.set([colour.r, colour.g, colour.b], i);
  part.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  for (const name of Object.keys(part.attributes)) if (!["position", "normal", "color"].includes(name)) part.deleteAttribute(name);
  return part;
}

/** A box of size [x, y, z] centred at [x, y, z], one colour. */
const block = ([w, h, d], [x, y, z], hex) => painted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
/** A tube along z of radius `r` from `z0` to `z1` at height `y`, one colour. */
const tube = (r, z0, z1, y, hex, segments = 12) => painted(new THREE.CylinderGeometry(r, r, z1 - z0, segments).rotateX(Math.PI / 2).translate(0, y, (z0 + z1) / 2), hex);

/**
 * The rifle's two merged geometries, made once for the stall and shared by
 * every gun: the wood (one bevelled outline, with a darker band at the
 * wrist) and the metal (barrel, receiver, bands, lever, trigger, sights).
 */
function rifleGeometry() {
  const outline = new THREE.Shape(RIFLE.profile.map(([z, y]) => new THREE.Vector2(z, y)));
  const stock = new THREE.ExtrudeGeometry(outline, { depth: RIFLE.wood - 0.01, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 2, curveSegments: 4 });
  stock.translate(0, 0, -(RIFLE.wood - 0.01) / 2).rotateY(-Math.PI / 2);
  const wood = mergeGeometries([painted(stock, RIFLE_TINT.wood), block([RIFLE.wood + 0.004, 0.046, 0.012], [0, -0.012, -0.075], RIFLE_TINT.grain)]);
  const [r, back, front, y] = RIFLE.barrel;
  const T = RIFLE_TINT;
  const metal = mergeGeometries([
    tube(r, back, front, y, T.steel),
    block([0.034, 0.03, 0.13], [0, y - 0.002, -0.005], T.steel),
    tube(r + 0.001, front - 0.014, front, y, T.lip),
    tube(r + 0.0035, front - 0.07, front - 0.05, y, T.brass),
    block([RIFLE.wood + 0.008, 0.05, 0.014], [0, -0.004, 0.24], T.brass),
    block([0.006, 0.01, 0.006], [0, y + r + 0.005, front - 0.012], T.brass),
    block([0.008, 0.009, 0.24], [0, -0.035, 0.15], T.steel),
    block([0.012, 0.016, 0.016], [0, -0.04, 0.27], T.steel),
    block([0.006, 0.026, 0.007], [0, -0.042, -0.02], T.steel),
    block([0.008, 0.005, 0.06], [0, -0.058, -0.03], T.steel),
    block([RIFLE.wood + 0.006, 0.092, 0.01], [0, -0.025, -0.281], T.butt),
  ]);
  return { wood, metal };
}

/** A small canvas of a white dot that fades to nothing at its rim, for the puff. */
function softDot() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const g = canvas.getContext("2d");
  const fade = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  fade.addColorStop(0, "rgba(255,255,255,1)");
  fade.addColorStop(0.45, "rgba(255,255,255,0.55)");
  fade.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 32, 32);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** One gun of the stall's shared geometry: its own materials, so one guest's puff never shows on another's gun. */
function makeGun(shape, corkGeometry, corkMaterial, puffTexture) {
  const gun = new THREE.Group();
  gun.name = "cork_gun";
  const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });
  const steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.55 });
  const puffMaterial = new THREE.SpriteMaterial({ map: puffTexture, color: 0xf4efe6, transparent: true, opacity: 0, depthWrite: false });
  const stock = new THREE.Mesh(shape.wood, wood);
  const barrel = new THREE.Mesh(shape.metal, steel);
  const [, , front, y] = RIFLE.barrel;
  // The loaded cork, its wide end out of the muzzle: it pops out with each shot and goes back in when the gun is loaded again.
  const plug = new THREE.Mesh(corkGeometry, corkMaterial);
  plug.rotation.x = -Math.PI / 2;
  plug.position.set(0, y, front + RIFLE.cork - corkGeometry.parameters.height / 2);
  const puff = new THREE.Sprite(puffMaterial);
  puff.position.set(0, y, front + 0.04);
  puff.visible = false;
  gun.add(stock, barrel, plug, puff);
  for (const part of [stock, barrel, plug]) part.castShadow = true;
  return { gun, plug, puff, muzzle: new THREE.Vector3(0, y, front + RIFLE.cork), materials: [wood, steel, puffMaterial] };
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
      return [prize.id, { prize, node, base: node?.position.clone() ?? null, body: prizeBody(prize), state: "stand", doomed: false, age: 0, drop: 0, onFall: null }];
    }),
  );
  // A toy cork, wider than the bore it is pushed into, so its rim shows round the muzzle even from behind the shooter.
  const corkGeometry = new THREE.CylinderGeometry(0.0135, 0.019, 0.026, 10);
  const rifle = rifleGeometry();
  /** A soft round of air, white in the middle and fading out: made with the first gun, shared by all. */
  let puffTexture = null;
  const corkMaterial = new THREE.MeshStandardMaterial({ color: 0xc8a172, roughness: 0.95, metalness: 0 });
  /** Corks in the air or bouncing: { mesh, from, to, age, seconds, land, velocity, landed }. */
  const corks = [];
  /**
   * Guns by guest id: { gun, plug, puff, muzzle, materials, aim: Vector3, k,
   * kick, on, misses, load, puffAge }. `load` is the seconds until the next
   * cork is in the muzzle; `misses` the corks this round has lost from it.
   */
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
      puffTexture ??= softDot();
      held = { ...makeGun(rifle, corkGeometry, corkMaterial, puffTexture), aim: new THREE.Vector3().fromArray(SHELF_MIDDLE), k: 0, kick: 0, on: false, misses: 0, load: 0, puffAge: Infinity };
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

  /**
   * The cork going back into the muzzle once the gun is loaded again, pushed
   * home in a blink, unless the round has lost all its corks;
   * and the puff of the last shot swelling and fading.
   */
  function loadAndPuff(held, dt) {
    held.load = Math.max(0, held.load - dt);
    const loaded = held.load === 0 && held.misses < SHOOTING.corks;
    if (loaded && !held.plug.visible) {
      held.plug.visible = true;
      held.plug.scale.setScalar(0.01);
    }
    if (held.plug.visible && held.plug.scale.x < 1) {
      const k = Math.min(1, held.plug.scale.x + dt / 0.12);
      held.plug.scale.setScalar(k);
    }
    held.puffAge += dt;
    const k = held.puffAge / PUFF.seconds;
    held.puff.visible = k < 1;
    if (k < 1) {
      held.puff.scale.setScalar(PUFF.from + (PUFF.to - PUFF.from) * (1 - (1 - k) ** 3));
      held.puff.material.opacity = PUFF.opacity * (1 - k) ** 2;
    }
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
   * A cork reaches a prize `height` above its base (null: where a page that
   * did not aim draws it). `fell` says whether it goes over or only rocks,
   * as the guest who fired it saw it when it left the gun, and the knock is
   * made to come out so on every page. `onFall` runs when it goes over.
   */
  function hit(id, height, fell, onFall = null) {
    const entry = prizes.get(id);
    if (!entry || entry.state !== "stand") return;
    const { body } = entry;
    const spin = body.spin;
    knock(body, height ?? (fell ? body.h : body.h * 0.3));
    if (fell) {
      for (let n = 0; n < 8 && !goesOver(body); n += 1) body.spin = Math.max(body.spin * 1.5, 1);
      entry.onFall = onFall;
    } else if (goesOver(body)) body.spin = spin;
  }

  /** Sets every prize back on its shelf, the ones that fell popping up. */
  function restock() {
    for (const entry of prizes.values()) {
      const wasDown = entry.state !== "stand";
      Object.assign(entry, { body: prizeBody(entry.prize), state: wasDown ? "back" : "stand", doomed: false, age: 0, drop: 0, onFall: null });
      if (!entry.node) continue;
      entry.node.visible = true;
      if (wasDown) entry.node.scale.setScalar(0.01);
      place(entry);
    }
  }

  return {
    /**
     * The prize under a ray (THREE.Ray, world): { prize, height, point } or,
     * past every prize, { prize: null, cell, point } on the curtain. A prize
     * a cork is already on its way to knock over is not there to hit.
     */
    target(ray) {
      let best = null;
      for (const entry of prizes.values()) {
        if (entry.state !== "stand" || entry.doomed || !entry.node) continue;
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
      if (!entry || entry.state !== "stand" || entry.doomed) return false;
      return goesOver(knock({ ...entry.body }, height));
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
     * `prize`, `height` and `fell`: what it hits, as `hit` takes them;
     * `onFall` runs when the prize it hit goes over.
     */
    fire({ by = null, from, to, prize = null, height = null, fell = false, onFall = null }) {
      const entry = prize ? prizes.get(prize) : null;
      if (entry && fell) entry.doomed = true;
      const mesh = new THREE.Mesh(corkGeometry, corkMaterial);
      mesh.name = "cork";
      mesh.position.copy(from);
      scene.add(mesh);
      const start = from.toArray();
      corks.push({ mesh, from: start, to, age: 0, seconds: Math.max(0.05, flightSeconds(start, to)), prize, height, fell, onFall, velocity: new THREE.Vector3(), landed: false, after: 0 });
      voice(pop, by && guns.get(by) ? { ...heard(from), volume: 1 } : heard(from));
      const held = by ? guns.get(by) : null;
      if (held) {
        // The kick, the cork leaving the muzzle and a puff of air where it was.
        Object.assign(held, { kick: 1, misses: held.misses + (entry && fell ? 0 : 1), load: SHOOTING.reloadMs / 1000, puffAge: 0 });
        held.plug.visible = false;
      }
    },
    /** Points `id`'s gun at `point` ([x, y, z] or Vector3), or puts it down with null. */
    aimAt(id, point) {
      if (point === null && !guns.has(id)) return;
      const held = gunOf(id);
      // A gun raised for a new round is loaded again, all its corks to come.
      if (point !== null && !held.on) Object.assign(held, { misses: 0, load: 0 });
      held.on = point !== null;
      if (point) Array.isArray(point) ? held.aim.fromArray(point) : held.aim.copy(point);
    },
    /** Whether anybody is at the counter with the gun up. */
    get busy() {
      return [...guns.values()].some((held) => held.on);
    },
    restock,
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
      // Every prize down: the keeper stocks the shelves again at once and the round goes on.
      const shown = [...prizes.values()].filter((entry) => entry.node);
      if (shown.length && shown.every((entry) => entry.state === "gone")) restock();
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
        loadAndPuff(held, dt);
        if (!actor || held.k === 0) {
          held.gun.visible = false;
          // A guest who left the cart takes their gun with them.
          if (!actor) {
            scene.remove(held.gun);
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
        for (const material of held.materials) material.dispose();
      }
      guns.clear();
      for (const geometry of Object.values(rifle)) geometry.dispose();
      puffTexture?.dispose();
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
