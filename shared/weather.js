export const WEATHER_KINDS = ["rain", "sleet", "snow"];

/** Rain is never lighter than this while it rains. */
export const RAIN_FLOOR = 0.3;
/** Snow is never lighter than this while it snows. */
export const SNOW_FLOOR = 0.55;

/**
 * Gusts: time is cut into slots, and a hash of the slot's number says whether
 * a gust blows in it, when, how long it holds and how hard. A gust lies wholly
 * inside its slot, so the wind is still at every slot border.
 */
export const GUST = { slotMs: 16_000, chance: 0.55, riseMs: 650, holdMs: [1200, 2600], fallMs: 3600 };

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
 * The observation chooses rain or snow. The server clock varies the wind
 * and intensity so every cart sees the same gusts.
 *   kind    "rain" | "sleet" | "snow"
 *   rain    0..1 how hard rain falls
 *   snow    0..1 how thick flakes fall
 *   frozen  0..1 share of what falls that is snow; between the ends it is sleet
 *   dust    0..1 target snow cover on the ground and the canopy
 *   gust    0..1 the gust blowing right now
 *   windAngle  radians, the way the wind blows over the ground
 *   tempC   whole degrees for the header
 * `pin` holds kind and amounts at one of WEATHER_KINDS; the wind keeps running.
 */
export function weatherAt(ms, { observed, pin = null } = {}) {
  const gust = gustAt(ms);
  const windAngle = 0.5 + (wander(ms, 53_000, 21) - 0.5) * 0.7 + gust * 0.12;
  const held = PINNED[readPin(pin)];
  if (held) return { ...held, gust, windAngle, tempC: Math.round(-1 - 2 * held.frozen) };

  const snowing = observed === "snow";
  const swell = ease((wander(ms, 47_000, 1) * 0.7 + wander(ms, 13_000, 2) * 0.3 - 0.2) / 0.6);
  const flurry = wander(ms, 61_000, 3) * 0.75 + wander(ms, 17_000, 4) * 0.25;
  return {
    kind: snowing ? "snow" : "rain",
    frozen: Number(snowing),
    rain: snowing ? 0 : mix(RAIN_FLOOR, 1, swell),
    snow: snowing ? mix(SNOW_FLOOR, 1, flurry) : 0,
    dust: Number(snowing),
    gust,
    windAngle,
    tempC: snowing ? -3 : -1,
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
