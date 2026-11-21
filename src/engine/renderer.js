import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { BLOOM, CLOSE_GRADE } from "../present/look.js";
import { TIERS, isPhone } from "./quality.js";

/**
 * Applies exposure and drops NaN, infinite and runaway pixels before the bloom
 * blur can spread them. Exposure comes first so the bloom threshold is judged
 * on what the guest will see, not on raw light levels.
 */
const GuardShader = {
  uniforms: { tDiffuse: { value: null }, exposure: { value: 1 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float exposure;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      bool bad = any(isnan(c)) || any(isinf(c));
      gl_FragColor = vec4(bad ? vec3(0.0) : clamp(c * exposure, 0.0, 24.0), 1.0);
    }`,
};

const METER = { width: 32, height: 18, every: 5 };
/**
 * Waiting for linked programs, in ms. A driver can report a program linked
 * while it is still building the pipeline behind it, and the first draw then
 * stalls anyway, so after the last program reports ready the wait goes on for
 * `settle` plus as long again as the linking took. `patience` is the longest
 * to wait for a driver that never reports.
 */
const COMPILE = { settle: 500, patience: 5000 };

/**
 * Hands the exposed frame to the light meter before bloom is added. Bloom
 * from a lamp in view does not get darker when exposure drops, so metering
 * after it reads a darker exposure as a brighter scene and runs away.
 */
class MeterPass extends Pass {
  constructor(measure) {
    super();
    this.needsSwap = false;
    this.measure = measure;
  }

  render(renderer, writeBuffer, readBuffer) {
    this.measure(readBuffer.texture);
  }
}

/** Writes log2 luminance of the HDR frame into 8 bits so any device can read it back. */
const MeterShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      float sum = 0.0;
      for (int y = 0; y < 4; y++)
        for (int x = 0; x < 4; x++) {
          vec2 o = (vec2(float(x), float(y)) - 1.5) / vec2(128.0, 72.0);
          vec3 c = max(texture2D(tDiffuse, vUv + o).rgb, 0.0);
          sum += log2(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0002));
        }
      gl_FragColor = vec4(vec3((sum / 16.0 + 12.0) / 16.0), 1.0);
    }`,
};

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    saturation: { value: 1.02 },
    shadowTint: { value: new THREE.Vector3(0.012, 0.016, 0.042) },
    highlightTint: { value: new THREE.Vector3(1.04, 1.0, 0.93) },
    vignette: { value: 0.42 },
    aspect: { value: 1 },
    time: { value: 0 },
    fade: { value: 1 },
    closeUp: { value: 0 },
    closeGrade: { value: new THREE.Vector4(CLOSE_GRADE.saturation, CLOSE_GRADE.contrast, CLOSE_GRADE.toe, CLOSE_GRADE.vignette) },
    closeWarm: { value: new THREE.Vector3(...CLOSE_GRADE.warm) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float saturation, vignette, aspect, time, fade, closeUp;
    uniform vec3 shadowTint, highlightTint, closeWarm;
    uniform vec4 closeGrade;
    varying vec2 vUv;
    vec3 aces(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }
    float hash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    void main() {
      vec3 c = max(texture2D(tDiffuse, vUv).rgb, 0.0);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(l), c, mix(saturation, closeGrade.x, closeUp)), 0.0);
      c = aces(c);
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c += shadowTint * (1.0 - smoothstep(0.0, 0.4, lum)) * (1.0 - closeUp);
      c *= mix(vec3(1.0), highlightTint, smoothstep(0.35, 0.95, lum));
      c *= mix(vec3(1.0), closeWarm, closeUp * smoothstep(0.03, 0.3, lum) * (1.0 - smoothstep(0.55, 0.95, lum)));
      vec2 q = (vUv - 0.5) * vec2(min(aspect, 1.6), 1.0);
      float v = smoothstep(1.02, 0.28, length(q));
      c *= mix(1.0 - mix(vignette, closeGrade.w, closeUp), 1.0, v) * fade;
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      if (closeUp > 0.0) {
        vec3 e = clamp(c, 0.0, 1.0);
        vec3 s = e * e * (3.0 - 2.0 * e);
        e = mix(e, s, closeGrade.y);
        e = mix(e, e * e * (2.0 - e), closeGrade.z * (1.0 - smoothstep(0.0, 0.35, e)));
        c = mix(c, e, closeUp);
      }
      c += (hash(gl_FragCoord.xy + fract(time) * 61.0) - 0.5) * (1.6 / 255.0);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

/**
 * The renderer, the two scenes and the post chain. `onContext(lost)` is called
 * with true when the browser takes the GL context away and with false once
 * three.js has it back.
 */
export function createEngine(canvas, { onContext, keepFrame = false } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    stencil: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: keepFrame,
  });
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  renderer.setClearColor(0x05070d, 1);
  canvas.addEventListener("webglcontextlost", () => onContext?.(true));
  canvas.addEventListener("webglcontextrestored", () => onContext?.(false));

  const scene = new THREE.Scene();
  const overlay = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.08, 140);
  camera.rotation.order = "YXZ";
  scene.add(camera);

  let tierName = "high";
  let tier = TIERS.high;
  let lean = false;
  let sampleCount = 0;
  let composer;
  let bloom;
  let guard;
  let final;
  let exposure = 1;
  let closeUp = 0;
  let ratio = 1;
  let width = 0;
  let height = 0;
  let frame = { calls: 0, triangles: 0 };
  const meterTarget = new THREE.WebGLRenderTarget(METER.width, METER.height, {
    depthBuffer: false,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });
  const meterQuad = new FullScreenQuad(new THREE.ShaderMaterial(MeterShader));
  const meterPixels = new Uint8Array(METER.width * METER.height * 4);
  let meterTick = 0;
  let meterBusy = false;
  let meterExposure = 1;
  let luminance = 0.05;

  function readMeter() {
    let sum = 0;
    let weight = 0;
    for (let y = 0; y < METER.height; y++)
      for (let x = 0; x < METER.width; x++) {
        const u = (x + 0.5) / METER.width - 0.5;
        const v = (y + 0.5) / METER.height - 0.5;
        const w = 1 - Math.min(0.75, (u * u + v * v) * 2.6);
        sum += ((meterPixels[(y * METER.width + x) * 4] / 255) * 16 - 12) * w;
        weight += w;
      }
    luminance = 2 ** (sum / weight) / Math.max(meterExposure, 1e-3);
  }

  function meter(source) {
    if (meterBusy || ++meterTick % METER.every) return;
    const previous = renderer.getRenderTarget();
    meterQuad.material.uniforms.tDiffuse.value = source;
    renderer.setRenderTarget(meterTarget);
    meterQuad.render(renderer);
    renderer.setRenderTarget(previous);
    meterBusy = true;
    meterExposure = exposure;
    renderer
      .readRenderTargetPixelsAsync(meterTarget, 0, 0, METER.width, METER.height, meterPixels)
      .then(readMeter)
      .catch(() => {})
      .finally(() => {
        meterBusy = false;
      });
  }

  function samples() {
    if (lean) return 0;
    return isPhone() ? (tier.phoneMsaa ?? tier.msaa) : tier.msaa;
  }

  function effectiveRatio() {
    const cap = isPhone() ? tier.phonePixelRatio : tier.pixelRatio;
    return Math.min(window.devicePixelRatio || 1, cap);
  }

  function buildComposer() {
    composer?.dispose();
    bloom?.dispose();
    sampleCount = samples();
    const target = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      samples: sampleCount,
      depthBuffer: true,
    });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    guard = new ShaderPass(GuardShader);
    guard.uniforms.exposure.value = exposure;
    composer.addPass(guard);
    composer.addPass(new MeterPass(meter));
    bloom = new UnrealBloomPass(
      new THREE.Vector2(4, 4),
      BLOOM.strength,
      BLOOM.radius,
      BLOOM.threshold,
    );
    const setSize = bloom.setSize.bind(bloom);
    bloom.setSize = (w, h) =>
      setSize(
        Math.max(2, w * tier.bloomScale),
        Math.max(2, h * tier.bloomScale),
      );
    composer.addPass(bloom);
    final = new ShaderPass(FinalShader);
    final.uniforms.closeUp.value = closeUp;
    composer.addPass(final);
  }

  function resize(force = false) {
    const box = canvas.parentElement.getBoundingClientRect();
    const w = Math.round(box.width);
    const h = Math.round(box.height);
    const next = effectiveRatio();
    if (!w || !h) return;
    if (!force && w === width && h === height && next === ratio) return;
    width = w;
    height = h;
    ratio = next;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(ratio);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    final.uniforms.aspect.value = w / h;
  }

  function setTier(name) {
    tierName = name;
    tier = TIERS[name];
    lean = false;
    renderer.shadowMap.enabled = tier.shadows;
    renderer.shadowMap.needsUpdate = true;
    buildComposer();
    resize(true);
  }

  /**
   * Builds the shader programs `root` needs under the scene's lights, keyed the
   * way the composer draws them, and resolves once the driver has linked them.
   * Hidden objects are included, and `root` need not be in the scene.
   */
  function compile(root = scene) {
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(composer.renderTarget1);
    renderer.compile(root, camera, scene);
    renderer.setRenderTarget(previous);
    const started = performance.now();
    return new Promise((resolve) => {
      const poll = () => {
        const programs = renderer.info.programs ?? [];
        const waited = performance.now() - started;
        if (programs.every((program) => program.isReady()) || waited > COMPILE.patience)
          setTimeout(resolve, COMPILE.settle + waited);
        else setTimeout(poll, 10);
      };
      poll();
    });
  }

  /**
   * Links the programs tier `name` will draw with while the current tier keeps
   * drawing, so the switch itself does not stall a frame. `arrange(settings)`
   * puts the scene's lights in that tier's shape; it is called a second time
   * with the current settings to put them back.
   */
  function prepareTier(name, arrange) {
    const shadows = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = TIERS[name].shadows;
    arrange(TIERS[name]);
    const ready = compile();
    renderer.shadowMap.enabled = shadows;
    arrange(tier);
    return ready;
  }

  let resizeQueued = false;
  const observer = new ResizeObserver(() => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      resize();
    });
  });
  observer.observe(canvas.parentElement);
  let dprQuery;
  function watchDpr() {
    dprQuery?.removeEventListener("change", onDpr);
    dprQuery = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    dprQuery.addEventListener("change", onDpr);
  }
  function onDpr() {
    watchDpr();
    resize();
  }
  watchDpr();

  setTier("high");

  function begin() {
    renderer.info.reset();
  }

  function render(time = 0) {
    final.uniforms.time.value = time;
    composer.render();
    frame = {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    };
    if (overlay.children.length) {
      renderer.setRenderTarget(null);
      renderer.clearDepth();
      renderer.render(overlay, camera);
    }
  }

  return {
    renderer,
    scene,
    overlay,
    camera,
    canvas,
    begin,
    render,
    resize,
    setTier,
    compile,
    prepareTier,
    /** Drops anti-aliasing on the current tier, for a device that cannot hold even the low tier. */
    setLean() {
      lean = true;
      buildComposer();
      resize(true);
    },
    get antialiased() {
      return sampleCount > 0;
    },
    get tier() {
      return tierName;
    },
    get settings() {
      return tier;
    },
    get size() {
      return { width, height, ratio };
    },
    get exposure() {
      return exposure;
    },
    setExposure(value) {
      exposure = value;
      guard.uniforms.exposure.value = value;
    },
    /** How far the eating close-up's grade is in: 0 leaves the frame exactly as every other view grades it. */
    setCloseUp(value) {
      closeUp = value;
      final.uniforms.closeUp.value = value;
    },
    /** Centre-weighted geometric mean of the frame's scene luminance before exposure. */
    get luminance() {
      return luminance;
    },
    screenshot(time = 0, type = "image/jpeg", quality = 0.9) {
      begin();
      render(time);
      return canvas.toDataURL(type, quality);
    },
    /**
     * The scene as a picture of its own: one frame drawn at `scale` device
     * pixels per CSS pixel (never under what is on screen, and no more than
     * `most` pixels on the long side), without the name tags and bubbles of
     * the overlay, copied to a 2D canvas. The screen keeps its own resolution.
     */
    capture(time = 0, { scale = 2, most = 2560 } = {}) {
      const long = Math.max(width, height);
      const wanted = Math.max(ratio, Math.min(scale, most / long));
      const resized = wanted !== ratio;
      if (resized) {
        renderer.setPixelRatio(wanted);
        renderer.setSize(width, height, false);
        composer.setPixelRatio(wanted);
        composer.setSize(width, height);
      }
      begin();
      final.uniforms.time.value = time;
      composer.render();
      const picture = document.createElement("canvas");
      picture.width = canvas.width;
      picture.height = canvas.height;
      picture.getContext("2d").drawImage(canvas, 0, 0);
      if (resized) resize(true);
      return picture;
    },
    stats() {
      return {
        tier: tierName,
        pixelRatio: ratio,
        css: [width, height],
        buffer: [canvas.width, canvas.height],
        calls: frame.calls,
        triangles: frame.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs?.length ?? 0,
        msaa: sampleCount,
        luminance: Math.round(luminance * 1000) / 1000,
        exposure: Math.round(exposure * 100) / 100,
        shadows: tier.shadows,
      };
    },
    dispose() {
      observer.disconnect();
      dprQuery?.removeEventListener("change", onDpr);
      composer.dispose();
      bloom.dispose();
      meterTarget.dispose();
      meterQuad.dispose();
      renderer.dispose();
    },
  };
}
