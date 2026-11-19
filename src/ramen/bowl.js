import * as THREE from "three";

const BROTHS = {
  shoyu: { deep: 0x3b1c07, shallow: 0x8a4c16, oil: 0xe0a53c, amount: 0.6, cloud: 0.12, gloss: 0.07 },
  miso: { deep: 0x8f6026, shallow: 0xc59a58, oil: 0xf0c865, amount: 0.38, cloud: 0.62, gloss: 0.14 },
  tantan: { deep: 0xa85d24, shallow: 0xdba164, oil: 0xc4250c, amount: 0.8, cloud: 0.5, gloss: 0.1 },
  tonkotsu: { deep: 0xcdbb95, shallow: 0xefe4cb, oil: 0x2e2010, amount: 0.3, cloud: 0.75, gloss: 0.13 },
  kimchi: { deep: 0x8e1b0a, shallow: 0xcc461c, oil: 0xf06a1e, amount: 0.62, cloud: 0.3, gloss: 0.09 },
};

const brothClock = { value: 0 };
const fallbackBroths = new Map();
const profiles = new WeakMap();

function fallbackBroth(dishId) {
  const cached = fallbackBroths.get(dishId);
  if (cached) return cached;
  const look = BROTHS[dishId] ?? BROTHS.shoyu;
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: look.gloss,
    metalness: 0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.05,
  });
  material.name = `M_broth_${dishId}`;
  const uniforms = {
    uBrothTime: brothClock,
    uBrothDeep: { value: new THREE.Color(look.deep) },
    uBrothShallow: { value: new THREE.Color(look.shallow) },
    uBrothOil: { value: new THREE.Color(look.oil) },
    uBrothLook: { value: new THREE.Vector3(look.amount, look.cloud, look.gloss) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vBroth;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n#ifdef USE_UV\nvBroth = uv * 2. - 1.;\n#else\nvBroth = position.xz * 9.;\n#endif",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
varying vec2 vBroth;
uniform float uBrothTime;
uniform vec3 uBrothDeep;
uniform vec3 uBrothShallow;
uniform vec3 uBrothOil;
uniform vec3 uBrothLook;
float brothOil = 0.;
vec2 brothHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float brothNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  float a = brothHash(i).x, b = brothHash(i + vec2(1., 0.)).x;
  float c = brothHash(i + vec2(0., 1.)).x, d = brothHash(i + vec2(1., 1.)).x;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float brothDrops(vec2 p, float fill) {
  vec2 i = floor(p), f = fract(p);
  float best = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 h = brothHash(i + g);
    vec2 c = g + .5 + (h - .5) * .7 - f;
    float radius = (.16 + .3 * h.y * h.y) * step(1. - fill, h.x * .999 + .001);
    float d = length(c) / max(radius, 1e-3);
    best = max(best, (1. - smoothstep(.72, 1., d)) * step(.001, radius));
  }
  return best;
}`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
{
  float r = length(vBroth);
  float t = uBrothTime;
  float ca = cos(t * .035), sa = sin(t * .035);
  vec2 p = vec2(ca * vBroth.x - sa * vBroth.y, sa * vBroth.x + ca * vBroth.y);
  vec2 flow = vec2(brothNoise(p * 2.1 + t * .05), brothNoise(p * 2.1 + 7.3 - t * .04)) - .5;
  float cloud = brothNoise(p * 3.3 + flow * 1.4) * .6 + brothNoise(p * 7.1 - flow * 2.) * .4;
  vec3 body = mix(uBrothDeep, uBrothShallow, smoothstep(.45, 1.02, r) * .75 + (cloud - .5) * uBrothLook.y);
  vec2 q = p + flow * .12;
  float drops = max(brothDrops(q * 5.5, uBrothLook.x * .75), brothDrops(q * 12. + 3.7, uBrothLook.x) * .85);
  drops = max(drops, brothDrops(q * 23. + 9.1, uBrothLook.x * .8) * .6);
  brothOil = drops;
  vec3 oil = mix(body, uBrothOil, .5 + .25 * cloud);
  diffuseColor.rgb = mix(body, oil, drops * .6);
}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .03, brothOil * .8);",
      );
  };
  material.customProgramCacheKey = () => "bambi-broth-fallback";
  fallbackBroths.set(dishId, material);
  return material;
}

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
      toppings.push({
        node: child,
        order: Number(match[1]),
        position: child.position.clone(),
        scale: child.scale.clone(),
        gone: 0,
        eaten: false,
      });
    }
  };
  collect(object);
  toppings.sort((a, b) => a.order - b.order);

  if (broth) {
    let material = null;
    try {
      material = materials?.broth?.(dishId) ?? null;
    } catch {
      material = null;
    }
    material ??= fallbackBroth(dishId);
    broth.traverse((node) => {
      if (node.isMesh) node.material = material;
    });
  }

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
  let burst = null;

  const state = { level: 1, noodle: 1, steam: 1 };
  const goal = { level: 1, noodle: 1, steam: 1 };
  let primed = false;
  let tilt = 0;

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
    }
    const inward = 1 - (1 - ratio) * 0.9;
    for (const topping of toppings) {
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
    noodleAnchor.position.set(
      0,
      y + Math.max(0.004, (shape.noodleTop - shape.surfaceY) * state.noodle * 0.7),
      0,
    );
    steamAnchor.position.set(0, y + 0.012, 0);
  }

  function advance(dt) {
    brothClock.value = (performance.now() / 1000) % 3600;
    const k = 1 - Math.exp(-dt * 3.2);
    state.level += (goal.level - state.level) * k;
    state.noodle += (goal.noodle - state.noodle) * k;
    state.steam += (goal.steam - state.steam) * k;
    for (const topping of toppings) {
      if (topping.eaten && topping.gone < 1) topping.gone = Math.min(1, topping.gone + dt / 0.2);
      else if (!topping.eaten && topping.gone > 0) topping.gone = Math.max(0, topping.gone - dt / 0.25);
    }
    emitter?.setRate(state.steam);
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

  function setRemaining(n, total = 5) {
    const count = Math.max(1, total);
    const left = Math.min(count, Math.max(0, n));
    const f = left / count;
    goal.level = left <= 0 ? 0.05 : 0.36 + 0.64 * Math.pow(f, 0.9);
    goal.noodle = left <= 0 ? 0 : 0.22 + 0.78 * f;
    goal.steam = left <= 0 ? 0.14 : 0.4 + 0.6 * f;
    const done = count > 1 ? Math.min(1, (count - left) / (count - 1)) : left < count ? 1 : 0;
    const eaten = Math.round(toppings.length * done);
    toppings.forEach((topping, index) => {
      topping.eaten = index < eaten;
    });
    if (!primed) {
      primed = true;
      Object.assign(state, goal);
      for (const topping of toppings) topping.gone = topping.eaten ? 1 : 0;
      emitter?.setRate(state.steam);
      apply();
    }
  }

  setRemaining(5, 5);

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
    setRemaining,
    update(dt) {
      driven = true;
      advance(Math.min(0.1, Math.max(0, dt ?? 0)));
    },
    puff(n = 1) {
      if (!steam?.emitter) return;
      burst ??= steam.emitter({ parent: steamAnchor, kind: "burst", scale: size * 0.9 });
      burst.puff(n);
    },
    setSteam(active) {
      emitter?.setActive(active);
    },
    dispose() {
      emitter?.dispose();
      burst?.dispose();
      if (hook) hook.onBeforeRender = () => {};
    },
  };
  noodleAnchor.userData.bowl = handle;
  return handle;
}
