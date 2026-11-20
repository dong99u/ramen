import * as THREE from "three";

export const MAX_LIGHTS = 8;

export const LIGHTS_GLSL = /* glsl */ `
uniform vec3 uLightPos[${MAX_LIGHTS}];
uniform vec3 uLightCol[${MAX_LIGHTS}];
uniform float uLightRange[${MAX_LIGHTS}];
uniform vec3 uAmbient;

vec3 vfxLight(vec3 p, vec3 toEye, float core, float forward, out vec3 mean) {
  vec3 sum = vec3(0.);
  mean = vec3(0.);
  for (int i = 0; i < NL; i++) {
    vec3 L = uLightPos[i] - p;
    float d2 = dot(L, L);
    float d = sqrt(d2);
    float w = 1.;
    if (uLightRange[i] > 0.) {
      float q = d / uLightRange[i];
      q *= q;
      w = clamp(1. - q * q, 0., 1.);
      w *= w;
    }
    vec3 l = L / max(d, 1e-4);
    float back = max(dot(l, -toEye), 0.);
    back *= back;
    vec3 c = uLightCol[i] * (w * (1. + forward * back * back) / (d2 + core));
    sum += c;
    mean += l * dot(c, vec3(.3, .55, .15));
  }
  return sum;
}

vec3 vfxSoften(vec3 light, float knee) {
  return light / (1. + dot(light, vec3(.3, .55, .15)) * knee);
}
`;

const shared = new WeakMap();
const _focus = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _color = new THREE.Color();

function luminance(color) {
  return color.r * 0.3 + color.g * 0.55 + color.b * 0.15;
}

export function sceneLights(scene) {
  const existing = shared.get(scene);
  if (existing) {
    existing.refs += 1;
    return existing;
  }

  const uniforms = {
    uLightPos: {
      value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector3()),
    },
    uLightCol: {
      value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector3()),
    },
    uLightRange: { value: new Float32Array(MAX_LIGHTS) },
    uAmbient: { value: new THREE.Vector3() },
  };
  const slots = Array.from({ length: MAX_LIGHTS }, () => ({
    light: null,
    weight: 0,
    wanted: false,
  }));
  const slotOf = new Map();
  const found = [];
  const ambients = [];
  const ranked = [];
  const pool = Array.from({ length: 48 }, () => ({ light: null, score: 0 }));
  const byScore = (a, b) => b.score - a.score;
  let limit = MAX_LIGHTS;
  let explicit = null;
  let scanIn = 0;
  let lastStamp = -1;

  function scan() {
    found.length = 0;
    ambients.length = 0;
    scene.traverse((node) => {
      if (node.isPointLight || node.isSpotLight) found.push(node);
      else if (node.isAmbientLight || node.isHemisphereLight)
        ambients.push(node);
    });
  }

  function readLight(light, out) {
    if (light.isLight) {
      out.position.setFromMatrixPosition(light.matrixWorld);
      out.color.copy(light.color).multiplyScalar(light.intensity);
      out.range = light.distance ?? 0;
      out.visible = light.visible && light.intensity > 0;
    } else {
      out.position.copy(light.position);
      _color.set(light.color ?? 0xffffff);
      out.color.copy(_color).multiplyScalar(light.intensity ?? 1);
      out.range = light.range ?? 0;
      out.visible = true;
    }
  }

  const probe = {
    position: new THREE.Vector3(),
    color: new THREE.Color(),
    range: 0,
    visible: true,
  };

  const api = {
    uniforms,
    refs: 1,
    slots,
    require(count) {
      limit = Math.max(1, Math.min(limit, count));
    },
    setLights(list) {
      explicit = list ? [...list] : null;
      scanIn = 0;
    },
    update(camera, dt, stamp) {
      if (stamp !== undefined && stamp === lastStamp) return;
      lastStamp = stamp;
      scanIn -= dt;
      if (!explicit && scanIn <= 0) {
        scan();
        scanIn = 0.75;
      }
      const sources = explicit ?? found;
      camera.getWorldDirection(_focus);
      _pos.setFromMatrixPosition(camera.matrixWorld);
      _focus.multiplyScalar(2.5).add(_pos);

      ranked.length = 0;
      for (const light of sources) {
        readLight(light, probe);
        if (!probe.visible) continue;
        const d2 = probe.position.distanceToSquared(_focus);
        const reach = probe.range > 0 ? probe.range + 6 : Infinity;
        if (d2 > reach * reach) continue;
        if (ranked.length >= pool.length) break;
        const item = pool[ranked.length];
        item.light = light;
        item.score = luminance(probe.color) / (d2 + 1);
        ranked.push(item);
      }
      ranked.sort(byScore);
      if (ranked.length > limit) ranked.length = limit;

      for (const slot of slots) slot.wanted = false;
      for (const item of ranked) {
        const index = slotOf.get(item.light);
        if (index !== undefined) slots[index].wanted = true;
      }
      for (const item of ranked) {
        if (slotOf.has(item.light)) continue;
        let index = -1;
        for (let i = 0; i < limit; i++)
          if (slots[i].light === null) {
            index = i;
            break;
          }
        if (index < 0) continue;
        slots[index].light = item.light;
        slots[index].weight = 0;
        slots[index].wanted = true;
        slotOf.set(item.light, index);
      }

      const step = Math.min(1, dt / 0.25);
      for (let i = 0; i < MAX_LIGHTS; i++) {
        const slot = slots[i];
        const col = uniforms.uLightCol.value[i];
        if (!slot.light) {
          col.set(0, 0, 0);
          continue;
        }
        slot.weight = slot.wanted
          ? Math.min(1, slot.weight + step)
          : slot.weight - step;
        if (slot.weight <= 0) {
          slotOf.delete(slot.light);
          slot.light = null;
          slot.weight = 0;
          col.set(0, 0, 0);
          continue;
        }
        readLight(slot.light, probe);
        uniforms.uLightPos.value[i].copy(probe.position);
        col.set(probe.color.r, probe.color.g, probe.color.b);
        col.multiplyScalar(probe.visible ? slot.weight : 0);
        uniforms.uLightRange.value[i] = probe.range;
      }

      const ambient = uniforms.uAmbient.value.set(0, 0, 0);
      for (const light of ambients) {
        if (!light.visible) continue;
        if (light.isHemisphereLight) {
          const k = light.intensity * 0.5;
          ambient.x += (light.color.r + light.groundColor.r) * k;
          ambient.y += (light.color.g + light.groundColor.g) * k;
          ambient.z += (light.color.b + light.groundColor.b) * k;
        } else {
          ambient.x += light.color.r * light.intensity;
          ambient.y += light.color.g * light.intensity;
          ambient.z += light.color.b * light.intensity;
        }
      }
    },
    release() {
      api.refs -= 1;
      if (api.refs <= 0) shared.delete(scene);
    },
  };
  shared.set(scene, api);
  return api;
}
