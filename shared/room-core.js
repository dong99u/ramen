import { CAT } from "./cat.js";
import contract from "./contract.json" with { type: "json" };
import { dishIds, fullBowl } from "./dishes.js";
import { LINE, holdInLine, leashFor } from "./line.js";
import { PACE, advance as advanceGame, call as callGame, leave as leaveGame, paced, playing, regather as regatherGame, running, seen as gameSeen, start as startGame } from "./game.js";
import { daruma } from "./daruma.js";
import { kankeri } from "./kankeri.js";
import { keidoro } from "./keidoro.js";
import { beigoma } from "./beigoma.js";
import { KINDS, isHome, laid, lapsed, putBack, things, whyNotMove } from "./loose.js";
import { DEMAE_RULES } from "./demae.js";
import { fieldsOf, mayStart, plays, whyNot } from "./play.js";
import { STANDS, fullAt, sealCount, sealIds, sealsOf } from "./rally.js";
import { STREET } from "./street.js";
import { advance, can, freshVisit } from "./visit.js";

const { world } = contract;

/** 놀이터 놀이: the games of the park's field, by kind (shared/game.js). */
const games = { kankeri, daruma, keidoro, beigoma };

export const defaultRules = Object.freeze({
  // Six on the stools, a full line behind them and a few more walking up or looking on.
  capacity: 24,
  lineMax: LINE.places,
  cookMs: 7000,
  serveMs: 2000,
  greetMs: 2600,
  greetAgainMs: 20000,
  biteMs: 2400,
  sayMs: 1200,
  lineMs: 1500,
  lineBurst: 3,
  lineStrikes: 3,
  lineCoolMs: 10000,
  sitReach: 3,
  greetRearm: 1.5,
  clearMs: 90000,
  choreMs: 2500,
  newsMs: 2500,
  mealNewsMs: 6000,
  newsHoldMs: 3500,
  newsGapMs: 20000,
  newsLastMs: 30 * 60000,
  callMs: 20000,
  holdMs: 25000,
  idleAskMs: 60000,
  idleStandMs: 30000,
  doneAskMs: 60000,
  doneStandMs: 60000,
  askMs: 8000,
  pickMs: 5000,
  canMs: 180000,
  catMs: CAT.slotMs,
  cat: null,
  asksPerMinute: 4,
  askRestMs: 5000,
  playsPerMinute: 30,
  pranksPerMinute: 6,
  prankRestMs: 3000,
  slowMs: 40000,
  slowHurriedMs: 25000,
  lingerMs: 30000,
  rapAgainMs: 30000,
  rapLeadMs: 1500,
  rapClearMs: 5000,
  ownerGapMs: 4000,
  tellMs: 10000,
  heckleHushMs: 30000,
  goldfishRestMs: 3000,
  shootRestMs: 3000,
  // 놀이터 놀이 (shared/game.js) and 깡통차기 (shared/kankeri.js).
  gatherIdleMs: 120000,
  gameStartMs: 3000,
  gameOverMs: 8000,
  // 빠르기와 대시 (shared/game.js `PACE`): how fast the room believes a player of a game that runs, and the dash that is faster for a moment.
  gameRunSpeed: PACE.runSpeed,
  dashMs: PACE.dashMs,
  dashTimes: PACE.dashTimes,
  dashRestMs: PACE.dashRestMs,
  kankeriCountMs: 10000,
  kankeriRecountMs: 5000,
  kankeriRoundMs: 180000,
  // 몸으로 하는 판정 (shared/game.js `TOUCH`): how near the 술래's body is to the can to have a foot on it, what the room allows past that, and how long they look at a hider to call them out.
  kankeriStepReach: 0.9,
  kankeriSlack: 0.8,
  kankeriAimMs: 500,
  // だるまさんが転んだ (shared/daruma.js): its times, and the metres a runner may be off their mark under the 술래's eyes.
  darumaReadyMs: 8000,
  darumaChantMinMs: 1200,
  darumaChantMaxMs: 5000,
  darumaRushMs: 400,
  darumaGraceMs: 300,
  darumaLookMinMs: 1000,
  darumaLookMaxMs: 4000,
  darumaRoundMs: 120000,
  darumaStill: 0.3,
  darumaTouchReach: 0.9,
  darumaSlack: 0.8,
  // ケイドロ (shared/keidoro.js): its times, the metres a police guest catches within and a thief frees within, and what the room allows past them.
  keidoroCountMs: 10000,
  keidoroRoundMs: 180000,
  keidoroSafeMs: 3000,
  keidoroReach: 0.9,
  keidoroFreeReach: 0.5,
  keidoroSlack: 0.8,
  // ベーゴマ (shared/beigoma.js): how long the players have to throw, how long the tops spin, and how far from the chalk a throw is allowed.
  beigomaThrowMs: 45000,
  beigomaBattleMs: 90000,
  beigomaThrowReach: 1.2,
  // 고슈인 (shared/rally.js): how many seals fill a book. Every stand, unless a test wants a short rally.
  goshuinFull: STANDS.length,
  // 데마에 (shared/demae.js): the limit, the rest between two, the speeds the room believes, and what spills the soup.
  ...DEMAE_RULES,
  sky: null,
});

export const phrases = Object.freeze([
  "안녕하세요!",
  "맛있게 드세요!",
  "따뜻하네요.",
  "비가 많이 오네요.",
  "여기 정말 맛있어요!",
  "먼저 갈게요. 안녕히 계세요!",
]);

export const stoolSpots = Object.freeze(
  world.stoolX.map((x) => Object.freeze({ x, z: world.stoolZ })),
);
export const seatYaw = Math.PI;
export const standOff = 0.55;
export const cartSpot = Object.freeze({ x: 0, z: 0 });
/** Where a guest may say they stand: on the one outline (shared/street.js), and not inside the cart. */
export const walkable = Object.freeze({
  allow: STREET,
  block: [world.cartBody],
});

const mix = (low, high, t) => low + (high - low) * t;
const spotsIn = ([minZ, maxZ], places) =>
  Object.freeze(
    places.map(([u, v]) =>
      Object.freeze({
        x: mix(world.alleyRun.minX, world.alleyRun.maxX, u),
        z: mix(minZ, maxZ, v),
      }),
    ),
  );

/** Where a guest first stands: one spot for each guest a full cart holds, none within a step of another. */
export const spawnSpots = spotsIn(world.spawnZ, [
  [0.4, 0.1],
  [0.6, 0.3],
  [0.3, 0.5],
  [0.7, 0.65],
  [0.5, 0.82],
  [0.35, 0.97],
  [0.65, 0],
  [0.45, 0.4],
  [0.75, 1],
  [0.25, 0.26],
  [0.25, 0.74],
  [0.75, 0.42],
]);

/**
 * Where a guest who came over from another cart stands: just up the alley from its
 * mouth, outside the owner's greeting, so walking in is greeted like any arrival.
 */
const mouthZ = [world.alleyRun.minZ + 1.8, world.alleyRun.minZ + 4.6];
const mouthSpots = spotsIn(mouthZ, [
  [0.4, 0],
  [0.62, 0.14],
  [0.27, 0.29],
  [0.75, 0.43],
  [0.5, 0.46],
  [0.37, 0.68],
  [0.63, 0.79],
  [0.48, 1],
]);

const minute = 60000;

/**
 * What the owner may pass on, in the order he gets round to it. Each row answers with
 * the numbers of its line, or null when the line would not be true right now.
 */
const newsTable = [
  // 맛집 후기: a review left on the board lately, in the guest's own words (shared/festival.js NOTE.quoteMs).
  ["review", ({ alley }) => (alley.quote ? { text: alley.quote.text, bowls: alley.quote.bowls } : null)],
  [
    "lastGuest",
    ({ last, now, listener, rules }) =>
      last && last.id !== listener && now - last.at <= rules.newsLastMs
        ? { dish: last.dish, minutes: Math.floor((now - last.at) / minute) }
        : null,
  ],
  [
    "topDish",
    ({ alley: { top } }) =>
      top && top.count >= 2 ? { dish: top.dish, count: top.count } : null,
  ],
  [
    "nextFull",
    ({ alley }) => {
      const full = alley.chain
        .filter(
          (cart) =>
            cart.cart !== alley.cart &&
            (cart.seated >= alley.capacity || cart.guests >= alley.places),
        )
        .sort(
          (a, b) => Math.abs(a.cart - alley.cart) - Math.abs(b.cart - alley.cart),
        )[0];
      return full ? { cart: full.cart } : null;
    },
  ],
  ["bowls", ({ alley }) => (alley.bowls >= 1 ? { count: alley.bowls } : null)],
  ["carts", ({ alley }) => (alley.open >= 2 ? { count: alley.open } : null)],
  [
    "yesterday",
    ({ alley }) => (alley.yesterday >= 1 ? { count: alley.yesterday } : null),
  ],
];

export const newsTopics = Object.freeze(newsTable.map(([topic]) => topic));

/** The next true line after the one this cart heard last, never the same one again. */
export function newsFor(facts, told = null) {
  const start = newsTopics.indexOf(told) + 1;
  for (let step = 0; step < newsTable.length; step += 1) {
    const [topic, numbers] = newsTable[(start + step) % newsTable.length];
    if (topic === told) continue;
    const detail = numbers(facts);
    if (detail) return { topic, ...detail };
  }
  return null;
}

const idleOwner = () => ({ mode: "idle", guestId: null, dish: null, until: 0 });

const isCount = (value) => Number.isInteger(value) && value >= 0;

function readBowl(value) {
  if (!value || typeof value !== "object") return null;
  const { stool, dish, remaining, at, clearAt } = value;
  if (!isCount(stool) || stool >= world.stoolCount) return null;
  if (!dishIds.includes(dish) || !isCount(remaining) || remaining > fullBowl)
    return null;
  if (!Number.isFinite(at) || !Number.isFinite(clearAt)) return null;
  return { stool, dish, remaining, at, away: value.away === true, clearAt };
}

/** What a cart may keep of a play kind's state while nobody is in it, and read back from a file. */
const isPlain = (value) =>
  ["string", "boolean"].includes(typeof value) || Number.isFinite(value);

/** What a cart keeps while nobody is in it. Anything that does not fit is dropped. */
export function readTrace(value) {
  if (!value || typeof value !== "object") return null;
  const last =
    value.last && dishIds.includes(value.last.dish) && Number.isFinite(value.last.at)
      ? {
          dish: value.last.dish,
          at: value.last.at,
          id: typeof value.last.id === "string" ? value.last.id : null,
        }
      : null;
  const kept = Object.entries(
    value.kept && typeof value.kept === "object" ? value.kept : {},
  ).filter(([, was]) => isPlain(was));
  return {
    stack: isCount(value.stack) ? value.stack : 0,
    told: newsTopics.includes(value.told) ? value.told : null,
    last,
    left: Array.isArray(value.left) ? value.left.map(readBowl).filter(Boolean) : [],
    // What the kinds of the play table kept on the cart. The room that takes it up knows which of it fits its table.
    ...(kept.length > 0 ? { kept: Object.fromEntries(kept) } : null),
  };
}

/** A kept value fits a field when it is of the kind the field starts as; one that starts as null takes any plain value. */
const fitsField = (value, { start }) =>
  isPlain(value) && (start === null || typeof value === typeof start);

const atStart = (holder, { name, start }) => Object.is(holder[name], start);

/** What a play kind keeps on the room or on a guest, as far as it is not at its start: for the snapshot, the seen ones only. */
const keptOn = (room, holder, mine, seenOnly) =>
  Object.fromEntries(
    room.fields
      .filter((field) => mine(field) && (field.seen || !seenOnly) && !atStart(holder, field))
      .map(({ name }) => [name, holder[name]]),
  );

const ofRoom = ({ life }) => life === "room";
const ofGuest = ({ life }) => life !== "room";

export function trace(room) {
  const kept = keptOn(room, room, ofRoom, false);
  return {
    stack: room.stack,
    told: room.told,
    last: room.last && { ...room.last },
    left: room.left.filter(Boolean).map((bowl) => ({ ...bowl })),
    ...(Object.keys(kept).length > 0 ? { kept } : null),
  };
}

export function createRoom({
  code = "local",
  rules,
  trace: kept,
  now = 0,
  plays: table = plays,
  weather = "rain",
} = {}) {
  const room = {
    code,
    rules: { ...defaultRules, ...rules },
    weather,
    plays: table,
    autos: Object.entries(table).filter(([, rule]) => rule.auto),
    fields: fieldsOf(table),
    asks: [],
    askCount: 0,
    guests: new Map(),
    stools: Array(world.stoolCount).fill(null),
    owner: idleOwner(),
    queue: [],
    waiting: [],
    held: Array(world.stoolCount).fill(null),
    left: Array(world.stoolCount).fill(null),
    stack: 0,
    last: null,
    told: null,
    toldAt: -Infinity,
    choreUntil: -Infinity,
    quietAt: -Infinity,
    voices: new Map(),
    // 굴러다니는 것: where each loose thing lies, and the guest who is moving it (shared/loose.js).
    loose: Object.fromEntries(Object.keys(things).map((id) => [id, laid(id)])),
    // 놀이터 놀이: the game the guests are gathering for or playing, or null (shared/game.js).
    game: null,
    alley: null,
    now: 0,
    rev: 0,
  };
  const past = readTrace(kept);
  for (const field of room.fields.filter(ofRoom)) {
    if (field.name in room)
      throw new Error(`play table: the room already has "${field.name}"`);
    const before = past?.kept?.[field.name];
    room[field.name] = fitsField(before, field) ? before : field.start;
  }
  if (!past) return room;
  Object.assign(room, { stack: past.stack, told: past.told, last: past.last });
  for (const bowl of past.left) {
    if (bowl.clearAt > now && room.left[bowl.stool] === null)
      room.left[bowl.stool] = bowl;
    else room.stack += 1;
  }
  return room;
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const touch = (room) => {
  room.rev += 1;
};

const roomWeather = (room) => room.rules.sky ?? room.weather;

export function setWeather(room, kind) {
  if (room.weather === kind) return;
  room.weather = kind;
  if (room.rules.sky == null) touch(room);
}

function pushOut(rect, spot) {
  const gaps = [
    ["x", rect.minX, spot.x - rect.minX],
    ["x", rect.maxX, rect.maxX - spot.x],
    ["z", rect.minZ, spot.z - rect.minZ],
    ["z", rect.maxZ, rect.maxZ - spot.z],
  ];
  if (gaps.some(([, , gap]) => gap <= 0)) return spot;
  const [axis, edge] = gaps.reduce((a, b) => (b[2] < a[2] ? b : a));
  return { ...spot, [axis]: edge };
}

/**
 * 시선: where a seated guest looks, counted in steps of `degrees` from facing
 * the counter. Yaw is positive toward the guest's left and pitch is positive
 * downward; `yaw`, `up` and `down` are the steps a neck can go.
 */
export const gazeSteps = Object.freeze({ degrees: 5, yaw: 12, up: 5, down: 5 });
const ahead = Object.freeze({ yaw: 0, pitch: 0 });

// `|| 0` because a small turn to the right rounds to -0, and the room keeps one zero.
const wholeSteps = (value, low, high) =>
  Number.isFinite(value) ? clamp(Math.round(value), low, high) || 0 : 0;

export const clampGaze = (yaw, pitch) => ({
  yaw: wholeSteps(yaw, -gazeSteps.yaw, gazeSteps.yaw),
  pitch: wholeSteps(pitch, -gazeSteps.up, gazeSteps.down),
});

export function clampToWalk(x, z) {
  let best = null;
  let bestGap = Infinity;
  for (const rect of walkable.allow) {
    const spot = {
      x: clamp(x, rect.minX, rect.maxX),
      z: clamp(z, rect.minZ, rect.maxZ),
    };
    const gap = (spot.x - x) ** 2 + (spot.z - z) ** 2;
    if (gap < bestGap) [best, bestGap] = [spot, gap];
  }
  return walkable.block.reduce((spot, rect) => pushOut(rect, spot), best);
}

/** Nobody sits there and it is kept for nobody. */
const isOpen = (room, stool) =>
  room.stools[stool] === null && room.held[stool] === null;

/**
 * Stools a guest who walks up could take this moment. While anyone stands in the
 * line there are none: a stool that comes free belongs to the head of the line.
 */
export const openStools = (room) =>
  room.waiting.length > 0
    ? 0
    : room.stools.filter((holder, stool) => isOpen(room, stool)).length;

const heldFor = (room, id) => room.held.findIndex((hold) => hold?.id === id);
const hasPlace = (room, id) => room.waiting.includes(id) || heldFor(room, id) >= 0;

/** How many guests come before this one: everyone called, and the line ahead of them or all of it. */
function aheadOf(room, id) {
  const place = room.waiting.indexOf(id);
  return (
    room.held.filter(Boolean).length + (place < 0 ? room.waiting.length : place)
  );
}

/** Where the room lets a guest stand who asked for `spot`: anywhere, unless they are in the line, then at their place in it. */
function inLine(room, guest, spot) {
  if (guest.linePlace === null) return spot;
  const held = holdInLine(guest.linePlace, spot, guest.leash);
  guest.leash = held.leash;
  return clampToWalk(held.spot.x, held.spot.z);
}

function freeStoolNear(room, x, tieX = x) {
  let best = null;
  let bestScore = Infinity;
  room.stools.forEach((holder, index) => {
    if (!isOpen(room, index)) return;
    const spot = stoolSpots[index];
    const score = Math.abs(spot.x - x) + Math.abs(spot.x - tieX) * 1e-3;
    if (score < bestScore) [best, bestScore] = [index, score];
  });
  return best;
}

function pickStool(room, guest, wanted) {
  if (wanted === undefined || wanted === null)
    return freeStoolNear(room, guest.x);
  if (isOpen(room, wanted)) return wanted;
  return freeStoolNear(room, stoolSpots[wanted].x, guest.x);
}

const reachToCounter = (guest) =>
  Math.min(
    ...stoolSpots.map((spot) => Math.hypot(spot.x - guest.x, spot.z - guest.z)),
  );

function freeSpot(room, spots) {
  const taken = [...room.guests.values()];
  return (
    spots.find((spot) =>
      taken.every((g) => Math.hypot(g.x - spot.x, g.z - spot.z) > 0.8),
    ) ?? spots[room.guests.size % spots.length]
  );
}

const emit = (events, kind, id, t, detail) =>
  events.push({ kind, id, t, ...detail });

const refuse = (events, room, id, action, reason, detail) =>
  emit(events, "refused", id, room.now, { only: id, action, reason, ...detail });

/** What a game's session says happened (shared/game.js `news`) is told to everyone in the room. */
function tellGame(events, room, told) {
  for (const { kind, id, ...detail } of told) emit(events, kind, id, room.now, detail);
}

const order = (guest) => ({ dish: guest.visit.dish, stool: guest.stool });

/** Puts what the play kinds keep on a guest back to where it starts, for the lives that are over. */
function startOver(room, guest, ...over) {
  for (const { name, start, life } of room.fields)
    if (over.includes(life)) guest[name] = start;
}

/** Whether the guest keeps something for as long as they stay where they are, like a seat on the bench. */
const onSpot = (room, guest) =>
  room.fields.some((field) => field.life === "spot" && !atStart(guest, field));

/** A still pose this far from such a spot is not a wobble of the hand: the guest is somewhere else. */
const spotReach = 1.5;

/** What a kind keeps on this guest for their spot is not at its start. */
const keepsSpot = (rule, guest) =>
  [rule.state?.spot, rule.memory?.spot].some((kept) =>
    Object.entries(kept ?? {}).some(([name, start]) => !Object.is(guest[name], start)),
  );

/** The guest leaves the spot they were put on: each kind that kept it hears so (`left`), and the spot starts over. */
function leaveSpot(room, guest) {
  for (const rule of Object.values(room.plays)) if (rule.left && keepsSpot(rule, guest)) rule.left(room, guest);
  startOver(room, guest, "spot");
}

function seat(room, guest, stool) {
  room.stools[stool] = guest.id;
  leaveSpot(room, guest);
  Object.assign(guest, {
    stool,
    x: stoolSpots[stool].x,
    z: stoolSpots[stool].z,
    yaw: seatYaw,
    moving: false,
    running: false,
    floor: 0,
    posedAt: room.now,
    gaze: ahead,
  });
}

function leaveLine(room, id) {
  room.waiting = room.waiting.filter((waiter) => waiter !== id);
  const stool = heldFor(room, id);
  if (stool >= 0) room.held[stool] = null;
  return stool >= 0 ? stool : null;
}

function release(room, guest) {
  if (guest.stool !== null) room.stools[guest.stool] = null;
  guest.stool = null;
  guest.gaze = ahead;
  guest.newsAt = Infinity;
  guest.askedAt = null;
  // 국자: a thief who is off the stool before the ladle falls still owes it (shared/play.js `rap`).
  if (room.now < guest.paysAt) guest.told = true;
  startOver(room, guest, "seat", "bowl");
  leaveLine(room, guest.id);
  room.queue = room.queue.filter((id) => id !== guest.id);
  // An order in hand is dropped with its guest. A greeting, or a rap already begun, he sees through.
  if (room.owner.guestId === guest.id && room.owner.dish !== null)
    room.owner = idleOwner();
}

const hadBowl = (visit) => visit.phase === "served" || visit.phase === "finished";

function leaveBowl(room, guest, stool, visit) {
  if (stool === null || !hadBowl(visit)) return;
  room.left[stool] = {
    stool,
    dish: visit.dish,
    remaining: visit.remaining,
    at: room.now,
    away: false,
    clearAt: room.now + room.rules.clearMs,
  };
  room.last = { dish: visit.dish, at: room.now, id: guest.id };
}

function clearBowl(room, stool, events, id, by) {
  const { dish, remaining, away } = room.left[stool];
  room.left[stool] = null;
  room.stack += 1;
  room.choreUntil = room.now + room.rules.choreMs;
  emit(events, "cleared", id, room.now, {
    stool,
    dish,
    remaining,
    away,
    by,
    stack: room.stack,
  });
  touch(room);
}

function sitDown(room, guest, stool, events, detail) {
  seat(room, guest, stool);
  // A guest who sits at the cart is out of the game on the field.
  tellGame(events, room, leaveGame(room, guest.id, games));
  emit(events, "sat", guest.id, room.now, { stool, ...detail });
  if (room.left[stool]) clearBowl(room, stool, events, guest.id, "sit");
}

/** The guest leaves the stool for the street; a bowl they were served stays behind. */
function getUp(room, guest, before, events, detail) {
  const stool = guest.stool;
  release(room, guest);
  leaveBowl(room, guest, stool, before);
  guest.z = stoolSpots[stool].z + standOff;
  guest.posedAt = room.now;
  emit(events, "stood", guest.id, room.now, { stool, ...detail });
}

/**
 * The guest has just come to rest in a phase of the visit. From here the owner
 * counts to his one line of news, and to asking for the stool when someone waits.
 */
function restFrom(room, guest) {
  const { phase } = guest.visit;
  guest.restAt = room.now;
  guest.askedAt = null;
  const wait =
    phase === "menu"
      ? room.rules.newsMs
      : phase === "finished"
        ? room.rules.mealNewsMs
        : Infinity;
  guest.newsAt = Math.max(room.now, room.choreUntil) + wait;
}

const guestActs = {
  sit: {
    guard(room, guest) {
      if (reachToCounter(guest) > room.rules.sitReach) return { reason: "far" };
      if (heldFor(room, guest.id) >= 0 || openStools(room) > 0) return null;
      return { reason: "full", ahead: aheadOf(room, guest.id) };
    },
    effect(room, guest, input, events) {
      const kept = leaveLine(room, guest.id);
      sitDown(room, guest, kept ?? pickStool(room, guest, input.stool), events);
    },
  },
  choose: {},
  order: {
    effect(room, guest, input, events) {
      const ahead = room.queue.length + (room.owner.dish === null ? 0 : 1);
      room.queue.push(guest.id);
      emit(events, "ordered", guest.id, room.now, { ...order(guest), ahead });
    },
  },
  eat: {
    guard(room, guest) {
      const wait = guest.biteAt + room.rules.biteMs - room.now;
      return wait > 0 ? { reason: "tooSoon", wait } : null;
    },
    effect(room, guest, input, events) {
      guest.biteAt = room.now;
      const { remaining } = guest.visit;
      emit(events, "bite", guest.id, room.now, {
        ...order(guest),
        remaining,
        sip: remaining === 0,
      });
      if (remaining === 0) {
        // 맛집 후기: the bowls this guest emptied at this cart, and the last of them, for the badge of a review.
        guest.bowls += 1;
        guest.ate = guest.visit.dish;
        emit(events, "finished", guest.id, room.now, { ...order(guest), bowls: guest.bowls });
      }
    },
  },
  again: {
    guard: (room) => (room.waiting.length > 0 ? { reason: "waiting" } : null),
    effect(room) {
      room.stack += 1;
    },
  },
  stand: {
    effect(room, guest, input, events, before) {
      getUp(room, guest, before, events);
    },
  },
};

/**
 * What a guest on their feet does about the line. Each answers with why it was
 * refused, or with nothing when it was done. Nothing here is counted per
 * address: a whole campus may come in from one, so every guest has a place of
 * their own.
 */
const lineActs = {
  wait(room, guest, input, events) {
    if (hasPlace(room, guest.id)) return "already";
    if (openStools(room) > 0) return "free";
    if (room.waiting.length >= lineLength(room)) return "lineFull";
    room.waiting.push(guest.id);
    emit(events, "waited", guest.id, room.now, { place: room.waiting.length });
    return null;
  },
  unwait(room, guest, input, events) {
    if (!hasPlace(room, guest.id)) return "notWaiting";
    const stool = leaveLine(room, guest.id);
    emit(events, "unwaited", guest.id, room.now, { stool, why: "self" });
    return null;
  },
  accept(room, guest, input, events) {
    const stool = heldFor(room, guest.id);
    const hold = room.held[stool];
    if (!hold) return "notCalled";
    if (hold.accepted) return "already";
    Object.assign(hold, { accepted: true, until: room.now + room.rules.holdMs });
    emit(events, "accepted", guest.id, room.now, { stool, until: hold.until });
    return null;
  },
};

/** The most guests the line holds: the rule, never more than the line has places. */
export const lineLength = (room) => Math.min(room.rules.lineMax, LINE.places);

/**
 * A guest's place in the line moved, or they came into it: from where they
 * stand they may walk to the new place, and the room keeps them on that way.
 */
function releash(room) {
  room.waiting.forEach((id, place) => {
    const guest = room.guests.get(id);
    if (guest.linePlace === place) return;
    guest.linePlace = place;
    guest.leash = leashFor(place, guest);
  });
  for (const guest of room.guests.values())
    if (guest.linePlace !== null && room.waiting[guest.linePlace] !== guest.id) guest.linePlace = null;
}

export const guestActions = Object.freeze([
  ...Object.keys(guestActs),
  ...Object.keys(lineActs),
]);

function greetOnApproach(room, guest, events) {
  const reach = Math.hypot(guest.x - cartSpot.x, guest.z - cartSpot.z);
  if (guest.near) {
    if (reach > world.greetRadius + room.rules.greetRearm) guest.near = false;
    return;
  }
  if (reach > world.greetRadius) return;
  guest.near = true;
  if (room.now - guest.greetedAt < room.rules.greetAgainMs) return;
  guest.greetedAt = room.now;
  emit(events, "greeted", guest.id, room.now);
  if (!["idle", "greeting"].includes(room.owner.mode) || room.queue.length > 0) return;
  room.owner = {
    mode: "greeting",
    guestId: guest.id,
    dish: null,
    until: room.now + room.rules.greetMs,
  };
  touch(room);
}

/**
 * A guest who comes back with a visit they had begun takes it up again on a stool,
 * their own if it is open. When no stool is open to a walk-in they are one: they
 * come back on their feet behind where they sat, and may join the line.
 */
function restore(room, guest, carry, events) {
  guest.visit = freshVisit(carry.visit.dish);
  if (carry.visit.phase === "street") return;
  if (openStools(room) === 0) {
    if (carry.stool !== null)
      Object.assign(guest, {
        x: stoolSpots[carry.stool].x,
        z: stoolSpots[carry.stool].z + standOff,
      });
    return refuse(events, room, guest.id, "sit", "full", {
      ahead: aheadOf(room, guest.id),
      returning: true,
    });
  }
  const stool = pickStool(room, guest, carry.stool);
  const own = carry.stool === null ? null : room.left[carry.stool];
  if (own && !own.away && own.dish === carry.visit.dish && hadBowl(carry.visit))
    room.left[carry.stool] = null;
  guest.visit = { ...carry.visit };
  sitDown(room, guest, stool, events, { carried: true });
  restFrom(room, guest);
  if (guest.visit.phase !== "cooking") return;
  guestActs.order.effect(room, guest, null, events);
}

/** What the room counts on a guest for the play round: what they did, and what was asked of and played on them. */
const tallies = ["plays", "playAt", "misses", "restUntil", "pranks", "bowls", "ate"];

/**
 * What the room knows of a guest beyond the visit they carry, for a guest the
 * server takes out and puts back in one breath: the page that played alone
 * while its link was down comes back with the visit as it stands there
 * (room.js `enter`). Hand it to the `join` that follows as `kept`.
 */
export function keepsake(room, id) {
  const guest = room.guests.get(id);
  if (!guest) return null;
  return {
    stool: guest.stool,
    visit: { ...guest.visit },
    fields: keptOn(room, guest, ofGuest, false),
    ...Object.fromEntries(tallies.map((name) => [name, guest[name]])),
  };
}

/**
 * The guest of a `keepsake` is the guest they were. What the kinds kept on them
 * comes along for as long as its life says: a guest's always (a can in the
 * hand, with the time it has left), a seat's on the same stool, a bowl's when
 * it is the same bowl, which is the same dish on that stool with no more left
 * in it than there was, and a spot's never.
 */
function takeUp(room, guest, was) {
  const sameSeat = guest.stool !== null && guest.stool === was.stool;
  const sameBowl =
    sameSeat &&
    hadBowl(was.visit) &&
    hadBowl(guest.visit) &&
    guest.visit.dish === was.visit.dish &&
    guest.visit.remaining <= was.visit.remaining;
  // A spot (a seat of the bench) was given up when the socket closed: the guest is back on their feet.
  const lasts = { guest: true, seat: sameSeat, bowl: sameBowl, spot: false };
  for (const { name, life } of room.fields)
    if (lasts[life] && Object.hasOwn(was.fields, name)) guest[name] = was.fields[name];
  for (const name of tallies) guest[name] = was[name];
}

/**
 * How long a guest must wait before the next typed line, 0 when it may go now.
 * A few lines may follow each other, then one per `lineMs`; a guest who keeps
 * typing into that limit is not heard at all for `lineCoolMs`.
 */
function lineWait(room, guest) {
  const { lineMs, lineBurst, lineStrikes, lineCoolMs } = room.rules;
  if (room.now < guest.hushUntil) return guest.hushUntil - room.now;
  guest.lineCredit = Math.min(
    lineBurst * lineMs,
    guest.lineCredit + room.now - guest.lineAt,
  );
  guest.lineAt = room.now;
  if (guest.lineCredit >= lineMs) {
    guest.lineCredit -= lineMs;
    guest.lineMisses = 0;
    return 0;
  }
  guest.lineMisses += 1;
  if (guest.lineMisses < lineStrikes) return lineMs - guest.lineCredit;
  guest.lineMisses = 0;
  guest.hushUntil = room.now + lineCoolMs;
  return lineCoolMs;
}

/**
 * What a guest may still say is theirs alone: classmates who come in from one
 * campus address each talk with an allowance of their own. A guest who leaves
 * and comes back under the same id picks theirs up where they left it, so
 * walking out and in again does not fill it.
 */
const voiceFields = ["lineCredit", "lineAt", "lineMisses", "hushUntil", "saidAt"];
const voicesKept = 64;

function keepVoice(room, guest) {
  room.voices.delete(guest.id);
  room.voices.set(guest.id, Object.fromEntries(voiceFields.map((name) => [name, guest[name]])));
  while (room.voices.size > voicesKept) room.voices.delete(room.voices.keys().next().value);
}

function takeVoice(room, guest) {
  const kept = room.voices.get(guest.id);
  if (!kept) return;
  room.voices.delete(guest.id);
  Object.assign(guest, kept);
}

const named = (why) => (typeof why === "string" ? { reason: why } : (why ?? null));

/** What the table, and then the kind's own guard, has against these two doing it right now. */
const forbidden = (room, rule, actor, target, input) =>
  whyNot(rule, {
    now: room.now,
    sky: roomWeather(room),
    actor,
    target,
    pick: input.pick,
    cart: room,
    rules: room.rules,
  }) ?? named(rule.guard?.(room, actor, target, input));

/**
 * Why this guest may not do one more of a kind yet: its own pause has not
 * passed, they did it `perMinute` times within the minute, or everything they
 * did within the minute adds up to `playsPerMinute`.
 */
function tooOften(room, actor, kind, rule) {
  const wait = (actor.playAt[kind] ?? -Infinity) - room.now;
  if (wait > 0) return { reason: "tooSoon", wait };
  actor.plays = actor.plays.filter(([, at]) => at > room.now - minute);
  const same = actor.plays.filter(([played]) => played === kind);
  const shared = rule.apart ? [] : actor.plays.filter(([played]) => !room.plays[played]?.apart);
  const over =
    same.length >= (rule.perMinute ?? Infinity)
      ? same
      : shared.length >= room.rules.playsPerMinute
        ? shared
        : null;
  return over ? { reason: "tooMany", wait: over[0][1] + minute - room.now } : null;
}

const askOf = (room, id) => room.asks.find((ask) => ask.from === id || ask.to === id);

/**
 * A guest is in one request at a time, as the one who asked or the one who was
 * asked. And a guest is left alone for a moment after saying no, and once
 * `asksPerMinute` requests to them within the minute came to nothing. That is
 * counted on the guest who is asked, because they stay: whoever asks may come
 * back under another id, or be many.
 */
function taken(room, actor, target) {
  const mine = askOf(room, actor.id);
  if (mine)
    return mine.from === actor.id ? { reason: "asking" } : { reason: "busy", of: "me" };
  if (askOf(room, target.id)) return { reason: "busy", of: "them" };
  target.misses = target.misses.filter((at) => at > room.now - minute);
  const wait = Math.max(
    target.restUntil - room.now,
    target.misses.length >= room.rules.asksPerMinute ? target.misses[0] + minute - room.now : 0,
  );
  return wait > 0 ? { reason: "rest", wait } : null;
}

/**
 * A guest takes only so many pranks, whoever plays them: one in `prankRestMs`
 * and `pranksPerMinute` in a minute. That is counted on the guest they land
 * on, as requests are and for the same reason: the one who plays them may come
 * back under another id, or be many.
 */
function pestered(room, target) {
  const { prankRestMs, pranksPerMinute } = room.rules;
  target.pranks = target.pranks.filter((at) => at > room.now - minute);
  const wait = Math.max(
    (target.pranks.at(-1) ?? -Infinity) + prankRestMs - room.now,
    target.pranks.length >= pranksPerMinute ? target.pranks[0] + minute - room.now : 0,
  );
  return wait > 0 ? { reason: "rest", wait } : null;
}

/** News of a request goes to the two it is between and to nobody else at the cart. */
function tellPair(events, room, kind, ask, detail) {
  for (const only of [ask.to, ask.from])
    if (room.guests.has(only))
      emit(events, kind, ask.from, room.now, {
        only,
        play: ask.play,
        to: ask.to,
        n: ask.n,
        ...detail,
      });
}

const dropAsk = (room, ask) => {
  room.asks = room.asks.filter((other) => other !== ask);
};

/**
 * A request comes to nothing. `of` is whose turn it would have been to change
 * when the table turned the yes down, as the guest who asked would be told:
 * "me" is that guest, "them" the one who was asked.
 */
function endAsk(room, ask, why, events, of) {
  dropAsk(room, ask);
  const asked = room.guests.get(ask.to);
  if (asked) {
    asked.misses.push(room.now);
    if (why === "no") asked.restUntil = room.now + room.rules.askRestMs;
  }
  tellPair(events, room, "declined", ask, { why, ...(of ? { of } : null) });
}

function unask(room, id, why, events) {
  for (const ask of room.asks.filter((ask) => ask.from === id || ask.to === id))
    endAsk(room, ask, why, events);
}

/**
 * It happens. What the kind's `apply` answers is what everyone at the cart
 * hears. A kind the server starts is about its target, or about nobody.
 */
function perform(room, kind, actor, target, input, events) {
  const rule = room.plays[kind];
  const about = (actor ?? target)?.id ?? null;
  const told = {
    play: kind,
    ...(actor && target ? { to: target.id } : null),
    ...(rule.owner ? { by: "owner" } : null),
  };
  const takes = rule.owner ? (rule.takes?.(room, input) ?? 0) : 0;
  const made = [rule.apply?.(room, actor, target, input) ?? {}].flat();
  for (const { kind: other, id, ...detail } of made) {
    if (other) emit(events, other, id ?? about, room.now, detail);
    else emit(events, "played", about, room.now, { ...told, ...detail });
  }
  if (rule.owner) {
    const { ownerGapMs } = room.rules;
    if (takes > 0)
      room.owner = { mode: kind, guestId: about, dish: null, until: room.now + takes };
    room.quietAt = room.now + ownerGapMs;
    room.choreUntil = room.now + Math.max(ownerGapMs, takes);
  }
  if ((rule.apply && !rule.unseen) || takes > 0) touch(room);
}

/** The asked guest answers. A yes is worth what the two may still do at that moment. */
function answerAsk(room, ask, yes, events) {
  const rule = room.plays[ask.play];
  const actor = room.guests.get(ask.from);
  const target = room.guests.get(ask.to);
  const input = { pick: ask.pick };
  const no = yes ? forbidden(room, rule, actor, target, input) : { reason: "no" };
  if (no) return endAsk(room, ask, no.reason, events, no.of);
  if (rule.secret) {
    Object.assign(ask, { picks: [null, null], until: room.now + room.rules.pickMs });
    return tellPair(events, room, "picking", ask, { until: ask.until });
  }
  dropAsk(room, ask);
  perform(room, ask.play, actor, target, input, events);
}

function reveal(room, ask, events) {
  dropAsk(room, ask);
  const input = { pick: ask.pick, picks: ask.picks };
  perform(room, ask.play, room.guests.get(ask.from), room.guests.get(ask.to), input, events);
}

const handlers = {
  join(room, input, events) {
    if (room.guests.has(input.id))
      return refuse(events, room, input.id, "join", "duplicate");
    if (room.guests.size >= room.rules.capacity)
      return refuse(events, room, input.id, "join", "full");
    const spot = input.at
      ? clampToWalk(input.at.x, input.at.z)
      : freeSpot(room, input.mouth ? mouthSpots : spawnSpots);
    const guest = {
      id: input.id,
      name: input.name,
      look: { ...input.look },
      x: spot.x,
      z: spot.z,
      yaw: input.at?.yaw ?? seatYaw,
      moving: false,
      running: false,
      // 점프: the height of what the guest stands on, the ground or the top of something low (shared/jump.js).
      floor: 0,
      calm: input.calm === true,
      aff: input.aff ?? null,
      bowls: 0,
      ate: null,
      // 단골: a guest the server seats itself (regulars.js). No page's hello can say so.
      regular: input.regular === true,
      plays: [],
      playAt: {},
      misses: [],
      restUntil: -Infinity,
      pranks: [],
      stool: null,
      gaze: ahead,
      visit: freshVisit(),
      near: false,
      greetedAt: -Infinity,
      biteAt: -Infinity,
      saidAt: -Infinity,
      lineCredit: room.rules.lineBurst * room.rules.lineMs,
      lineAt: room.now,
      lineMisses: 0,
      hushUntil: -Infinity,
      posedAt: room.now,
      newsAt: Infinity,
      heard: false,
      restAt: room.now,
      askedAt: null,
      gone: false,
      backAt: -Infinity,
      linePlace: null,
      leash: Infinity,
    };
    takeVoice(room, guest);
    startOver(room, guest, "guest", "seat", "bowl", "spot");
    room.guests.set(guest.id, guest);
    emit(events, "joined", guest.id, room.now, {
      name: guest.name,
      look: { ...guest.look },
      carried: Boolean(input.at || input.carry),
    });
    if (input.carry) restore(room, guest, input.carry, events);
    if (input.kept) takeUp(room, guest, input.kept);
    // 고슈인: the book is the guest's across visits. Their page says which stands it has, and a book that was full keeps its mark.
    if (input.seals?.length) guest.seals = sealsOf([...sealIds(guest.seals), ...input.seals]);
    if (sealCount(guest.seals) >= fullAt(room.rules) && !guest.look.seal) guest.look = { ...guest.look, seal: true };
    guest.near =
      Math.hypot(guest.x - cartSpot.x, guest.z - cartSpot.z) <=
      world.greetRadius;
    touch(room);
  },

  leave(room, input, events) {
    const guest = room.guests.get(input.id);
    if (!guest) return;
    const stool = guest.stool;
    release(room, guest);
    leaveBowl(room, guest, stool, guest.visit);
    if (room.owner.guestId === guest.id) room.owner = idleOwner();
    room.guests.delete(guest.id);
    keepVoice(room, guest);
    emit(events, "left", guest.id, room.now, { stool, name: guest.name });
    unask(room, guest.id, "left", events);
    tellGame(events, room, leaveGame(room, guest.id, games));
    touch(room);
  },

  move(room, input, events) {
    const guest = room.guests.get(input.id);
    if (!guest || guest.stool !== null) return;
    const asked = inLine(room, guest, clampToWalk(input.x, input.z));
    // 놀이터 놀이: a game that runs may keep a player where they are (a 술래 who counts or stands at the post, a caught guest in the pen, everyone on the park's ground).
    const kept = running(room.game) ? games[room.game.kind].hold(room.game, guest, asked) : asked;
    const held = kept !== asked;
    // A player of a game that runs is believed only as far as a guest can have got (shared/game.js `paced`): what the game judges by is where they could be.
    const spot = playing(room.game, guest.id) ? paced(room, guest, kept) : kept;
    const next = {
      x: spot.x,
      z: spot.z,
      yaw: input.yaw,
      moving: input.moving && !held,
      running: input.moving && input.run === true && !held,
      // A page from before the jump never says, and its guest stays on the ground.
      floor: input.floor ?? 0,
    };
    if (onSpot(room, guest)) {
      // Poses sent before the page knew it was put there say nothing: only walking off does.
      const off =
        next.moving || Math.hypot(next.x - guest.x, next.z - guest.z) > spotReach;
      if (!off) return;
      leaveSpot(room, guest);
    }
    if (Object.keys(next).every((key) => next[key] === guest[key])) return;
    next.posedAt = clamp(input.at ?? room.now, guest.posedAt, room.now);
    Object.assign(guest, next);
    touch(room);
    greetOnApproach(room, guest, events);
  },

  /**
   * 굴러다니는 것: a guest's page says where the thing it is moving is now. The
   * first word a guest has of a thing is their claim to it, and it is theirs
   * until it lies still (`rest`). What could not be is not taken and nobody is
   * told: the page sees in the next snapshot that the room has it otherwise.
   */
  loose(room, input, events) {
    const guest = room.guests.get(input.id);
    const thing = Object.hasOwn(room.loose, input.thing) ? room.loose[input.thing] : null;
    if (!guest || !thing) return;
    if (whyNotMove(input.thing, thing, { by: guest.id, pose: guest, at: input.at, now: room.now })) return;
    Object.assign(thing, {
      at: [...input.at],
      rot: [...input.rot],
      owner: input.rest ? null : guest.id,
      t: room.now,
    });
    touch(room);
    // 놀이터 놀이: the game on the field judges what moving it meant (a kick of the can).
    if (room.game) tellGame(events, room, games[room.game.kind].moved(room, room.game, input.thing, guest));
    // A thing with a home never lies anywhere else: come to rest, it is stood back there.
    if (input.rest && KINDS[things[input.thing].kind].home && !isHome(input.thing, room.loose[input.thing]))
      putBack(room.loose, input.thing, room.now);
  },

  /**
   * 놀이터 놀이: what a player says of the game on the field with the keys of
   * its band. "leave": they are out of it, in any of its phases, judged as
   * when they leave the room. "start" and "regather" are its host's: the
   * gathering begins a beat later, and a game that runs or is over goes back
   * to its gathering. Each is the session's to judge (shared/game.js), and
   * from a guest it is not for it is nothing. "call" is a shout across the
   * field (`CALLS`): everyone is told of one the room takes, and the guest
   * alone of one it does not, with how long to wait.
   */
  game(room, input, events) {
    if (!room.guests.has(input.id)) return;
    if (input.action === "leave") tellGame(events, room, leaveGame(room, input.id, games));
    else if (input.action === "start") tellGame(events, room, startGame(room, input.id));
    else if (input.action === "regather") tellGame(events, room, regatherGame(room, input.id, games));
    else if (input.action === "call") {
      const { told, no } = callGame(room, room.guests.get(input.id), input.what, games);
      if (told) tellGame(events, room, told);
      else refuse(events, room, input.id, "game", no.reason, { call: input.what, ...(no.wait ? { wait: no.wait } : null) });
    }
  },

  /** 시선: where a seated guest looks now. It is state, so the snapshot carries it and nothing is emitted. */
  gaze(room, input) {
    const guest = room.guests.get(input.id);
    if (!guest || guest.stool === null) return;
    const next = clampGaze(input.yaw, input.pitch);
    if (next.yaw === guest.gaze.yaw && next.pitch === guest.gaze.pitch) return;
    guest.gaze = next;
    touch(room);
  },

  /** The guest's socket closed. They keep their place in the room and in the line for now, but not a call. */
  drop(room, input, events) {
    const guest = room.guests.get(input.id);
    if (!guest || guest.gone) return;
    guest.gone = true;
    unask(room, guest.id, "away", events);
    if (onSpot(room, guest)) {
      leaveSpot(room, guest);
      touch(room);
    }
    const stool = heldFor(room, guest.id);
    if (stool < 0) return;
    room.held[stool] = null;
    room.waiting.unshift(guest.id);
    emit(events, "uncalled", guest.id, room.now, { stool, why: "dropped" });
    touch(room);
  },

  back(room, input) {
    const guest = room.guests.get(input.id);
    if (!guest?.gone) return;
    guest.gone = false;
    guest.backAt = room.now;
  },

  act(room, input, events) {
    const guest = room.guests.get(input.id);
    if (!guest) return;
    const inLine = lineActs[input.action];
    if (inLine) {
      const reason =
        guest.visit.phase === "street" ? inLine(room, guest, input, events) : "phase";
      if (reason) return refuse(events, room, guest.id, input.action, reason);
      return touch(room);
    }
    const rule = guestActs[input.action];
    if (!rule) return;
    if (!can(guest.visit, input.action, input.dish))
      return refuse(events, room, guest.id, input.action, "phase");
    const refusal = rule.guard?.(room, guest, input);
    if (refusal) {
      const { reason, ...detail } = refusal;
      return refuse(events, room, guest.id, input.action, reason, detail);
    }
    const before = guest.visit;
    guest.visit = advance(before, input.action, input.dish);
    rule.effect?.(room, guest, input, events, before);
    if (guest.visit.phase !== before.phase) restFrom(room, guest);
    touch(room);
  },

  say(room, input, events) {
    const guest = room.guests.get(input.id);
    if (!guest) return;
    const typed = input.text !== undefined;
    const wait = typed ? lineWait(room, guest) : guest.saidAt + room.rules.sayMs - room.now;
    if (wait > 0)
      return refuse(events, room, guest.id, typed ? "line" : "say", "tooSoon", { wait });
    if (typed)
      return emit(events, "said", guest.id, room.now, {
        phrase: null,
        text: input.text,
      });
    guest.saidAt = room.now;
    emit(events, "said", guest.id, room.now, {
      phrase: input.phrase,
      text: phrases[input.phrase],
    });
  },

  /** Something from the play table. What forbids it is told to that guest alone, with the reason. */
  play(room, input, events) {
    const actor = room.guests.get(input.id);
    const { kind } = input;
    const rule = Object.hasOwn(room.plays, kind) ? room.plays[kind] : null;
    if (!actor || !rule || rule.auto) return;
    const target = rule.target?.guest ? (room.guests.get(input.target) ?? null) : null;
    // Asking back for what one was just asked is a yes.
    const theirs = room.asks.find(
      (ask) =>
        ask.play === kind && !ask.picks && ask.from === target?.id && ask.to === actor.id,
    );
    if (theirs) return answerAsk(room, theirs, true, events);
    const no =
      forbidden(room, rule, actor, target, input) ??
      tooOften(room, actor, kind, rule) ??
      (rule.consent ? taken(room, actor, target) : null) ??
      (rule.prank && target ? pestered(room, target) : null);
    if (no) {
      const { reason, ...detail } = no;
      return refuse(events, room, actor.id, "play", reason, { play: kind, ...detail });
    }
    actor.plays.push([kind, room.now]);
    actor.playAt[kind] = room.now + (rule.cooldownMs ?? 0);
    if (rule.prank && target) target.pranks.push(room.now);
    if (!rule.consent) {
      perform(room, kind, actor, target, input, events);
      // 놀이터 놀이: what a player does with their body may be the game's to judge (a jump under the 술래's eyes).
      if (playing(room.game, actor.id)) tellGame(events, room, games[room.game.kind].did(room, room.game, kind, actor));
      return;
    }
    const ask = {
      n: (room.askCount += 1),
      play: kind,
      from: actor.id,
      to: target.id,
      until: room.now + room.rules.askMs,
      pick: input.pick,
      picks: null,
    };
    room.asks.push(ask);
    tellPair(events, room, "requested", ask, { until: ask.until });
  },

  /** Yes or no from the guest who was asked; or, once it is on, the secret pick of either of the two. */
  answer(room, input, events) {
    const guest = room.guests.get(input.id);
    if (!guest) return;
    const ask = room.asks.find((entry) => entry.n === input.n);
    const side = ask ? [ask.from, ask.to].indexOf(guest.id) : -1;
    const fits = ask?.picks
      ? side >= 0 && input.pick !== undefined
      : side === 1 && input.yes !== undefined;
    if (!fits) return refuse(events, room, guest.id, "answer", "gone", { n: input.n });
    if (!ask.picks) return answerAsk(room, ask, input.yes, events);
    if (!(input.pick < room.plays[ask.play].secret))
      return refuse(events, room, guest.id, "answer", "pick", { n: input.n });
    ask.picks[side] = input.pick;
    if (!ask.picks.includes(null)) reveal(room, ask, events);
  },

  /** 장난 받지 않기: the guest's switch. It is state, so the snapshot carries it and nothing is emitted. */
  calm(room, input) {
    const guest = room.guests.get(input.id);
    if (!guest || guest.calm === input.on) return;
    guest.calm = input.on;
    touch(room);
  },

  /** 단골 도장: the guest's card filled. The ★ is part of the look, so the snapshot and a move to another cart carry it. */
  star(room, input) {
    const guest = room.guests.get(input.id);
    if (!guest || guest.look.star) return;
    guest.look = { ...guest.look, star: true };
    touch(room);
  },

  /** What the server knows about the whole alley tonight. A room that never hears it tells no news. */
  alley(room, input) {
    const night = room.alley?.night ?? input.alley.night;
    room.alley = input.alley;
    if (night === input.alley.night || room.stack === 0) return;
    room.stack = 0;
    touch(room);
  },

  /** A bowl emptied at another cart, set down here while nobody is at the counter to see it arrive. */
  away(room, input) {
    if (room.stools.some((holder) => holder !== null)) return;
    if (room.left.some((bowl) => bowl !== null)) return;
    if (room.waiting.length > 0 || room.held.some(Boolean)) return;
    const stool = freeStoolNear(room, stoolSpots[input.stool].x);
    room.left[stool] = {
      stool,
      dish: input.dish,
      remaining: 0,
      at: input.at,
      away: true,
      clearAt: room.now + room.rules.clearMs,
    };
    touch(room);
  },

  tick() {},
};

const ownerFree = (room) =>
  room.owner.mode === "idle" && room.now >= room.choreUntil;

function tidy(room, events) {
  if (!ownerFree(room)) return;
  let due = null;
  for (const bowl of room.left) {
    if (!bowl || bowl.clearAt > room.now) continue;
    if (!due || bowl.clearAt < due.clearAt) due = bowl;
  }
  if (due) clearBowl(room, due.stool, events, null, "owner");
}

/** The guest whose bowl was the last one left is at the counter again, so nobody "came and went". */
const backOnAStool = (room) =>
  (room.guests.get(room.last?.id)?.stool ?? null) !== null;

function tell(room, events) {
  if (!room.alley || !ownerFree(room)) return;
  if (room.now - room.toldAt < room.rules.newsGapMs) return;
  let listener = null;
  for (const guest of room.guests.values()) {
    if (guest.heard || guest.stool === null || guest.newsAt > room.now) continue;
    if (!listener || guest.newsAt < listener.newsAt) listener = guest;
  }
  if (!listener) return;
  const news = newsFor(
    {
      alley: room.alley,
      last: backOnAStool(room) ? null : room.last,
      now: room.now,
      listener: listener.id,
      rules: room.rules,
    },
    room.told,
  );
  if (!news) return;
  room.told = news.topic;
  room.toldAt = room.now;
  room.choreUntil = room.now + room.rules.newsHoldMs;
  for (const guest of room.guests.values())
    if (guest.stool !== null) guest.heard = true;
  emit(events, "news", listener.id, room.now, { stool: listener.stool, ...news });
}

/** A greeting is over, or something of his own from the play table. */
const ownerRests = (room) => {
  room.owner = idleOwner();
};

const ownerSteps = {
  cooking(room, events, at) {
    const guest = room.guests.get(room.owner.guestId);
    room.owner = {
      ...room.owner,
      mode: "serving",
      until: at + room.rules.serveMs,
    };
    emit(events, "serving", guest.id, at, order(guest));
  },
  serving(room, events, at) {
    const guest = room.guests.get(room.owner.guestId);
    guest.visit = advance(guest.visit, "serve");
    guest.biteAt = -Infinity;
    guest.restAt = at;
    startOver(room, guest, "bowl");
    room.owner = idleOwner();
    emit(events, "served", guest.id, at, order(guest));
  },
};

function settle(room, events) {
  let at = room.now;
  for (;;) {
    const { owner } = room;
    if (owner.mode === "idle") {
      if (room.queue.length === 0) return;
      const guest = room.guests.get(room.queue.shift());
      room.owner = {
        mode: "cooking",
        guestId: guest.id,
        dish: guest.visit.dish,
        until: at + room.rules.cookMs,
      };
      emit(events, "cooking", guest.id, at, order(guest));
    } else if (owner.until <= room.now) {
      at = owner.until;
      (ownerSteps[owner.mode] ?? ownerRests)(room, events, at);
    } else return;
    touch(room);
  }
}

/** A call nobody answered, or a stool nobody came to, goes back to the cart. */
function lapse(room, events) {
  room.held.forEach((hold, stool) => {
    if (!hold || room.now < hold.until) return;
    room.held[stool] = null;
    emit(events, "unwaited", hold.id, room.now, {
      stool,
      why: hold.accepted ? "late" : "expired",
    });
    touch(room);
  });
}

/** A loose thing whose mover left the cart, or has said nothing for too long, is nobody's and stays where it lies. */
function letGo(room) {
  for (const [id, thing] of Object.entries(room.loose)) {
    if (thing.owner === null) continue;
    if (room.guests.has(thing.owner) && !lapsed(thing, room.now)) continue;
    thing.owner = null;
    // One with a home goes back to it.
    if (KINDS[things[id].kind].home) putBack(room.loose, id, room.now);
    touch(room);
  }
}

/** How long a seated guest may stay as they are while someone waits, by what they are doing. Never while a bowl is on its way or in front of them. */
function stay({ rules }, { phase }) {
  if (phase === "menu")
    return { why: "idle", askMs: rules.idleAskMs, standMs: rules.idleStandMs };
  if (phase === "finished")
    return { why: "done", askMs: rules.doneAskMs, standMs: rules.doneStandMs };
  return null;
}

/** The guests in the line who are there to take a stool: not one whose socket dropped. */
const present = (room) =>
  room.waiting.map((id) => room.guests.get(id)).filter((guest) => !guest.gone);

/**
 * While someone waits in the line, the owner asks for the stool of a guest who
 * has stayed too long, one at a time and the longest stay first, never more
 * guests than are waiting; a guest who was asked and is still there when their
 * time is up is stood up. With nobody waiting any more, what he asked is forgotten.
 */
function nudge(room, events) {
  let need = present(room).length;
  let next = null;
  for (const guest of room.guests.values()) {
    const rule = guest.stool === null ? null : stay(room, guest.visit);
    if (!rule || need === 0) {
      guest.askedAt = null;
    } else if (guest.askedAt === null) {
      const due = room.now - guest.restAt >= rule.askMs;
      if (due && !(next?.guest.restAt <= guest.restAt)) next = { guest, rule };
    } else if (room.now >= guest.askedAt + rule.standMs) {
      const before = guest.visit;
      guest.visit = advance(before, "stand");
      getUp(room, guest, before, events, { by: "owner", why: rule.why });
      touch(room);
      need -= 1;
    } else need -= 1;
  }
  if (!next || need <= 0 || room.now < room.choreUntil) return;
  const { guest, rule } = next;
  guest.askedAt = room.now;
  room.choreUntil = room.now + room.rules.newsHoldMs;
  emit(events, "asked", guest.id, room.now, {
    stool: guest.stool,
    why: rule.why,
    until: room.now + rule.standMs,
  });
}

/** Every open stool goes to the guest who has waited longest and is there to hear it. */
function call(room, events) {
  for (;;) {
    const [guest] = present(room);
    const stool = guest ? freeStoolNear(room, guest.x) : null;
    if (stool === null) return;
    room.waiting = room.waiting.filter((id) => id !== guest.id);
    const until = room.now + room.rules.callMs;
    room.held[stool] = { id: guest.id, until, accepted: false };
    room.choreUntil = Math.max(room.choreUntil, room.now + room.rules.newsHoldMs);
    emit(events, "called", guest.id, room.now, { stool, until, name: guest.name });
    touch(room);
  }
}

/** A request nobody answered is over. Picks that are not both in by their time are shown as they are. */
function lapseAsks(room, events) {
  for (const ask of [...room.asks]) {
    if (room.now < ask.until) continue;
    if (ask.picks) reveal(room, ask, events);
    else endAsk(room, ask, "expired", events);
  }
}

/** How soon the owner stands a guest up, of those he has asked for their stool. */
function standsIn(room) {
  let soonest = Infinity;
  for (const guest of room.guests.values()) {
    const rule = guest.askedAt === null ? null : stay(room, guest.visit);
    if (rule) soonest = Math.min(soonest, guest.askedAt + rule.standMs - room.now);
  }
  return soonest;
}

/**
 * The owner starts something of his own with no order in hand, a moment after
 * his last line, and only when it will be over `rapClearMs` before he stands
 * anyone up: the line's own times are never moved for it.
 */
const ownerMay = (room, takes) =>
  ownerFree(room) &&
  room.now >= room.quietAt &&
  standsIn(room) >= takes + room.rules.rapClearMs;

/** The kinds nobody sends: each says who it is due for. What the owner does waits until he may. */
function selfStart(room, events) {
  for (const [kind, rule] of room.autos) {
    if (rule.owner && !ownerFree(room)) continue;
    for (const { target = null, ...input } of rule.auto(room)) {
      if (!mayStart(rule, { sky: roomWeather(room), target })) continue;
      if (rule.owner && !ownerMay(room, rule.takes?.(room, input) ?? 0)) break;
      perform(room, kind, null, target, input, events);
      if (rule.owner) break;
    }
  }
}

/**
 * The owner says a line to each of these on the page. After one, what he starts
 * by himself waits `ownerGapMs`; after standing a guest up, `rapClearMs`.
 */
const spoken = ["greeted", "ordered", "served", "called", "asked", "news"];

function hearOwner(room, events) {
  const { ownerGapMs, rapClearMs } = room.rules;
  for (const event of events) {
    const stoodUp = event.kind === "stood" && event.by === "owner";
    const line =
      stoodUp || spoken.includes(event.kind) || (event.kind === "cleared" && event.by === "sit");
    if (line)
      room.quietAt = Math.max(room.quietAt, event.t + (stoodUp ? rapClearMs : ownerGapMs));
  }
}

export function reduce(room, input, now) {
  const events = [];
  room.now = Math.max(room.now, now);
  settle(room, events);
  handlers[input.type]?.(room, input, events);
  settle(room, events);
  lapse(room, events);
  letGo(room);
  lapseAsks(room, events);
  tellGame(events, room, advanceGame(room, games));
  // Stools that are open already go to the line before anyone is stood up for it.
  call(room, events);
  nudge(room, events);
  call(room, events);
  hearOwner(room, events);
  selfStart(room, events);
  tidy(room, events);
  tell(room, events);
  hearOwner(room, events);
  releash(room);
  return events;
}

const round = (value) => Math.round(value * 1000) / 1000;

/**
 * The loose things that are not lying where they were laid, nobody's: for
 * each { at, rot, t }, and `owner` while a guest is moving it. A page reads
 * one that is not here from the table (shared/loose.js `looseIn`), and with
 * none moved the snapshot says nothing of them.
 */
const looseSeen = (room) =>
  Object.fromEntries(
    Object.entries(room.loose)
      .filter(([, thing]) => thing.owner !== null || thing.t !== 0)
      .map(([id, { at, rot, owner, t, back }]) => [
        id,
        { at: at.map(round), rot: rot.map(round), t: round(t), ...(owner ? { owner } : null), ...(back ? { back } : null) },
      ]),
  );

export function snapshot(room) {
  const weather = roomWeather(room);
  const loose = looseSeen(room);
  return {
    room: room.code,
    guests: [...room.guests.values()].map((guest) => ({
      id: guest.id,
      name: guest.name,
      look: { ...guest.look },
      x: round(guest.x),
      z: round(guest.z),
      yaw: round(guest.yaw),
      moving: guest.moving,
      t: round(guest.posedAt),
      stool: guest.stool,
      visit: { ...guest.visit },
      // Most guests walk, take a prank and look straight ahead, and all of that is sent as nothing at all.
      ...(guest.running ? { run: true } : null),
      ...(guest.floor ? { floor: guest.floor } : null),
      ...(guest.calm ? { calm: true } : null),
      ...(guest.aff ? { aff: { ...guest.aff } } : null),
      ...(guest.bowls ? { bowls: guest.bowls } : null),
      ...(guest.regular ? { regular: true } : null),
      ...(guest.gaze.yaw || guest.gaze.pitch
        ? { gaze: [guest.gaze.yaw, guest.gaze.pitch] }
        : null),
      ...keptOn(room, guest, ofGuest, true),
    })),
    stools: [...room.stools],
    owner: { ...room.owner },
    queue: [...room.queue],
    waiting: [...room.waiting],
    held: room.held.flatMap((hold, stool) => (hold ? [{ stool, ...hold }] : [])),
    left: room.left
      .filter(Boolean)
      .map(({ stool, dish, remaining, at, away }) => ({
        stool,
        dish,
        remaining,
        at,
        away,
      })),
    stack: room.stack,
    ...keptOn(room, room, ofRoom, true),
    // Until a guest kicks one, the loose things are sent as nothing at all.
    ...(Object.keys(loose).length > 0 ? { loose } : null),
    // 놀이터 놀이: the game on the field, while there is one.
    ...(room.game ? { game: gameSeen(room.game) } : null),
    ...(weather === "rain" ? null : { weather }),
    serverTime: room.now,
  };
}

export const emptyState = () => snapshot(createRoom({ code: null }));
