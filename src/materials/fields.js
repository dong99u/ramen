import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  RepeatWrapping,
  ShaderMaterial,
  UnsignedByteType,
  WebGLRenderTarget,
} from "three";

const QUAD_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}`;

export function createQuad() {
  const geometry = new PlaneGeometry(2, 2);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mesh = new Mesh(geometry);
  mesh.frustumCulled = false;
  return {
    render(renderer, material, target) {
      const previous = renderer.getRenderTarget();
      const autoClear = renderer.autoClear;
      mesh.material = material;
      renderer.autoClear = true;
      renderer.setRenderTarget(target);
      renderer.render(mesh, camera);
      renderer.setRenderTarget(previous);
      renderer.autoClear = autoClear;
    },
    dispose() {
      geometry.dispose();
    },
  };
}

const FIELD_FRAGMENT = /* glsl */ `
varying vec2 vUv;
vec2 hash2( vec2 p ) {
  p = vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) );
  return fract( sin( p ) * 43758.5453123 ) * 2.0 - 1.0;
}
float pnoise( vec2 x, float period ) {
  vec2 p = floor( x ), w = fract( x ), u = w * w * w * ( w * ( w * 6.0 - 15.0 ) + 10.0 );
  float a = dot( hash2( mod( p, period ) ), w );
  float b = dot( hash2( mod( p + vec2( 1, 0 ), period ) ), w - vec2( 1, 0 ) );
  float c = dot( hash2( mod( p + vec2( 0, 1 ), period ) ), w - vec2( 0, 1 ) );
  float d = dot( hash2( mod( p + vec2( 1, 1 ), period ) ), w - vec2( 1, 1 ) );
  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y ) * 0.70 + 0.5;
}
void main() {
  vec2 p = vUv * 64.0;
  float n = pnoise( p, 64.0 );
  float f = n * 0.60 + pnoise( p * 2.0 + 9.0, 128.0 ) * 0.27 + pnoise( p * 4.0 + 27.0, 256.0 ) * 0.13;
  gl_FragColor = vec4( n, f, pnoise( p + vec2( 31.7, 11.9 ), 64.0 ), 1.0 );
}`;

function cpuField(size) {
  const cells = 64;
  const grad = new Float32Array(cells * cells * 4);
  let seed = 1337;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 8) / 16777216;
  };
  for (let i = 0; i < grad.length; i++) grad[i] = rand() * 2 - 1;
  const fade = (w) => w * w * w * (w * (w * 6 - 15) + 10);
  const noise = (x, y, o) => {
    const px = Math.floor(x);
    const py = Math.floor(y);
    const wx = x - px;
    const wy = y - py;
    const at = (ix, iy, dx, dy) => {
      const k = ((((iy % cells) + cells) % cells) * cells + (((ix % cells) + cells) % cells)) * 4 + o;
      return grad[k] * dx + grad[k + 1] * dy;
    };
    const ux = fade(wx);
    const uy = fade(wy);
    const a = at(px, py, wx, wy);
    const b = at(px + 1, py, wx - 1, wy);
    const c = at(px, py + 1, wx, wy - 1);
    const d = at(px + 1, py + 1, wx - 1, wy - 1);
    return (a + (b - a) * ux + (c - a + (a - b + d - c) * ux) * uy) * 0.7 + 0.5;
  };
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * cells;
      const v = (y / size) * cells;
      const n = noise(u, v, 0);
      const i = (y * size + x) * 4;
      data[i] = n * 255;
      data[i + 1] = (n * 0.72 + noise(u + 17, v + 5, 2) * 0.28) * 255;
      data[i + 2] = noise(u + 31.7, v + 11.9, 2) * 255;
      data[i + 3] = 255;
    }
  }
  return data;
}

function tileTexture(data, size, anisotropy) {
  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = NoColorSpace;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

/** The one periodic noise field every procedural surface reads. */
export function createNoiseField({ renderer, quad, size, anisotropy }) {
  if (!renderer || !renderer.isWebGLRenderer) {
    const texture = tileTexture(cpuField(256), 256, 1);
    return { texture, dispose: () => texture.dispose() };
  }
  const target = new WebGLRenderTarget(size, size, {
    type: UnsignedByteType,
    depthBuffer: false,
    stencilBuffer: false,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: true,
    wrapS: RepeatWrapping,
    wrapT: RepeatWrapping,
  });
  target.texture.colorSpace = NoColorSpace;
  target.texture.anisotropy = anisotropy;
  const bake = new ShaderMaterial({
    vertexShader: QUAD_VERTEX,
    fragmentShader: FIELD_FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  const rebake = () => quad.render(renderer, bake, target);
  rebake();
  return {
    texture: target.texture,
    rebake,
    dispose() {
      target.dispose();
      bake.dispose();
    },
  };
}

const RIPPLE_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uRain;
varying vec2 vUv;
vec2 hash2( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.xx + p3.yz ) * p3.zy );
}
vec3 rings( vec2 uv, float cells, float seed, float speed ) {
  vec2 p = uv * cells, id = floor( p ), f = fract( p );
  vec3 acc = vec3( 0.0 );
  for ( int j = -1; j <= 1; j++ ) for ( int i = -1; i <= 1; i++ ) {
    vec2 g = vec2( float( i ), float( j ) );
    vec2 cid = mod( id + g, cells );
    vec2 h = hash2( cid + seed );
    float clock = uTime * speed * ( 0.7 + h.x * 0.6 ) + h.y * 9.0;
    float t = fract( clock );
    vec2 r = hash2( cid + seed + floor( clock ) * 1.37 );
    float alive = step( r.x, uRain * 0.72 );
    vec2 d = f - ( g + 0.5 + ( r - 0.5 ) * 0.84 );
    float dist = length( d );
    float w = ( dist - t * 0.92 ) * 30.0;
    float env = exp( - w * w * 0.16 ) * ( 1.0 - t ) * ( 1.0 - t ) * smoothstep( 0.0, 0.07, t ) * alive;
    acc.xy += d / max( dist, 1e-4 ) * sin( w ) * env;
    acc.z += cos( w ) * env;
  }
  return acc;
}
void main() {
  vec3 n = rings( vUv, 5.0, 1.1, 0.80 ) * 0.75
         + rings( vUv + 0.37, 9.0, 5.3, 1.05 ) * 0.7
         + rings( vUv + 0.71, 15.0, 9.7, 1.45 ) * 0.5;
  gl_FragColor = vec4( clamp( n * 0.3 + 0.5, 0.0, 1.0 ), 1.0 );
}`;

/** Tiling raindrop rings, redrawn each frame into a small target. */
export function createRippleField({ renderer, quad, size }) {
  if (!renderer || !renderer.isWebGLRenderer) {
    const texture = tileTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    return { texture, update() {}, dispose: () => texture.dispose() };
  }
  const target = new WebGLRenderTarget(size, size, {
    type: UnsignedByteType,
    depthBuffer: false,
    stencilBuffer: false,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: true,
    wrapS: RepeatWrapping,
    wrapT: RepeatWrapping,
  });
  target.texture.colorSpace = NoColorSpace;
  const material = new ShaderMaterial({
    vertexShader: QUAD_VERTEX,
    fragmentShader: RIPPLE_FRAGMENT,
    uniforms: { uTime: { value: 0 }, uRain: { value: 1 } },
    depthTest: false,
    depthWrite: false,
  });
  return {
    texture: target.texture,
    update(time, rain) {
      material.uniforms.uTime.value = time % 3600;
      material.uniforms.uRain.value = rain;
      quad.render(renderer, material, target);
    },
    dispose() {
      target.dispose();
      material.dispose();
    },
  };
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const WEAVES = {
  plain: { threads: 16, over: (a, b) => ((a + b) & 1) === 1, twist: 0.12, slope: 0.55 },
  twill: { threads: 24, over: (a, b) => (a + b) % 3 < 2, twist: 0.1, slope: 0.6 },
  terry: { threads: 16, over: (a, b) => ((a + b) & 1) === 1, twist: 0.3, slope: 0.85 },
  knit: { threads: 12, twist: 0.12, slope: 0.7 },
};

function weaveHeights(kind, size) {
  const spec = WEAVES[kind];
  const n = spec.threads;
  const random = rng(kind.length * 7919 + n);
  const warpW = [];
  const warpT = [];
  const weftW = [];
  const weftT = [];
  for (let i = 0; i < n; i++) {
    warpW.push(0.8 + random() * 0.17);
    weftW.push(0.8 + random() * 0.17);
    warpT.push(random());
    weftT.push(random());
  }
  const wrap = (i) => ((i % n) + n) % n;
  const height = new Float32Array(size * size);
  const tone = new Float32Array(size * size);
  const tau = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * n;
      const v = ((y + 0.5) / size) * n;
      const a = Math.floor(u);
      const b = Math.floor(v);
      const fu = u - a - 0.5;
      const fv = v - b - 0.5;
      const k = y * size + x;
      if (kind === "knit") {
        const lean = Math.abs(fu) * 1.6;
        let d = v - lean;
        d = d - Math.floor(d) - 0.5;
        const yarn = Math.sqrt(Math.max(0, 1 - (d / 0.36) ** 2));
        const across = 0.5 + 0.5 * Math.sin(Math.PI * Math.abs(fu) * 2);
        height[k] =
          yarn * across * (1 + spec.twist * Math.sin(tau * (5 * v + 3 * Math.abs(fu))));
        tone[k] = warpT[wrap(a)] * 0.5 + 0.25 + (weftT[wrap(b)] - 0.5) * 0.3;
        continue;
      }
      const state = (ia, ib) => (spec.over(wrap(ia), wrap(ib)) ? 1 : -1);
      const pw = Math.sqrt(Math.max(0, 1 - (fu / (0.5 * warpW[a])) ** 2));
      const pf = Math.sqrt(Math.max(0, 1 - (fv / (0.5 * weftW[b])) ** 2));
      const ew =
        state(a, b) +
        (state(a, b + (fv > 0 ? 1 : -1)) - state(a, b)) *
          0.5 *
          smooth(0.05, 0.5, Math.abs(fv));
      const ef =
        -state(a, b) +
        (state(a, b) - state(a + (fu > 0 ? 1 : -1), b)) *
          0.5 *
          smooth(0.05, 0.5, Math.abs(fu));
      const hw = pw * (0.55 + 0.45 * ew) + spec.twist * 0.22 * pw * Math.sin(tau * (5 * v + 1.3 * u));
      const hf = pf * (0.55 + 0.45 * ef) + spec.twist * 0.22 * pf * Math.sin(tau * (5 * u + 1.3 * v));
      height[k] = Math.max(hw, hf, 0);
      tone[k] = hw > hf ? warpT[a] : weftT[b];
      if (kind === "terry") {
        const loop = Math.sqrt(Math.max(0, 1 - (fu * fu + fv * fv) / 0.2));
        height[k] = Math.max(height[k] * 0.6, loop * (0.7 + 0.5 * warpT[wrap(a + b * 3)]));
      }
    }
  }
  return { height, tone, slope: spec.slope * (n / 16) };
}

/** Thread-level weave: RG slope, B height, A per-thread tone. */
export function createWeaveTexture(kind, anisotropy) {
  const size = 256;
  const { height, tone, slope } = weaveHeights(kind, size);
  const data = new Uint8Array(size * size * 4);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * slope * 8;
      const dy = (at(x, y + 1) - at(x, y - 1)) * slope * 8;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = (-dx * inv * 0.5 + 0.5) * 255;
      data[i + 1] = (-dy * inv * 0.5 + 0.5) * 255;
      data[i + 2] = Math.min(1, height[y * size + x]) * 255;
      data[i + 3] = tone[y * size + x] * 255;
    }
  }
  return tileTexture(data, size, anisotropy);
}

export const WEAVE_THREADS = Object.fromEntries(
  Object.entries(WEAVES).map(([kind, spec]) => [kind, spec.threads]),
);
