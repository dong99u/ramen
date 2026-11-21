// 불꽃놀이: the shows over the alley. Every cart reads the same server clock,
// so every page draws the same bursts at the same moment and nothing of the
// show itself is sent. Only a guest's own launch goes through the room.
// Nothing here keeps state or reads a clock of its own.

const minute = 60000;
const hour = 60 * minute;
const day = 24 * hour;
const seoulOffset = 9 * hour;

/**
 * The shows: at `times` o'clock in Seoul every day, `ms` long. The HUD counts
 * down from `leadMs` before one. A rocket climbs `riseMs` before it bursts,
 * and a guest's launch is taken until `riseMs` before the end, so it still
 * bursts inside the show. The winner stays on the HUD for `resultMs`. Pages
 * hear the `top` rows of a show's tally.
 */
export const SHOW = Object.freeze({
  times: Object.freeze(["12:40", "18:10"]),
  ms: 4 * minute,
  leadMs: 10 * minute,
  riseMs: 1600,
  resultMs: 25000,
  top: 5,
});

/**
 * What a guest may launch, one per show. `colors` are the sparks' colours
 * first to last, `shape` how they fly (src/vfx/fireworks.js), `count` the
 * sparks of a full burst, `speed` how fast they leave it (m/s), `life` how
 * long they burn (s). The plan of a show draws on the same list.
 */
export const PRESETS = Object.freeze([
  { id: "kiku", label: "국화", colors: ["#ffd28a", "#ff8a3d"], shape: "peony", count: 150, speed: 15, life: 2.2 },
  { id: "botan", label: "모란", colors: ["#ff4d6d", "#ffd1dc"], shape: "peony", count: 140, speed: 13, life: 2 },
  { id: "yanagi", label: "버들", colors: ["#ffe2a0", "#b8741f"], shape: "willow", count: 120, speed: 11, life: 3.6 },
  { id: "ring", label: "고리", colors: ["#7fe7ff", "#3b7bff"], shape: "ring", count: 90, speed: 14, life: 1.9 },
  { id: "heart", label: "하트", colors: ["#ff8fc8", "#ff3d8e"], shape: "heart", count: 100, speed: 9, life: 2.1 },
  { id: "hoshi", label: "별꽃", colors: ["#c8ff8a", "#ffffff"], shape: "crackle", count: 130, speed: 13, life: 2.4 },
].map((preset) => Object.freeze({ ...preset, colors: Object.freeze(preset.colors) })));

export const presetIds = Object.freeze(PRESETS.map((preset) => preset.id));
export const presetById = Object.freeze(Object.fromEntries(PRESETS.map((preset) => [preset.id, preset])));

/**
 * Where bursts happen, in alley coordinates (metres): over the strip of sky
 * between the alley's roofs, a guest's own a little lower and narrower so its
 * label stays inside the strip and, seen from the stools, below the market
 * arch over the alley (tools/blender/alley/clutter.py `arch`). `size` is a full burst's radius.
 */
export const FIELD = Object.freeze({
  show: Object.freeze({ x: [-6, 6], y: [24, 36], z: [18, 50], size: [7, 11] }),
  guest: Object.freeze({ x: [-3, 3], y: [17, 22], z: [22, 30], size: [6, 7.5] }),
  /** Rockets leave from behind the roofs at this height. */
  groundY: 6,
});

const clock = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * A schedule from anything a server was given (FESTIVAL_SHOWS): `times`
 * ("HH:MM" in Seoul, every day) and `at` (single shows, epoch ms), each show
 * `ms` long. Anything else falls back to the daily shows of `SHOW`.
 */
export function readShows(value) {
  const given = value && typeof value === "object" ? value : {};
  const times = Array.isArray(given.times) ? given.times.filter((text) => clock.test(text)) : null;
  const at = Array.isArray(given.at) ? given.at.filter((ms) => Number.isFinite(ms) && ms > 0) : [];
  const ms = Number.isFinite(given.ms) && given.ms >= 5000 && given.ms <= hour ? Math.round(given.ms) : SHOW.ms;
  return Object.freeze({
    times: Object.freeze(times ?? (at.length ? [] : [...SHOW.times])),
    at: Object.freeze([...at].sort((a, b) => a - b)),
    ms,
  });
}

export const DAILY = readShows(null);

/**
 * The show that is on at `now`, or else the next one: { start, end }, epoch
 * ms, or null when the schedule has none to come.
 */
export function showAround(now, shows = DAILY) {
  const today = Math.floor((now + seoulOffset) / day);
  const starts = [...shows.at];
  for (const date of [today - 1, today, today + 1])
    for (const text of shows.times) {
      const [, h, m] = clock.exec(text);
      starts.push(date * day - seoulOffset + Number(h) * hour + Number(m) * minute);
    }
  const start = starts.filter((at) => at + shows.ms > now).sort((a, b) => a - b)[0];
  return start === undefined ? null : { start, end: start + shows.ms };
}

/** "far", "soon" (within `SHOW.leadMs`), "on" or "none" for a show from `showAround`. */
export function phaseOf(now, show) {
  if (!show) return "none";
  if (now >= show.start && now < show.end) return "on";
  return now >= show.start - SHOW.leadMs && now < show.start ? "soon" : "far";
}

/** Whether a guest's launch is still taken at `now`: it must burst before the show ends. */
export const takesLaunch = (now, show) => Boolean(show) && now >= show.start && now < show.end - SHOW.riseMs;

/** "18:10" in Seoul for an epoch ms. */
export const seoulClock = (ms) => new Date(ms + seoulOffset).toISOString().slice(11, 16);

/** A whole number to 0..1, the same on every machine. */
function hash(n, salt) {
  let h = Math.imul((n | 0) ^ Math.imul(salt, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Numbers in 0..1 that follow from `seed` alone. */
function numbersFrom(seed) {
  let n = 0;
  return () => hash(seed, (n += 1));
}

const within = (next, [low, high]) => low + (high - low) * next();

/** The plan's presets and how often each is drawn. */
const PLAN_WEIGHTS = { kiku: 5, botan: 4, yanagi: 3, ring: 2, heart: 1, hoshi: 3 };

/**
 * The bursts of a show, the same on every page: each { t, x, y, z, size,
 * preset, launchX } with `t` the burst's ms from the show's start and
 * `preset` a preset id. The rocket leaves `SHOW.riseMs` before `t` from
 * `launchX` at `FIELD.groundY`. A few bursts open it, a steady run with
 * pairs and triples follows, and the finale crowds the last stretch. The sky
 * is clear for the last few seconds.
 */
export function planOf(show) {
  const ms = show.end - show.start;
  const next = numbersFrom(Math.floor(show.start / 1000));
  const total = Object.values(PLAN_WEIGHTS).reduce((sum, w) => sum + w, 0);
  const pick = () => {
    let roll = next() * total;
    return presetIds.find((id) => (roll -= PLAN_WEIGHTS[id]) < 0) ?? presetIds[0];
  };
  const finale = Math.min(20000, ms * 0.14);
  const last = ms - 3000;
  const bursts = [];
  const add = (t, preset = pick(), scale = 1) => {
    if (t < SHOW.riseMs || t > last) return;
    const f = FIELD.show;
    const x = within(next, f.x);
    bursts.push({
      t: Math.round(t),
      x,
      y: within(next, f.y),
      z: within(next, f.z),
      size: within(next, f.size) * scale,
      preset,
      launchX: x + (next() - 0.5) * 4,
    });
  };
  for (let t = SHOW.riseMs; t < SHOW.riseMs + 2400; t += 800) add(t);
  for (let t = SHOW.riseMs + 4000; t < last - finale; t += 1100 + next() * 1100) {
    add(t);
    const extra = next();
    if (extra > 0.66) add(t + 260);
    if (extra > 0.9) add(t + 520, "yanagi");
  }
  for (let t = last - finale; t < last - 1600; t += 300 + next() * 250) add(t, pick(), 0.85);
  add(last - 900, "yanagi", 1.35);
  add(last - 800, "kiku", 1.2);
  return bursts.sort((a, b) => a.t - b.t);
}

/**
 * Where the `n`th launch by a guest in a show bursts: { x, y, z, size,
 * launchX }, the same on every page.
 */
export function launchSpot(show, n) {
  const next = numbersFrom(Math.floor(show.start / 1000) ^ Math.imul(n + 1, 0x2545f491));
  const f = FIELD.guest;
  const x = within(next, f.x);
  return { x, y: within(next, f.y), z: within(next, f.z), size: within(next, f.size), launchX: x + (next() - 0.5) * 3 };
}

/**
 * The day's tallies as a file kept them: { day, shows: { [start]: { launches,
 * tally: { [tag]: n } } } }. Another day's, or anything malformed, starts empty.
 */
export function readTally(value, today) {
  const kept = { day: today, shows: {} };
  if (!value || typeof value !== "object" || value.day !== today) return kept;
  for (const [start, show] of Object.entries(value.shows ?? {})) {
    if (!Number.isFinite(Number(start)) || !Number.isInteger(show?.launches) || show.launches < 0) continue;
    const tally = {};
    for (const [tag, n] of Object.entries(show.tally ?? {})) if (Number.isInteger(n) && n > 0) tally[tag] = n;
    kept.shows[start] = { launches: show.launches, tally };
  }
  return kept;
}

/** A show's tally as rows, most launches first and then by label: [{ tag, n }], at most `top`. */
export function tallyRows(tally, top = SHOW.top) {
  return Object.entries(tally)
    .map(([tag, n]) => ({ tag, n }))
    .sort((a, b) => b.n - a.n || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0))
    .slice(0, top);
}

/** "이번 불꽃 1등: 서울 3반 (7발)", ties named together, or null when no 소속 launched. */
export function winnerLine(rows) {
  const best = rows[0]?.n;
  if (!best) return null;
  const tags = rows.filter((row) => row.n === best).map((row) => row.tag);
  return `이번 불꽃 1등: ${tags.join(", ")} (${best}발)`;
}

/** The HUD's chip: "불꽃놀이 12:40 · 7분 전" before a show, "불꽃놀이 · 3:12 남음" during one, else null. */
export function chipLine(now, show) {
  const phase = phaseOf(now, show);
  if (phase === "soon") {
    const minutes = Math.ceil((show.start - now) / minute);
    return `불꽃놀이 ${seoulClock(show.start)} · ${show.start - now < minute ? "곧 시작" : minutes + "분 전"}`;
  }
  if (phase !== "on") return null;
  const left = Math.max(0, Math.ceil((show.end - now) / 1000));
  return `불꽃놀이 · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} 남음`;
}
