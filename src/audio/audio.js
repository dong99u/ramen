import * as THREE from "three";
import { createMusic } from "./music.js";
import { STINGERS } from "./stingers.js";

/**
 * Recorded sound. Every file loads on its own, so a stalled download only
 * silences that one sound and never holds up eating or anything else.
 * `optional` files may be missing from public/audio without a warning.
 * `slices` marks a recording of that many evenly spaced hits, played one hit
 * at a time so their pace can follow the walk without changing their pitch.
 */
const FILES = {
  rain: { file: "rain.mp3", loop: true },
  roof: { file: "roof.mp3", loop: true },
  boil: { file: "boil.mp3", loop: true },
  kettle: { file: "kettle.mp3", loop: true, optional: true },
  steps: { file: "steps-wet.mp3", slices: 8, optional: true },
  welcome: { file: "owner-welcome.mp3" },
  ordered: { file: "owner-order.mp3", optional: true },
  enjoy: { file: "owner-serve.mp3", optional: true },
  goodbye: { file: "owner-thanks.mp3", optional: true },
  clearing: { file: "owner-clear.mp3", optional: true },
  eatUp: { file: "owner-eat-up.mp3", optional: true },
  makeRoom: { file: "owner-make-room.mp3", optional: true },
  handsOff: { file: "owner-hands-off.mp3", optional: true },
  hush: { file: "owner-hush.mp3", optional: true },
  seatPlease: { file: "owner-seat-please.mp3", optional: true },
  slurpA: { file: "slurp-a.mp3" },
  slurpB: { file: "slurp-b.mp3" },
  slurpC: { file: "slurp-c.mp3" },
  chopsticksA: { file: "chopsticks-a.mp3" },
  chopsticksB: { file: "chopsticks-b.mp3" },
  swallowA: { file: "swallow-a.mp3" },
  swallowB: { file: "swallow-b.mp3" },
  sip: { file: "sip.mp3", optional: true },
  sigh: { file: "exhale.mp3", optional: true },
  bowlDown: { file: "bowl-set.mp3", optional: true },
  ladle: { file: "ladle-pour.mp3", optional: true },
  strainer: { file: "strainer-shake.mp3", optional: true },
  stool: { file: "stool.mp3", optional: true },
  noren: { file: "noren.mp3", optional: true },
  vendingClunk: { file: "vending-clunk.mp3", optional: true },
  canOpen: { file: "can-open.mp3", optional: true },
  canClink: { file: "can-clink.mp3", optional: true },
  catPurr: { file: "cat-purr.mp3", optional: true },
  catMeow: { file: "cat-meow.mp3", optional: true },
  shutter: { file: "camera-shutter.mp3", optional: true },
  dripA: { file: "drip.mp3", optional: true },
  dripB: { file: "drip-b.mp3", optional: true },
  dripC: { file: "drip-c.mp3", optional: true },
  clap: { file: "clap.mp3", optional: true },
  highFive: { file: "high-five.mp3", optional: true },
  ladleRap: { file: "ladle-rap.mp3", optional: true },
  dizzy: { file: "dizzy-twinkle.mp3", optional: true },
  stoolCreak: { file: "stool-creak.mp3", optional: true },
};

/* global __AUDIO_FILES__ */
const AVAILABLE = new Set(typeof __AUDIO_FILES__ === "undefined" ? [] : __AUDIO_FILES__);
for (const [key, spec] of Object.entries(FILES))
  if (spec.optional && !AVAILABLE.has(spec.file)) delete FILES[key];

const MAX_VOICES = 10;
const MASTER = 0.85;
const forward = new THREE.Vector3();
const position = new THREE.Vector3();

/** `onState` is called whenever the browser starts, suspends or interrupts the sound. */
export function createAudio({ base = "/", onState } = {}) {
  let context;
  let master;
  let ambience;
  let music;
  let muted = false;
  let disposed = false;
  let unlocked = false;
  let lastSlurp = -1;
  const buffers = new Map();
  const pending = new Map();
  const loops = new Map();
  const levels = Object.fromEntries(
    Object.keys(FILES)
      .filter((key) => FILES[key].loop)
      .map((key) => [key, 0]),
  );
  const shots = new Map();
  const steps = { level: 0, rate: 1, next: 0, index: 0 };
  /** What the sky makes of the rain and roof beds: a gain on each and a low-pass corner in hertz. */
  const sky = { rain: 1, roof: 1, rainTone: 16000, roofTone: 14000 };
  const abort = new AbortController();
  const root = base.replace(/\/$/, "");

  function fade(param, value, seconds = 0.45, when = context.currentTime) {
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(when);
    else param.cancelScheduledValues(when);
    param.setTargetAtTime(value, when, seconds / 3);
  }

  function setup() {
    const AudioContext = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AudioContext) return false;
    context = new AudioContext({ latencyHint: "interactive" });
    context.onstatechange = () => onState?.();
    master = context.createGain();
    master.gain.value = muted ? 0 : MASTER;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 12;
    limiter.ratio.value = 3;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.18;
    ambience = context.createGain();
    ambience.connect(master);
    master.connect(limiter).connect(context.destination);
    music = createMusic({ context, output: master, root, signal: abort.signal });
    return true;
  }

  function startLoop(key) {
    if (loops.has(key) || disposed) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffers.get(key);
    source.loop = true;
    gain.gain.value = 0;
    const tone = key + "Tone" in sky ? context.createBiquadFilter() : null;
    if (tone) {
      tone.type = "lowpass";
      tone.Q.value = 0.5;
      tone.frequency.value = sky[key + "Tone"];
    }
    (tone ? source.connect(tone) : source).connect(gain).connect(ambience);
    source.start();
    loops.set(key, { source, gain, tone });
    fade(gain.gain, levels[key] ?? 0, 1.2);
  }

  function load(key) {
    if (buffers.has(key) || pending.has(key)) return pending.get(key);
    const spec = FILES[key];
    const signal = AbortSignal.any
      ? AbortSignal.any([abort.signal, AbortSignal.timeout(15000)])
      : abort.signal;
    const job = fetch(`${root}/audio/${spec.file}`, { signal })
      .then((response) => {
        if (!response.ok) throw new Error(`${spec.file}: HTTP ${response.status}`);
        return response.arrayBuffer();
      })
      .then((data) => context.decodeAudioData(data))
      .then((buffer) => {
        if (disposed) return;
        buffers.set(key, buffer);
        if (spec.loop) startLoop(key);
      })
      .catch((error) => {
        if (!disposed && !spec.optional)
          console.warn(`소리 파일을 불러오지 못했어요: ${spec.file}`, error?.message ?? error);
      })
      .finally(() => pending.delete(key));
    pending.set(key, job);
    return job;
  }

  /** Call inside a user gesture. Resolves true once the context runs; never waits for downloads. */
  async function unlock() {
    if (disposed) return false;
    try {
      if (!context && !setup()) return false;
      const resumed = context.resume();
      for (const key of Object.keys(FILES)) load(key);
      let timeout;
      const running = await Promise.race([
        resumed.then(() => true),
        new Promise((resolve) => {
          timeout = setTimeout(() => resolve(false), 1600);
        }),
      ]).finally(() => clearTimeout(timeout));
      unlocked = running && context.state === "running";
      return unlocked;
    } catch (error) {
      if (!disposed) console.warn("소리를 시작할 수 없어요.", error);
      return false;
    }
  }

  function stopShots() {
    for (const [source, entry] of shots) {
      fade(entry.gain.gain, 0, 0.03);
      source.stop(context.currentTime + 0.05);
    }
    shots.clear();
  }

  /** Where a sound is heard from: a point of the scene, or with none the listener's own ears, `pan` to one side. */
  function placed(at, pan) {
    if (!at) {
      const own = context.createStereoPanner();
      own.pan.value = pan;
      return own;
    }
    const place = context.createPanner();
    place.panningModel = "equalpower";
    place.distanceModel = "inverse";
    place.refDistance = 0.9;
    place.rolloffFactor = 1.4;
    place.maxDistance = 30;
    place.positionX.value = at.x;
    place.positionY.value = at.y;
    place.positionZ.value = at.z;
    return place;
  }

  /**
   * Plays one recording. `at` is a THREE.Vector3 world position for sounds
   * that belong to someone else at the cart; without it the sound is the
   * listener's own. `seconds` cuts a long recording short, `from` starts it
   * that many seconds in, and `fade` is how long it takes to come in and to
   * go out (a purr).
   */
  function play(key, { delay = 0, volume = 1, rate = 1, pan = 0, at = null, priority = 1, seconds = Infinity, fade = 0, from = 0 } = {}) {
    if (!unlocked || muted || disposed || context.state !== "running") return 0;
    const buffer = buffers.get(key);
    if (!buffer) return 0;
    if (shots.size >= MAX_VOICES) {
      let weakest = null;
      for (const [source, entry] of shots)
        if (!weakest || entry.priority < weakest[1].priority) weakest = [source, entry];
      if (!weakest || weakest[1].priority > priority) return 0;
      weakest[0].stop();
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const place = placed(at, pan);
    const start = context.currentTime + delay;
    const duration = Math.min((buffer.duration - from) / rate, seconds);
    const rise = Math.max(0.015, Math.min(fade, duration / 2));
    const fall = Math.max(0.055, Math.min(fade, duration / 2));
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + rise);
    gain.gain.setValueAtTime(volume, start + Math.max(rise + 0.005, duration - fall));
    gain.gain.linearRampToValueAtTime(0, start + duration);
    source.connect(gain).connect(place).connect(master);
    shots.set(source, { gain, priority });
    source.onended = () => {
      shots.delete(source);
      source.disconnect();
      gain.disconnect();
      place.disconnect();
    };
    source.start(start, from);
    if (duration < (buffer.duration - from) / rate) source.stop(start + duration + 0.02);
    return duration;
  }

  /**
   * Two notes of a small bell, for the guest whose stool has come free. It is
   * made here instead of recorded, so it never waits for a download.
   */
  /**
   * A sound made on the spot (src/audio/fireworks-sound.js): `build(context,
   * output, when, options)` schedules it `delay` seconds from now. False when nothing can sound.
   */
  function voice(build, { delay = 0, ...options } = {}) {
    if (!unlocked || muted || disposed || context.state !== "running") return false;
    build(context, master, context.currentTime + Math.max(0, delay), options);
    return true;
  }

  /**
   * 놀이터 놀이: a stinger of audio/stingers.js by name, heard at `at` of the
   * scene the way a recording is (`play`), or as the listener's own with
   * none. Made on the spot, so it never waits for a download.
   */
  function sting(name, { at = null, volume = 1, delay = 0 } = {}) {
    if (!unlocked || muted || disposed || context.state !== "running") return false;
    const place = placed(at, 0);
    place.connect(master);
    STINGERS[name](context, place, context.currentTime + 0.02 + Math.max(0, delay), volume);
    // The longest of them is over well within two seconds: its place in the scene goes with it.
    setTimeout(() => place.disconnect(), 2400);
    return true;
  }

  function chime() {
    if (!unlocked || muted || disposed || context.state !== "running") return;
    const start = context.currentTime + 0.02;
    for (const [hertz, delay] of [
      [880, 0],
      [1318.5, 0.16],
    ]) {
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.frequency.value = hertz;
      gain.gain.setValueAtTime(0, start + delay);
      gain.gain.linearRampToValueAtTime(0.16, start + delay + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + delay + 0.9);
      tone.connect(gain).connect(master);
      tone.onended = () => {
        tone.disconnect();
        gain.disconnect();
      };
      tone.start(start + delay);
      tone.stop(start + delay + 0.95);
    }
  }

  /** Queues footsteps a little ahead of the clock, one slice of the recording per step. */
  function walk() {
    const buffer = buffers.get("steps");
    if (!buffer || steps.level <= 0 || !unlocked || muted || context.state !== "running") {
      steps.next = 0;
      return;
    }
    const now = context.currentTime;
    const slice = buffer.duration / FILES.steps.slices;
    if (steps.next < now) steps.next = now + 0.03;
    while (steps.next < now + 0.15) {
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.setValueAtTime(0, steps.next);
      gain.gain.linearRampToValueAtTime(steps.level, steps.next + 0.01);
      gain.gain.setValueAtTime(steps.level, steps.next + slice - 0.04);
      gain.gain.linearRampToValueAtTime(0, steps.next + slice);
      source.connect(gain).connect(ambience);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
      };
      source.start(steps.next, steps.index * slice, slice);
      steps.index = (steps.index + 1) % FILES.steps.slices;
      steps.next += slice / steps.rate;
    }
  }

  /**
   * One footstep of the walk's recording, on its own: a jump's push-off and
   * landing. Lower `rate` is a heavier foot. Nothing while the recording is
   * still on its way.
   */
  function step({ at = null, volume = 1, rate = 1 } = {}) {
    const buffer = buffers.get("steps");
    if (!buffer) return 0;
    const slice = buffer.duration / FILES.steps.slices;
    const from = Math.floor(Math.random() * FILES.steps.slices) * slice;
    return play("steps", { at, volume, rate, from, seconds: slice / rate, priority: 2 });
  }

  function duck(level, seconds) {
    if (!unlocked || muted) return;
    fade(ambience.gain, level, 0.15);
    fade(ambience.gain, 1, 0.7, context.currentTime + seconds);
    music.duck(level, seconds);
  }

  const pick = (...keys) => keys[Math.floor(Math.random() * keys.length)];

  return {
    unlock,
    play,
    step,
    chime,
    sting,
    voice,
    duck,
    get muted() {
      return muted;
    },
    get running() {
      return unlocked && !muted && context?.state === "running";
    },
    /** Stops the clock while the page is hidden. `unlock()` starts it again. */
    suspend() {
      music?.stop();
      if (context?.state === "running") return context.suspend();
    },
    get loaded() {
      return [...buffers.keys()];
    },
    has(key) {
      return buffers.has(key);
    },
    async setMuted(value) {
      if (disposed) return false;
      muted = Boolean(value);
      if (muted) {
        if (context) {
          stopShots();
          music.stop();
          fade(master.gain, 0, 0.03);
        }
        return true;
      }
      if (master) fade(master.gain, MASTER, 0.08);
      return unlock();
    },
    /** Loop levels from present/tables.js `ambience()`, with the pace of the footsteps. */
    setAmbience(next) {
      steps.level = Math.max(0, next.steps ?? 0);
      steps.rate = next.stepRate || 1;
      if (context) walk();
      for (const key of Object.keys(levels)) {
        const value = Math.max(0, next[key] ?? 0) * (sky[key] ?? 1);
        if (Math.abs(value - levels[key]) < 0.004) continue;
        levels[key] = value;
        const loop = loops.get(key);
        if (loop) fade(loop.gain.gain, value, 0.9);
      }
    },
    /** The rain and roof beds follow the sky: `weatherSound()` of shared/weather.js, before `setAmbience`. */
    setWeather(next) {
      for (const key of ["rain", "roof"]) {
        sky[key] = Math.max(0, next[key] ?? 1);
        const hertz = next[key + "Tone"] ?? sky[key + "Tone"];
        if (Math.abs(hertz - sky[key + "Tone"]) < sky[key + "Tone"] * 0.02) continue;
        sky[key + "Tone"] = hertz;
        const tone = loops.get(key)?.tone;
        if (tone) tone.frequency.setTargetAtTime(hertz, context.currentTime, 0.4);
      }
    },
    setListener(camera) {
      if (!context || !unlocked) return;
      const listener = context.listener;
      camera.getWorldPosition(position);
      camera.getWorldDirection(forward);
      if (listener.positionX) {
        const t = context.currentTime;
        listener.positionX.setTargetAtTime(position.x, t, 0.05);
        listener.positionY.setTargetAtTime(position.y, t, 0.05);
        listener.positionZ.setTargetAtTime(position.z, t, 0.05);
        listener.forwardX.setTargetAtTime(forward.x, t, 0.05);
        listener.forwardY.setTargetAtTime(forward.y, t, 0.05);
        listener.forwardZ.setTargetAtTime(forward.z, t, 0.05);
        listener.upX.value = 0;
        listener.upY.value = 1;
        listener.upZ.value = 0;
      } else {
        listener.setPosition(position.x, position.y, position.z);
        listener.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
      }
    },
    /** The background music, once a frame after the start card: see `update` in music.js. */
    setRadio(next) {
      if (unlocked && !muted && !disposed && context.state === "running") music.update(next);
    },
    get radio() {
      return music?.state ?? null;
    },
    /**
     * The sound of one bite. `at` null is the listener's own mouthful,
     * otherwise a neighbour's position. `timing` is BITE_TIMING.eat or .sip.
     */
    bite({ at = null, sip = false, timing }) {
      const own = !at;
      const gain = own ? 1 : 0.9;
      if (!sip)
        play(pick("chopsticksA", "chopsticksB"), {
          at,
          delay: Math.max(0, timing.dip - 0.15),
          volume: 0.32 * gain,
          rate: 0.94 + Math.random() * 0.12,
          pan: 0.18,
        });
      const variants = ["slurpA", "slurpB", "slurpC"];
      const index = (lastSlurp + 1 + Math.floor(Math.random() * 2)) % variants.length;
      lastSlurp = index;
      const slurp = sip && buffers.has("sip") ? "sip" : variants[index];
      const length = play(slurp, {
        at,
        delay: timing.slurpSound,
        volume: (sip ? 0.7 : 0.95) * gain,
        rate: (sip ? 0.86 : 0.94) + Math.random() * 0.12,
        priority: own ? 3 : 2,
      });
      play(pick("swallowA", "swallowB"), {
        at,
        delay: Math.max(timing.swallow, timing.slurpSound + length * 0.8),
        volume: 0.52 * gain,
        rate: 0.96 + Math.random() * 0.08,
        priority: own ? 3 : 1,
      });
      if (own && length) duck(0.5, timing.slurpSound + length + 0.6);
      return length > 0;
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      abort.abort();
      if (!context) return;
      stopShots();
      music.dispose();
      for (const { source, gain } of loops.values()) {
        source.stop();
        source.disconnect();
        gain.disconnect();
      }
      loops.clear();
      buffers.clear();
      if (context.state !== "closed") await context.close();
    },
  };
}
