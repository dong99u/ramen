/**
 * The sky over the alley. Everything here is a pure function of one clock
 * reading in epoch milliseconds, so every guest in every cart who reads the
 * server clock sees the same rain thin out, the same first flake and the same
 * gust in the same second. Nothing is sent for it.
 */

export const CYCLE_MS = 12 * 60 * 1000;

/**
 * One cycle, as the millisecond each phase ends at. It starts and ends in
 * rain, so the turn of a cycle falls inside one unbroken spell of rain.
 */
export const PHASES = [
  { kind: "rain", until: 285_000 },
  { kind: "sleet", until: 360_000 },
  { kind: "snow", until: 600_000 },
  { kind: "sleet", until: 675_000 },
  { kind: "rain", until: CYCLE_MS },
];

export const WEATHER_KINDS = ["rain", "sleet", "snow"];

/** Rain is never lighter than this while it is the rain phase. */
export const RAIN_FLOOR = 0.3;
/** Snow is never lighter than this while it is the snow phase. */
export const SNOW_FLOOR = 0.55;

/**
 * Gusts: time is cut into slots, and a hash of the slot's number says whether
 * a gust blows in it, when, how long it holds and how hard. A gust lies wholly
 * inside its slot, so the wind is still at every slot border.
 */
export const GUST = { slotMs: 16_000, chance: 0.55, riseMs: 650, holdMs: [1200, 2600], fallMs: 3600 };

const [RAIN_1, SLEET_1, SNOW, SLEET_2] = PHASES.map((phase) => phase.until);
/** Snow lies from the middle of the first sleet and is gone a little into the rain. */
const DUST = { from: (RAIN_1 + SLEET_1) / 2, full: SLEET_1 + 110_000, melt: SNOW + 8_000, gone: SLEET_2 + 22_000 };

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, k) => a + (b - a) * k;

/** A whole number to 0..1, the same on every machine. */
function hash(n, salt) {
  let h = Math.imul((n | 0) ^ Math.imul(salt, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth 0..1 wander with one hashed value every `periodMs`. */
function wander(ms, periodMs, salt) {
  const at = ms / periodMs;
  const index = Math.floor(at);
  return mix(hash(index, salt), hash(index + 1, salt), ease(at - index));
}

function cycleTime(ms) {
  const u = ms % CYCLE_MS;
  return u < 0 ? u + CYCLE_MS : u;
}

function kindAt(u) {
  for (const phase of PHASES) if (u < phase.until) return phase.kind;
  return "rain";
}

/** 0 while it rains, 1 while it snows, easing across each sleet. */
function frozenAt(u) {
  if (u < SLEET_1) return ease((u - RAIN_1) / (SLEET_1 - RAIN_1));
  return 1 - ease((u - SNOW) / (SLEET_2 - SNOW));
}

function dustAt(u) {
  return ease((u - DUST.from) / (DUST.full - DUST.from)) * (1 - ease((u - DUST.melt) / (DUST.gone - DUST.melt)));
}

function gustAt(ms) {
  const slot = Math.floor(ms / GUST.slotMs);
  if (hash(slot, 11) >= GUST.chance) return 0;
  const hold = mix(GUST.holdMs[0], GUST.holdMs[1], hash(slot, 12));
  const length = GUST.riseMs + hold + GUST.fallMs;
  const start = hash(slot, 13) * (GUST.slotMs - length);
  const t = ms - slot * GUST.slotMs - start;
  if (t <= 0 || t >= length) return 0;
  const strength = mix(0.55, 1, hash(slot, 14));
  if (t < GUST.riseMs) return strength * ease(t / GUST.riseMs);
  return strength * (1 - ease((t - GUST.riseMs - hold) / GUST.fallMs));
}

/** What `?weather=` holds the sky at: heavy rain, the middle of sleet, full snow. */
const PINNED = {
  rain: { kind: "rain", frozen: 0, rain: 1, snow: 0, dust: 0 },
  sleet: { kind: "sleet", frozen: 0.5, rain: 0.42, snow: 0.45, dust: 0.3 },
  snow: { kind: "snow", frozen: 1, rain: 0, snow: 1, dust: 1 },
};

/** The weather a `?weather=` value pins, or null for the live sky. */
export function readPin(text) {
  return WEATHER_KINDS.includes(text) ? text : null;
}

/**
 * The weather at `ms`.
 *   kind    "rain" | "sleet" | "snow", the phase by the clock
 *   rain    0..1 how hard rain falls (never under RAIN_FLOOR in the rain phase)
 *   snow    0..1 how thick flakes fall
 *   frozen  0..1 share of what falls that is snow; between the ends it is sleet
 *   dust    0..1 how much snow lies on the ground and the canopy
 *   gust    0..1 the gust blowing right now
 *   windAngle  radians, the way the wind blows over the ground
 *   tempC   whole degrees for the header
 * `pin` holds kind and amounts at one of WEATHER_KINDS; the wind keeps running.
 */
export function weatherAt(ms, pin = null) {
  const gust = gustAt(ms);
  const windAngle = 0.5 + (wander(ms, 53_000, 21) - 0.5) * 0.7 + gust * 0.12;
  const held = PINNED[pin];
  if (held) return { ...held, gust, windAngle, tempC: Math.round(-1 - 2 * held.frozen) };

  const u = cycleTime(ms);
  const frozen = frozenAt(u);
  const swell = ease((wander(ms, 47_000, 1) * 0.7 + wander(ms, 13_000, 2) * 0.3 - 0.2) / 0.6);
  const flurry = wander(ms, 61_000, 3) * 0.75 + wander(ms, 17_000, 4) * 0.25;
  return {
    kind: kindAt(u),
    frozen,
    rain: mix(RAIN_FLOOR, 1, swell) * (1 - frozen),
    snow: mix(SNOW_FLOOR, 1, flurry) * frozen,
    dust: dustAt(u),
    gust,
    windAngle,
    tempC: Math.round(-1 - 2 * frozen),
  };
}

const LINE = { rain: "비 오는 겨울밤", sleet: "진눈깨비 내리는 겨울밤", snow: "눈 내리는 겨울밤" };

/** The line under the cart's name, for example "눈 내리는 겨울밤 · −3°C". */
export function weatherLine(sky) {
  const degrees = sky.tempC < 0 ? "−" + -sky.tempC : String(sky.tempC);
  return `${LINE[sky.kind]} · ${degrees}°C`;
}

/**
 * How the weather beds sound. `rain` and `roof` multiply the loop levels of
 * the ambience table, `rainTone` and `roofTone` are low-pass corners in hertz
 * (snow on a tin roof is a hush, not a drum), and `drips` is how often the
 * eaves drip against a steady rain.
 */
export function weatherSound(sky) {
  const open = (1 - sky.frozen) ** 2;
  return {
    rain: (sky.rain ** 0.75 + 0.1 * sky.snow) * (1 + 0.25 * sky.gust),
    rainTone: 900 + 15_000 * open,
    roof: (sky.rain ** 0.9 + 0.14 * sky.snow) * (1 + 0.6 * sky.gust),
    roofTone: 650 + 13_000 * open,
    drips: clamp01(sky.rain * 1.15 + 0.12 * (1 - sky.frozen)),
  };
}
