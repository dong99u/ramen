// 단골 손님: a few guests the server itself seats at a cart where few people are,
// so a lone visitor has someone to eat beside, high-five and steal a topping from.
// A regular is an ordinary guest of the room: everything it does goes in as the
// same inputs a page's messages become (shared/room-core.js reduce), so the line,
// the stools, the ladle, the prank limits and 장난 받지 않기 hold for it unchanged.
// It is marked `regular` in the snapshot and its name tag says 단골.
import contract from "./shared/contract.json" with { type: "json" };
import { dishIds } from "./shared/dishes.js";
import { places } from "./shared/play.js";
import { openStools, stoolSpots } from "./shared/room-core.js";

const { world } = contract;

/** Who comes in: a name, a look from contract.json guestLooks, and the line they open with. */
export const cast = Object.freeze(
  [
    { name: "택시 박씨", look: { body: "b", scarf: "#3f6f8f" }, line: "퇴근한 택시기사예요. 오늘도 한 그릇 하러 왔어요." },
    { name: "알바 지은", look: { body: "c", scarf: "#d3a441" }, line: "야간 편의점 알바 가기 전에 들렀어요." },
    { name: "간호사 수진", look: { body: "a", scarf: "#8a5a83" }, line: "밤 근무 끝나고 왔어요. 여기 국물이 최고예요." },
    { name: "경비 김씨", look: { body: "d", scarf: "#5d7d5a" }, line: "아파트 경비 서다가 잠깐 나왔어요." },
    { name: "대리기사 최씨", look: { body: "b", scarf: "#b9744a" }, line: "콜 기다리는 동안 한 그릇 하려고요." },
  ].map((one) => Object.freeze({ ...one, look: Object.freeze(one.look) })),
);

/** How many regulars a cart holds for this many people: none for nobody, and none once it is lively. */
export const wanted = (humans) => (humans === 0 ? 0 : humans === 1 ? 2 : humans <= 3 ? 1 : 0);

/** Times, in ms as [shortest, longest], and the walking speed in metres a second. */
export const pace = Object.freeze({
  firstArrive: [5000, 10000],
  nextArrive: [12000, 30000],
  again: [20000, 45000],
  walk: 1.4,
  /** On a stool, from coming to rest in a phase of the visit to the next thing: reading the menu, a bite, the last sip. */
  menu: [3000, 7000],
  bite: [1500, 5000],
  hurried: [300, 1000],
  linger: [8000, 20000],
  /** How often a regular stops at the vending machine for a hot can on the way in, so it can be toasted. */
  can: 0.35,
});

/** Where a regular who leaves walks to before it is gone: up the alley, past the owner's greeting. */
const exitZ = world.greetRadius + 7;

/** The stools by how a regular likes them when nobody sits yet: apart, so whoever comes sits next to one. */
const liking = [1, 4, 2, 3, 0, 5];

const emotes = ["clap", "bow", "laugh", "rub_hands"];
const hello = 0;

/**
 * What happens to a regular, and what it does about it. Each row: a name, when
 * an event is about this regular, how likely it answers, how long it takes,
 * what it does then and, when the dice say no, what it does instead.
 * `yes` and `no` answer an input for the room, or null.
 */
export const reactions = Object.freeze([
  [
    "asked",
    (event, me) => event.kind === "requested" && event.to === me.id && event.only === me.id,
    (event) => ({ highfive: 0.85, cheers: 0.95 })[event.play] ?? 0.8,
    [1000, 2000],
    (event, me) => ({ type: "answer", id: me.id, n: event.n, yes: true }),
    (event, me) => ({ type: "answer", id: me.id, n: event.n, yes: false }),
  ],
  [
    "picking",
    (event, me) => event.kind === "picking" && event.only === me.id,
    () => 1,
    [600, 1800],
    (event, me, room, random) => ({
      type: "answer",
      id: me.id,
      n: event.n,
      pick: Math.floor(random() * (room.plays[event.play]?.secret ?? 1)),
    }),
    null,
  ],
  [
    "robbed",
    (event, me) => event.kind === "played" && event.play === "steal" && event.to === me.id,
    () => 0.75,
    [1200, 3000],
    (event, me) => ({ type: "play", id: me.id, kind: "tell" }),
    // 봐주기: a laugh, and nothing said to the owner.
    (event, me) => ({ type: "play", id: me.id, kind: "laugh" }),
  ],
  [
    "heckled",
    (event, me) => event.kind === "played" && event.play === "heckle" && event.to === me.id,
    () => 1,
    [0, 0],
    (event, me) => {
      me.hurried = true;
      return null;
    },
    null,
  ],
  [
    "greeted",
    (event, me, room, now) =>
      event.id !== me.id &&
      isHuman(room, event.id) &&
      ((event.kind === "said" && event.phrase === hello) ||
        (event.kind === "played" && emotes.includes(event.play) && !event.to)) &&
      now - me.helloAt > 20000 &&
      near(room.guests.get(me.id), room.guests.get(event.id)),
    () => 0.5,
    [800, 2000],
    (event, me, room, random) => {
      me.helloAt = room.now;
      return random() < 0.5
        ? { type: "say", id: me.id, phrase: hello }
        : { type: "play", id: me.id, kind: "bow" };
    },
    null,
  ],
  [
    "stoolAsked",
    (event, me) => event.kind === "asked" && event.id === me.id,
    () => 1,
    [500, 1500],
    (event, me) => {
      me.intent = "go";
      return { type: "act", id: me.id, action: "stand" };
    },
    null,
  ],
]);

/**
 * What a regular may start by itself on a person beside it, once a visit each:
 * the kind, how likely it is planned when the regular sits, and when after that.
 */
export const starts = Object.freeze([
  ["greet", 0.6, [2000, 8000]],
  ["highfive", 0.3, [8000, 30000]],
  ["steal", 0.1, [3000, 20000]],
  ["drink", 0.7, [10000, 40000]],
]);

const isHuman = (room, id) => {
  const guest = room.guests.get(id);
  return Boolean(guest) && !guest.regular;
};

/** Two stools apart at the counter, or three metres apart anywhere else. */
function near(me, other) {
  if (!me || !other) return false;
  if (me.stool !== null && other.stool !== null) return Math.abs(me.stool - other.stool) <= 2;
  return Math.hypot(me.x - other.x, me.z - other.z) <= 3;
}

/** A person a regular may start something with: not one who asked to be left alone, and one who is there. */
const open = (guest) => !guest.regular && !guest.calm && !guest.gone;

/** For each kind of `starts`, who it would be done to right now, or null. */
const aims = {
  greet: (room, me) => [...room.guests.values()].find((guest) => open(guest) && near(me, guest)) ?? null,
  highfive: (room, me) =>
    [...room.guests.values()].find(
      (guest) =>
        open(guest) && guest.stool !== null && Math.abs(guest.stool - me.stool) === 1 && !guest.hold && !me.hold,
    ) ?? null,
  steal: (room, me) =>
    [...room.guests.values()].find(
      (guest) =>
        open(guest) &&
        guest.stool !== null &&
        Math.abs(guest.stool - me.stool) === 1 &&
        guest.visit.phase === "served" &&
        guest.lost == null,
    ) ?? null,
};

aims.drink = (room, me) => (me.hold === "can" ? me : null);

const inputs = {
  drink: (regular) => ({ type: "play", id: regular.id, kind: "drink" }),
  greet: (regular) => ({ type: "say", id: regular.id, text: "안녕하세요! " + regular.who.line }),
  highfive: (regular, target) => ({ type: "play", id: regular.id, kind: "highfive", target: target.id }),
  steal: (regular, target) => ({ type: "play", id: regular.id, kind: "steal", target: target.id }),
};

const isOpen = (room, stool) => room.stools[stool] === null && room.held[stool] === null;
const front = (stool) => ({ x: stoolSpots[stool].x, z: stoolSpots[stool].z + 0.7 });

/**
 * The regulars of every cart. `random` is the dice, `newId` hands out an id
 * nobody at the server has and `freeId` takes it back; `policy` is how many
 * regulars a cart wants for its number of people, and `pace` its times.
 *
 *   tick(room, feed, now)  each turn of the server's clock: who comes, who goes,
 *                          and the next step of each. `feed(input)` puts an input
 *                          into the room the way a page's message goes in.
 *   hear(room, events, now) everything the room said. It only takes note: what a
 *                          regular does about it waits for the next tick.
 *   makeRoom(room, feed)   a person is at the door of a full cart: the regular
 *                          who stayed longest is gone at once.
 *   dismiss(room, feed)    nobody is left: the regulars go with them.
 */
export function createRegulars({
  random = Math.random,
  newId,
  freeId = () => {},
  policy = wanted,
  cast: people = cast,
  pace: times = pace,
} = {}) {
  const crews = new WeakMap();
  const span = ([low, high]) => low + (high - low) * random();

  function crewOf(room, now) {
    let crew = crews.get(room);
    if (!crew) {
      crew = { members: new Map(), later: [], nextAt: now + span(times.firstArrive) };
      crews.set(room, crew);
    }
    return crew;
  }

  function forget(crew, id) {
    if (!crew.members.delete(id)) return;
    crew.later = crew.later.filter((item) => item.id !== id);
    freeId(id);
  }

  function arrive(room, feed, crew, now) {
    const here = new Set([...crew.members.values()].map((regular) => regular.who));
    const free = people.filter((who) => !here.has(who));
    if (free.length === 0) return;
    const who = free[Math.floor(random() * free.length)];
    const id = newId();
    const regular = {
      id,
      who,
      intent: "come",
      errand: random() < times.can ? "can" : null,
      stool: null,
      key: null,
      due: Infinity,
      plan: [],
      sat: false,
      satAt: Infinity,
      stepAt: now,
      helloAt: -Infinity,
      hurried: false,
    };
    crew.members.set(id, regular);
    feed({ type: "join", id, name: who.name, look: { ...who.look }, mouth: true, regular: true });
    if (!room.guests.has(id)) forget(crew, id);
  }

  /** The stool a regular heads for: beside someone who sits, else one it likes. */
  function chooseStool(room) {
    const people = [...room.guests.values()].filter((guest) => !guest.regular && guest.stool !== null);
    const score = (stool) =>
      (people.some((guest) => Math.abs(guest.stool - stool) === 1) ? 0 : 10) + liking.indexOf(stool);
    const free = liking.filter((stool) => isOpen(room, stool));
    return free.length ? free.reduce((best, stool) => (score(stool) < score(best) ? stool : best)) : null;
  }

  /** One step toward `to`, as a pose; true once it stands there. */
  function walk(room, feed, regular, guest, to, now) {
    const dx = to.x - guest.x;
    const dz = to.z - guest.z;
    const left = Math.hypot(dx, dz);
    // A step is at most one turn of the clock long: a regular that stood still has not walked meanwhile.
    const stride = (times.walk * Math.min(Math.max(0, now - regular.stepAt), 250)) / 1000;
    regular.stepAt = now;
    if (left <= Math.max(stride, 0.05)) {
      feed({ type: "move", id: regular.id, x: to.x, z: to.z, yaw: Math.PI, moving: false, at: now });
      return true;
    }
    const k = stride / left;
    const yaw = Math.atan2(dx, dz);
    feed({ type: "move", id: regular.id, x: guest.x + dx * k, z: guest.z + dz * k, yaw, moving: true, at: now });
    return false;
  }

  function goNow(room, feed, regular) {
    regular.intent = "go";
    if (room.guests.get(regular.id)?.stool !== null)
      feed({ type: "act", id: regular.id, action: "stand" });
  }

  /** On a stool: the next thing of the visit once its moment comes. */
  const visitSteps = {
    menu(room, feed, regular) {
      feed({ type: "act", id: regular.id, action: "choose", dish: dishIds[Math.floor(random() * dishIds.length)] });
      feed({ type: "act", id: regular.id, action: "order" });
    },
    served(room, feed, regular) {
      feed({ type: "act", id: regular.id, action: "eat" });
    },
    finished(room, feed, regular) {
      goNow(room, feed, regular);
    },
  };

  const waitFor = (room, regular, phase) =>
    phase === "menu"
      ? span(times.menu)
      : phase === "served"
        ? room.rules.biteMs + span(regular.hurried ? times.hurried : times.bite)
        : phase === "finished"
          ? span(times.linger)
          : Infinity;

  function sitDown(room, feed, regular, now) {
    feed({ type: "act", id: regular.id, action: "sit", stool: regular.stool });
    if (room.guests.get(regular.id)?.stool === null) return goNow(room, feed, regular);
    Object.assign(regular, { sat: true, satAt: now });
    regular.plan = starts
      .filter(([, chance]) => random() < chance)
      .map(([kind, , after]) => ({ kind, at: now + span(after) }));
  }

  function startSomething(room, feed, regular, guest, now) {
    const due = regular.plan.find((item) => item.at <= now);
    if (!due) return;
    const target = aims[due.kind](room, guest);
    if (!target) {
      due.at = now + 4000;
      return;
    }
    regular.plan = regular.plan.filter((item) => item !== due);
    feed(inputs[due.kind](regular, target));
  }

  function step(room, feed, crew, regular, now) {
    const guest = room.guests.get(regular.id);
    if (!guest) return forget(crew, regular.id);
    if (regular.intent === "go") {
      if (guest.stool !== null) return feed({ type: "act", id: regular.id, action: "stand" });
      const exit = { x: guest.x, z: exitZ };
      if (walk(room, feed, regular, guest, exit, now)) feed({ type: "leave", id: regular.id });
      return;
    }
    if (guest.stool === null) {
      // Stood up by the owner, or the stool it was heading for was taken by nobody it could see coming.
      if (regular.sat) return goNow(room, feed, regular);
      if (regular.errand === "can") {
        if (guest.hold) regular.errand = null;
        else if (walk(room, feed, regular, guest, places.vending[0], now)) {
          feed({ type: "play", id: regular.id, kind: "can" });
          regular.errand = null;
        }
        return;
      }
      if (regular.stool === null || !isOpen(room, regular.stool)) regular.stool = chooseStool(room);
      if (regular.stool === null) return goNow(room, feed, regular);
      if (walk(room, feed, regular, guest, front(regular.stool), now)) sitDown(room, feed, regular, now);
      return;
    }
    const { phase, remaining } = guest.visit;
    const key = phase + remaining;
    if (key !== regular.key) Object.assign(regular, { key, due: now + waitFor(room, regular, phase) });
    if (now >= regular.due) {
      regular.due = Infinity;
      visitSteps[phase]?.(room, feed, regular);
      return;
    }
    startSomething(room, feed, regular, guest, now);
  }

  function balance(room, feed, crew, humans, now) {
    const staying = [...crew.members.values()].filter((regular) => regular.intent === "come");
    // A person whose socket dropped keeps their place but is not called, so nobody stands up for them.
    const line = room.waiting.some((id) => isHuman(room, id) && !room.guests.get(id).gone);
    if (line) {
      for (const regular of staying) if (!regular.sat) regular.intent = "go";
      const seated = staying.filter((regular) => regular.sat);
      const longest = seated.sort((a, b) => a.satAt - b.satAt)[0];
      if (longest) goNow(room, feed, longest);
      return;
    }
    if (staying.length > policy(humans.length)) {
      const unseated = staying.find((regular) => !regular.sat);
      goNow(room, feed, unseated ?? staying.sort((a, b) => a.satAt - b.satAt)[0]);
      return;
    }
    const afoot = humans.filter((guest) => guest.stool === null).length;
    const roomy =
      openStools(room) > afoot + 1 && room.guests.size < room.rules.capacity - 1;
    // One walking out still counts until it is gone, and the next comes a while after.
    if (crew.members.size < policy(humans.length) && now >= crew.nextAt && roomy) {
      crew.nextAt = now + span(times.nextArrive);
      arrive(room, feed, crew, now);
    }
  }

  function dismiss(room, feed) {
    const crew = crews.get(room);
    if (!crew) return;
    crews.delete(room);
    for (const id of [...crew.members.keys()]) {
      crew.members.delete(id);
      if (room.guests.has(id)) feed({ type: "leave", id });
      freeId(id);
    }
  }

  return {
    tick(room, feed, now) {
      const humans = [...room.guests.values()].filter((guest) => !guest.regular);
      if (humans.length === 0) return dismiss(room, feed);
      const crew = crewOf(room, now);
      const due = crew.later.filter((item) => item.at <= now);
      crew.later = crew.later.filter((item) => item.at > now);
      for (const item of due) {
        const regular = crew.members.get(item.id);
        if (!regular || !room.guests.has(item.id)) continue;
        const input = item.act();
        if (input) feed(input);
      }
      balance(room, feed, crew, humans, now);
      for (const regular of [...crew.members.values()]) step(room, feed, crew, regular, now);
    },

    hear(room, events, now) {
      const crew = crews.get(room);
      if (!crew) return;
      for (const event of events) {
        if (event.kind === "left" && crew.members.has(event.id)) {
          forget(crew, event.id);
          crew.nextAt = Math.max(crew.nextAt, now + span(times.again));
          continue;
        }
        for (const regular of crew.members.values()) {
          const row = reactions.find(([, match]) => match(event, regular, room, now));
          if (!row) continue;
          const [, , chance, after, yes, no] = row;
          const answer = random() < chance(event) ? yes : no;
          if (!answer) continue;
          crew.later.push({
            id: regular.id,
            at: now + span(after),
            act: () => answer(event, regular, room, random),
          });
        }
      }
    },

    makeRoom(room, feed) {
      const crew = crews.get(room);
      if (!crew || crew.members.size === 0) return false;
      const members = [...crew.members.values()];
      const regular = members.find((one) => !one.sat) ?? members.sort((a, b) => a.satAt - b.satAt)[0];
      forget(crew, regular.id);
      feed({ type: "leave", id: regular.id });
      return true;
    },

    dismiss,

    /** The regulars at this cart now, for tests and the health check. */
    count: (room) => crews.get(room)?.members.size ?? 0,
  };
}
