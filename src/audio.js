const FILES = {
  rain: "rain.mp3",
  roof: "roof.mp3",
  boil: "boil.mp3",
  welcome: "welcome-ko.mp3",
  slurpA: "slurp-a.mp3",
  slurpB: "slurp-b.mp3",
  slurpC: "slurp-c.mp3",
  chopsticksA: "chopsticks-a.mp3",
  chopsticksB: "chopsticks-b.mp3",
  swallowA: "swallow-a.mp3",
  swallowB: "swallow-b.mp3",
};

const MIX = {
  street: { rain: 0.64, roof: 0, boil: 0 },
  menu: { rain: 0.1, roof: 0.43, boil: 0.055 },
  cooking: { rain: 0.09, roof: 0.38, boil: 0.53 },
  served: { rain: 0.09, roof: 0.39, boil: 0.075 },
  finished: { rain: 0.12, roof: 0.42, boil: 0.035 },
};

/** Call unlock() in a user gesture. It resolves false if sound cannot start. */
export function createAudio() {
  let context;
  let master;
  let ambience;
  let phase = "street";
  let muted = false;
  let disposed = false;
  let loading;
  let ready = false;
  let pendingWelcome = false;
  let lastBite = -Infinity;
  let lastSlurp = -1;
  let kitchenTimer;
  const buffers = new Map();
  const loops = new Map();
  const shots = new Map();
  const abort = new AbortController();
  const base = import.meta.env?.BASE_URL ?? "/";

  function fade(param, value, seconds = 0.45, when = context.currentTime) {
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(when);
    else param.cancelScheduledValues(when);
    param.setTargetAtTime(value, when, seconds / 3);
  }

  function stopShots() {
    for (const [source, gain] of shots) {
      fade(gain.gain, 0, 0.025);
      source.stop(context.currentTime + 0.03);
    }
    shots.clear();
  }

  function shot(key, { delay = 0, volume = 1, rate = 1, pan = 0 } = {}) {
    if (!ready || muted || disposed || context.state !== "running") return 0;
    const source = context.createBufferSource();
    const gain = context.createGain();
    const position = context.createStereoPanner();
    source.buffer = buffers.get(key);
    source.playbackRate.value = rate;
    position.pan.value = pan;
    const start = context.currentTime + delay;
    const duration = source.buffer.duration / rate;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.015);
    gain.gain.setValueAtTime(volume, start + Math.max(0.02, duration - 0.055));
    gain.gain.linearRampToValueAtTime(0, start + duration);
    source.connect(gain).connect(position).connect(master);
    shots.set(source, gain);
    source.onended = () => {
      shots.delete(source);
      source.disconnect();
      gain.disconnect();
      position.disconnect();
    };
    source.start(start);
    return duration;
  }

  function welcome() {
    if (
      !pendingWelcome ||
      phase !== "menu" ||
      muted ||
      !ready ||
      context.state !== "running"
    )
      return;
    pendingWelcome = false;
    const duration = shot("welcome", { delay: 0.18, volume: 0.88, pan: -0.12 });
    fade(ambience.gain, 0.56, 0.2);
    fade(ambience.gain, 1, 0.7, context.currentTime + duration + 0.25);
  }

  function kitchen() {
    clearTimeout(kitchenTimer);
    if (disposed || muted || !ready || phase !== "cooking") return;
    shot(Math.random() < 0.5 ? "chopsticksA" : "chopsticksB", {
      volume: 0.16,
      rate: 0.76 + Math.random() * 0.1,
      pan: -0.3,
    });
    kitchenTimer = setTimeout(kitchen, 3200 + Math.random() * 3100);
  }

  function applyPhase() {
    if (!ready || disposed) return;
    for (const [key, layer] of loops)
      fade(layer.gain.gain, MIX[phase][key], 1.15);
    clearTimeout(kitchenTimer);
    if (phase === "cooking" && !muted) kitchenTimer = setTimeout(kitchen, 800);
    welcome();
  }

  function setup() {
    const AudioContext =
      globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AudioContext) return false;
    context = new AudioContext({ latencyHint: "interactive" });
    master = context.createGain();
    master.gain.value = muted ? 0 : 0.85;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 12;
    limiter.ratio.value = 3;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.18;
    ambience = context.createGain();
    ambience.connect(master);
    master.connect(limiter).connect(context.destination);
    return true;
  }

  async function load() {
    if (ready) return true;
    if (loading) return loading;
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(12000)]);
    loading = (async () => {
      const loaded = await Promise.all(
        Object.entries(FILES).map(async ([key, file]) => {
          const response = await fetch(`${base}audio/${file}`, {
            signal,
          });
          if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
          const buffer = await context.decodeAudioData(
            await response.arrayBuffer(),
          );
          return [key, buffer];
        }),
      );
      if (disposed) return false;
      for (const [key, buffer] of loaded) buffers.set(key, buffer);
      for (const key of ["rain", "roof", "boil"]) {
        const source = context.createBufferSource();
        const gain = context.createGain();
        source.buffer = buffers.get(key);
        source.loop = true;
        gain.gain.value = 0;
        source.connect(gain).connect(ambience);
        source.start();
        loops.set(key, { source, gain });
      }
      ready = true;
      applyPhase();
      return true;
    })()
      .catch((error) => {
        if (!disposed)
          console.warn(
            "Ramen audio could not load. Try enabling sound again.",
            error,
          );
        return false;
      })
      .finally(() => {
        loading = undefined;
      });
    return loading;
  }

  async function unlock() {
    if (disposed) return false;
    try {
      if (!context && !setup()) return false;
      // Resume before fetching so the browser still sees the user gesture.
      const resumed = context.resume();
      const loaded = load();
      let timeout;
      const running = await Promise.race([
        resumed.then(() => true),
        new Promise((resolve) => {
          timeout = setTimeout(() => resolve(false), 1600);
        }),
      ]).finally(() => clearTimeout(timeout));
      if (!running || !(await loaded) || disposed) return false;
      applyPhase();
      return context.state === "running";
    } catch (error) {
      if (!disposed) console.warn("Ramen audio could not start.", error);
      return false;
    }
  }

  async function setMuted(value) {
    if (disposed) return false;
    muted = Boolean(value);
    if (muted) {
      pendingWelcome = false;
      clearTimeout(kitchenTimer);
      stopShots();
      if (master) fade(master.gain, 0, 0.025);
      return true;
    }
    if (master) fade(master.gain, 0.85, 0.06);
    return unlock();
  }

  function setPhase(next) {
    if (disposed || !Object.hasOwn(MIX, next) || next === phase) return;
    pendingWelcome = phase === "street" && next === "menu" && !muted;
    phase = next;
    if (context) {
      stopShots();
      fade(ambience.gain, 1, 0.4);
    }
    applyPhase();
  }

  async function bite() {
    if (!ready || disposed || muted || phase !== "served") return false;
    if (!(await unlock()) || disposed || muted || phase !== "served")
      return false;
    const now = context.currentTime;
    if (now - lastBite < 1.1) return false;
    lastBite = now;
    stopShots();
    const variants = ["slurpA", "slurpB", "slurpC"];
    const index =
      (lastSlurp + 1 + Math.floor(Math.random() * 2)) % variants.length;
    lastSlurp = index;
    const rate = 0.94 + Math.random() * 0.12;
    const pan = (Math.random() - 0.5) * 0.12;
    shot(Math.random() < 0.5 ? "chopsticksA" : "chopsticksB", {
      volume: 0.3,
      rate: 0.94 + Math.random() * 0.12,
      pan: 0.18,
    });
    const duration = shot(variants[index], {
      delay: 0.12,
      volume: 0.95,
      rate,
      pan,
    });
    const swallowDuration = shot(
      Math.random() < 0.5 ? "swallowA" : "swallowB",
      {
        delay: duration + 0.21,
        volume: 0.52,
        rate: 0.96 + Math.random() * 0.08,
        pan,
      },
    );
    fade(ambience.gain, 0.48, 0.12);
    fade(ambience.gain, 1, 0.65, now + duration + 0.9);
    return (duration + 0.21 + swallowDuration) * 1000;
  }

  async function dispose() {
    if (disposed) return;
    disposed = true;
    abort.abort();
    clearTimeout(kitchenTimer);
    stopShots();
    for (const { source, gain } of loops.values()) {
      source.stop();
      source.disconnect();
      gain.disconnect();
    }
    loops.clear();
    buffers.clear();
    if (context && context.state !== "closed") await context.close();
  }

  return { unlock, setMuted, setPhase, bite, dispose };
}
