export const TIERS = {
  low: {
    pixelRatio: 1,
    phonePixelRatio: 1.25,
    msaa: 0,
    phoneMsaa: 2,
    bloomScale: 0.5,
    shadows: false,
    shadowSize: 0,
    lights: 4,
    propSize: 0.014,
    avatarFill: 1,
    anisotropy: 2,
    labelScale: 1.5,
  },
  medium: {
    pixelRatio: 1.5,
    phonePixelRatio: 1.5,
    msaa: 2,
    bloomScale: 1,
    shadows: true,
    shadowSize: 1024,
    shadowEvery: 2,
    lights: 8,
    propSize: 0.007,
    anisotropy: 4,
    labelScale: 2,
  },
  high: {
    pixelRatio: 2,
    phonePixelRatio: 2,
    msaa: 4,
    bloomScale: 1,
    shadows: true,
    shadowSize: 2048,
    shadowEvery: 1,
    lights: 12,
    anisotropy: 8,
    labelScale: 2,
  },
};

export const TIER_ORDER = ["low", "medium", "high"];

const STORE_KEY = "ramen-quality";

export function readChoice() {
  const fromUrl = new URLSearchParams(location.search).get("quality");
  if (fromUrl && (fromUrl === "auto" || TIERS[fromUrl])) return fromUrl;
  try {
    const stored = localStorage.getItem(STORE_KEY);
    if (stored === "auto" || TIERS[stored]) return stored;
  } catch {}
  return "auto";
}

export function storeChoice(choice) {
  try {
    localStorage.setItem(STORE_KEY, choice);
  } catch {}
}

export function isPhone() {
  return (
    matchMedia("(pointer: coarse)").matches &&
    Math.min(innerWidth, innerHeight) < 600
  );
}

export function guessTier(renderer) {
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return startTier({
    gpu: info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "",
    cores: navigator.hardwareConcurrency ?? 4,
    memory: navigator.deviceMemory ?? 4,
    phone: isPhone(),
  });
}

/**
 * The tier the boot benchmark starts from. It only ever steps down, and each
 * step builds the scene again (and on a computer downloads the models again),
 * so a guess that is too high is paid for in seconds of a full loading bar.
 * Phones and Intel graphics start on low: every one that visited between
 * 2026-11-21 and 11-23 began higher and was stepped down to low, at 12 to 54 s.
 */
export function startTier({ gpu, cores, memory, phone }) {
  if (/swiftshader|llvmpipe|software/i.test(gpu)) return "low";
  if (phone || /intel/i.test(gpu)) return "low";
  if (cores <= 4 || memory <= 2) return "medium";
  return "high";
}

/** Frame time in ms the tier must hold during the boot benchmark. */
const BUDGET = { high: 15, medium: 24 };

export function lowerTier(tier) {
  return TIER_ORDER[Math.max(0, TIER_ORDER.indexOf(tier) - 1)];
}

/**
 * Renders the assembled scene a few times at each candidate tier and steps down
 * until the median frame fits the budget. `apply(tier)` must resize the engine.
 */
export function benchmark({ start, apply, renderFrame, gl }) {
  let tier = start;
  const pixel = new Uint8Array(4);
  const report = [];
  for (;;) {
    apply(tier);
    const times = [];
    for (let i = 0; i < 9; i++) {
      const t0 = performance.now();
      renderFrame();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      times.push(performance.now() - t0);
    }
    times.splice(0, 3);
    times.sort((a, b) => a - b);
    const median = times[times.length >> 1];
    report.push({ tier, median: Math.round(median * 10) / 10 });
    if (tier === "low" || median <= BUDGET[tier]) break;
    tier = lowerTier(tier);
  }
  return { tier, report };
}

/**
 * Watches live frame times and asks for one step down after sustained trouble.
 * On the low tier it asks for "low" again, which the caller answers by giving
 * up anti-aliasing; `canTrim()` says whether that is still on.
 */
export function createGovernor({ onDrop, canTrim = () => false }) {
  let slow = 0;
  let grace = 6;
  return {
    reset() {
      slow = 0;
      grace = 6;
    },
    sample(dt, tier, auto) {
      if (!auto || document.hidden || (tier === "low" && !canTrim())) return;
      if (grace > 0) {
        grace -= dt;
        return;
      }
      const limit = tier === "high" ? 1 / 40 : 1 / 26;
      slow = dt > limit ? slow + dt : Math.max(0, slow - dt * 2);
      if (slow > 4) {
        slow = 0;
        grace = 8;
        onDrop(lowerTier(tier));
      }
    },
  };
}
