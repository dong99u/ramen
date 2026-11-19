import { Matrix4, MeshStandardMaterial, Vector2, Vector4 } from "three";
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

/** What a contract material looks like before the library dresses it. */
const DEFAULTS = {
  M_wood_cart: { color: 0x9a6b3f, roughness: 0.7 },
  M_wood_counter: { color: 0x3a2314, roughness: 0.4 },
  M_wood_dark: { color: 0x3b2a1d, roughness: 0.65 },
  M_wood_plaque: { color: 0xc9a877, roughness: 0.6 },
  M_cloth_noren: { color: 0xa3261c, roughness: 0.9 },
  M_cloth_apron: { color: 0x243a5e, roughness: 0.9 },
  M_cloth_towel: { color: 0xeeeae0, roughness: 0.95 },
  M_cloth_coat: { color: 0x5a5148, roughness: 0.95 },
  M_cloth_scarf: { color: 0xf2efe8, roughness: 0.95 },
  M_cloth_pants: { color: 0x2b3038, roughness: 0.9 },
  M_metal_steel: { color: 0xc4c7ca, roughness: 0.28, metalness: 1 },
  M_metal_roof: { color: 0x9aa0a6, roughness: 0.45, metalness: 0.9 },
  M_metal_dark: { color: 0x26272a, roughness: 0.55, metalness: 0.8 },
  M_metal_brass: { color: 0xd9b25c, roughness: 0.25, metalness: 1 },
  M_paper_lantern: { color: 0xc8301e, roughness: 0.9 },
  M_paper_sign: { color: 0xece2cc, roughness: 0.9 },
  M_porcelain: { color: 0xf1ede4, roughness: 0.2 },
  M_glass: { color: 0xcfe4dc, roughness: 0.05 },
  M_emit: { color: 0x1a1410, roughness: 0.5, emissive: 0xffc27a },
  M_wet_asphalt: { color: 0x5b5e66, roughness: 0.9 },
  M_puddle: { color: 0x141a22, roughness: 0.05 },
  M_concrete: { color: 0x7d7f80, roughness: 0.9 },
  M_plaster: { color: 0xb9ad98, roughness: 0.85 },
  M_tile: { color: 0x3d4651, roughness: 0.4 },
  M_plant: { color: 0x3f6a34, roughness: 0.6 },
  M_skin: { color: 0xe2b193, roughness: 0.55 },
  M_hair: { color: 0x1c1512, roughness: 0.5 },
  M_eye: { color: 0x1a1210, roughness: 0.1 },
  M_shoes: { color: 0x2a221d, roughness: 0.5 },
  M_noodle: { color: 0xecca78, roughness: 0.4 },
  M_food: { color: 0xc98a5a, roughness: 0.5 },
  M_character: { color: 0xb9a48f, roughness: 0.8 },
};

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
  let customReflection = false;
  let reflectionPrimed = false;
  let wetness = 1;
  let rain = 1;
  let rainFollowsWetness = true;
  let disposed = false;

  const globals = {
    bmField: { value: field.texture },
    bmTime: { value: 0 },
    bmWet: { value: wetness },
    bmGlint: { value: glintLimit },
    bmNear: { value: new Vector2(nearLimit[0], nearLimit[1]) },
    bmRain: { value: rain },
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
  const standins = new Map();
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

  function standin(key, name, overrides) {
    const id = overrides ? null : name;
    if (id && standins.has(id)) return standins.get(id);
    const base = DEFAULTS[key] ?? {};
    const material = new MeshStandardMaterial({ ...base, ...(overrides ?? {}) });
    material.name = name;
    if (id) standins.set(id, material);
    return material;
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
      const list = Array.isArray(node.material) ? node.material : [node.material];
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
      if (touched) node.material = Array.isArray(node.material) ? next : next[0];
    });
    hidden.length = 0;
    for (const mesh of reflectorMeshes) hidden.push(mesh);
    return [...unknown];
  }

  function material(name, { tint, mesh, ...overrides } = {}) {
    const key = resolve(name);
    if (!key)
      throw new Error(`[materials] 계약에 없는 재질 이름입니다: "${name}"`);
    const source = standin(key, name, Object.keys(overrides).length ? overrides : null);
    return dress(source, name, mesh ?? null, tint);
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

  function setReflection(texture, matrix) {
    customReflection = Boolean(texture);
    globals.bmRefl.value = texture ?? null;
    if (matrix) reflectionMatrix.copy(matrix);
    globals.bmReflA.value.x = texture ? 1 : 0;
  }

  function renderReflection(scene, camera, { level = 0, scale } = {}) {
    if (disposed || q === 0 || !webgl || customReflection) return false;
    if (!reflection) {
      if (!reflectionPrimed) {
        reflectionPrimed = true;
        return false;
      }
      reflection = createGroundReflection({
        renderer,
        scale: scale ?? (q === 2 ? 0.5 : 0.35),
        level,
      });
      globals.bmRefl.value = reflection.texture;
    }
    reflection.level = level;
    const drawn = reflection.render(scene, camera, hidden);
    if (drawn) reflectionMatrix.copy(reflection.matrix);
    globals.bmReflA.value.x = drawn ? 1 : 0;
    return drawn;
  }

  return {
    quality,
    names: KEYS,
    flicker,
    upgrade,
    material,
    broth,
    update,
    setWetness(value) {
      wetness = Math.min(1, Math.max(0, value));
      globals.bmWet.value = wetness;
      if (rainFollowsWetness) {
        rain = wetness;
        globals.bmRain.value = rain;
      }
    },
    setRain(value) {
      rainFollowsWetness = false;
      rain = Math.min(1, Math.max(0, value));
      globals.bmRain.value = rain;
    },
    setShelter(box) {
      if (!box) globals.bmShelter.value.set(1e6, -1e6, 1e6, -1e6);
      else globals.bmShelter.value.set(box.minX, box.maxX, box.minZ, box.maxZ);
    },
    setEnvironment,
    setReflection,
    renderReflection,
    setReflectionLook({ gain, streak, distance } = {}) {
      if (gain !== undefined) globals.bmReflA.value.y = gain;
      if (streak !== undefined) globals.bmReflA.value.z = streak;
      if (distance !== undefined) globals.bmReflA.value.w = distance;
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
      for (const item of standins.values()) item.dispose();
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
      standins.clear();
      weaves.clear();
      hidden.length = 0;
      reflectorMeshes.clear();
    },
  };
}
