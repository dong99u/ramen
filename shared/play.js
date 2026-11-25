import { CAT, catAt } from "./cat.js";
import contract from "./contract.json" with { type: "json" };
import { dishById } from "./dishes.js";
import { gameKinds, playing } from "./game.js";
import { GOLDFISH } from "./goldfish.js";
import { darumaKinds } from "./daruma.js";
import { kankeriKinds } from "./kankeri.js";
import { keidoroKinds } from "./keidoro.js";
import { beigomaKinds } from "./beigoma.js";
import { CORK, SHOOTING, readCorkPick } from "./shooting.js";
import { JUMP } from "./jump.js";
import { takoyakiKinds } from "./takoyaki.js";
import { STANDS, goshuinKinds, useSpot } from "./rally.js";
import { demaeKinds, jumped, pickupSpot } from "./demae.js";

const { world, clips } = contract;
const ground = ([x, , z]) => Object.freeze({ x, z });

/**
 * Where a guest stands to use each thing in the alley, from `world.play`. A
 * place with several spots is told apart by the input's `pick`.
 */
export const places = Object.freeze({
  vending: [ground(world.play.vending.stand.at)],
  bench: world.play.bench.seats.map((seat) => ground(seat.approach)),
  snowman: [ground(world.play.snowman.build.at)],
  goldfish: [ground(world.festival.goldfish.use.at)],
  shooting: [ground(world.festival.shooting.use.at)],
  // 고슈인: a spot in front of each stamp stand (shared/rally.js), told apart by `pick`.
  goshuin: STANDS.map((stand) => Object.freeze({ x: useSpot(stand).x, z: useSpot(stand).z })),
  // 데마에: where a delivery is taken, at the cart's flank (shared/demae.js). Where it goes is the room's pick, judged there.
  demae: [pickupSpot],
});

const clipMs = (name) => Math.round(clips.guest[name].duration * 1000);
/** An emote may be done again once its clip has played out. */
const emote = (clip) => Object.freeze({ cooldownMs: clipMs(clip), perMinute: 10 });

/**
 * Everything a guest can do to the alley or to another guest, by kind. An entry
 * is data and, where the kind changes the room, one pure function.
 *
 *   who         "seated" | "standing"; absent, either
 *   phase       the phases of the visit it may be done in; absent, any
 *   holds       what the guest must have in hand (`guest.hold`)
 *   target      absent, nobody; or
 *                 { guest: true, who?, phase?, holds?, metres?, stools? }
 *                   another guest of the cart. `who` may also be "same": as the
 *                   one who does it, both on stools or both on their feet. Two
 *                   seated guests are within reach `stools` apart, any other
 *                   pair `metres` apart; with neither, the whole cart is.
 *                 { place, metres }
 *                   a name in `places`, or a function of the room's time and
 *                   its rules that answers a spot (or null while there is none)
 *   picks       the input's `pick` must be a whole number below this
 *   consent     the target is asked first and it happens when they say yes
 *   secret      with consent: after the yes each of the two picks one of this
 *               many, unseen, and `apply` gets both as `input.picks`
 *   prank       the target may opt out of it (`guest.calm`), and takes only so
 *               many of all such kinds together, whoever plays them (the
 *               room's `prankRestMs` and `pranksPerMinute`)
 *   weather     the kind of sky it needs
 *   cooldownMs  how long before the same guest may do it again
 *   perMinute   how many of it one guest may do in a minute
 *   apart       counted apart: it takes nothing from the room's `playsPerMinute`,
 *               which all the other kinds share, so a guest who jumps a lot
 *               may still clap
 *   state       what the kind keeps where everyone may see it: each name with
 *               the value it starts at (a number, a string, a boolean or null),
 *               under how long it lasts
 *                 room   the cart's, also while the cart stands empty
 *                 guest  a guest's, for as long as they are at the cart
 *                 seat   a guest's, until they leave the stool
 *                 bowl   a guest's, until their next bowl is set down or they
 *                        leave the stool
 *                 spot   a guest's, for as long as they stay where the kind put
 *                        them: until they walk off, sit on a stool or their
 *                        socket closes. While one is kept, a pose that does not
 *                        walk is not taken.
 *               The room gives every guest and itself these fields, puts them
 *               back to the start when their time is over, and lists one in the
 *               snapshot whenever it is not at its start.
 *   memory      the same for what only the room may know: never in a snapshot
 *   left(room, actor)
 *               with `spot` state: the guest left the spot while the kind
 *               still kept something there, by walking off, sitting on a
 *               stool or their socket closing. It changes that guest only and
 *               answers nothing; the room then puts the spot back to its start.
 *   needs(view) a condition of the kind's own that a page can check as well:
 *               view is { now, actor, target, pick, cart } and it answers a
 *               reason, or nothing. `cart` is the room here and the snapshot on
 *               a page, so it may read only `state` (absent from a snapshot
 *               while at its start) and what a snapshot lists.
 *   guard(room, actor, target, input)
 *               anything else that forbids it and only the room can tell: a
 *               reason, or nothing
 *   auto(room)  for a kind the server starts and no guest can send: who it is
 *               due for right now, as [{ target?, ...input }]. It only reads;
 *               `apply` must leave the room so that it is not due again. There
 *               is nobody who does it, so `who`, `phase` and `holds` say
 *               nothing here; `weather`, `prank` and the conditions of a
 *               `target: { guest: true, who?, phase?, holds? }` hold as for any
 *               kind, and a guest whose socket is closed is passed over.
 *   owner       with auto: the owner does it, so only with no order in hand, one
 *               at a time, a moment after his last line, and never so that he
 *               is still at it when he is about to stand a guest up
 *   takes(room, input)
 *               with owner: how many ms it keeps him. It is then a step of his
 *               own like cooking: the snapshot's owner says { mode: <the kind>,
 *               guestId: <the target>, until }, an order waits for it to end,
 *               and nothing else of his starts meanwhile
 *   unseen      what `apply` changes is `memory` only, so no snapshot is sent
 *   apply(room, actor, target, input)
 *               changes the room and answers what everyone hears: nothing or
 *               the numbers of the one `played` event, or a list in which an
 *               entry with a `kind` is another event. No clock but `room.now`.
 */
const guestKinds = {
  clap: emote("clap"),
  bow: emote("bow"),
  laugh: emote("laugh"),
  rub_hands: emote("rub_hands"),
  highfive: {
    target: { guest: true, who: "same", metres: 1.6, stools: 1 },
    consent: true,
    cooldownMs: 3000,
    perMinute: 6,
    // A can is put down for the slap and taken up after (play/can.js); a tray of takoyaki is not.
    needs: handFree("can"),
  },
};

const ownerClipMs = (name) => Math.round(clips.owner[name].duration * 1000);
/** From the start of his `rap` clip to the ladle on the head. */
const firstHitMs = Math.round(clips.owner.rap.marks.hits[0] * 1000);

/** Someone stands in the line and is there to take a stool: not one who was called, not one whose socket dropped. */
const someoneWaits = (room) => room.waiting.some((id) => !room.guests.get(id).gone);

/** The guest has a place in the line or was called to a stool. Reads the room, and a snapshot on a page. */
const inLine = (cart, id) =>
  (cart.waiting ?? []).includes(id) || (cart.held ?? []).some((hold) => hold?.id === id);

/** The guest right ahead of this one in the line, or null. Reads the room, and a snapshot on a page. */
const justAhead = (cart, id) => {
  const waiting = cart.waiting ?? [];
  const place = waiting.indexOf(id);
  return place > 0 ? waiting[place - 1] : null;
};

/** 재촉하기: what a guest in the line may shout at one on a stool. The heckler picks one by its number. */
export const heckleLines = Object.freeze([
  "빨리 먹고 나와!!!",
  "언제까지 드실 거예요!!",
  "뒤에 줄 있어요!!!",
]);
/** This many heckles inside a minute and the owner turns on the heckler. */
const loudAfter = 3;

/**
 * 사장님의 국자: who is due for it now, a told-on thief first and then whoever
 * is longest overdue. A guest's clock runs from the bowl being set down or
 * their last bite, and for one who finished from that last bite; it starts
 * over when the owner asks them for the stool and at each rap for being slow.
 * A closed socket does not stop it: that guest is passed over while it is
 * closed, and is due the moment they are back.
 */
function ladleDue(room) {
  const { slowMs, slowHurriedMs, lingerMs, rapAgainMs } = room.rules;
  const line = someoneWaits(room);
  const due = [];
  for (const guest of room.guests.values()) {
    if (guest.told) {
      due.push({ target: guest, why: "thief", hits: 2, late: Number.MAX_VALUE });
      continue;
    }
    const { phase } = guest.visit;
    const slow = phase === "served";
    if (!slow && !(phase === "finished" && line)) continue;
    const first = slow ? (line ? slowHurriedMs : slowMs) : lingerMs;
    const still = Math.max(guest.restAt, guest.biteAt);
    const from = Math.max(still, guest.rapAt, guest.askedAt ?? -Infinity);
    const late = room.now - from - (guest.rapAt >= still ? rapAgainMs : first);
    if (late >= 0)
      due.push({ target: guest, why: slow ? "slow" : "done", hits: slow ? 2 : 1, late });
  }
  return due.sort((a, b) => b.late - a.late).map(({ late, ...rap }) => rap);
}

const ladleKinds = {
  /**
   * 사장님의 국자, for a slow eater, a guest who finished and keeps a stool
   * someone waits for, and a thief who was told on. It is no prank: 장난 받지
   * 않기 does not stop it. He says his line, walks over in `rapLeadMs` and
   * plays `rap` (two hits) or `rap_once`.
   */
  rap: {
    owner: true,
    target: { guest: true, who: "seated" },
    memory: { guest: { rapAt: -Infinity, told: false }, seat: { paysAt: -Infinity } },
    takes: (room, { hits }) => room.rules.rapLeadMs + ownerClipMs(hits === 1 ? "rap_once" : "rap"),
    auto: ladleDue,
    apply(room, owner, target, { why, hits }) {
      // A thief pays for the topping when the first hit lands, and still owes it if they are off the
      // stool before that (room-core.js `release`). The clock of a slow eater is another matter.
      if (why === "thief") {
        target.told = false;
        target.paysAt = room.now + room.rules.rapLeadMs + firstHitMs;
      } else target.rapAt = room.now;
      return { why, hits };
    },
  },
  /** The owner turns on a guest who heckled `loudAfter` times inside a minute, while their hush still runs. */
  scold: {
    owner: true,
    target: { guest: true },
    takes: () => ownerClipMs("glare"),
    auto: (room) =>
      [...room.guests.values()]
        .filter((guest) => guest.scold && room.now < guest.loudAt + room.rules.heckleHushMs)
        .map((target) => ({ target })),
    apply(room, owner, target) {
      target.scold = false;
    },
  },
  /** 재촉하기: from the line, at a guest on a stool, with one of the canned lines. */
  heckle: {
    who: "standing",
    target: { guest: true, who: "seated" },
    prank: true,
    picks: heckleLines.length,
    cooldownMs: 3000,
    memory: { guest: { loudAt: -Infinity, scold: false } },
    unseen: true,
    needs: ({ actor, cart }) => (inLine(cart, actor.id) ? null : "line"),
    apply(room, actor, target, { pick }) {
      const since = actor.plays.filter(([kind, at]) => kind === "heckle" && at > actor.loudAt);
      if (since.length >= loudAfter) {
        Object.assign(actor, { loudAt: room.now, scold: true });
        actor.playAt.heckle = room.now + room.rules.heckleHushMs;
      }
      return { line: pick };
    },
  },
  /**
   * 어깨 톡톡: from the line, at the shoulder of the guest right ahead in it. They
   * turn round; the one who did it looks away. It changes nothing in the room.
   */
  tap: {
    who: "standing",
    target: { guest: true, who: "standing" },
    prank: true,
    cooldownMs: 4000,
    perMinute: 6,
    needs: ({ actor, target, cart }) =>
      !inLine(cart, actor.id) ? "line" : justAhead(cart, actor.id) === target?.id ? null : "ahead",
  },
  /** 의자 흔들기: from behind a seated guest. It costs them nothing. */
  shake: {
    who: "standing",
    target: { guest: true, who: "seated", metres: 1.1 },
    prank: true,
    cooldownMs: 5000,
    perMinute: 4,
  },
  /**
   * 토핑 뺏어 먹기: one topping off the neighbour's bowl, once a bowl. `lost` is
   * its place in the dish's `toppings`, taken by a count of the room so that
   * every page takes the same piece; the victim's bites are theirs.
   */
  steal: {
    who: "seated",
    target: { guest: true, who: "seated", phase: ["served"], stools: 1 },
    prank: true,
    cooldownMs: 10000,
    perMinute: 3,
    state: { bowl: { lost: null } },
    memory: { bowl: { robber: null, robbedAt: 0 } },
    needs: ({ target }) => (target.lost == null ? null : "robbed"),
    apply(room, actor, target) {
      const topping = room.rev % dishById[target.visit.dish].toppings.length;
      Object.assign(target, { lost: topping, robber: actor.id, robbedAt: room.now });
      return { topping };
    },
  },
  /** 사장님한테 이르기: the robbed guest, within `tellMs` of the theft. The room knows the thief. */
  tell: {
    who: "seated",
    cooldownMs: 1000,
    unseen: true,
    guard(room, actor) {
      if (actor.robber === null) return "none";
      if (room.now - actor.robbedAt > room.rules.tellMs) return "late";
      return room.guests.has(actor.robber) ? null : "target";
    },
    apply(room, actor) {
      const thief = room.guests.get(actor.robber);
      actor.robber = null;
      thief.told = true;
      return { to: thief.id };
    },
  },
};

const frozen = (value) => {
  if (value && typeof value === "object") Object.values(value).forEach(frozen);
  return Object.freeze(value);
};

/** 골목: the vending machine and its can, the bench, the cat, the photo. */
const alleyKinds = {
  /** 자판기: a hot can in the hand, free, one at a time. It stays in the hand on a stool, on the bench and in the line. */
  can: {
    who: "standing",
    target: { place: "vending", metres: 0.8 },
    cooldownMs: 3000,
    state: { guest: { hold: null } },
    memory: { guest: { holdUntil: 0 } },
    needs: ({ actor }) => (actor.hold ? { reason: "full", of: "me", ...inHand(actor) } : null),
    apply(room, actor) {
      Object.assign(actor, { hold: "can", holdUntil: room.now + room.rules.canMs });
      return { until: actor.holdUntil };
    },
  },
  /** The can has gone cold: it is gone from the hand. For a guest whose socket is closed, when they are back. */
  can_cold: {
    auto: (room) =>
      [...room.guests.values()]
        .filter((guest) => guest.hold === "can" && room.now >= guest.holdUntil)
        .map((target) => ({ target })),
    apply(room, nobody, target) {
      Object.assign(target, { hold: null, holdUntil: 0 });
    },
  },
  drink: { holds: "can", cooldownMs: clipMs("drink"), perMinute: 10 },
  /** 건배: two guests with a can each, on their feet near each other or on neighbouring stools. */
  cheers: {
    holds: "can",
    target: { guest: true, who: "same", holds: "can", metres: 1.6, stools: 1 },
    consent: true,
    cooldownMs: 3000,
    perMinute: 6,
  },
  /**
   * 벤치: `pick` is the seat. The guest is still on their feet for the line,
   * a call and the stools, and stands in front of the seat as far as the room
   * goes: `bench` says which seat a page draws them on.
   */
  bench: {
    who: "standing",
    phase: ["street"],
    target: { place: "bench", metres: 0.9 },
    picks: world.play.bench.seats.length,
    cooldownMs: 1500,
    perMinute: 10,
    state: { spot: { bench: null } },
    needs: ({ actor, pick, cart }) =>
      afoot({ actor }) ??
      ([...(cart.guests?.values() ?? [])].some((guest) => guest.bench === pick)
        ? "taken"
        : null),
    apply(room, actor, target, { pick }) {
      Object.assign(actor, {
        bench: pick,
        ...places.bench[pick],
        yaw: world.play.bench.seats[pick].yaw,
        moving: false,
        running: false,
        floor: 0,
        posedAt: room.now,
      });
      return { seat: pick };
    },
  },
  /**
   * 고양이 쓰다듬기: at the spot beside the perch the cat sits on at that
   * moment. There is none while it comes or goes, in the last moments before
   * it gets up, and on a perch out of reach. Whether it meows is `meowAt` of
   * the event's time. One guest at a time: there is one cat and one spot
   * beside it, and a stroke lasts as long as the kind's own pause, so the cat
   * is taken while another guest's pause runs.
   */
  pet: {
    who: "standing",
    target: { place: (now, rules) => catAt(now, rules).pet, metres: 0.6 },
    cooldownMs: CAT.petMs,
    perMinute: 10,
    needs: afoot,
    guard: (room, actor) =>
      [...room.guests.values()].some(
        (guest) => guest !== actor && (guest.playAt.pet ?? -Infinity) > room.now,
      )
        ? "taken"
        : null,
  },
  /** 사진: the "찰칵" the guests of the cart hear when one of them starts the countdown. The picture never leaves the page. */
  photo: { cooldownMs: 10000, perMinute: 4 },
};

/**
 * A round at a stall of the festival, by its kind and its rule of rest. While
 * it is on the guest cannot begin another (`hold`: the round and the link's
 * slack), and once it is over, however it ends (judged, or the guest walking
 * off), the next opens `rules[rest]` later (`over`).
 */
const stallRound = (kind, rest, { roundMs, slackMs }) => ({
  hold(room, actor) {
    actor.playAt[kind] = room.now + roundMs + slackMs;
  },
  over(room, actor) {
    actor.playAt[kind] = room.now + room.rules[rest];
  },
});
const scooping = stallRound("goldfish", "goldfishRestMs", GOLDFISH);
const shooting = stallRound("shoot", "shootRestMs", SHOOTING);

/** 축제: the games of the festival corner that the room takes part in. */
const festivalKinds = {
  /**
   * 금붕어 뜨기: a round at the tub. The guest crouches at its long side
   * (`scoop`) until the room has the round's catch or they walk off, and the
   * room keeps when the round began (`scoopAt`). The next round opens
   * `goldfishRestMs` after this one ends.
   */
  goldfish: {
    who: "standing",
    target: { place: "goldfish", metres: 1 },
    cooldownMs: 1000,
    state: { spot: { scoop: false } },
    memory: { spot: { scoopAt: 0 } },
    needs: afoot,
    left: scooping.over,
    apply(room, actor) {
      scooping.hold(room, actor);
      Object.assign(actor, {
        ...places.goldfish[0],
        yaw: world.festival.goldfish.use.yaw,
        moving: false,
        running: false,
        floor: 0,
        posedAt: room.now,
        scoop: true,
        scoopAt: room.now,
      });
    },
  },
  /**
   * The catch of the round, once the room has judged it (room.js
   * `goldfish`), never from a page: a page's play carries no `judged`. The
   * guest gets up; everyone at the cart hears how many fish, and the guest
   * alone hears the points by kind and their class's rank. A catch the room
   * would not count ends the round with nothing to hear.
   */
  goldfish_done: {
    cooldownMs: 1000,
    guard: (room, actor, target, input) => (input.judged ? null : "judge"),
    apply(room, actor, target, { fish, score, caught, rank }) {
      Object.assign(actor, { scoop: false, scoopAt: 0 });
      scooping.over(room, actor);
      if (fish === undefined) return [];
      return [{ fish, score }, { kind: "scooped", only: actor.id, fish, score, caught, rank }];
    },
  },
};

/**
 * 사격(射的): a round at the cork-gun stall, its corks and its end. The page
 * aims and knocks prizes down; the room keeps who is at the counter, when
 * their round began and how many corks it has shown the cart, and judges the
 * result (room.js `shooting`, shared/shooting.js `judge`).
 */
const shootingKinds = {
  /**
   * The guest steps up to the counter facing the shelves (`aim`) until the
   * room has their round's result or they walk off. One shooter at a time,
   * and the next round opens `shootRestMs` after this one ends.
   */
  shoot: {
    who: "standing",
    target: { place: "shooting", metres: 1 },
    cooldownMs: 1000,
    state: { spot: { aim: false } },
    memory: { spot: { aimAt: 0, fired: 0, felled: 0, missed: 0 } },
    needs: afoot,
    guard: (room, actor) => ([...room.guests.values()].some((guest) => guest !== actor && guest.aim) ? "taken" : null),
    left: shooting.over,
    apply(room, actor) {
      shooting.hold(room, actor);
      Object.assign(actor, {
        ...places.shooting[0],
        yaw: world.festival.shooting.use.yaw,
        moving: false,
        running: false,
        posedAt: room.now,
        aim: true,
        aimAt: room.now,
        fired: 0,
        felled: 0,
        missed: 0,
      });
    },
  },
  /**
   * One cork of the round, for the cart to see fly: `pick` says where it
   * went (shared/shooting.js `corkPick`). The room counts them, and those
   * that knocked a prize down apart from those that did not: a round has
   * `corks` to lose, and no more than `shots` in all.
   */
  cork: {
    who: "standing",
    picks: CORK.picks,
    cooldownMs: SHOOTING.corkGapMs,
    // A good round fires more corks in a minute than the room's shared budget: the round bounds them.
    apart: true,
    unseen: true,
    guard: (room, actor) => (!actor.aim ? "noRound" : actor.missed >= SHOOTING.corks || actor.fired >= SHOOTING.shots ? "empty" : null),
    apply(room, actor, target, { pick }) {
      actor.fired += 1;
      if (readCorkPick(pick)?.fell) actor.felled += 1;
      else actor.missed += 1;
      return { pick };
    },
  },
  /**
   * The round's result once the room has judged it, never from a page. The
   * guest steps back; everyone at the cart hears how many prizes fell, and
   * the guest alone the points and their class's rank. A result the room
   * would not count ends the round with nothing to hear.
   */
  shoot_done: {
    cooldownMs: 1000,
    guard: (room, actor, target, input) => (input.judged ? null : "judge"),
    apply(room, actor, target, { shots, hits, score, rank }) {
      Object.assign(actor, { aim: false, aimAt: 0, fired: 0, felled: 0, missed: 0 });
      shooting.over(room, actor);
      if (score === undefined) return [];
      return [{ hits, score }, { kind: "shot_scored", only: actor.id, shots, hits, score, rank }];
    },
  },
};

/** What a guest does with their own body, on their feet in the alley. */
const bodyKinds = {
  /**
   * 점프 (shared/jump.js): told once the page knows how long the button was
   * held (`pick`, ticks up to `JUMP.holdTicks`: a full jump), so every page
   * draws the same arc. `from` is the floor the guest stood on, as their last
   * pose said. Nobody on a stool, on the bench, at the goldfish tub, at the
   * 사격 counter or in the line jumps.
   */
  jump: {
    who: "standing",
    phase: ["street"],
    picks: JUMP.holdTicks + 1,
    cooldownMs: JUMP.restMs,
    perMinute: 150,
    apart: true,
    unseen: true,
    needs: ({ actor, cart }) =>
      afoot({ actor }) ?? (actor.scoop || actor.aim ? { reason: "pose", of: "me", need: "standing" } : null) ?? (inLine(cart, actor.id) ? "line" : null),
    apply(room, actor, target, { pick }) {
      // 데마에: a jump under a delivery is the room's to remember (shared/demae.js `judge`).
      jumped(actor);
      return { held: pick, from: actor.floor ?? 0 };
    },
  },
};

/** One table: the first round, then the ladle and the pranks, then the alley, then the festival's games and stalls, then the body, then what every game of the park's field has alike (the dash) and the games themselves, then the stamp rally, then the delivery. */
export const plays = frozen({ ...guestKinds, ...ladleKinds, ...alleyKinds, ...festivalKinds, ...shootingKinds, ...takoyakiKinds, ...bodyKinds, ...gameKinds, ...kankeriKinds, ...darumaKinds, ...keidoroKinds, ...beigomaKinds, ...goshuinKinds, ...demaeKinds });

/** A guest who sits on the bench has to get up first. */
function afoot({ actor }) {
  return actor.bench == null ? null : { reason: "pose", of: "me", need: "standing" };
}

/** What a refusal for a full hand names of it: nothing for the can, which its sentences take for granted. */
const inHand = (guest) => (guest.hold === "can" ? null : { held: guest.hold });

/**
 * The right hand does it, so neither may have something in theirs, except
 * what `stows` names: the body puts that down for the clip and takes it up after.
 */
function handFree(...stows) {
  const full = (guest) => Boolean(guest?.hold) && !stows.includes(guest.hold);
  return ({ actor, target }) => {
    if (full(actor)) return { reason: "full", of: "me", ...inHand(actor) };
    return full(target) ? { reason: "full", of: "them", ...inHand(target) } : null;
  };
}

const poseOf = (guest) => (guest.stool === null ? "standing" : "seated");

/** What about this guest, as they are, a rule does not allow. `of` says whose turn it is to change. */
function unfit(rule, guest, of, other) {
  const need = rule.who === "same" ? poseOf(other) : rule.who;
  if (need && poseOf(guest) !== need) return { reason: "pose", of, need };
  if (rule.phase && !rule.phase.includes(guest.visit.phase))
    return { reason: "phase", of };
  if (rule.holds && guest.hold !== rule.holds)
    return { reason: "hold", of, need: rule.holds };
  return null;
}

function within({ metres, stools }, actor, target) {
  if (stools !== undefined && actor.stool !== null && target.stool !== null)
    return Math.abs(actor.stool - target.stool) <= stools;
  if (metres === undefined) return stools === undefined;
  return Math.hypot(actor.x - target.x, actor.z - target.z) <= metres;
}

const named = (why) => (typeof why === "string" ? { reason: why } : (why ?? null));

/**
 * Why a guest may not do this, as { reason, ... }, or null when the table has
 * nothing against it. It reads guests as the room keeps them and as a snapshot
 * lists them, so a page can ask before it offers: `cart` is the room, or on a
 * page the snapshot, and `rules` the room's rules, on a page `client.rules`
 * (a place that moves with the clock is asked with them). What only the room
 * knows (how often, who is already asked, a kind's own guard) is not in here.
 */
export function whyNot(
  rule,
  { now, sky = null, rules = null, actor, target = null, pick, cart = null },
) {
  const mine = unfit(rule, actor, "me");
  if (mine) return mine;
  if (rule.weather && (sky ?? "rain") !== rule.weather)
    return { reason: "weather", need: rule.weather };
  if (rule.picks && !(Number.isInteger(pick) && pick >= 0 && pick < rule.picks))
    return { reason: "pick" };
  const aim = rule.target;
  if (aim?.place) {
    // A guest who keeps a place in the line stays in it: the alley's things are for the guests who walk.
    if (inLine(cart ?? {}, actor.id)) return { reason: "queued" };
    const at =
      typeof aim.place === "function"
        ? aim.place(now, rules ?? {})
        : places[aim.place][pick ?? 0];
    if (!at) return { reason: "target" };
    if (Math.hypot(actor.x - at.x, actor.z - at.z) > aim.metres)
      return { reason: "far" };
  }
  if (aim?.guest) {
    if (!target || target.id === actor.id) return { reason: "target" };
    if (target.gone) return { reason: "away" };
    // 놀이터 놀이: nobody in a game that runs is asked for anything, and they ask nobody.
    if (rule.consent && playing(cart?.game, actor.id)) return { reason: "playing", of: "me" };
    if (rule.consent && playing(cart?.game, target.id)) return { reason: "playing", of: "them" };
    const theirs = unfit(aim, target, "them", actor);
    if (theirs) return theirs;
    if (!within(aim, actor, target)) return { reason: "far" };
    if (rule.prank && target.calm) return { reason: "calm" };
  }
  return named(rule.needs?.({ now, actor, target, pick, cart: cart ?? {} }));
}

/**
 * Whether a kind the server starts may happen now, about this guest or about
 * nobody. Nobody does such a kind, so only the sky and what the entry asks of
 * its target are looked at; a guest whose socket is closed would not see it.
 */
export function mayStart(rule, { sky = null, target = null }) {
  if (rule.weather && (sky ?? "rain") !== rule.weather) return false;
  if (!target) return !rule.target?.guest;
  if (target.gone || (rule.prank && target.calm)) return false;
  return !rule.target?.guest || unfit(rule.target, target, "them") === null;
}

const lives = ["room", "guest", "seat", "bowl", "spot"];
const plain = (value) =>
  value === null || ["number", "string", "boolean"].includes(typeof value);

/**
 * Every field the kinds of a table keep, from their `state` and `memory`:
 * [{ name, start, life, seen }]. Two kinds may name the same field when they
 * say the same about it. A table that says anything else is a mistake in the
 * code, told at once.
 */
export function fieldsOf(table) {
  const fields = new Map();
  for (const [kind, rule] of Object.entries(table))
    for (const seen of [true, false])
      for (const [life, kept] of Object.entries(rule[seen ? "state" : "memory"] ?? {}))
        for (const [name, start] of Object.entries(kept)) {
          const field = { name, start, life, seen };
          const other = fields.get(name);
          const fits =
            lives.includes(life) &&
            plain(start) &&
            (!other ||
              (Object.is(other.start, start) && other.life === life && other.seen === seen));
          if (!fits) throw new Error(`play table: ${kind} cannot keep "${name}" like that`);
          fields.set(name, field);
        }
  return [...fields.values()];
}
