import contract from "./contract.json" with { type: "json" };
import { dishIds, fullBowl } from "./dishes.js";
import { advance, can, freshVisit } from "./visit.js";

const { world } = contract;

export const defaultRules = Object.freeze({
  capacity: world.stoolCount,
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
  lineCrowd: 2,
  sitReach: 3,
  greetRearm: 1.5,
  clearMs: 90000,
  choreMs: 2500,
  newsMs: 2500,
  mealNewsMs: 6000,
  newsHoldMs: 3500,
  newsGapMs: 20000,
  newsLastMs: 30 * 60000,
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
export const walkable = Object.freeze({
  allow: [world.pocket, world.alleyRun],
  block: [world.cartBody],
});

const mix = (low, high, t) => low + (high - low) * t;
export const spawnSpots = Object.freeze(
  [
    [0.4, 0.1],
    [0.6, 0.3],
    [0.3, 0.5],
    [0.7, 0.65],
    [0.5, 0.82],
    [0.35, 0.97],
    [0.65, 0],
    [0.45, 0.4],
  ].map(([u, v]) =>
    Object.freeze({
      x: mix(world.alleyRun.minX, world.alleyRun.maxX, u),
      z: mix(world.spawnZ[0], world.spawnZ[1], v),
    }),
  ),
);

const minute = 60000;

/**
 * What the owner may pass on, in the order he gets round to it. Each row answers with
 * the numbers of its line, or null when the line would not be true right now.
 */
const newsTable = [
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
        .filter((cart) => cart.cart !== alley.cart && cart.guests >= alley.capacity)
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
  return {
    stack: isCount(value.stack) ? value.stack : 0,
    told: newsTopics.includes(value.told) ? value.told : null,
    last,
    left: Array.isArray(value.left) ? value.left.map(readBowl).filter(Boolean) : [],
  };
}

export const trace = (room) => ({
  stack: room.stack,
  told: room.told,
  last: room.last && { ...room.last },
  left: room.left.filter(Boolean).map((bowl) => ({ ...bowl })),
});

export function createRoom({ code = "local", rules, trace: kept, now = 0 } = {}) {
  const room = {
    code,
    rules: { ...defaultRules, ...rules },
    guests: new Map(),
    stools: Array(world.stoolCount).fill(null),
    owner: idleOwner(),
    queue: [],
    left: Array(world.stoolCount).fill(null),
    stack: 0,
    last: null,
    told: null,
    toldAt: -Infinity,
    choreUntil: -Infinity,
    voices: new Map(),
    alley: null,
    now: 0,
    rev: 0,
  };
  const past = readTrace(kept);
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

function freeStoolNear(room, x, tieX = x) {
  let best = null;
  let bestScore = Infinity;
  room.stools.forEach((holder, index) => {
    if (holder !== null) return;
    const spot = stoolSpots[index];
    const score = Math.abs(spot.x - x) + Math.abs(spot.x - tieX) * 1e-3;
    if (score < bestScore) [best, bestScore] = [index, score];
  });
  return best;
}

function pickStool(room, guest, wanted) {
  if (wanted === undefined || wanted === null)
    return freeStoolNear(room, guest.x);
  if (room.stools[wanted] === null) return wanted;
  return freeStoolNear(room, stoolSpots[wanted].x, guest.x);
}

const reachToCounter = (guest) =>
  Math.min(
    ...stoolSpots.map((spot) => Math.hypot(spot.x - guest.x, spot.z - guest.z)),
  );

function freeSpawn(room) {
  const taken = [...room.guests.values()];
  return (
    spawnSpots.find((spot) =>
      taken.every((g) => Math.hypot(g.x - spot.x, g.z - spot.z) > 0.8),
    ) ?? spawnSpots[room.guests.size % spawnSpots.length]
  );
}

const emit = (events, kind, id, t, detail) =>
  events.push({ kind, id, t, ...detail });

const refuse = (events, room, id, action, reason, detail) =>
  emit(events, "refused", id, room.now, { only: id, action, reason, ...detail });

const order = (guest) => ({ dish: guest.visit.dish, stool: guest.stool });

function seat(room, guest, stool) {
  room.stools[stool] = guest.id;
  Object.assign(guest, {
    stool,
    x: stoolSpots[stool].x,
    z: stoolSpots[stool].z,
    yaw: seatYaw,
    moving: false,
    posedAt: room.now,
    gaze: ahead,
  });
}

function release(room, guest) {
  if (guest.stool !== null) room.stools[guest.stool] = null;
  guest.stool = null;
  guest.gaze = ahead;
  guest.newsAt = Infinity;
  room.queue = room.queue.filter((id) => id !== guest.id);
  const { owner } = room;
  if (owner.guestId === guest.id && owner.mode !== "greeting")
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
  emit(events, "sat", guest.id, room.now, { stool, ...detail });
  if (room.left[stool]) clearBowl(room, stool, events, guest.id, "sit");
}

/** From when the owner may turn to this guest with his one line of the visit. */
function restFrom(room, guest) {
  const { phase } = guest.visit;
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
    guard(room, guest, input) {
      if (reachToCounter(guest) > room.rules.sitReach) return { reason: "far" };
      if (pickStool(room, guest, input.stool) === null)
        return { reason: "full" };
      return null;
    },
    effect(room, guest, input, events) {
      sitDown(room, guest, pickStool(room, guest, input.stool), events);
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
      if (remaining === 0)
        emit(events, "finished", guest.id, room.now, order(guest));
    },
  },
  again: {
    effect(room) {
      room.stack += 1;
    },
  },
  stand: {
    effect(room, guest, input, events, before) {
      const stool = guest.stool;
      release(room, guest);
      leaveBowl(room, guest, stool, before);
      guest.z = stoolSpots[stool].z + standOff;
      guest.posedAt = room.now;
      emit(events, "stood", guest.id, room.now, { stool });
    },
  },
};

export const guestActions = Object.freeze(Object.keys(guestActs));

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
  if (room.owner.dish !== null || room.queue.length > 0) return;
  room.owner = {
    mode: "greeting",
    guestId: guest.id,
    dish: null,
    until: room.now + room.rules.greetMs,
  };
  touch(room);
}

function restore(room, guest, carry, events) {
  if (carry.visit.phase === "street") {
    guest.visit = freshVisit(carry.visit.dish);
    return;
  }
  const stool = pickStool(room, guest, carry.stool);
  if (stool === null) return;
  const own = carry.stool === null ? null : room.left[carry.stool];
  if (own && !own.away && own.dish === carry.visit.dish && hadBowl(carry.visit))
    room.left[carry.stool] = null;
  guest.visit = { ...carry.visit };
  sitDown(room, guest, stool, events, { carried: true });
  restFrom(room, guest);
  if (guest.visit.phase !== "cooking") return;
  guestActs.order.effect(room, guest, null, events);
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
 * One address may seat several guests at a cart, each with an allowance of their
 * own, and a guest who leaves and comes back is a new guest. So what is said from
 * one address, greetings and typed lines together, is also counted as a whole: no
 * more than `lineCrowd` guests' worth. `from` is whatever the server knows the
 * sender by. Without it (the solo room, a proxy that names nobody) there is no
 * such count. Answers the address's allowance, or null.
 */
function voiceOf(room, from) {
  if (from === undefined || from === null) return null;
  const { lineMs, lineBurst, lineCrowd } = room.rules;
  const full = lineCrowd * lineBurst * lineMs;
  const refilled = ({ credit, at }) =>
    Math.min(full, credit + (room.now - at) * lineCrowd);
  if (room.voices.size >= 64)
    for (const [key, other] of room.voices)
      if (refilled(other) === full) room.voices.delete(key);
  const voice = room.voices.get(from) ?? { credit: full, at: room.now };
  Object.assign(voice, { credit: refilled(voice), at: room.now });
  room.voices.set(from, voice);
  return voice;
}

const voiceWait = (room, voice) =>
  voice
    ? Math.max(0, Math.ceil((room.rules.lineMs - voice.credit) / room.rules.lineCrowd))
    : 0;

const handlers = {
  join(room, input, events) {
    if (room.guests.has(input.id))
      return refuse(events, room, input.id, "join", "duplicate");
    if (room.guests.size >= room.rules.capacity)
      return refuse(events, room, input.id, "join", "full");
    const spot = input.at ? clampToWalk(input.at.x, input.at.z) : freeSpawn(room);
    const guest = {
      id: input.id,
      name: input.name,
      look: { ...input.look },
      x: spot.x,
      z: spot.z,
      yaw: input.at?.yaw ?? seatYaw,
      moving: false,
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
    };
    room.guests.set(guest.id, guest);
    emit(events, "joined", guest.id, room.now, {
      name: guest.name,
      look: { ...guest.look },
      carried: Boolean(input.at || input.carry),
    });
    if (input.carry) restore(room, guest, input.carry, events);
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
    emit(events, "left", guest.id, room.now, { stool, name: guest.name });
    touch(room);
  },

  move(room, input, events) {
    const guest = room.guests.get(input.id);
    if (!guest || guest.stool !== null) return;
    const next = {
      ...clampToWalk(input.x, input.z),
      yaw: input.yaw,
      moving: input.moving,
    };
    if (Object.keys(next).every((key) => next[key] === guest[key])) return;
    next.posedAt = clamp(input.at ?? room.now, guest.posedAt, room.now);
    Object.assign(guest, next);
    touch(room);
    greetOnApproach(room, guest, events);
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

  act(room, input, events) {
    const guest = room.guests.get(input.id);
    const rule = guestActs[input.action];
    if (!guest || !rule) return;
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
    const voice = voiceOf(room, input.from);
    const wait =
      voiceWait(room, voice) ||
      (typed ? lineWait(room, guest) : guest.saidAt + room.rules.sayMs - room.now);
    if (wait > 0)
      return refuse(events, room, guest.id, typed ? "line" : "say", "tooSoon", { wait });
    if (voice) voice.credit -= room.rules.lineMs;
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

const ownerSteps = {
  greeting(room) {
    room.owner = idleOwner();
  },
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
      ownerSteps[owner.mode](room, events, at);
    } else return;
    touch(room);
  }
}

export function reduce(room, input, now) {
  const events = [];
  room.now = Math.max(room.now, now);
  settle(room, events);
  handlers[input.type]?.(room, input, events);
  settle(room, events);
  tidy(room, events);
  tell(room, events);
  return events;
}

const round = (value) => Math.round(value * 1000) / 1000;

export function snapshot(room) {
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
      // Most guests look straight ahead most of the time, and that is sent as nothing at all.
      ...(guest.gaze.yaw || guest.gaze.pitch
        ? { gaze: [guest.gaze.yaw, guest.gaze.pitch] }
        : null),
    })),
    stools: [...room.stools],
    owner: { ...room.owner },
    queue: [...room.queue],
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
    serverTime: room.now,
  };
}

export const emptyState = () => snapshot(createRoom({ code: null }));
