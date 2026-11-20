import * as THREE from "three";

export const NOISE_GLSL = /* glsl */ `
precision highp sampler3D;
uniform sampler3D tNoise;
vec4 tn(vec3 p) { return texture(tNoise, p) * 2. - 1.; }
float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
vec2 h21(float p) {
  vec3 p3 = fract(vec3(p) * vec3(.1031, .1030, .0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
`;

const SIZE = 32;
let texture = null;
let refs = 0;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lattice(period, random) {
  const values = new Float32Array(period * period * period);
  for (let i = 0; i < values.length; i++) values[i] = random();
  return values;
}

function sample(values, period, x, y, z) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  let fx = x - x0;
  let fy = y - y0;
  let fz = z - z0;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  fz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const at = (i, j, k) =>
    values[
      (((z0 + k) % period) * period + ((y0 + j) % period)) * period +
        ((x0 + i) % period)
    ];
  const lerp = (a, b, t) => a + (b - a) * t;
  return lerp(
    lerp(lerp(at(0, 0, 0), at(1, 0, 0), fx), lerp(at(0, 1, 0), at(1, 1, 0), fx), fy),
    lerp(lerp(at(0, 0, 1), at(1, 0, 1), fx), lerp(at(0, 1, 1), at(1, 1, 1), fx), fy),
    fz,
  );
}

function bake() {
  const data = new Uint8Array(SIZE * SIZE * SIZE * 4);
  for (let channel = 0; channel < 4; channel++) {
    const random = mulberry32(977 + channel * 131);
    const coarse = lattice(4, random);
    const fine = lattice(8, random);
    for (let z = 0; z < SIZE; z++)
      for (let y = 0; y < SIZE; y++)
        for (let x = 0; x < SIZE; x++) {
          const u = (x + 0.5) / SIZE;
          const v = (y + 0.5) / SIZE;
          const w = (z + 0.5) / SIZE;
          const value =
            sample(coarse, 4, u * 4, v * 4, w * 4) * 0.64 +
            sample(fine, 8, u * 8, v * 8, w * 8) * 0.36;
          data[((z * SIZE + y) * SIZE + x) * 4 + channel] = Math.max(
            0,
            Math.min(255, Math.round(value * 255)),
          );
        }
  }
  const baked = new THREE.Data3DTexture(data, SIZE, SIZE, SIZE);
  baked.format = THREE.RGBAFormat;
  baked.type = THREE.UnsignedByteType;
  baked.minFilter = THREE.LinearFilter;
  baked.magFilter = THREE.LinearFilter;
  baked.wrapS = baked.wrapT = baked.wrapR = THREE.RepeatWrapping;
  baked.unpackAlignment = 1;
  baked.needsUpdate = true;
  return baked;
}

export function acquireNoise() {
  if (!texture) texture = bake();
  refs += 1;
  return texture;
}

export function releaseNoise() {
  refs -= 1;
  if (refs <= 0 && texture) {
    texture.dispose();
    texture = null;
    refs = 0;
  }
}
