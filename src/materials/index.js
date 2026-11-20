import { Matrix4, Vector2, Vector4 } from "three";
import { TIER_INDEX } from "./core.js";
import {
  createNoiseField,
  createQuad,
  createRippleField,
  createWeaveTexture,
} from "./fields.js";
import { createGroundReflection } from "./reflection.js";
import { woodBuilders } from "./wood.js";
import { clothBuilders } from "./cloth.js";
import { metalBuilders } from "./metal.js";
import { paperBuilders } from "./paper.js";
import { ceramicBuilders } from "./ceramic.js";
import { organicBuilders } from "./organic.js";
import { foodBuilders } from "./food.js";
import { groundBuilders } from "./ground.js";
import { BROTHS, brothBuilder, createBroth } from "./broth.js";

/**
 * Contract material name, or the prefix of a family, to the builder that
 * dresses it. The longest key that starts a material's name wins.
 */
const REGISTRY = {
  ...woodBuilders,
  ...clothBuilders,
  ...metalBuilders,
  ...paperBuilders,
  ...ceramicBuilders,
  ...organicBuilders,
  ...foodBuilders,
  ...groundBuilders,
  ...Object.fromEntries(
    Object.keys(BROTHS).map((id) => [`M_broth_${id}`, brothBuilder(id)]),
  ),
};

const KEYS = Object.keys(REGISTRY).sort((a, b) => b.length - a.length);

/** Size of the wet-ground mirror against the drawing buffer, per tier index. */
const MIRROR_SCALE = [0.25, 0.35, 0.5];

/**
 * The material each mesh was loaded with, so a second library (the game built
 * again for another tier) dresses the model from the same starting point.
 */
const loaded = new WeakMap();

function resolve(name) {
  for (const key of KEYS) if (name.startsWith(key)) return key;
  return null;
}

function hashSeed(index) {
  return 3.17 + index * 7.31;
}

export function createMaterialLibrary({
  renderer,
  quality = "high",
  environment = null,
  emissiveBoost = 1,
  glintLimit = 2.6,
  nearLimit = [8, 4],
  groundStyle = "auto",
} = {}) {
  const q = TIER_INDEX[quality] ?? TIER_INDEX.high;
  const webgl = Boolean(renderer && renderer.isWebGLRenderer);
  const anisotropy = webgl
    ? Math.min([2, 4, 8][q], renderer.capabilities.getMaxAnisotropy())
    : 1;
  const quad = createQuad();
  const field = createNoiseField({ renderer, quad, size: q === 0 ? 512 : 1024, anisotropy });
  const ripple = createRippleField({ renderer, quad, size: q === 0 ? 128 : 256 });
  const weaves = new Map();
  const flicker = new Float32Array(8).fill(1);
  const reflectionMatrix = new Matrix4();
  let reflection = null;
  let reflectionPrimed = false;
  let wetness = 1;
  let rain = 1;
  let disposed = false;

  const globals = {
    bmField: { value: field.texture },
    bmTime: { value: 0 },
    bmWet: { value: wetness },
    bmGlint: { value: glintLimit },
    bmNear: { value: new Vector2(nearLimit[0], nearLimit[1]) },
    bmRain: { value: rain },
    bmSnow: { value: 0 },
    bmFlick: { value: flicker },
    bmShelter: { value: new Vector4(1e6, -1e6, 1e6, -1e6) },
    bmRipple: { value: ripple.texture },
    bmRefl: { value: null },
    bmReflMat: { value: reflectionMatrix },
    bmReflA: { value: new Vector4(0, 1.45, 0.7, 3) },
  };

  const ctx = {
    renderer,
    quality,
    q,
    anisotropy,
    emissiveBoost,
    groundStyle,
    environment,
    globals,
    materials: new Set(),
    reflectors: new Set(),
    broths: [],
    weave(kind) {
      if (!weaves.has(kind)) weaves.set(kind, createWeaveTexture(kind, anisotropy));
      return weaves.get(kind);
    },
    broth(dishId) {
      return broth(dishId);
    },
  };

  const cache = new Map();
  const sharedBroths = new Map();
  const hidden = [];
  const reflectorMeshes = new Set();

  function broth(dishId, { instance = false, seed } = {}) {
    if (!instance) {
      if (!sharedBroths.has(dishId))
        sharedBroths.set(dishId, createBroth(ctx, dishId, hashSeed(sharedBroths.size)));
      return sharedBroths.get(dishId);
    }
    return createBroth(ctx, dishId, seed ?? hashSeed(ctx.broths.length + 5));
  }

  function dress(source, name, mesh, tint) {
    const key = resolve(name);
    if (!key) return null;
    const builder = REGISTRY[key];
    const suffix = name.slice(key.length).toLowerCase();
    const args = { ctx, source, mesh, suffix, name, tint };
    const id = `${source ? source.uuid : name}|${key}|${builder.variant(args)}`;
    let material = cache.get(id);
    if (!material) {
      material = builder.make(args);
      if (!builder.shared) material.name = name;
      cache.set(id, material);
    }
    return material;
  }

  function upgrade(root, { tint } = {}) {
    const unknown = new Set();
    if (!root) return [];
    root.updateWorldMatrix(true, true);
    root.traverse((node) => {
      if (!node.isMesh && !node.isPoints && !node.isLine) return;
      const mine = [node.material].flat().every((item) => !item?.surface || ctx.materials.has(item));
      const from = mine ? node.material : (loaded.get(node) ?? node.material);
      const list = Array.isArray(from) ? from : [from];
      let touched = false;
      const next = list.map((source) => {
        if (!source || source.surface) return source;
        const name = source.name ?? "";
        const material = dress(source, name, node, tint);
        if (!material) {
          unknown.add(name || "(이름 없음)");
          return source;
        }
        touched = true;
        if (ctx.reflectors.has(material)) reflectorMeshes.add(node);
        return material;
      });
      if (!touched) return;
      if (!loaded.has(node)) loaded.set(node, from);
      node.material = Array.isArray(from) ? next : next[0];
    });
    hidden.length = 0;
    for (const mesh of reflectorMeshes) hidden.push(mesh);
    return [...unknown];
  }

  function update(dt, t) {
    if (disposed) return;
    globals.bmTime.value = t % 3600;
    for (let i = 0; i < 8; i++) {
      const a = t * (5.3 + i * 0.9) + i * 2.1;
      const b = t * (1.7 + i * 0.37) + i * 5.3;
      flicker[i] =
        1 + 0.045 * Math.sin(a) * Math.sin(a * 0.61 + 1.3) + 0.035 * Math.sin(b);
    }
    ripple.update(t, rain);
    for (let i = 0; i < ctx.broths.length; i++) {
      const c = ctx.broths[i].surfaceUniforms.uBrothC.value;
      if (c.x <= 0) continue;
      c.w += dt;
      c.x *= Math.exp(-dt * 1.6);
      if (c.x < 0.004) c.x = 0;
    }
  }

  function setEnvironment(texture) {
    ctx.environment = texture ?? null;
    for (const item of ctx.materials) {
      item.envMap = ctx.environment;
      item.needsUpdate = true;
    }
  }

  /** `scale` is the mirror's size against the drawing buffer; it may change between calls. */
  function renderReflection(scene, camera, { level = 0, scale = MIRROR_SCALE[q] } = {}) {
    if (disposed || !webgl) return false;
    if (!reflection) {
      if (!reflectionPrimed) {
        reflectionPrimed = true;
        return false;
      }
      reflection = createGroundReflection({ renderer, scale, level });
      globals.bmRefl.value = reflection.texture;
    }
    reflection.scale = scale;
    reflection.level = level;
    const drawn = reflection.render(scene, camera, hidden);
    if (drawn) reflectionMatrix.copy(reflection.matrix);
    globals.bmReflA.value.x = drawn ? 1 : 0;
    return drawn;
  }

  return {
    quality,
    flicker,
    upgrade,
    broth,
    update,
    setWetness(value) {
      wetness = Math.min(1, Math.max(0, value));
      globals.bmWet.value = wetness;
      rain = wetness;
      globals.bmRain.value = rain;
    },
    /** 0..1 how hard rain rings the standing water. The ground itself stays wet. */
    setRain(value) {
      rain = Math.min(1, Math.max(0, value));
      globals.bmRain.value = rain;
    },
    /** 0..1 how much snow lies on open ground and on roofs. */
    setSnow(value) {
      globals.bmSnow.value = Math.min(1, Math.max(0, value));
    },
    setShelter(box) {
      if (!box) globals.bmShelter.value.set(1e6, -1e6, 1e6, -1e6);
      else globals.bmShelter.value.set(box.minX, box.maxX, box.minZ, box.maxZ);
    },
    setEnvironment,
    renderReflection,
    /** Bakes the noise field again after the GL context came back. */
    rebake() {
      field.rebake?.();
    },
    disturbBroth(target, strength = 1, u = 0.5, v = 0.5) {
      const c = target?.surfaceUniforms?.uBrothC?.value;
      if (c) c.set(strength, u, v, 0);
    },
    stats() {
      const programs = new Set();
      for (const item of ctx.materials)
        programs.add(item.customProgramCacheKey());
      return { materials: ctx.materials.size, variants: programs.size };
    },
    dispose() {
      disposed = true;
      for (const item of ctx.materials) item.dispose();
      for (const texture of weaves.values()) texture.dispose();
      field.dispose();
      ripple.dispose();
      reflection?.dispose();
      quad.dispose();
      ctx.materials.clear();
      ctx.reflectors.clear();
      ctx.broths.length = 0;
      cache.clear();
      sharedBroths.clear();
      weaves.clear();
      hidden.length = 0;
      reflectorMeshes.clear();
    },
  };
}
