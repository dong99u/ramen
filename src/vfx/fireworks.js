import * as THREE from "three";
import { FIELD, SHOW, presetById } from "../../shared/fireworks.js";

/**
 * The sparks of the fireworks: one pool of points per page, sized by the
 * quality tier at the start of the visit like the rain. A spark is written
 * once, when its burst is planned, and from then on the vertex shader alone
 * moves it (drag, gravity, fade), so a frame costs one uniform and a burst
 * costs a few hundred slots of the pool, never an allocation. The oldest
 * slots are taken first; on a busy finale the oldest sparks go out early.
 */
export const SPARKS = { low: 2200, medium: 4800, high: 9000 };
/** The share of a preset's sparks a burst gets on each tier, and the most sparks a label is drawn with. */
const SHARE = { low: 0.45, medium: 0.75, high: 1 };
const LABEL_MOST = { low: 200, medium: 280, high: 400 };
/** Sparks of a rocket's trail, and seconds each glows. */
const TRAIL = { count: 14, life: 0.55 };
/** A label's sparks: how fast they settle into the letters (1/s), how long they hold, how big. */
const LABEL = { settle: 2.6, life: 3.8, size: 0.55, fall: 0.3, width: 2.6, color: "#fff1c9" };
/** How long a burst lights the alley, s, and the most bursts that light it at once. */
const FLASH = { seconds: 0.9, most: 6 };

const VERTEX = /* glsl */ `
uniform float uTime;
uniform float uScale;
attribute vec3 aVel;
attribute vec4 aTime;
attribute vec4 aTint;
attribute float aTwinkle;
varying vec4 vTint;

void main() {
  float age = uTime - aTime.x;
  if (age < 0. || age > aTime.y) {
    gl_Position = vec4(2., 2., 2., 1.);
    gl_PointSize = 0.;
    vTint = vec4(0.);
    return;
  }
  float k = aTime.z;
  float travel = k > 0. ? (1. - exp(-k * age)) / k : age;
  vec3 p = position + aVel * travel;
  p.y -= .5 * aTime.w * age * age;
  float u = age / aTime.y;
  float fade = (1. - u) * (1. - .5 * u);
  float hot = 1. + 2.2 * exp(-age * 8.);
  float glitter = aTwinkle > 0. ? .25 + .75 * step(.5, fract(sin(floor(age * aTwinkle) * 91.7 + aTime.x * 37.3) * 43758.5)) : 1.;
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.5, aTint.w * uScale * (.55 + .45 * (1. - u)) / max(-mv.z, 1.));
  vTint = vec4(aTint.rgb * hot, fade * glitter);
}
`;

const FRAGMENT = /* glsl */ `
varying vec4 vTint;

void main() {
  float r = length(gl_PointCoord - .5) * 2.;
  float a = 1. - smoothstep(0., 1., r);
  gl_FragColor = vec4(vTint.rgb * a * a * vTint.a * 1.6, 1.);
}
`;

const tmp = new THREE.Vector3();
const dir = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const color = new THREE.Color();
const buffer = new THREE.Vector2();

/** Seeded numbers for one burst, so the same burst looks the same on every page. */
function numbers(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A direction on the unit sphere, into `out`. */
function onSphere(next, out) {
  const y = next() * 2 - 1;
  const r = Math.sqrt(1 - y * y);
  const a = next() * Math.PI * 2;
  return out.set(Math.cos(a) * r, y, Math.sin(a) * r);
}

/** The points of a label's letters, [x, y] pairs in -0.5..0.5 of its width, read once from a canvas and kept. */
function labelPoints(text, most, cache) {
  const key = text + "|" + most;
  if (cache.has(key)) return cache.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = 220;
  canvas.height = 48;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.font = '700 36px "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillStyle = "#fff";
  pen.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
  // The coarsest even grid that still draws the letters within `most` sparks: a grid keeps the strokes, picking at random blurs them.
  let lit = [];
  for (let step = 2; step <= 6; step += 1) {
    lit = [];
    for (let y = 0; y < canvas.height; y += step)
      for (let x = 0; x < canvas.width; x += step) if (data[(y * canvas.width + x) * 4 + 3] > 120) lit.push(x, y);
    if (lit.length / 2 <= most) break;
  }
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < lit.length; i += 2) {
    minX = Math.min(minX, lit[i]);
    maxX = Math.max(maxX, lit[i]);
  }
  const width = Math.max(1, maxX - minX);
  const kept = new Float32Array(Math.min(lit.length, most * 2));
  for (let i = 0; i < kept.length; i += 2) {
    kept[i] = (lit[i] - (minX + maxX) / 2) / width;
    kept[i + 1] = -(lit[i + 1] - canvas.height / 2) / width;
  }
  cache.set(key, kept);
  return kept;
}

/**
 * scene, quality   where the sparks go and the tier of the visit
 * moon             the scene's directional light, which a burst tints and swings toward itself
 * epoch            the server ms that is 0 on the sparks' clock
 */
export function createFireworkSky({ scene, quality = "high", moon = null, epoch = 0 }) {
  const size = SPARKS[quality] ?? SPARKS.high;
  const share = SHARE[quality] ?? 1;
  const labelMost = LABEL_MOST[quality] ?? LABEL_MOST.high;
  const origin = new Float32Array(size * 3);
  const vel = new Float32Array(size * 3);
  const time = new Float32Array(size * 4).fill(-1);
  const tint = new Float32Array(size * 4);
  const twinkle = new Float32Array(size);
  const geometry = new THREE.BufferGeometry();
  const attributes = {
    position: new THREE.BufferAttribute(origin, 3),
    aVel: new THREE.BufferAttribute(vel, 3),
    aTime: new THREE.BufferAttribute(time, 4),
    aTint: new THREE.BufferAttribute(tint, 4),
    aTwinkle: new THREE.BufferAttribute(twinkle, 1),
  };
  for (const [name, attribute] of Object.entries(attributes)) {
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
  }
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 30, 35), 80);
  const uniforms = { uTime: { value: -1000 }, uScale: { value: 800 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const points = new THREE.Points(geometry, material);
  points.name = "vfx_fireworks";
  points.frustumCulled = false;
  points.renderOrder = 2;
  points.onBeforeRender = (renderer, _scene, camera) => {
    if (!camera.isPerspectiveCamera) return;
    renderer.getDrawingBufferSize(buffer);
    uniforms.uScale.value = buffer.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5));
  };
  scene.add(points);

  let head = 0;
  let written = 0;
  /** The sparks' clock (s) after which none written so far still burns: the pool is not drawn past it. */
  let liveUntil = -Infinity;
  const labels = new Map();
  /** The bursts lighting the alley now: a fixed ring of { at, r, g, b, x, y, z, power }. */
  const flashes = Array.from({ length: FLASH.most }, () => ({ at: -Infinity, r: 0, g: 0, b: 0, x: 0, y: 0, z: 0, power: 0 }));
  let flashNext = 0;
  const moonBase = moon && { color: moon.color.clone(), intensity: moon.intensity, position: moon.position.clone() };
  const lit = { r: 0, g: 0, b: 0, power: 0 };

  const seconds = (ms) => (ms - epoch) / 1000;

  const list = Object.values(attributes);
  function upload(first, count) {
    for (const attribute of list) {
      attribute.addUpdateRange(first * attribute.itemSize, count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  /** The next `n` slots of the pool, oldest first; marks them for upload. */
  function take(n) {
    const start = head;
    head = (head + n) % size;
    written += n;
    if (start + n <= size) upload(start, n);
    else {
      upload(start, size - start);
      upload(0, n - (size - start));
    }
    return start;
  }

  function spark(slot, x, y, z, vx, vy, vz, born, life, drag, fall, hex, sparkSize, glitter = 0) {
    const i = slot % size;
    origin[i * 3] = x;
    origin[i * 3 + 1] = y;
    origin[i * 3 + 2] = z;
    vel[i * 3] = vx;
    vel[i * 3 + 1] = vy;
    vel[i * 3 + 2] = vz;
    time[i * 4] = born;
    time[i * 4 + 1] = life;
    time[i * 4 + 2] = drag;
    time[i * 4 + 3] = fall;
    color.set(hex);
    tint[i * 4] = color.r;
    tint[i * 4 + 1] = color.g;
    tint[i * 4 + 2] = color.b;
    tint[i * 4 + 3] = sparkSize;
    twinkle[i] = glitter;
  }

  /** A rocket from the roofs at `launchX` to the burst, its head and its trail. */
  function rocket(burst, born, rise) {
    const ox = burst.launchX;
    const oy = FIELD.groundY;
    const oz = burst.z + 2;
    const k = 1.3;
    const reach = (1 - Math.exp(-k * rise)) / k;
    const vx = (burst.x - ox) / reach;
    const vy = (burst.y - oy) / reach;
    const vz = (burst.z - oz) / reach;
    const slot = take(1 + TRAIL.count);
    spark(slot, ox, oy, oz, vx, vy, vz, born, rise, k, 0, "#ffd9a8", 0.5);
    const next = numbers(burst.seed ^ 0x51ed);
    for (let n = 1; n <= TRAIL.count; n += 1) {
      const t = (rise * n) / (TRAIL.count + 1);
      const along = (1 - Math.exp(-k * t)) / k;
      spark(slot + n, ox + vx * along, oy + vy * along, oz + vz * along, (next() - 0.5) * 0.6, -0.4 - next() * 0.4, (next() - 0.5) * 0.6, born + t, TRAIL.life, 2, 1.5, "#ff9a4a", 0.26);
    }
  }

  /** The sparks of a burst of `preset` at `born` (s); a flat shape lies in the plane of `facing`'s right and up. */
  function bloom(burst, preset, born, facing) {
    const count = Math.max(24, Math.round(preset.count * share * (burst.size / 8)));
    const next = numbers(burst.seed);
    const slot = take(count);
    const willow = preset.shape === "willow";
    const drag = willow ? 1.5 : preset.speed / burst.size;
    const fall = willow ? 3.6 : 2.4;
    const glitter = preset.shape === "crackle" ? 16 : willow ? 7 : 0;
    right.copy(facing.right);
    up.copy(facing.up);
    // A ring's plane leans by a seeded angle; a heart stands facing the camera.
    const tilt = next() * 0.9 - 0.45;
    for (let n = 0; n < count; n += 1) {
      let speed = preset.speed * (0.82 + next() * 0.22);
      let hex = preset.colors[next() < 0.72 ? 0 : 1];
      if (preset.shape === "ring") {
        const a = (n / count) * Math.PI * 2;
        dir.copy(right).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a) * Math.cos(tilt));
        dir.z += Math.sin(a) * Math.sin(tilt);
        speed = preset.speed * (0.97 + next() * 0.06);
      } else if (preset.shape === "heart") {
        const a = (n / count) * Math.PI * 2;
        const hx = 16 * Math.sin(a) ** 3;
        const hy = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
        dir.copy(right).multiplyScalar(hx / 17).addScaledVector(up, hy / 17 + 0.15);
        speed = preset.speed * (0.98 + next() * 0.04);
      } else {
        onSphere(next, dir);
        // Peonies keep a slower core of the second colour.
        if (preset.shape === "peony" && n % 4 === 0) {
          speed *= 0.5;
          hex = preset.colors[1];
        }
      }
      const life = preset.life * (0.8 + next() * 0.35);
      spark(slot + n, burst.x, burst.y, burst.z, dir.x * speed, dir.y * speed, dir.z * speed, born, life, drag, fall, hex, willow ? 0.6 : 0.55, glitter);
    }
  }

  /** A label written in sparks across the burst, in the plane `facing` looks at. */
  function letters(burst, text, born, facing) {
    const shape = labelPoints(text, labelMost, labels);
    const count = shape.length / 2;
    const slot = take(count);
    const width = burst.size * LABEL.width;
    const next = numbers(burst.seed ^ 0x7a3);
    for (let n = 0; n < count; n += 1) {
      // Each spark flies out to its place in the letters and slows to a stop there.
      dir.copy(facing.right).multiplyScalar(shape[n * 2] * width).addScaledVector(facing.up, shape[n * 2 + 1] * width).multiplyScalar(LABEL.settle);
      spark(slot + n, burst.x, burst.y, burst.z, dir.x, dir.y, dir.z, born + next() * 0.08, LABEL.life, LABEL.settle, LABEL.fall, LABEL.color, LABEL.size, 0);
    }
  }

  return {
    /**
     * Plans a burst: { at, x, y, z, size, launchX, preset, label?, seed }
     * with `at` the server ms it bursts. The rocket goes up `SHOW.riseMs`
     * before. `facing` is { right, up } of this page's camera, so a heart
     * and a label face it. Light and sound are the caller's (`flash`).
     */
    burst(burst, facing) {
      const preset = presetById[burst.preset];
      if (!preset) return;
      const born = seconds(burst.at);
      const rise = SHOW.riseMs / 1000;
      liveUntil = Math.max(liveUntil, born + preset.life * 1.15 + LABEL.life);
      rocket(burst, born - rise, rise);
      bloom(burst, preset, born, facing);
      if (burst.label) letters(burst, burst.label, born + 0.05, facing);
      const flash = flashes[flashNext];
      flashNext = (flashNext + 1) % FLASH.most;
      color.set(preset.colors[0]);
      Object.assign(flash, { at: born, r: color.r, g: color.g, b: color.b, x: burst.x, y: burst.y, z: burst.z, power: burst.size / 8 });
    },
    /** Brings the sparks and the light of the bursts to `now` (server ms). */
    update(now) {
      const t = seconds(now);
      uniforms.uTime.value = t;
      points.visible = t < liveUntil;
      lit.r = lit.g = lit.b = lit.power = 0;
      let lead = null;
      let leadPower = 0;
      for (const flash of flashes) {
        const age = t - flash.at;
        if (age < 0 || age > FLASH.seconds) continue;
        const power = flash.power * Math.exp(-age * 5) * (age < 0.04 ? age / 0.04 : 1);
        lit.r += flash.r * power;
        lit.g += flash.g * power;
        lit.b += flash.b * power;
        lit.power += power;
        if (power > leadPower) {
          leadPower = power;
          lead = flash;
        }
      }
      if (!moonBase) return;
      if (!lead) {
        moon.color.copy(moonBase.color);
        moon.intensity = moonBase.intensity;
        moon.position.copy(moonBase.position);
        return;
      }
      const mix = Math.min(1, lit.power * 1.2);
      moon.color.setRGB(lit.r / lit.power, lit.g / lit.power, lit.b / lit.power).lerp(moonBase.color, 1 - mix);
      moon.intensity = moonBase.intensity + 4.5 * Math.min(1.5, lit.power);
      moon.position.set(lead.x, lead.y, lead.z);
    },
    /** What is drawn, for the test: sparks written so far and how many of the pool's slots burn at `now`. */
    describe(now) {
      const t = seconds(now);
      let burning = 0;
      for (let i = 0; i < size; i += 1) {
        const age = t - time[i * 4];
        if (age >= 0 && age <= time[i * 4 + 1]) burning += 1;
      }
      return { pool: size, written, burning, light: Math.round(lit.power * 100) / 100 };
    },
    dispose() {
      scene.remove(points);
      geometry.dispose();
      material.dispose();
      if (moonBase) {
        moon.color.copy(moonBase.color);
        moon.intensity = moonBase.intensity;
        moon.position.copy(moonBase.position);
      }
    },
  };
}
