import contract from "./contract.json" with { type: "json" };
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
  sitReach: 3,
  greetRearm: 1.5,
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

const idleOwner = () => ({ mode: "idle", guestId: null, dish: null, until: 0 });

export function createRoom({ code = "local", rules } = {}) {
  return {
    code,
    rules: { ...defaultRules, ...rules },
    guests: new Map(),
    stools: Array(world.stoolCount).fill(null),
    owner: idleOwner(),
    queue: [],
    now: 0,
    rev: 0,
  };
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
  });
}

function release(room, guest) {
  if (guest.stool !== null) room.stools[guest.stool] = null;
  guest.stool = null;
  room.queue = room.queue.filter((id) => id !== guest.id);
  const { owner } = room;
  if (owner.guestId === guest.id && owner.mode !== "greeting")
    room.owner = idleOwner();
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
      seat(room, guest, pickStool(room, guest, input.stool));
      emit(events, "sat", guest.id, room.now, { stool: guest.stool });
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
  again: {},
  stand: {
    effect(room, guest, input, events) {
      const stool = guest.stool;
      release(room, guest);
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
  seat(room, guest, stool);
  guest.visit = { ...carry.visit };
  emit(events, "sat", guest.id, room.now, { stool, carried: true });
  if (guest.visit.phase !== "cooking") return;
  guestActs.order.effect(room, guest, null, events);
}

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
      visit: freshVisit(),
      near: false,
      greetedAt: -Infinity,
      biteAt: -Infinity,
      saidAt: -Infinity,
      posedAt: room.now,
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
    guest.visit = advance(guest.visit, input.action, input.dish);
    rule.effect?.(room, guest, input, events);
    touch(room);
  },

  say(room, input, events) {
    const guest = room.guests.get(input.id);
    if (!guest) return;
    const wait = guest.saidAt + room.rules.sayMs - room.now;
    if (wait > 0)
      return refuse(events, room, guest.id, "say", "tooSoon", { wait });
    guest.saidAt = room.now;
    emit(events, "said", guest.id, room.now, {
      phrase: input.phrase,
      text: phrases[input.phrase],
    });
  },

  tick() {},
};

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
    })),
    stools: [...room.stools],
    owner: { ...room.owner },
    queue: [...room.queue],
    serverTime: room.now,
  };
}

export const emptyState = () => snapshot(createRoom({ code: null }));
