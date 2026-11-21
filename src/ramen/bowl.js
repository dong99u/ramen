import * as THREE from "three";
import { fullBowl } from "../../shared/dishes.js";
import { LIQUID, brothContact, setBrothContact } from "../materials/broth.js";
import { sunkFood } from "../materials/food.js";

const profiles = new WeakMap();

const _point = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _matrix = new THREE.Matrix4();
const _normalMatrix = new THREE.Matrix3();
const _inverse = new THREE.Matrix4();
const _box = new THREE.Box3();
const _quat = new THREE.Quaternion();
const _swing = new THREE.Quaternion();
const _up = new THREE.Vector3();
const _unitY = new THREE.Vector3(0, 1, 0);

function findChild(root, pattern) {
  let hit = null;
  root.traverse((node) => {
    if (!hit && node !== root && pattern.test(node.name)) hit = node;
  });
  return hit;
}

function localBox(node, root, target = new THREE.Box3()) {
  target.makeEmpty();
  root.updateWorldMatrix(true, true);
  _inverse.copy(root.matrixWorld).invert();
  node.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
    _matrix.multiplyMatrices(_inverse, child.matrixWorld);
    _box.copy(child.geometry.boundingBox).applyMatrix4(_matrix);
    target.union(_box);
  });
  return target;
}

function measure(source) {
  const cached = profiles.get(source);
  if (cached) return cached;
  const bowl = findChild(source, /^bowl/i);
  const broth = findChild(source, /^broth/i);
  const noodles = findChild(source, /^noodle/i);
  const bowlBox = bowl ? localBox(bowl, source) : localBox(source, source);
  const brothBox = broth ? localBox(broth, source) : null;
  const rimY = bowlBox.isEmpty() ? 0.09 : bowlBox.max.y;
  const baseY = bowlBox.isEmpty() ? 0 : bowlBox.min.y;
  const outer = bowlBox.isEmpty()
    ? 0.11
    : Math.max(bowlBox.max.x - bowlBox.min.x, bowlBox.max.z - bowlBox.min.z) * 0.5;
  const surfaceY = brothBox && !brothBox.isEmpty()
    ? (brothBox.min.y + brothBox.max.y) * 0.5
    : baseY + (rimY - baseY) * 0.8;
  const surfaceR = brothBox && !brothBox.isEmpty()
    ? Math.max(brothBox.max.x - brothBox.min.x, brothBox.max.z - brothBox.min.z) * 0.5
    : outer * 0.86;

  const BINS = 20;
  const radii = new Float32Array(BINS);
  const hits = new Uint16Array(BINS);
  let floorY = Infinity;
  let samples = 0;
  if (bowl) {
    source.updateWorldMatrix(true, true);
    _inverse.copy(source.matrixWorld).invert();
    bowl.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const position = child.geometry.getAttribute("position");
      const normal = child.geometry.getAttribute("normal");
      if (!position || !normal) return;
      _matrix.multiplyMatrices(_inverse, child.matrixWorld);
      _normalMatrix.getNormalMatrix(_matrix);
      const stride = Math.max(1, Math.floor(position.count / 20000));
      for (let i = 0; i < position.count; i += stride) {
        _point.fromBufferAttribute(position, i).applyMatrix4(_matrix);
        _normal.fromBufferAttribute(normal, i).applyMatrix3(_normalMatrix).normalize();
        const r = Math.hypot(_point.x, _point.z);
        if (r > outer * 1.02 || _point.y > surfaceY + 0.004) continue;
        const inward = r > 1e-4 ? -(_normal.x * _point.x + _normal.z * _point.z) / r : 0;
        if (_normal.y < 0.08) continue;
        const wall = inward >= 0.2;
        if (!wall && !(_normal.y > 0.55 && r < outer * 0.7)) continue;
        if (_point.y < baseY + (rimY - baseY) * 0.08) continue;
        samples += 1;
        floorY = Math.min(floorY, _point.y);
        if (!wall) continue;
        const u = (_point.y - baseY) / Math.max(1e-5, surfaceY - baseY);
        const bin = Math.min(BINS - 1, Math.max(0, Math.floor(u * BINS)));
        if (hits[bin] < 65535) {
          radii[bin] += r;
          hits[bin] += 1;
        }
      }
    });
  }

  const usable = samples > 40 && Number.isFinite(floorY) && floorY < surfaceY - 0.012;
  if (!usable) floorY = baseY + (surfaceY - baseY) * 0.28;
  const depth = surfaceY - floorY;
  const table = new Float32Array(BINS + 1);
  for (let i = 0; i <= BINS; i++) {
    const y = floorY + (depth * i) / BINS;
    let r = -1;
    if (usable) {
      const x = ((y - baseY) / Math.max(1e-5, surfaceY - baseY)) * BINS - 0.5;
      let lo = Math.min(BINS - 1, Math.max(0, Math.floor(x)));
      let hi = Math.min(BINS - 1, lo + 1);
      while (lo > 0 && hits[lo] === 0) lo -= 1;
      while (hi < BINS - 1 && hits[hi] === 0) hi += 1;
      if (hits[lo] > 0 && hits[hi] > 0) {
        const a = radii[lo] / hits[lo];
        const c = radii[hi] / hits[hi];
        const t = hi > lo ? Math.min(1, Math.max(0, (x - lo) / (hi - lo))) : 0;
        r = a + (c - a) * t;
      } else if (hits[hi] > 0) r = radii[hi] / hits[hi];
      else if (hits[lo] > 0) r = radii[lo] / hits[lo];
    }
    if (r < 0) r = surfaceR * (0.4 + 0.6 * Math.pow(i / BINS, 0.55));
    table[i] = Math.min(r * 0.99, surfaceR);
  }
  for (let i = BINS - 1; i >= 0; i--) table[i] = Math.min(table[i], table[i + 1]);
  table[BINS] = surfaceR;
  for (let i = 0; i <= BINS; i++) table[i] = Math.max(table[i], surfaceR * 0.25);

  const noodleBox = noodles ? localBox(noodles, source) : null;
  const result = {
    rimY,
    baseY,
    outer,
    surfaceY,
    surfaceR,
    floorY,
    depth,
    radiusAt(level) {
      const x = Math.min(1, Math.max(0, level)) * BINS;
      const i = Math.min(BINS - 1, Math.floor(x));
      return table[i] + (table[i + 1] - table[i]) * (x - i);
    },
    noodleTop: noodleBox && !noodleBox.isEmpty() ? noodleBox.max.y : surfaceY + 0.012,
  };
  profiles.set(source, result);
  return result;
}

/**
 * One plated bowl cloned out of ramen.glb.
 *
 * Every topping carries the mouthful it leaves with (`bite` in the node's
 * extras, written by tools/blender/ramen/build.py). `noodleAnchor` sits on the
 * folded noodles while there are any, then on the piece the next mouthful
 * starts with, so the chopsticks dip where the food is.
 * `grab()` hands the pieces of the coming mouthful to whoever lifts them and
 * `release()` takes them back; pieces nobody carries shrink where they lie.
 */
export function createBowl({ ramen, materials = null, steam = null, dishId } = {}) {
  const name = `dish_${dishId}`;
  const source = ramen?.getObjectByName?.(name);
  if (!source) throw new Error(`createBowl: ramen.glb has no node "${name}"`);
  const shape = measure(source);

  const object = source.clone(true);
  object.name = name;
  object.position.set(0, 0, 0);
  object.quaternion.identity();
  object.updateMatrixWorld(true);

  const bowl = findChild(object, /^bowl/i);
  const broth = findChild(object, /^broth/i);
  const noodles = findChild(object, /^noodle/i);
  const toppings = [];
  const collect = (parent) => {
    for (const child of parent.children) {
      const match = /^top_(\d+)_/i.exec(child.name);
      if (!match) {
        if (child !== bowl && child !== broth && child !== noodles) collect(child);
        continue;
      }
      const bite = child.userData.bite;
      if (!Number.isInteger(bite))
        throw new Error(`createBowl: "${name}/${child.name}" in ramen.glb has no bite number`);
      localBox(child, object, _box);
      const grip = _box.getCenter(new THREE.Vector3());
      grip.y += (_box.max.y - grip.y) * 0.5;
      toppings.push({
        node: child,
        parent,
        order: Number(match[1]),
        bite,
        grip,
        position: child.position.clone(),
        quaternion: child.quaternion.clone(),
        scale: child.scale.clone(),
        gone: 0,
        eaten: false,
        held: false,
        stolen: false,
      });
    }
  };
  collect(object);
  toppings.sort((a, b) => a.order - b.order);

  let contact = null;
  broth?.traverse((node) => {
    if (node.isMesh) contact ??= brothContact(node.material);
  });
  const brothMaterial = broth && materials ? materials.broth(dishId, { instance: true }) : null;
  if (brothMaterial) {
    broth.traverse((node) => {
      if (node.isMesh) node.material = brothMaterial;
    });
    setBrothContact(brothMaterial, contact, 0, 1);
  }

  /** The nest below the surface, seen through the broth: drawn straight after it, over it. */
  const sunk = [];
  if (brothMaterial && noodles && LIQUID[dishId]) {
    broth.traverse((node) => {
      if (node.isMesh) node.renderOrder = -2;
    });
    const meshes = [];
    noodles.traverse((node) => {
      if (node.isMesh) meshes.push(node);
    });
    for (const mesh of meshes) {
      const material = sunkFood(mesh.material, LIQUID[dishId]);
      if (!material) continue;
      const under = new THREE.Mesh(mesh.geometry, material);
      under.name = `${mesh.name}_sunk`;
      under.renderOrder = -1;
      under.userData.noShadow = true;
      mesh.add(under);
      sunk.push(material);
    }
  }
  const fold = Array.isArray(source.userData.fold) ? source.userData.fold : null;

  const rest = {
    broth: broth ? { position: broth.position.clone(), scale: broth.scale.clone(), quaternion: broth.quaternion.clone() } : null,
    noodles: noodles ? { position: noodles.position.clone(), scale: noodles.scale.clone() } : null,
  };

  const noodleAnchor = new THREE.Object3D();
  noodleAnchor.name = "noodle_anchor";
  object.add(noodleAnchor);
  const steamAnchor = new THREE.Object3D();
  steamAnchor.name = "steam_anchor";
  object.add(steamAnchor);

  const size = shape.surfaceR / 0.095;
  const emitter = steam?.emitter?.({ parent: steamAnchor, kind: "bowl", scale: size }) ?? null;

  // `heat` scales the steam by how hot the bowl is (src/ramen/heat.js `steamOf`); 1 when nobody says.
  const state = { level: 1, noodle: 1, steam: 1, taken: 0, heat: 1 };
  const goal = { level: 1, noodle: 1, steam: 1, taken: 0, heat: 1 };
  let primed = false;
  let tilt = 0;
  let taken = 0;

  function comingBite() {
    const bite = Math.floor(taken) + 1;
    return toppings.filter((topping) => topping.bite === bite && topping.gone < 1);
  }

  function comingFirst() {
    const bite = Math.floor(taken) + 1;
    for (const topping of toppings) if (topping.bite === bite && topping.gone < 1) return topping;
    return null;
  }

  function apply() {
    const level = state.level;
    const y = shape.floorY + shape.depth * level;
    const ratio = shape.radiusAt(level) / shape.surfaceR;
    const drop = y - shape.surfaceY;

    object.getWorldQuaternion(_quat);
    _up.copy(_unitY).applyQuaternion(_quat.invert());
    const lean = Math.acos(Math.min(1, Math.max(-1, _up.y)));
    tilt = lean;
    const follow = lean > 1e-3 ? Math.min(1, 0.6 / lean) * 0.9 : 0;
    _swing.setFromUnitVectors(_unitY, _up);
    _swing.slerp(_quat.identity(), 1 - follow);
    const slope = Math.hypot(_up.x, _up.z);
    const pool = Math.sin(Math.min(lean, 0.9)) * 0.55;

    if (broth) {
      const reach = shape.radiusAt(level) * pool;
      broth.position.copy(rest.broth.position);
      broth.position.y += drop;
      if (slope > 1e-4) {
        broth.position.x -= (_up.x / slope) * reach;
        broth.position.z -= (_up.z / slope) * reach;
      }
      const squeeze = ratio * (1 - pool * 0.45);
      broth.scale.set(rest.broth.scale.x * squeeze, rest.broth.scale.y, rest.broth.scale.z * squeeze);
      broth.quaternion.copy(_swing).multiply(rest.broth.quaternion);
      broth.visible = level > 0.02;
      if (brothMaterial)
        setBrothContact(
          brothMaterial,
          null,
          state.taken,
          Math.min(1, Math.max(0, (level - 0.3) / 0.25)) * (0.4 + 0.6 * state.noodle),
        );
    }
    if (noodles) {
      const amount = state.noodle;
      noodles.visible = amount > 0.02;
      noodles.position.copy(rest.noodles.position);
      noodles.position.y += drop - (1 - amount) * shape.depth * 0.12;
      const wide = Math.min(1, ratio * 1.04) * (0.55 + 0.45 * amount);
      noodles.scale.set(
        rest.noodles.scale.x * wide,
        rest.noodles.scale.y * (0.3 + 0.7 * amount),
        rest.noodles.scale.z * wide,
      );
      const liquid = broth ? (broth.position.y - noodles.position.y) / noodles.scale.y : 0;
      for (const material of sunk) material.surfaceUniforms.uFoodSurface.value = liquid;
    }
    const inward = 1 - (1 - ratio) * 0.9;
    for (const topping of toppings) {
      if (topping.held) continue;
      const node = topping.node;
      if (topping.gone >= 1) {
        node.visible = false;
        continue;
      }
      node.visible = true;
      const g = topping.gone;
      const ease = g * g * (3 - 2 * g);
      node.position.set(
        topping.position.x * inward,
        topping.position.y + drop * 0.92 + ease * 0.012,
        topping.position.z * inward,
      );
      node.scale.copy(topping.scale).multiplyScalar(1 - ease);
    }
    const first = comingFirst();
    if (fold && state.noodle > 0.3) {
      const wide = Math.min(1, ratio * 1.04) * (0.55 + 0.45 * state.noodle);
      noodleAnchor.position.set(fold[0] * wide, y + fold[2] * state.noodle * 0.8, -fold[1] * wide);
    } else if (first)
      noodleAnchor.position.set(first.grip.x * inward, first.grip.y + drop * 0.92 + 0.004, first.grip.z * inward);
    else
      noodleAnchor.position.set(
        0,
        y + Math.max(0.004, (shape.noodleTop - shape.surfaceY) * state.noodle * 0.7),
        0,
      );
    steamAnchor.position.set(0, y + 0.012, 0);
  }

  function advance(dt) {
    const k = 1 - Math.exp(-dt * 3.2);
    state.level += (goal.level - state.level) * k;
    state.noodle += (goal.noodle - state.noodle) * k;
    state.steam += (goal.steam - state.steam) * k;
    state.taken += (goal.taken - state.taken) * k;
    state.heat += (goal.heat - state.heat) * k;
    if (goal.steam === 0 && state.steam < 0.02) state.steam = 0;
    for (const topping of toppings) {
      if (topping.held) continue;
      const away = topping.eaten || topping.stolen;
      if (away && topping.gone < 1) topping.gone = Math.min(1, topping.gone + dt / 0.2);
      else if (!away && topping.gone > 0) topping.gone = Math.max(0, topping.gone - dt / 0.25);
    }
    emitter?.setRate(state.steam * state.heat);
    apply();
  }

  let driven = false;
  let last = -1;
  let hook = null;
  object.traverse((node) => {
    if (!hook && node.isMesh) hook = node;
  });
  if (hook)
    hook.onBeforeRender = () => {
      if (driven) return;
      const now = performance.now() / 1000;
      const dt = last < 0 ? 0 : Math.min(0.1, now - last);
      if (dt < 0.002 && last >= 0) return;
      last = now;
      advance(dt);
    };

  function setRemaining(n, total = fullBowl) {
    const count = Math.max(1, total);
    const left = Math.min(count, Math.max(0, n));
    const f = left / count;
    goal.level = left <= 0 ? 0.05 : 0.36 + 0.64 * Math.pow(f, 0.9);
    goal.noodle = left <= 0 ? 0 : 0.22 + 0.78 * f;
    goal.steam = left <= 0 ? 0 : 0.4 + 0.6 * f;
    taken = ((count - left) * fullBowl) / count;
    goal.taken = taken;
    for (const topping of toppings) topping.eaten = topping.bite <= taken;
    if (!primed) {
      primed = true;
      Object.assign(state, goal);
      for (const topping of toppings) topping.gone = topping.eaten || topping.stolen ? 1 : 0;
      emitter?.setRate(state.steam * state.heat);
      apply();
    }
  }

  /** The piece a theft of place `index` takes: that one while it is in the bowl, else the next in plating order that is. */
  function pieceAt(index) {
    const there = toppings.filter((topping) => !topping.eaten && !topping.stolen);
    return there.find((topping) => topping.order > index) ?? there[0] ?? null;
  }

  setRemaining(fullBowl, fullBowl);

  const handle = {
    object,
    noodleAnchor,
    steamAnchor,
    bowl,
    broth,
    noodles,
    shape,
    get tilt() {
      return tilt;
    },
    /** World height of the broth surface. */
    get surfaceY() {
      object.updateWorldMatrix(true, false);
      return _point.set(0, shape.floorY + shape.depth * state.level, 0).applyMatrix4(object.matrixWorld).y;
    },
    setRemaining,
    /** Jumps to what `setRemaining` last asked for, for a bowl first seen part eaten. */
    settle() {
      Object.assign(state, goal);
      for (const topping of toppings)
        if (!topping.held) topping.gone = topping.eaten || topping.stolen ? 1 : 0;
      emitter?.setRate(state.steam * state.heat);
      apply();
    },
    /**
     * 토핑 뺏어 먹기, as the room keeps it: the place in the dish's toppings of
     * the piece somebody took from this bowl, or null for a bowl nobody robbed.
     * A bowl that is first seen robbed loses the piece of that place if it is
     * still there; one whose theft was shown keeps what `take` took.
     */
    setLost(index) {
      if (index === null || index === undefined) {
        for (const topping of toppings) topping.stolen = false;
        return;
      }
      if (toppings.some((topping) => topping.stolen)) return;
      const piece = toppings.find((topping) => topping.order === index + 1 && !topping.eaten);
      if (piece) piece.stolen = true;
    },
    /**
     * Hands over the piece a theft of place `index` takes, for whoever carries
     * it off, or null when the bowl has none left. It is gone from the bowl
     * from now on; `release` ends the carrying.
     */
    take(index) {
      const piece = toppings.find((topping) => topping.stolen && !topping.held) ?? pieceAt(index);
      if (!piece || piece.held) return null;
      piece.stolen = true;
      piece.held = true;
      piece.node.visible = true;
      piece.node.scale.copy(piece.scale);
      return piece.node;
    },
    /** The names of the pieces taken from this bowl. */
    get stolen() {
      return toppings.filter((topping) => topping.stolen).map((topping) => topping.node.name);
    },
    update(dt) {
      driven = true;
      advance(Math.min(0.1, Math.max(0, dt ?? 0)));
    },
    /** Hands over the pieces of the coming mouthful. They stay where they are until the taker moves them. */
    grab() {
      const pieces = comingBite().filter((topping) => !topping.held && !topping.stolen);
      for (const topping of pieces) topping.held = true;
      return pieces.map((topping) => topping.node);
    },
    /** Takes carried pieces back: gone if their mouthful was eaten, back in place if it was not. */
    release(nodes) {
      for (const topping of toppings) {
        if (!topping.held || !nodes.includes(topping.node)) continue;
        topping.held = false;
        topping.parent.add(topping.node);
        topping.node.position.copy(topping.position);
        topping.node.quaternion.copy(topping.quaternion);
        topping.node.scale.copy(topping.scale);
        topping.gone = topping.eaten || topping.stolen ? 1 : 0;
      }
      apply();
    },
    /** A ring spreads over the broth from a world-space point. */
    disturb(strength = 1, at = null) {
      if (!brothMaterial) return;
      let u = 0.5;
      let v = 0.5;
      if (at && broth) {
        broth.worldToLocal(_point.copy(at));
        u = Math.min(1, Math.max(0, 0.5 + (0.5 * _point.x) / shape.surfaceR));
        v = Math.min(1, Math.max(0, 0.5 + (0.5 * _point.z) / shape.surfaceR));
      }
      materials.disturbBroth(brothMaterial, strength, u, v);
    },
    /** A swell of steam, as when noodles are pulled up through the surface. */
    puff(n = 1) {
      emitter?.puff(n);
    },
    setSteam(active) {
      emitter?.setActive(active);
    },
    /** How strong the steam is for the bowl's heat, against its usual rate (heat.js `steamOf`). It eases there. */
    setHeat(scale) {
      goal.heat = Math.max(0, scale);
    },
    dispose() {
      emitter?.dispose();
      brothMaterial?.dispose();
      for (const material of sunk) material.dispose();
      if (hook) hook.onBeforeRender = () => {};
    },
  };
  noodleAnchor.userData.bowl = handle;
  return handle;
}
