import * as THREE from "three";
import { LIGHTS_GLSL, sceneLights } from "./lights.js";
import { NOISE_GLSL, acquireNoise, mulberry32, releaseNoise } from "./noise.js";

/** `plumes` is how many vapour sheets stand over each bowl, back to front, and `haze` whether a thin layer lies on the broth. */
const TIERS = {
  low: { capacity: 260, rate: 0.5, lights: 4, fine: false, boost: 1.1, dense: 1, plumes: 2, haze: true },
  medium: { capacity: 600, rate: 0.75, lights: 6, fine: true, boost: 1.05, dense: 1, plumes: 3, haze: true },
  high: { capacity: 1000, rate: 1, lights: 8, fine: true, boost: 1, dense: 1, plumes: 3, haze: true },
};

/**
 * `plume` gives a kind standing vapour sheets as well as particles: width and
 * height in metres at scale 1, how dense they are, and `haze` the radius of
 * the thin layer that lies on the liquid. The sheets carry the soft rising
 * body of the steam, which a few dozen sprites cannot; the particles are the
 * loose puffs that drift off it.
 */
const KINDS = {
  bowl: {
    rate: 4,
    radius: 0.055,
    speed: [0.05, 0.11],
    spread: 0.3,
    life: [2.2, 3.2],
    size: [0.02, 0.034],
    grow: [2.2, 3.0],
    opacity: [0.05, 0.09],
    buoy: 0.15,
    drag: 0.9,
    curl: 0.2,
    fibre: 0.15,
    stretch: 1.6,
    twist: 2.6,
    fadeIn: 0.22,
    wind: 0.05,
    up: "world",
    plume: { width: 0.2, height: 0.24, strength: 1, haze: 0.1 },
  },
  lift: {
    rate: 9,
    radius: 0.014,
    speed: [0.05, 0.11],
    spread: 0.25,
    life: [1.3, 2.0],
    size: [0.02, 0.032],
    grow: [2.8, 3.8],
    opacity: [0.08, 0.15],
    buoy: 0.16,
    drag: 1.1,
    curl: 0.2,
    fibre: 0.15,
    stretch: 1.6,
    twist: 2.6,
    fadeIn: 0.2,
    wind: 0.05,
    up: "world",
    plume: { width: 0.075, height: 0.17, strength: 1.3, haze: 0 },
  },
  pot: {
    rate: 30,
    radius: 0.12,
    speed: [0.14, 0.34],
    spread: 0.3,
    life: [2.6, 4.0],
    size: [0.12, 0.2],
    grow: [3, 4.2],
    opacity: [0.28, 0.42],
    buoy: 0.5,
    drag: 0.75,
    curl: 0.18,
    fibre: 0.35,
    stretch: 1.35,
    twist: 2.1,
    fadeIn: 0.045,
    wind: 0.07,
    up: "world",
  },
  kettle: {
    rate: 34,
    radius: 0.004,
    speed: [1.0, 1.45],
    spread: 0.07,
    life: [1.0, 1.6],
    size: [0.014, 0.022],
    grow: [8, 12],
    opacity: [0.4, 0.58],
    buoy: 0.62,
    drag: 2.7,
    curl: 0.5,
    fibre: 1,
    stretch: 2.6,
    twist: 2.2,
    fadeIn: 0.2,
    wind: 0.08,
    up: "local",
  },
  breath: {
    rate: 20,
    radius: 0.01,
    speed: [0.32, 0.5],
    spread: 0.2,
    life: [0.8, 1.2],
    size: [0.032, 0.05],
    grow: [3, 4.5],
    opacity: [0.2, 0.35],
    buoy: 0.03,
    drag: 2.1,
    curl: 0.22,
    fibre: 0.5,
    stretch: 1.5,
    twist: 2,
    fadeIn: 0.1,
    wind: 0.45,
    up: "forward",
  },
  burst: {
    rate: 0,
    radius: 0.07,
    speed: [0.35, 0.95],
    spread: 0.75,
    life: [1.5, 2.6],
    size: [0.08, 0.14],
    grow: [3.4, 4.8],
    opacity: [0.4, 0.58],
    buoy: 0.46,
    drag: 1.7,
    curl: 0.32,
    fibre: 0.3,
    stretch: 1.25,
    twist: 2.0,
    fadeIn: 0.06,
    wind: 0.08,
    up: "world",
  },
};

const EXHALE = 0.95;
const FAR = 46;

/**
 * Steam is water, so it is white: it keeps only a third of the lamp's colour,
 * runs cool where it is thin and warm-white in its dense cores, and warmer
 * again on the side the light comes from (`side`, -1 to 1).
 */
const VAPOUR_GLSL = /* glsl */ `
vec3 vapour(vec3 light, float thick, float side) {
  vec3 grey = vec3(dot(light, vec3(.3, .55, .15)));
  vec3 lit = mix(grey, light, .3) * 1.12;
  vec3 tint = mix(vec3(.9, .95, 1.05), vec3(1.04, 1., .95), smoothstep(.04, .6, thick));
  tint = mix(tint, vec3(1.14, .98, .8), clamp(side, 0., 1.) * .4);
  return lit * tint;
}
`;

const VERTEX = /* glsl */ `
attribute vec4 iPos;
attribute vec4 iA;
attribute vec4 iB;
attribute vec2 iC;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uFloor;
uniform float uGain;
${LIGHTS_GLSL}
varying vec2 vQ;
varying vec4 vA;
varying vec3 vLight;
varying float vFade;
varying float vTwist;
varying float vShade;
varying float vIn;

void main() {
  vec3 centre = iPos.xyz;
  vec3 toEye = cameraPosition - centre;
  float dist = length(toEye);
  toEye /= max(dist, 1e-4);
  float fade = smoothstep(.09, .4, dist) * (1. - smoothstep(${(FAR * 0.7).toFixed(1)}, ${FAR.toFixed(1)}, dist));

  vec2 vel = vec2(dot(iB.xyz, uCamRight), dot(iB.xyz, uCamUp));
  float speed = length(iB.xyz) + 1e-4;
  vec2 lean = vel / speed + vec2(0., .35);
  float planar = length(lean);
  vec2 axis = lean / max(planar, 1e-4);
  float stretch = mix(1., iB.w, clamp(planar, 0., 1.) * (1. - iA.x * .75));
  vec2 p = position.xy * vec2(inversesqrt(stretch), sqrt(stretch));
  vec2 o = (vec2(axis.y, -axis.x) * p.x + axis * p.y) * iPos.w;
  vec3 wp = centre + uCamRight * o.x + uCamUp * o.y;

  vec3 mean;
  vec3 lit = vfxLight(wp, toEye, .1, 1.6, mean);
  vLight = vfxSoften(lit * uGain, .55) + uAmbient * .32 + uFloor;
  vec2 m2 = vec2(dot(mean, uCamRight), dot(mean, uCamUp));
  float ml = length(mean);
  vec2 local = ml > 1e-5 ? vec2(dot(m2, vec2(axis.y, -axis.x)), dot(m2, axis)) / ml : vec2(0.);
  vShade = dot(local, position.xy * 2.);

  vQ = position.xy * 2.;
  vA = iA;
  vFade = fade;
  vTwist = iC.x;
  vIn = iC.y;
  gl_Position = fade > 0. ? projectionMatrix * viewMatrix * vec4(wp, 1.) : vec4(2., 2., 2., 1.);
}
`;

const FRAGMENT = /* glsl */ `
${NOISE_GLSL}
${VAPOUR_GLSL}
varying vec2 vQ;
varying vec4 vA;
varying vec3 vLight;
varying float vFade;
varying float vTwist;
varying float vShade;
varying float vIn;

void main() {
  float r2 = dot(vQ, vQ);
  if (r2 >= 1.) discard;
  float r = sqrt(r2);
  float age = vA.x;
  float fall = 1. - r;
  fall = fall * fall * (3. - 2. * fall);

  float ang = vTwist * (.25 + age) * fall;
  float c = cos(ang), s = sin(ang);
  vec2 q = vec2(c * vQ.x - s * vQ.y, s * vQ.x + c * vQ.y);

  float grow = 1. / (1. + age * .8);
  vec3 sp = vec3(q.x * .17 * grow, q.y * .17 * grow * mix(1., .5, vA.w), vA.y * 7.31 + age * .2);
  vec3 warp = tn(sp * .63 + 3.7).xyz;
  sp.xy += warp.xy * (.035 + .075 * age);
  float n1 = tn(sp).x;
  float n2 = tn(sp * 2.13 + 1.7).y;
  float ridge = 1. - abs(n1 + n2 * .42) * 4.2;
  float sheet = smoothstep(.0, .9, ridge);
  sheet = sheet * sheet * (3. - 2. * sheet);
  float haze = smoothstep(-.32, .5, n1 * .75 + n2 * .4);
#ifdef FINE
  float fine = tn(sp * 4.6 + 3.1).z;
  sheet *= .82 + .36 * fine;
  haze *= .9 + .2 * fine;
#endif
  float dens = mix(haze * .62 + sheet * .12, sheet * .9 + haze * .14, vA.w);
  float env = smoothstep(0., vIn, age) * (1. - smoothstep(.38, 1., age));
  float a = dens * fall * vA.z * env * vFade;
  if (a < .002) discard;

  vec3 col = vapour(vLight, dens * fall, 0.) * (.66 + .26 * sheet) * (1. + clamp(vShade, -1., 1.) * .16);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const PLUME_CAPACITY = 64;
/** `depth` is metres toward the lens at a bowl's width; the sheet nearest the lens is the lowest and thinnest, so it never veils the food. */
const PLUME_LAYERS = [
  { depth: -0.05, width: 1.12, height: 1.08, strength: 0.95 },
  { depth: 0.0, width: 0.92, height: 0.92, strength: 1 },
  { depth: 0.042, width: 1, height: 0.72, strength: 0.5 },
];
const HAZE = { above: 0.009, strength: 0.55 };

const PLUME_VERTEX = /* glsl */ `
attribute vec4 iBase;
attribute vec4 iParam;
attribute vec2 iKind;
uniform vec3 uFloor;
uniform vec3 uWind;
uniform float uGain;
${LIGHTS_GLSL}
varying vec2 vQ;
varying vec4 vI;
varying vec3 vLight;
varying vec3 vK;

void main() {
  vec3 base = iBase.xyz;
  vec2 near = cameraPosition.xz - base.xz;
  near /= max(length(near), 1e-4);
  vec3 right = vec3(near.y, 0., -near.x);
  float x = position.x * 2.;
  float y = position.y + .5;
  vec3 wp;
  if (iKind.x > .5) {
    y = y * 2. - 1.;
    wp = base + right * (x * iBase.w) - vec3(near.x, 0., near.y) * (y * iBase.w);
    wp.y += iParam.x;
  } else {
    base.xz += near * iParam.w;
    wp = base + right * (x * .5 * iBase.w * (1. + y * .35));
    wp.y += y * iParam.x;
    wp.xz += uWind.xz * (y * y * iParam.x * .25);
  }

  vec3 toEye = cameraPosition - wp;
  float dist = length(toEye);
  toEye /= max(dist, 1e-4);
  vec3 mean;
  vec3 lit = vfxLight(wp, toEye, .1, 1.2, mean);
  vLight = vfxSoften(lit * uGain, .55) + uAmbient * .32 + uFloor;
  float ml = length(mean);
  float fade = smoothstep(.05, .2, dist) * (1. - smoothstep(7., 11., dist)) * iParam.z;
  vQ = vec2(x, y);
  vI = vec4(iParam.y, iBase.w, iParam.x, iKind.x);
  vK = vec3(fade, iKind.y, ml > 1e-5 ? dot(mean, right) / ml : 0.);
  gl_Position = fade > 0. ? projectionMatrix * viewMatrix * vec4(wp, 1.) : vec4(2., 2., 2., 1.);
}
`;

const PLUME_FRAGMENT = /* glsl */ `
${NOISE_GLSL}
${VAPOUR_GLSL}
uniform float uTime;
varying vec2 vQ;
varying vec4 vI;
varying vec3 vLight;
varying vec3 vK;

vec4 tns(vec3 p) {
  vec3 q = p * 32. + .5;
  vec3 i = floor(q);
  vec3 f = q - i;
  f = f * f * (3. - 2. * f);
  return texture(tNoise, (i + f - .5) / 32.) * 2. - 1.;
}

void main() {
  float seed = vI.x;
  float t = uTime;
  float thick;
  float a;
  float side = 0.;
  if (vI.w > .5) {
    float r = length(vQ);
    if (r >= 1.) discard;
    vec2 q = vQ * vI.y;
    q += tns(vec3(q * 4.5, seed * 3.7 + t * .035)).xy * .02;
    float n = tns(vec3(q * 7. + vec2(t * .012, -t * .009), seed * 5.1 + t * .05)).x * .65
      + tns(vec3(q * 15., seed * 2.3 - t * .07) + 1.7).y * .35;
    thick = smoothstep(-.3, .6, n) * (1. - smoothstep(.5, 1., r));
    a = thick * HAZE_ALPHA * vK.x;
  } else {
    float y = clamp(vQ.y, 0., 1.);
    float H = vI.z;
    float W = vI.y;
    float h = y * H;
    float s = .16 * log(1. + h / .16) - t * .04;
    float sway = tns(vec3(seed * 9.1, s * 2.2, t * .02)).x;
    float xm = vQ.x * .5 * W * (1. + y * .35) - sway * W * .07 * y;
    vec2 p = vec2(xm, s);
    vec3 w1 = tns(vec3(p * vec2(5.5, 7.), seed * 3.3 + t * .03)).xyz;
    p += w1.xy * vec2(.016 + .05 * y, .014);
    vec3 w2 = tns(vec3(p * vec2(13., 16.) + 3.1, seed * 6.1 - t * .045)).xyz;
    p += w2.xy * .007;
    float n = tns(vec3(p * vec2(12., 9.), seed * 5.7 + t * .04)).x * .64
      + tns(vec3(p * vec2(23., 19.) + 1.3, seed * 2.1 + t * .06)).y * .36;
#ifdef FINE
    n += tns(vec3(p * vec2(47., 33.) + 5.2, seed * 8.3 + t * .09)).z * .07;
#endif
    float cut = mix(.06, .46, y);
    float body = smoothstep(cut - .42, cut + .46, n);
    float halfW = .5 * W * (mix(.82, .52, smoothstep(0., .3, y)) + .3 * y * y);
    float ex = xm / halfW;
    float envX = exp(-ex * ex * 1.5);
    float envY = smoothstep(0., .035, y) * pow(1. - y, 2.2);
    float veil = mix(.5, 1., smoothstep(.08, .5, y));
    thick = body * envX * envY * veil * (1. - smoothstep(.82, 1., abs(vQ.x)));
    a = (1. - exp(-thick * PLUME_ALPHA * (1. + vK.y * .8))) * vK.x;
    side = clamp(ex, -1., 1.) * vK.z;
  }
  if (a < .003) discard;

  vec3 col = vapour(vLight, thick, side) * (.86 + .26 * thick);
  gl_FragColor = vec4(col, min(a, .85));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _up = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _side = new THREE.Vector3();
const _cam = new THREE.Vector3();
const _look = new THREE.Vector3();
const _curl = new THREE.Vector3();

export function createSteam({
  scene,
  camera,
  quality = "high",
  lights = null,
  gain = 1,
  floor = [0.03, 0.034, 0.044],
} = {}) {
  if (!scene) throw new Error("createSteam needs a scene");
  const tier = TIERS[quality] ?? TIERS.high;
  const capacity = tier.capacity;
  const random = mulberry32(4211);
  const rand = (a, b) => a + (b - a) * random();

  const state = {
    alive: new Uint8Array(capacity),
    pos: new Float32Array(capacity * 3),
    vel: new Float32Array(capacity * 3),
    age: new Float32Array(capacity),
    life: new Float32Array(capacity),
    size0: new Float32Array(capacity),
    size1: new Float32Array(capacity),
    seed: new Float32Array(capacity),
    opacity: new Float32Array(capacity),
    buoy: new Float32Array(capacity),
    drag: new Float32Array(capacity),
    curl: new Float32Array(capacity),
    fibre: new Float32Array(capacity),
    stretch: new Float32Array(capacity),
    twist: new Float32Array(capacity),
    wind: new Float32Array(capacity),
    fadeIn: new Float32Array(capacity),
  };
  let cursor = 0;
  let aliveCount = 0;

  const waves = [];
  {
    const r = mulberry32(90210);
    for (let axis = 0; axis < 3; axis++)
      for (let j = 0; j < 3; j++) {
        const k = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1)
          .normalize()
          .multiplyScalar(3.6 + r() * 8);
        waves.push({
          axis,
          kx: k.x,
          ky: k.y,
          kz: k.z,
          w: (r() * 2 - 1) * 0.9,
          phase: r() * 6.283,
          amp: 1 / (k.length() * 0.9),
        });
      }
  }
  const grad = new Float32Array(9);
  function curlAt(x, y, z, t, out) {
    grad.fill(0);
    for (let i = 0; i < waves.length; i++) {
      const wave = waves[i];
      const c =
        Math.cos(
          wave.kx * x + wave.ky * y + wave.kz * z + wave.w * t + wave.phase,
        ) * wave.amp;
      const o = wave.axis * 3;
      grad[o] += wave.kx * c;
      grad[o + 1] += wave.ky * c;
      grad[o + 2] += wave.kz * c;
    }
    return out.set(grad[7] - grad[5], grad[2] - grad[6], grad[3] - grad[1]);
  }

  const quad = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute("position", quad.getAttribute("position"));
  const dynamic = (itemSize) => {
    const attribute = new THREE.InstancedBufferAttribute(
      new Float32Array(capacity * itemSize),
      itemSize,
    );
    attribute.setUsage(THREE.DynamicDrawUsage);
    return attribute;
  };
  const aPos = dynamic(4);
  const aA = dynamic(4);
  const aB = dynamic(4);
  const aC = dynamic(2);
  geometry.setAttribute("iPos", aPos);
  geometry.setAttribute("iA", aA);
  geometry.setAttribute("iB", aB);
  geometry.setAttribute("iC", aC);
  geometry.instanceCount = 0;

  const lighting = sceneLights(scene);
  lighting.require(tier.lights);
  if (lights) lighting.setLights(lights);
  const noise = acquireNoise();
  const material = new THREE.ShaderMaterial({
    defines: { NL: tier.lights, ...(tier.fine ? { FINE: 1 } : {}) },
    uniforms: {
      ...lighting.uniforms,
      tNoise: { value: noise },
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamUp: { value: new THREE.Vector3(0, 1, 0) },
      uFloor: { value: new THREE.Vector3().fromArray(floor) },
      uGain: { value: gain },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "vfx_steam";
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.onBeforeRender = (renderer, _scene, renderCamera) => {
    material.uniforms.uCamRight.value.setFromMatrixColumn(
      renderCamera.matrixWorld,
      0,
    );
    material.uniforms.uCamUp.value.setFromMatrixColumn(
      renderCamera.matrixWorld,
      1,
    );
  };
  scene.add(mesh);

  const sheet = new THREE.PlaneGeometry(1, 1, 4, 10);
  const plumeGeometry = new THREE.InstancedBufferGeometry();
  plumeGeometry.index = sheet.index;
  plumeGeometry.setAttribute("position", sheet.getAttribute("position"));
  const plumeBase = new THREE.InstancedBufferAttribute(new Float32Array(PLUME_CAPACITY * 4), 4);
  const plumeParam = new THREE.InstancedBufferAttribute(new Float32Array(PLUME_CAPACITY * 4), 4);
  const plumeKind = new THREE.InstancedBufferAttribute(new Float32Array(PLUME_CAPACITY * 2), 2);
  const plumeAttributes = [plumeBase, plumeParam, plumeKind];
  for (const attribute of plumeAttributes) attribute.setUsage(THREE.DynamicDrawUsage);
  plumeGeometry.setAttribute("iBase", plumeBase);
  plumeGeometry.setAttribute("iParam", plumeParam);
  plumeGeometry.setAttribute("iKind", plumeKind);
  plumeGeometry.instanceCount = 0;
  const plumeMaterial = new THREE.ShaderMaterial({
    defines: {
      NL: tier.lights,
      PLUME_ALPHA: (2.6 * tier.dense).toFixed(3),
      HAZE_ALPHA: (0.07 * tier.dense).toFixed(3),
      ...(tier.fine ? { FINE: 1 } : {}),
    },
    uniforms: {
      ...lighting.uniforms,
      tNoise: { value: noise },
      uFloor: material.uniforms.uFloor,
      uGain: material.uniforms.uGain,
      uWind: { value: new THREE.Vector3() },
      uTime: { value: 0 },
    },
    vertexShader: PLUME_VERTEX,
    fragmentShader: PLUME_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const plumeMesh = new THREE.Mesh(plumeGeometry, plumeMaterial);
  plumeMesh.name = "vfx_steam_plumes";
  plumeMesh.frustumCulled = false;
  plumeMesh.renderOrder = 19;
  plumeMesh.visible = false;
  scene.add(plumeMesh);
  const plumes = [];
  const byReach = (a, b) => b.plumeReach - a.plumeReach;

  const dynamicAttributes = [aPos, aA, aB, aC];
  const order = new Uint16Array(capacity);
  const depth = new Float32Array(capacity);
  const byDepth = (a, b) => depth[b] - depth[a];
  const emitters = new Set();
  const wind = new THREE.Vector3();
  let clock = 0;

  function spawn(kind, x, y, z, vx, vy, vz, scale, strength, lead) {
    if (aliveCount >= capacity) return false;
    let index = -1;
    for (let k = 0; k < capacity; k++) {
      const j = (cursor + k) % capacity;
      if (!state.alive[j]) {
        index = j;
        break;
      }
    }
    if (index < 0) return false;
    cursor = (index + 1) % capacity;
    aliveCount += 1;
    const i3 = index * 3;
    state.alive[index] = 1;
    state.pos[i3] = x + vx * lead;
    state.pos[i3 + 1] = y + vy * lead;
    state.pos[i3 + 2] = z + vz * lead;
    state.vel[i3] = vx;
    state.vel[i3 + 1] = vy;
    state.vel[i3 + 2] = vz;
    state.life[index] = rand(kind.life[0], kind.life[1]);
    state.age[index] = lead;
    const size = rand(kind.size[0], kind.size[1]) * scale * tier.boost;
    state.size0[index] = size;
    state.size1[index] = size * rand(kind.grow[0], kind.grow[1]);
    state.seed[index] = random();
    state.opacity[index] =
      rand(kind.opacity[0], kind.opacity[1]) * strength * tier.dense;
    state.buoy[index] = kind.buoy * rand(0.75, 1.25);
    state.drag[index] = kind.drag;
    state.curl[index] = kind.curl * rand(0.7, 1.3);
    state.fibre[index] = kind.fibre;
    state.stretch[index] = kind.stretch;
    state.twist[index] = kind.twist * (random() < 0.5 ? -1 : 1) * rand(0.6, 1.2);
    state.wind[index] = kind.wind;
    state.fadeIn[index] = kind.fadeIn;
    return true;
  }

  function frame(emitter) {
    const parent = emitter.parent;
    if (parent) _m.copy(parent.matrixWorld);
    else _m.identity();
    _v.copy(emitter.offset).applyMatrix4(_m);
    const kind = emitter.kind;
    if (kind.up === "world") _up.set(0, 1, 0);
    else if (kind.up === "forward") _up.set(0, 0, 1).transformDirection(_m);
    else _up.set(0, 1, 0).transformDirection(_m);
    if (Math.abs(_up.y) < 0.95) _side.set(0, 1, 0).cross(_up).normalize();
    else _side.set(1, 0, 0).cross(_up).normalize();
    _fwd.crossVectors(_up, _side);
  }

  function emit(emitter, strength, lead, speedScale, wide) {
    const kind = emitter.kind;
    const scale = emitter.scale;
    const angle = random() * 6.283;
    const radius = Math.sqrt(random()) * kind.radius * scale * wide;
    const cx = Math.cos(angle);
    const sz = Math.sin(angle);
    const x = _v.x + (_side.x * cx + _fwd.x * sz) * radius;
    const y = _v.y + (_side.y * cx + _fwd.y * sz) * radius;
    const z = _v.z + (_side.z * cx + _fwd.z * sz) * radius;
    const speed =
      rand(kind.speed[0], kind.speed[1]) * Math.sqrt(scale) * speedScale;
    const tilt = kind.spread * Math.sqrt(random()) * wide;
    const ta = random() * 6.283;
    const tx = Math.cos(ta) * tilt;
    const tz = Math.sin(ta) * tilt;
    let vx = (_up.x + _side.x * tx + _fwd.x * tz) * speed;
    let vy = (_up.y + _side.y * tx + _fwd.y * tz) * speed;
    let vz = (_up.z + _side.z * tx + _fwd.z * tz) * speed;
    if (kind === KINDS.breath) {
      vx += emitter.drift.x;
      vy += emitter.drift.y - 0.07 * speedScale;
      vz += emitter.drift.z;
    }
    if (kind === KINDS.burst) {
      const out = rand(0.2, 0.6) * Math.sqrt(scale);
      vx += (_side.x * cx + _fwd.x * sz) * out;
      vz += (_side.z * cx + _fwd.z * sz) * out;
    }
    return spawn(kind, x, y, z, vx, vy, vz, scale, strength, lead);
  }

  function emitter({
    parent = null,
    offset = null,
    kind = "bowl",
    rate = 1,
    scale = 1,
  } = {}) {
    const config = KINDS[kind];
    if (!config) throw new Error(`createSteam: unknown steam kind "${kind}"`);
    const item = {
      parent,
      offset: new THREE.Vector3(),
      kind: config,
      rate,
      scale,
      active: true,
      acc: random(),
      /** Breath only: the mouth's own velocity, so a walking guest's puff leaves ahead of the face. */
      drift: new THREE.Vector3(),
      last: null,
      breathClock: random() * 3.5,
      breathPeriod: rand(3, 4),
      exhale: 0,
      exhaleStrength: 1,
      hush: 0,
      pending: 0,
      pendingStrength: 1,
      surge: 0,
      plume: 0,
      plumeSeed: random(),
      plumeReach: 0,
      plumeAt: new THREE.Vector3(),
    };
    if (offset) {
      if (Array.isArray(offset)) item.offset.fromArray(offset);
      else item.offset.copy(offset);
    }
    emitters.add(item);
    return {
      setRate(n) {
        item.rate = Math.max(0, n);
      },
      puff(n = 1) {
        if (config === KINDS.breath) {
          item.exhale = EXHALE;
          item.exhaleStrength = Math.min(1.35, Math.max(0.5, 0.7 + n * 0.15));
          item.breathClock = 0;
          item.hush = 8;
          return;
        }
        const base = config === KINDS.burst ? 26 : 9;
        item.pending += Math.round(base * n);
        item.pendingStrength = Math.min(1.4, 0.8 + n * 0.2);
        item.surge = Math.max(item.surge, Math.min(2.5, n));
      },
      setActive(active) {
        item.active = Boolean(active);
      },
      dispose() {
        emitters.delete(item);
      },
    };
  }

  function update(dt, t) {
    dt = Math.min(Math.max(dt, 0), 0.1);
    clock = t ?? clock + dt;
    lighting.update(camera, dt, clock);
    const shared = scene.userData.vfxWind;
    if (shared?.isVector3) wind.copy(shared);
    _cam.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(_look);

    plumes.length = 0;
    for (const item of emitters) {
      const kind = item.kind;
      if (kind.plume) {
        const attached = !item.parent || item.parent.parent || item.parent.isScene;
        const want = attached && item.active ? Math.min(1.25, item.rate) : 0;
        item.plume += (want - item.plume) * Math.min(1, dt * (want > item.plume ? 1.1 : 2.2));
        if (item.plume > 0.012 && attached) {
          frame(item);
          item.plumeAt.copy(_v);
          item.plumeReach = _v.distanceTo(_cam);
          if (item.plumeReach < 11) plumes.push(item);
        } else if (!attached) item.plume = 0;
      }
      if (!item.active && item.pending === 0) continue;
      if (item.parent && !item.parent.parent && !item.parent.isScene) continue;
      frame(item);
      if (kind === KINDS.breath) {
        if (item.last && dt > 0 && item.last.distanceToSquared(_v) < 1)
          item.drift.copy(_v).sub(item.last).divideScalar(dt);
        else item.drift.set(0, 0, 0);
        (item.last ??= new THREE.Vector3()).copy(_v);
      }
      const distance = _v.distanceTo(_cam);
      if (distance > FAR) {
        item.pending = 0;
        continue;
      }
      const lod = Math.min(1, Math.max(0.3, 1.5 - distance / 14)) * tier.rate;
      const compensate = Math.min(1.5, 1 / Math.sqrt(lod));

      if (kind === KINDS.breath) {
        if (!item.active) continue;
        item.breathClock += dt;
        item.hush = Math.max(0, item.hush - dt);
        if (item.breathClock >= item.breathPeriod && item.rate > 0 && item.hush <= 0) {
          item.breathClock -= item.breathPeriod;
          item.breathPeriod = rand(3, 4);
          item.exhale = EXHALE;
          item.exhaleStrength = rand(0.8, 1.1);
        }
        if (item.exhale > 0) {
          const u = 1 - item.exhale / EXHALE;
          const flow =
            Math.min(1, u / 0.12) * Math.pow(1 - u, 0.6) * item.exhaleStrength;
          item.acc += kind.rate * (item.rate > 0 ? Math.min(item.rate, 2) : 1) * lod * flow * dt;
          while (item.acc >= 1) {
            item.acc -= 1;
            emit(
              item,
              compensate * Math.min(1.2, 0.55 + flow * 0.6),
              random() * dt,
              0.45 + flow * 0.75,
              1,
            );
          }
          item.exhale = Math.max(0, item.exhale - dt);
        }
        continue;
      }

      if (item.pending > 0) {
        const batch = Math.min(item.pending, Math.ceil(item.pending * dt * 9) + 1);
        item.pending -= batch;
        const count = Math.max(1, Math.round(batch * lod));
        for (let i = 0; i < count; i++)
          emit(
            item,
            compensate * item.pendingStrength,
            random() * dt,
            kind === KINDS.burst ? 1 : 1.5,
            kind === KINDS.burst ? 1 : 1.3,
          );
      }
      if (!item.active) continue;
      item.surge = Math.max(0, item.surge - dt * 0.9);
      item.acc += kind.rate * item.rate * lod * (1 + item.surge * 0.8) * dt;
      while (item.acc >= 1) {
        item.acc -= 1;
        emit(item, compensate, random() * dt, 1 + item.surge * 0.3, 1);
      }
    }

    let n = 0;
    const pos = state.pos;
    const vel = state.vel;
    for (let i = 0; i < capacity; i++) {
      if (!state.alive[i]) continue;
      const age = state.age[i] + dt;
      if (age >= state.life[i]) {
        state.alive[i] = 0;
        aliveCount -= 1;
        continue;
      }
      state.age[i] = age;
      const i3 = i * 3;
      const u = age / state.life[i];
      curlAt(pos[i3], pos[i3 + 1], pos[i3 + 2], clock * 0.6, _curl);
      const ck = state.curl[i] * (0.35 + u) * 0.5;
      const wk = state.wind[i] * (0.25 + u * 0.75) * state.drag[i];
      const decay = Math.exp(-state.drag[i] * dt);
      let vx = vel[i3] + (_curl.x * ck + wind.x * wk) * dt;
      let vy =
        vel[i3 + 1] + (state.buoy[i] * (1 - u * 0.6) + _curl.y * ck * 0.6) * dt;
      let vz = vel[i3 + 2] + (_curl.z * ck + wind.z * wk) * dt;
      vx *= decay;
      vy *= decay;
      vz *= decay;
      vel[i3] = vx;
      vel[i3 + 1] = vy;
      vel[i3 + 2] = vz;
      pos[i3] += vx * dt;
      pos[i3 + 1] += vy * dt;
      pos[i3 + 2] += vz * dt;
      depth[i] =
        (pos[i3] - _cam.x) * _look.x +
        (pos[i3 + 1] - _cam.y) * _look.y +
        (pos[i3 + 2] - _cam.z) * _look.z;
      order[n++] = i;
    }

    order.subarray(0, n).sort(byDepth);
    const pa = aPos.array;
    const aa = aA.array;
    const ba = aB.array;
    const ca = aC.array;
    for (let k = 0; k < n; k++) {
      const i = order[k];
      const i3 = i * 3;
      const o = k * 4;
      const u = state.age[i] / state.life[i];
      pa[o] = pos[i3];
      pa[o + 1] = pos[i3 + 1];
      pa[o + 2] = pos[i3 + 2];
      pa[o + 3] =
        state.size0[i] +
        (state.size1[i] - state.size0[i]) * (1 - Math.exp(-2.3 * u));
      aa[o] = u;
      aa[o + 1] = state.seed[i];
      aa[o + 2] = state.opacity[i];
      aa[o + 3] = state.fibre[i];
      ba[o] = vel[i3];
      ba[o + 1] = vel[i3 + 1];
      ba[o + 2] = vel[i3 + 2];
      ba[o + 3] = state.stretch[i];
      ca[k * 2] = state.twist[i];
      ca[k * 2 + 1] = state.fadeIn[i];
    }
    geometry.instanceCount = n;
    if (n > 0) {
      for (const attribute of dynamicAttributes) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, n * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
    mesh.visible = n > 0;

    let sheets = 0;
    if (plumes.length) {
      plumes.sort(byReach);
      const base = plumeBase.array;
      const param = plumeParam.array;
      const kindOf = plumeKind.array;
      const put = (item, width, height, seed, strength, depth, flat) => {
        if (sheets >= PLUME_CAPACITY) return;
        const o = sheets * 4;
        base[o] = item.plumeAt.x;
        base[o + 1] = item.plumeAt.y;
        base[o + 2] = item.plumeAt.z;
        base[o + 3] = width;
        param[o] = height;
        param[o + 1] = seed;
        param[o + 2] = strength;
        param[o + 3] = depth;
        kindOf[sheets * 2] = flat;
        kindOf[sheets * 2 + 1] = item.surge;
        sheets += 1;
      };
      for (const item of plumes) {
        const shape = item.kind.plume;
        const level = shape.strength * item.plume;
        if (tier.haze && shape.haze > 0)
          put(item, shape.haze * item.scale, HAZE.above, item.plumeSeed + 0.71, level * HAZE.strength, 0, 1);
        const reach = (shape.width / 0.2) * item.scale;
        for (let layer = 0; layer < tier.plumes; layer++) {
          const part = PLUME_LAYERS[layer];
          put(
            item,
            shape.width * item.scale * part.width,
            shape.height * Math.sqrt(item.scale) * part.height * (1 + 0.12 * Math.min(1, item.surge)),
            item.plumeSeed + layer * 0.37,
            level * part.strength,
            part.depth * reach,
            0,
          );
        }
      }
      for (const attribute of plumeAttributes) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, sheets * attribute.itemSize);
        attribute.needsUpdate = true;
      }
      plumeMaterial.uniforms.uTime.value = clock;
      plumeMaterial.uniforms.uWind.value.copy(wind);
    }
    plumeGeometry.instanceCount = sheets;
    plumeMesh.visible = sheets > 0;
  }

  return {
    emitter,
    update,
    wind,
    setGain(value) {
      material.uniforms.uGain.value = value;
    },
    setLights(list) {
      lighting.setLights(list);
    },
    get count() {
      return aliveCount;
    },
    capacity,
    dispose() {
      emitters.clear();
      scene.remove(mesh);
      scene.remove(plumeMesh);
      geometry.dispose();
      quad.dispose();
      material.dispose();
      plumeGeometry.dispose();
      sheet.dispose();
      plumeMaterial.dispose();
      lighting.release();
      releaseNoise();
    },
  };
}
