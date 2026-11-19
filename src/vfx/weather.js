import * as THREE from "three";
import { LIGHTS_GLSL, MAX_LIGHTS, sceneLights } from "./lights.js";
import { NOISE_GLSL, acquireNoise, mulberry32, releaseNoise } from "./noise.js";

const TIERS = {
  low: { drops: 3600, splashes: 260, mist: 2, drips: 3, lights: 4 },
  medium: { drops: 7500, splashes: 560, mist: 3, drips: 4, lights: 6 },
  high: { drops: 13000, splashes: 1000, mist: 4, drips: 6, lights: 8 },
};

const MAX_SHELTERS = 4;
const GUST = [6.5, 2.4, 3.2, 3.6];
const GUST_TOTAL = GUST[0] + GUST[1] + GUST[2] + GUST[3];

const COMMON = /* glsl */ `
uniform float uTime;
uniform float uGroundY;
uniform float uPixel;
uniform float uGain;
uniform float uDensity;
uniform float uFall;
uniform vec3 uAnchor;
uniform vec3 uBox;
uniform vec3 uVel;
uniform vec3 uSky;
uniform vec2 uDrift;
uniform vec4 uShelter[${MAX_SHELTERS}];
uniform float uShelterY[${MAX_SHELTERS}];
${LIGHTS_GLSL}

float sheltered(vec3 p) {
  vec2 slant = uVel.xz / max(-uVel.y, .5);
  float s = 0.;
  for (int i = 0; i < ${MAX_SHELTERS}; i++) {
    float h = uShelterY[i] - p.y;
    if (h > 0.) {
      vec2 q = p.xz - slant * h;
      vec4 b = uShelter[i];
      vec2 inside = step(b.xy, q) * step(q, b.zw);
      s = max(s, inside.x * inside.y);
    }
  }
  return s;
}

vec3 wrapBox(vec3 p, vec3 anchor, vec3 box) {
  return anchor + (fract((p - anchor) / box + .5) - .5) * box;
}

float edgeFade(vec3 p, vec3 anchor, vec3 box) {
  vec3 l = abs((p - anchor) / box) * 2.;
  return (1. - smoothstep(.78, 1., l.x)) * (1. - smoothstep(.78, 1., l.z));
}
`;

const HIDE = "vec4(2., 2., 2., 1.)";

const RAIN_VERTEX = /* glsl */ `
attribute vec4 iSeed;
uniform float uStreak;
uniform float uWidth;
uniform float uCount;
${COMMON}
varying vec2 vUv;
varying vec3 vCol;

void main() {
  float sp = .78 + .44 * iSeed.w;
  vec3 p = iSeed.xyz * uBox;
  p.y -= uFall * sp;
  p.xz += uDrift * (.85 + .3 * fract(iSeed.w * 7.31));
  p = wrapBox(p, uAnchor, uBox);
  vec3 v = vec3(uVel.x, uVel.y * sp, uVel.z);
  vec3 dir = normalize(v);
  float len = length(v) * uStreak * (.7 + .6 * fract(iSeed.w * 5.17));
  vec3 toEye = cameraPosition - p;
  float dist = length(toEye);
  toEye /= max(dist, 1e-4);
  vec3 side = normalize(cross(dir, toEye));
  float blur = 1. + 1.8 * (1. - smoothstep(.6, 2.8, dist));
  float want = uWidth * blur;
  float w = max(want, dist * uPixel * 1.25);
  vec3 wp = p - dir * len * (position.y + .5) + side * position.x * w;

  vec3 mean;
  vec3 lit = vfxLight(p, toEye, .3, 3., mean);
  float index = float(gl_InstanceID) / uCount;
  float sparkle = .35 + .65 * fract(iSeed.w * 23.7 + iSeed.x * 11.3);
  float fade = edgeFade(p, uAnchor, uBox)
    * smoothstep(.35, 1.4, dist)
    * (1. - smoothstep(uDensity - .08, uDensity, index))
    * mix(1., want / w, .7) / (blur * blur)
    * (1. - sheltered(p))
    * step(uGroundY, p.y)
    * sparkle;
  vCol = (uSky + vfxSoften(lit * uGain, .22) * .2) * fade;
  vUv = vec2(position.x * 2., position.y + .5);
  gl_Position = fade > .001 ? projectionMatrix * viewMatrix * vec4(wp, 1.) : ${HIDE};
}
`;

const RAIN_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vCol;

void main() {
  float across = 1. - abs(vUv.x);
  across = across * across * (3. - 2. * across);
  float along = smoothstep(0., .22, vUv.y) * (1. - smoothstep(.3, 1., vUv.y));
  gl_FragColor = vec4(vCol * across * along * 1.5, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SPLASH_STATE = /* glsl */ `
#ifdef DRIP
attribute vec3 iOrigin;
attribute vec2 iDrip;
uniform float uDrip;
#else
attribute vec4 iSeed;
uniform float uCount;
#endif
${NOISE_GLSL}

float splashState(out vec3 p, out float tau, out float big, out float rnd) {
#ifdef DRIP
  float h = max(iOrigin.y - uGroundY, .05);
  float tf = sqrt(h / 4.9);
  float period = tf * (1.2 + 1.1 * iDrip.y);
  float ph = uTime / period + iDrip.x;
  float k = floor(ph);
  tau = fract(ph) * period;
  rnd = h11(k * 1.37 + iDrip.y * 91.);
  big = 1.;
  p = vec3(iOrigin.x + uVel.x * .1 * tf, uGroundY, iOrigin.z + uVel.z * .1 * tf);
  return step(h11((k - 1.) * 3.71 + iDrip.y * 57.3), uDrip);
#else
  float period = mix(.55, 1.2, iSeed.w);
  float ph = uTime / period + iSeed.z;
  float k = floor(ph);
  tau = fract(ph) * period;
  vec2 h = h21(iSeed.x * 91.7 + iSeed.y * 13.3 + k * 7.13);
  rnd = h11(k * 2.31 + iSeed.x * 37.);
  big = 0.;
  p = vec3(h.x * uBox.x, 0., h.y * uBox.z);
  p = wrapBox(p, uAnchor, uBox);
  p.y = uGroundY;
  float index = float(gl_InstanceID) / uCount;
  return (1. - sheltered(vec3(p.x, uGroundY, p.z)))
    * step(index, uDensity)
    * edgeFade(p, uAnchor, uBox);
#endif
}
`;

const RING_VERTEX = /* glsl */ `
${COMMON}
${SPLASH_STATE}
varying vec2 vUv;
varying vec3 vCol;
varying float vU;

void main() {
  vec3 p; float tau; float big; float rnd;
  float on = splashState(p, tau, big, rnd);
  float life = mix(.4, .62, rnd) * (1. + big * .5);
  float u = tau / life;
  float radius = mix(.05, .1, rnd) * (1. + big * 1.3);
  vec3 wp = p + vec3(position.x, 0., position.y) * 2. * radius;
  wp.y += .005;
  vec3 toEye = cameraPosition - p;
  float dist = length(toEye);
  toEye /= max(dist, 1e-4);
  vec3 mean;
  vec3 lit = vfxLight(p + vec3(0., .04, 0.), toEye, .45, 2., mean);
  float graze = clamp(toEye.y * 4., .25, 1.);
  on *= step(u, 1.) * (1. - smoothstep(9., 15., dist)) * graze;
  vCol = (uSky * 1.4 + vfxSoften(lit * uGain, .25) * .26) * on * (1. + big * .6);
  vUv = position.xy * 2.;
  vU = u;
  gl_Position = on > .001 ? projectionMatrix * viewMatrix * vec4(wp, 1.) : ${HIDE};
}
`;

const RING_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vCol;
varying float vU;

void main() {
  float r = length(vUv);
  float rad = mix(.08, .9, sqrt(vU));
  float wd = mix(.16, .05, vU);
  float band = smoothstep(wd, 0., abs(r - rad));
  float inner = smoothstep(wd * .8, 0., abs(r - rad * .52)) * .28 * smoothstep(.25, .45, vU);
  float a = (band + inner) * (1. - vU) * (1. - vU);
  gl_FragColor = vec4(vCol * a * .8, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const CROWN_VERTEX = /* glsl */ `
${COMMON}
${SPLASH_STATE}
varying vec2 vUv;
varying vec3 vCol;
varying float vU;
varying float vRnd;

void main() {
  vec3 p; float tau; float big; float rnd;
  float on = splashState(p, tau, big, rnd);
  float life = mix(.16, .24, rnd) * (1. + big * .45);
  float u = tau / life;
  float size = mix(.05, .085, rnd) * (1. + big * .9);
  vec3 toEye = cameraPosition - p;
  float dist = length(toEye);
  toEye /= max(dist, 1e-4);
  vec3 right = normalize(vec3(toEye.z, 0., -toEye.x));
  float grow = max(1., dist * uPixel * 5. / size);
  vec3 wp = p + (right * position.x * 1.5 + vec3(0., position.y + .5, 0.)) * size * grow;
  vec3 mean;
  vec3 lit = vfxLight(p + vec3(0., .05, 0.), toEye, .35, 2.5, mean);
  on *= step(u, 1.) * (1. - smoothstep(16., 24., dist)) / grow;
  vCol = (uSky * 1.6 + vfxSoften(lit * uGain, .25) * .34) * on * (1. + big * .5);
  vUv = vec2(position.x * 2., position.y + .5);
  vU = u;
  vRnd = rnd;
  gl_Position = on > .001 ? projectionMatrix * viewMatrix * vec4(wp, 1.) : ${HIDE};
}
`;

const CROWN_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vCol;
varying float vU;
varying float vRnd;

vec2 hash2(float p) {
  vec3 p3 = fract(vec3(p) * vec3(.1031, .1030, .0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

void main() {
  float a = 0.;
  for (int i = 0; i < 5; i++) {
    vec2 h = hash2(vRnd * 53.1 + float(i) * 7.7);
    float vx = (h.x * 2. - 1.) * .8;
    float vy = 1.2 + h.y * 1.3;
    vec2 c = vec2(vx * vU, vy * vU - 1.7 * vU * vU);
    a += smoothstep(.1, .02, length(vUv - c));
  }
  float stem = smoothstep(.16, 0., abs(vUv.x)) * smoothstep(.45 * (1. - vU) + .03, 0., vUv.y);
  a = a * (1. - vU * .7) + stem * (1. - vU) * 1.4;
  gl_FragColor = vec4(vCol * a, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const DRIP_VERTEX = /* glsl */ `
attribute vec3 iOrigin;
attribute vec2 iDrip;
uniform float uDrip;
${COMMON}
${NOISE_GLSL}
varying vec2 vUv;
varying vec3 vCol;
varying float vBead;

void main() {
  float h = max(iOrigin.y - uGroundY, .05);
  float tf = sqrt(h / 4.9);
  float period = tf * (1.2 + 1.1 * iDrip.y);
  float ph = uTime / period + iDrip.x;
  float k = floor(ph);
  float tau = fract(ph) * period;
  float wait = period - tf;
  float on = step(h11(k * 3.71 + iDrip.y * 57.3), uDrip);

  vec3 p = iOrigin;
  float len = .012;
  float width = .009;
  float bead = 1.;
  if (tau < wait) {
    float s = tau / wait;
    s *= s;
    len = .004 + .012 * s;
    width = .003 + .007 * s;
    p.y -= len * .5;
    on *= smoothstep(.1, .5, s);
  } else {
    float t = tau - wait;
    p.y -= 4.9 * t * t;
    p.xz += uVel.xz * .1 * t;
    len = clamp(9.8 * t * .026, .02, .2);
    width = .012;
    bead = 0.;
  }
  vec3 toEye = cameraPosition - p;
  float dist = length(toEye);
  toEye /= max(dist, 1e-4);
  vec3 dir = normalize(vec3(uVel.x * .1, -1., uVel.z * .1));
  vec3 side = normalize(cross(dir, toEye));
  float w = max(width, dist * uPixel * 1.4);
  vec3 wp = p - dir * len * (position.y + .5) + side * position.x * w;
  vec3 mean;
  vec3 lit = vfxLight(p, toEye, .22, 3., mean);
  on *= mix(1., width / w, .5) * (1. - smoothstep(26., 34., dist)) * smoothstep(.25, .8, dist);
  vCol = (uSky * 3. + vfxSoften(lit * uGain, .22) * .62) * on;
  vUv = vec2(position.x * 2., position.y + .5);
  vBead = bead;
  gl_Position = on > .001 ? projectionMatrix * viewMatrix * vec4(wp, 1.) : ${HIDE};
}
`;

const DRIP_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vCol;
varying float vBead;

void main() {
  float across = 1. - abs(vUv.x);
  float head = smoothstep(0., .12, vUv.y);
  float tail = mix(pow(1. - vUv.y, 1.4), smoothstep(1., .75, vUv.y), vBead);
  gl_FragColor = vec4(vCol * across * across * head * tail * 1.8, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const MIST_VERTEX = /* glsl */ `
attribute vec4 iSeed;
attribute float iIndex;
uniform float uMist;
${COMMON}
varying vec2 vUv;
varying vec3 vCol;
varying vec3 vWorld;
varying vec4 vLamp;

void main() {
  vec3 lp = vec3(0.);
  vec3 lc = vec3(0.);
  float lr = 0.;
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i == int(iIndex + .5)) { lp = uLightPos[i]; lc = uLightCol[i]; lr = uLightRange[i]; }
  }
  float power = dot(lc, vec3(.3, .55, .15));
  float radius = clamp(.9 + sqrt(power) * .42, .9, 2.8);
  if (lr > 0.) radius = min(radius, lr * .8);

  vec3 spread = vec3(radius, radius * .55, radius) * 1.5;
  vec3 offset = (iSeed.xyz - .5) * spread;
  offset.xz += uDrift * .22 + uTime * .04 * (iSeed.wy - .5);
  offset = (fract(offset / spread + .5) - .5) * spread;
  float wrap = 1. - smoothstep(.3, .5, max(abs(offset.x / spread.x), abs(offset.z / spread.z)));
  float core = step(iSeed.w, .001);
  offset *= 1. - core;
  wrap = mix(wrap, 1., core);

  vec3 centre = lp + offset;
  vec3 toEye = cameraPosition - centre;
  float dist = length(toEye);
  toEye /= max(dist, 1e-4);
  vec3 right = normalize(cross(vec3(0., 1., 0.), toEye) + vec3(1e-4, 0., 0.));
  vec3 up = cross(toEye, right);
  float size = radius * mix(1.5, 1.05, core);
  vec3 wp = centre + (right * position.x + up * position.y) * 2. * size;
  float fade = uMist
    * wrap
    * smoothstep(.5, 2.2, dist)
    * (1. - smoothstep(30., 46., dist))
    * (1. - .75 * sheltered(lp));
  vCol = vfxSoften(lc * uGain, .28) * fade * mix(.55, 1., core);
  vUv = position.xy * 2.;
  vWorld = wp;
  vLamp = vec4(lp, radius);
  gl_Position = power * fade > .0004 ? projectionMatrix * viewMatrix * vec4(wp, 1.) : ${HIDE};
}
`;

const MIST_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uGroundY;
${NOISE_GLSL}
varying vec2 vUv;
varying vec3 vCol;
varying vec3 vWorld;
varying vec4 vLamp;

void main() {
  float r = length(vUv);
  if (r >= 1.) discard;
  float edge = 1. - r;
  edge = edge * edge * (3. - 2. * edge);
  vec3 d = vWorld - vLamp.xyz;
  float d2 = dot(d, d);
  float span = vLamp.w * vLamp.w;
  float glow = (1. / (d2 / span * 14. + .3) - 1. / 14.3) * .055;
  glow *= 1. - smoothstep(.5, 1., sqrt(d2) / (vLamp.w * 1.6));
  vec3 q = vWorld * vec3(.19, .11, .19) + vec3(uTime * .016, uTime * .05, -uTime * .011);
  float n = tn(q).x * .6 + tn(q * 2.6 + 4.1).y * .4;
  float streak = tn(vec3(vWorld.x * .9, vWorld.y * .12 + uTime * .5, vWorld.z * .9)).z;
  float body = smoothstep(-.55, .6, n) * (.8 + .2 * streak);
  float a = max(glow, 0.) * body * edge * smoothstep(0., .2, vWorld.y - uGroundY);
  gl_FragColor = vec4(vCol * a, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function readShelters(input) {
  const list = [];
  const push = (item) => {
    if (!item) return;
    if (Array.isArray(item)) {
      for (const entry of item) push(entry);
      return;
    }
    if (item.isBox3) {
      list.push({
        minX: item.min.x,
        maxX: item.max.x,
        minZ: item.min.z,
        maxZ: item.max.z,
        y: item.max.y,
      });
      return;
    }
    list.push({
      minX: item.minX,
      maxX: item.maxX,
      minZ: item.minZ,
      maxZ: item.maxZ,
      y: item.eaveY ?? item.maxY ?? item.y ?? 2.25,
    });
  };
  push(input);
  return list.slice(0, MAX_SHELTERS);
}

function readPoints(input) {
  const points = [];
  const world = new THREE.Vector3();
  for (const item of input ?? []) {
    if (!item) continue;
    if (item.isObject3D) {
      item.updateWorldMatrix(true, false);
      points.push(item.getWorldPosition(world).clone());
    } else if (item.isVector3) points.push(item.clone());
    else if (Array.isArray(item)) points.push(new THREE.Vector3().fromArray(item));
    else points.push(new THREE.Vector3(item.x, item.y, item.z));
  }
  return points;
}

function smooth(x) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

function gustAt(time) {
  let u = time % GUST_TOTAL;
  if (u < 0) u += GUST_TOTAL;
  if (u < GUST[0]) return 0;
  u -= GUST[0];
  if (u < GUST[1]) return smooth(u / GUST[1]);
  u -= GUST[1];
  if (u < GUST[2]) return 1;
  u -= GUST[2];
  return 1 - smooth(u / GUST[3]);
}

const _forward = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _buffer = new THREE.Vector2();

export function createWeather({
  scene,
  camera,
  quality = "high",
  shelter = null,
  dripPoints = null,
  lights = null,
  groundY = 0,
  gain = 1,
  sky = [0.018, 0.022, 0.034],
  windAngle = 0.5,
  mist: mistAmount = 1,
  reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
} = {}) {
  if (!scene) throw new Error("createWeather needs a scene");
  const tier = TIERS[quality] ?? TIERS.high;
  const random = mulberry32(1877);
  const lighting = sceneLights(scene);
  lighting.require(tier.lights);
  if (lights) lighting.setLights(lights);
  const noise = acquireNoise();
  const quad = new THREE.PlaneGeometry(1, 1);

  const uniforms = {
    ...lighting.uniforms,
    tNoise: { value: noise },
    uTime: { value: 0 },
    uGroundY: { value: groundY },
    uPixel: { value: 0.0013 },
    uGain: { value: gain },
    uDensity: { value: 1 },
    uFall: { value: 0 },
    uAnchor: { value: new THREE.Vector3() },
    uBox: { value: new THREE.Vector3(14, 10, 17) },
    uVel: { value: new THREE.Vector3(0, -8.5, 0) },
    uSky: { value: new THREE.Vector3().fromArray(sky) },
    uDrift: { value: new THREE.Vector2() },
    uShelter: {
      value: Array.from({ length: MAX_SHELTERS }, () => new THREE.Vector4()),
    },
    uShelterY: { value: new Float32Array(MAX_SHELTERS).fill(-1e5) },
    uStreak: { value: 0.03 },
    uWidth: { value: 0.0055 },
    uDrip: { value: 1 },
    uMist: { value: 1 },
  };

  const meshes = [];
  const geometries = [quad];
  const materials = [];

  function layer(name, base, attributes, count, vertexShader, fragmentShader, extra = {}) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = base.index;
    geometry.setAttribute("position", base.getAttribute("position"));
    for (const [key, attribute] of Object.entries(attributes))
      geometry.setAttribute(key, attribute);
    geometry.instanceCount = count;
    const material = new THREE.ShaderMaterial({
      defines: { NL: tier.lights, ...(extra.defines ?? {}) },
      uniforms: { ...uniforms, uCount: { value: Math.max(1, count) } },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = extra.renderOrder ?? 12;
    mesh.userData.total = count;
    scene.add(mesh);
    meshes.push(mesh);
    geometries.push(geometry);
    materials.push(material);
    return mesh;
  }

  function seeds(count) {
    const data = new Float32Array(count * 4);
    for (let i = 0; i < data.length; i++) data[i] = random();
    return new THREE.InstancedBufferAttribute(data, 4);
  }

  const rain = layer(
    "vfx_rain",
    quad,
    { iSeed: seeds(tier.drops) },
    tier.drops,
    RAIN_VERTEX,
    RAIN_FRAGMENT,
  );
  rain.onBeforeRender = (renderer, _scene, renderCamera) => {
    if (!renderCamera.isPerspectiveCamera) return;
    renderer.getDrawingBufferSize(_buffer);
    uniforms.uPixel.value =
      (2 * Math.tan(THREE.MathUtils.degToRad(renderCamera.fov) * 0.5)) /
      Math.max(1, _buffer.y) /
      Math.max(0.01, renderCamera.zoom);
  };

  const splashSeeds = seeds(tier.splashes);
  const rings = layer(
    "vfx_rain_rings",
    quad,
    { iSeed: splashSeeds },
    tier.splashes,
    RING_VERTEX,
    RING_FRAGMENT,
    { renderOrder: 11 },
  );
  const crowns = layer(
    "vfx_rain_crowns",
    quad,
    { iSeed: splashSeeds },
    tier.splashes,
    CROWN_VERTEX,
    CROWN_FRAGMENT,
  );
  const mistCount = tier.lights * tier.mist;
  const mistSeed = new Float32Array(mistCount * 4);
  const mistIndex = new Float32Array(mistCount);
  for (let i = 0; i < mistCount; i++) {
    const first = i % tier.mist === 0;
    mistIndex[i] = Math.floor(i / tier.mist);
    mistSeed[i * 4] = random();
    mistSeed[i * 4 + 1] = random();
    mistSeed[i * 4 + 2] = random();
    mistSeed[i * 4 + 3] = first ? 0 : 0.05 + random() * 0.95;
  }
  layer(
    "vfx_mist",
    quad,
    {
      iSeed: new THREE.InstancedBufferAttribute(mistSeed, 4),
      iIndex: new THREE.InstancedBufferAttribute(mistIndex, 1),
    },
    mistCount,
    MIST_VERTEX,
    MIST_FRAGMENT,
    { renderOrder: 10 },
  );

  let dripLayers = [];
  function setDripPoints(input) {
    for (const mesh of dripLayers) {
      scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
      meshes.splice(meshes.indexOf(mesh), 1);
    }
    dripLayers = [];
    const points = readPoints(input);
    if (points.length === 0) return;
    const per = tier.drips;
    const count = points.length * per;
    const origin = new Float32Array(count * 3);
    const drip = new Float32Array(count * 2);
    let n = 0;
    for (const point of points)
      for (let j = 0; j < per; j++) {
        origin[n * 3] = point.x + (random() - 0.5) * 0.012;
        origin[n * 3 + 1] = point.y;
        origin[n * 3 + 2] = point.z + (random() - 0.5) * 0.012;
        drip[n * 2] = (j + random() * 0.7) / per;
        drip[n * 2 + 1] = random();
        n += 1;
      }
    const attributes = () => ({
      iOrigin: new THREE.InstancedBufferAttribute(origin, 3),
      iDrip: new THREE.InstancedBufferAttribute(drip, 2),
    });
    dripLayers = [
      layer("vfx_drips", quad, attributes(), count, DRIP_VERTEX, DRIP_FRAGMENT),
      layer("vfx_drip_rings", quad, attributes(), count, RING_VERTEX, RING_FRAGMENT, {
        defines: { DRIP: 1 },
        renderOrder: 11,
      }),
      layer("vfx_drip_crowns", quad, attributes(), count, CROWN_VERTEX, CROWN_FRAGMENT, {
        defines: { DRIP: 1 },
      }),
    ];
  }

  function setShelter(input) {
    const list = readShelters(input);
    for (let i = 0; i < MAX_SHELTERS; i++) {
      const item = list[i];
      if (item) {
        uniforms.uShelter.value[i].set(item.minX, item.minZ, item.maxX, item.maxZ);
        uniforms.uShelterY.value[i] = item.y;
      } else uniforms.uShelterY.value[i] = -1e5;
    }
  }

  setShelter(shelter);
  setDripPoints(dripPoints);

  const wind = new THREE.Vector3();
  scene.userData.vfxWind = wind;
  let target = 1;
  let intensity = 1;
  let clock = 0;
  let gust = 0;
  let gustClock = 0;

  function update(dt, t) {
    dt = Math.min(Math.max(dt, 0), 0.1);
    clock = t ?? clock + dt;
    intensity += (target - intensity) * (1 - Math.exp(-dt * 1.6));
    if (Math.abs(target - intensity) < 0.002) intensity = target;
    const showing = intensity > 0.004;
    for (const mesh of meshes) mesh.visible = showing;
    if (!showing) {
      wind.set(0, 0, 0);
      return;
    }

    lighting.update(camera, dt, clock);
    gustClock += dt;
    gust = gustAt(gustClock) * (reducedMotion ? 0.25 : 1);
    const angle = windAngle + Math.sin(gustClock * 0.11) * 0.35 + gust * 0.12;
    const speed = (0.55 + gust * 2.3) * (0.5 + 0.5 * intensity);
    wind.set(Math.cos(angle) * speed, 0, Math.sin(angle) * speed);

    const fall = 8.2 * (0.82 + 0.18 * intensity) * (1 + gust * 0.12);
    const carry = 0.55 + speed * 0.22;
    uniforms.uVel.value.set(wind.x * carry, -fall, wind.z * carry);
    uniforms.uFall.value += fall * dt;
    uniforms.uDrift.value.x += wind.x * carry * dt;
    uniforms.uDrift.value.y += wind.z * carry * dt;
    uniforms.uTime.value = clock;

    camera.getWorldDirection(_forward);
    _eye.setFromMatrixPosition(camera.matrixWorld);
    _forward.y = 0;
    if (_forward.lengthSq() < 1e-4) _forward.set(0, 0, -1);
    _forward.normalize();
    const box = uniforms.uBox.value;
    uniforms.uAnchor.value.set(
      _eye.x + _forward.x * box.z * 0.3,
      Math.max(groundY + box.y * 0.5 - 0.5, _eye.y + box.y * 0.2),
      _eye.z + _forward.z * box.z * 0.3,
    );

    const density = Math.min(1, intensity * (0.86 + gust * 0.14));
    uniforms.uDensity.value = density;
    rain.geometry.instanceCount = Math.ceil(rain.userData.total * density);
    rings.geometry.instanceCount = Math.ceil(rings.userData.total * density);
    crowns.geometry.instanceCount = rings.geometry.instanceCount;
    uniforms.uDrip.value = Math.min(1, intensity * 1.15);
    uniforms.uMist.value = mistAmount * (0.3 + 0.7 * intensity + gust * 0.12);
  }

  return {
    update,
    wind,
    get gust() {
      return gust;
    },
    get intensity() {
      return intensity;
    },
    setIntensity(value) {
      target = Math.min(1, Math.max(0, value));
    },
    setShelter,
    setDripPoints,
    setLights(list) {
      lighting.setLights(list);
    },
    setGain(value) {
      uniforms.uGain.value = value;
    },
    dispose() {
      if (scene.userData.vfxWind === wind) delete scene.userData.vfxWind;
      for (const mesh of meshes) scene.remove(mesh);
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      for (const mesh of dripLayers) mesh.geometry.dispose();
      meshes.length = 0;
      dripLayers = [];
      lighting.release();
      releaseNoise();
    },
  };
}
