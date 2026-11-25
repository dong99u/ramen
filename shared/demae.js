// 데마에 (出前): ramen delivery on foot. A guest takes an 오카모치 from the
// cart, carries it to an address somewhere on the map without spilling the
// soup, and is scored on the time and the soup that is left. One table of
// addresses: the room's pick, the lantern at the door, the key over it, the
// owner's word and the tests all read it, so a new district adds its doors
// by adding rows here. Nothing here keeps state or reads a clock of its own.
import contract from "./contract.json" with { type: "json" };

const { world } = contract;

/** The ground every address of the alley's own model is on: no district. */
export const ALLEY = "alley";

const WEST = -Math.PI / 2;

export const DEMAE = Object.freeze({
  /**
   * Where a delivery is taken: beside the cart's right flank, behind the
   * counter's end, away from the stools and the line. `at` is where the
   * guest stands, `yaw` the way they face (the cart), `rack` the middle of
   * the okamochi that waits there on the ground, and `box` its walk collider.
   */
  pickup: Object.freeze({
    at: Object.freeze([3.42, 0, -1.45]),
    yaw: WEST,
    rack: Object.freeze([2.84, 0, -1.45]),
    box: Object.freeze({ minX: 2.66, maxX: 3.02, minZ: -1.67, maxZ: -1.23, minY: 0, maxY: 0.62 }),
  }),
  /** Metres from the pickup spot, and from an address's spot, within which the room takes the press. */
  reach: 1.2,
  /** The soup a full bowl has, and the least a meter reads. */
  full: 100,
  /** The link's slack on the room's limit: a result this late past it still counts as in time. */
  slackMs: 1500,
  /** How much of the spill the room is sure of it holds a result to: the rest is the page's frames and the link. */
  sure: 0.85,
});

const row = (id, district, [x, z], facing, metres, name, to) =>
  Object.freeze({ id, district, at: Object.freeze([x, 0, z]), facing, metres, name, to });

/**
 * The addresses: { id, district, at, facing, metres, name, to }.
 *   id        what the room and the page call it. Never reused for another place.
 *   district  "alley", or the name of the entry of world.districts whose ground it is on
 *   at        [x, 0, z], where the guest stands to hand the bowl over
 *   facing    the yaw the guest faces there (0 is +Z, positive turns toward +X): the door, the bench
 *   metres    the walk from the pickup to it, round the walls: what its time is measured against.
 *             tests/demae.test.js finds the way over the map and says the number when this one is off
 *   name      the place in Korean, as the HUD and the board say it
 *   to        the owner's word for it, before "한 그릇이요!"
 * A row is added at the end: the room tells a page its address by number.
 */
export const ADDRESSES = Object.freeze([
  row("tavern", ALLEY, [-2.05, 6.05], WEST, 10.6, "선술집", "선술집에"),
  row("cafe", ALLEY, [-2.05, 20.15], WEST, 24, "달빛다방", "달빛다방에"),
  row("villa", ALLEY, [2.05, 25.45], Math.PI / 2, 28, "장미빌라", "장미빌라에"),
  row("lane", ALLEY, [9.5, 27.0], Math.PI, 36.7, "골목 끝 집", "골목 끝 집에"),
  row("clock", "park", [0.0, 40.9], Math.PI / 2, 52.7, "시계탑 옆 벤치", "공원 시계탑 옆 벤치에"),
  row("pipes", "park", [17.0, 45.95], Math.PI, 56.5, "토관 앞 벤치", "공원 토관 앞 벤치에"),
  row("toilet", "park", [0.25, 62.2], WEST, 72, "공원 화장실 옆", "공원 화장실 옆에"),
  row("jungle", "park", [19.9, 61.4], WEST, 73.1, "정글짐", "공원 정글짐에"),
]);

export const addressById = Object.freeze(Object.fromEntries(ADDRESSES.map((address) => [address.id, address])));
/** An address's number in the table: what a snapshot says a guest carries to. -1 for none. */
export const addressIndex = (id) => ADDRESSES.findIndex((address) => address.id === id);
/** The districts an address may name: "alley" and the names of world.districts. */
export const addressDistricts = Object.freeze([ALLEY, ...world.districts.map((district) => district.name)]);

const spotOf = ([x, , z]) => Object.freeze({ x, z });
export const pickupSpot = spotOf(DEMAE.pickup.at);

/** A room's rule for the delivery, or what the room starts with (shared/room-core.js `defaultRules`). */
export const DEMAE_RULES = Object.freeze({
  /** A delivery not handed over this long after it was taken has failed. */
  demaeLimitMs: 150000,
  /** How long after a delivery ends, however it ends, the same guest may take the next. */
  demaeRestMs: 3000,
  /** A guest this many metres farther from the address than the cart is has walked off with the bowl; after `demaeStrayMs` of it the delivery has failed. */
  demaeStray: 15,
  demaeStrayMs: 20000,
  /** Metres a second a guest walks and runs (src/config.js `AVATAR`), and how much faster than a run the room still believes. */
  demaeWalkSpeed: 1.9,
  demaeRunSpeed: contract.clips.guest.run.speed,
  demaeSpeedSlack: 1.15,
  /**
   * The soup. Running makes it slosh: the slosh rises from 0 to 1 over
   * `demaeSloshRiseMs` of running and calms over `demaeSloshCalmMs` of walking
   * or standing. A running guest spills `demaeRunSpill` a second at full
   * slosh and `demaeSpillFloor` of that with none, by the slosh's square
   * between: a short dash costs little, a long run a lot. Breaking into a
   * run lurches the bowl once (`demaeStartSpill`), so a run is not flickered.
   */
  demaeRunSpill: 6,
  demaeStartSpill: 1,
  demaeSpillFloor: 0.15,
  demaeSloshRiseMs: 2500,
  demaeSloshCalmMs: 1200,
  /** What a jump's take-off, its landing (and a drop off an edge), and a bump from another guest or a kicked can spill at once. Each leaves the soup at full slosh. */
  demaeJumpSpill: 10,
  demaeLandSpill: 5,
  demaeBumpSpill: 12,
  /** Points for the way itself, a metre of the walk from the cart to the door: a far door is no worse luck than a near one. */
  demaeMetrePoints: 0.6,
  /** A test's room: the address every delivery goes to, by its number in the table from 1. Null, the room picks. */
  demaeTo: null,
});

/** The delivery's rules a page needs to carry as its room judges: all of them but the test's own. */
export const demaePublic = Object.freeze(Object.keys(DEMAE_RULES).filter((name) => name !== "demaeTo"));

const ruled = (rules) => ({ ...DEMAE_RULES, ...rules });
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

// ------------------------------------------------------------------ the soup
/** A bowl just taken: full, still, nothing spilt. `spilt` is how much went to each cause. */
export const freshBowl = () => ({ soup: DEMAE.full, slosh: 0, running: false, spilt: { run: 0, jump: 0, land: 0, bump: 0 } });

function lose(bowl, cause, amount) {
  const lost = Math.min(bowl.soup, Math.max(0, amount));
  bowl.soup -= lost;
  bowl.spilt[cause] += lost;
  return lost;
}

/**
 * `seconds` of carrying, changed in place: `running` says the guest runs.
 * Walking and standing keep every drop. Answers what was spilt.
 */
export function carry(bowl, seconds, running, rules = DEMAE_RULES) {
  const r = ruled(rules);
  if (!(seconds > 0)) return 0;
  if (!running) {
    bowl.slosh = Math.max(0, bowl.slosh - (seconds * 1000) / r.demaeSloshCalmMs);
    bowl.running = false;
    return 0;
  }
  const lurch = bowl.running ? 0 : lose(bowl, "run", r.demaeStartSpill);
  bowl.running = true;
  // The slosh rises in a straight line, so the spill over the step is that of the slosh's square, summed exactly.
  const before = bowl.slosh;
  const after = Math.min(1, before + (seconds * 1000) / r.demaeSloshRiseMs);
  const rising = ((after - before) * r.demaeSloshRiseMs) / 1000;
  const square = rising > 0 ? ((after ** 3 - before ** 3) / (3 * (after - before))) * rising + after ** 2 * (seconds - rising) : after ** 2 * seconds;
  bowl.slosh = after;
  return lurch + lose(bowl, "run", r.demaeRunSpill * (r.demaeSpillFloor * seconds + (1 - r.demaeSpillFloor) * square));
}

const JOLTS = { jump: "demaeJumpSpill", land: "demaeLandSpill", bump: "demaeBumpSpill" };

/** A jolt: "jump" (a take-off), "land" (the feet come down from the air) or "bump". The soup is at full slosh after it. Answers what was spilt. */
export function jolt(bowl, cause, rules = DEMAE_RULES) {
  if (!Object.hasOwn(JOLTS, cause)) return 0;
  bowl.slosh = 1;
  return lose(bowl, cause, ruled(rules)[JOLTS[cause]]);
}

/** The soup as a result says it and a meter reads it: a whole number, 0 to 100. */
export const soupLeft = (bowl) => clamp(Math.floor(bowl.soup + 1e-9), 0, DEMAE.full);

// ----------------------------------------------------------------- the score
/** The seconds a guest who only walks, and one who only runs, takes to an address `metres` of walking away. */
export const paceOf = (metres, rules = DEMAE_RULES) => {
  const r = ruled(rules);
  return { walk: metres / r.demaeWalkSpeed, run: metres / r.demaeRunSpeed };
};

/**
 * The points of a delivery: the soup left, times 1 for a walk's time up to 2
 * for a run's, and `demaeMetrePoints` for every metre of the way when any
 * soup arrived. `metres` is the walk from the cart to the address (the
 * table's own, tests/demae.test.js): the time is measured against that walk,
 * so a far door is not worth less than a near one. Answers { score, speed,
 * way }, `speed` 0 to 1 and `way` the points for the metres.
 */
export function scoreOf({ soup, ms, metres }, rules = DEMAE_RULES) {
  const { walk, run } = paceOf(metres, rules);
  const speed = clamp((walk - ms / 1000) / (walk - run), 0, 1);
  const way = soup > 0 ? Math.round(metres * ruled(rules).demaeMetrePoints) : 0;
  return { score: Math.round(soup * (1 + speed)) + way, speed: Math.round(speed * 100) / 100, way };
}

/**
 * The most soup a delivery could still have: every jump and every bump the
 * room saw spilt theirs, and a guest who covered `straight` metres in `ms`
 * ran for at least as long as walking alone falls short, with the soup at its
 * stillest. Held to `DEMAE.sure` of that, for the page's frames and the link.
 */
export function mostSoup({ straight, ms, jumps = 0, bumps = 0 }, rules = DEMAE_RULES) {
  const r = ruled(rules);
  const seconds = ms / 1000;
  const ran = clamp((straight - r.demaeWalkSpeed * seconds) / (r.demaeRunSpeed - r.demaeWalkSpeed), 0, seconds);
  const spilt = jumps * r.demaeJumpSpill + bumps * r.demaeBumpSpill + ran * r.demaeRunSpill * r.demaeSpillFloor + (ran > 0 ? r.demaeStartSpill : 0);
  return clamp(DEMAE.full - DEMAE.sure * spilt, 0, DEMAE.full);
}

/**
 * Whether a delivery could be: the page says the `soup` left, the room
 * knows the rest. `carried` is what the room kept of the delivery (null for
 * none): { to, at, x, z, jumps, bumps }, `at` when it was taken and `x`,
 * `z` where; `pose` where the guest stands now. Answers { soup, ms, score,
 * speed, to }, or { reason }:
 *   noRound  the guest carries nothing
 *   late     past the limit
 *   far      not at the address
 *   tooFast  there sooner than a run covers the distance
 *   soup     more soup than the jumps and bumps the room saw, and the running that time took, could leave
 */
export function judge({ soup, carried, pose, now, rules = DEMAE_RULES }) {
  if (!carried) return { reason: "noRound" };
  const r = ruled(rules);
  const address = ADDRESSES[carried.to];
  const ms = now - carried.at;
  if (ms > r.demaeLimitMs + DEMAE.slackMs) return { reason: "late" };
  const [x, , z] = address.at;
  if (Math.hypot(pose.x - x, pose.z - z) > DEMAE.reach) return { reason: "far" };
  const straight = Math.max(0, Math.hypot(x - carried.x, z - carried.z) - DEMAE.reach);
  if (ms / 1000 < straight / (r.demaeRunSpeed * r.demaeSpeedSlack)) return { reason: "tooFast" };
  if (soup > Math.ceil(mostSoup({ straight, ms, jumps: carried.jumps, bumps: carried.bumps }, r))) return { reason: "soup" };
  return { soup, ms, to: address.id, ...scoreOf({ soup, ms, metres: address.metres }, r) };
}

/** What a page may say of its bowl: a whole number of soup, 0 to 100. Null for anything else. */
export const readSoup = (value) => (Number.isInteger(value) && value >= 0 && value <= DEMAE.full ? value : null);

// ------------------------------------------------------------------ the room
/** The address a delivery goes to: any but the guest's last, by a count of the room so every run of the reducer picks the same. */
export function pickAddress(turn, last = null, rules = DEMAE_RULES) {
  const fixed = Number.isInteger(rules?.demaeTo) ? rules.demaeTo - 1 : -1;
  if (ADDRESSES[fixed]) return fixed;
  const pool = ADDRESSES.map((address, n) => n).filter((n) => n !== last);
  return pool[((Math.imul(turn >>> 0, 2654435761) >>> 0) >>> 8) % pool.length];
}

/** What the room keeps of a guest's delivery, as `judge` reads it, or null. */
export const carriedBy = (guest) =>
  guest?.demae == null ? null : { to: guest.demae, at: guest.demaeAt, x: guest.demaeX, z: guest.demaeZ, jumps: guest.demaeJumps, bumps: guest.demaeBumps };

const START = { demae: null, demaeAt: 0, demaeX: 0, demaeZ: 0, demaeJumps: 0, demaeBumps: 0, demaeOffAt: 0 };

/** The delivery is over, however it ended: the hand is empty and the next opens `demaeRestMs` later. */
function over(room, guest) {
  Object.assign(guest, START, { hold: null });
  guest.playAt.demae = room.now + ruled(room.rules).demaeRestMs;
}

const inLine = (cart, id) => (cart.waiting ?? []).includes(id) || (cart.held ?? []).some((hold) => hold?.id === id);
/** In the game on the field, gathering for it or playing it. Reads the room, and a snapshot on a page. */
const inGame = (cart, id) => Boolean(cart.game) && cart.game.phase !== "over" && (cart.game.players ?? []).includes(id);

/**
 * Why a delivery that is on has to end now, or null: the limit, a stool, a
 * place in the line, the game on the field, or having walked off with the
 * bowl for too long.
 */
function ended(room, guest) {
  const r = ruled(room.rules);
  if (guest.stool !== null) return "sat";
  if (inLine(room, guest.id)) return "line";
  if (inGame(room, guest.id)) return "game";
  if (room.now >= guest.demaeAt + r.demaeLimitMs + DEMAE.slackMs) return "late";
  if (guest.demaeOffAt && room.now >= guest.demaeOffAt + r.demaeStrayMs) return "stray";
  return null;
}

/** Whether the guest is farther from the address than the cart is, by more than the room's `demaeStray`. */
function astray(room, guest) {
  const [x, , z] = ADDRESSES[guest.demae].at;
  const from = Math.hypot(x - pickupSpot.x, z - pickupSpot.z);
  return Math.hypot(guest.x - x, guest.z - z) > from + ruled(room.rules).demaeStray;
}

export const demaeKinds = {
  /**
   * 배달 가기: at the cart's flank, on one's feet, with an empty hand. The
   * room picks the address (`pickAddress`), the guest holds the okamochi
   * (`hold`, as a can is held) and `demae` says where to, which a snapshot
   * lists. One delivery a guest at a time; several guests may each be on one.
   * Nobody on a stool, on the bench, in the line or in the game on the field
   * takes one.
   */
  demae: {
    who: "standing",
    phase: ["street"],
    target: { place: "demae", metres: DEMAE.reach },
    cooldownMs: 1000,
    state: { guest: { hold: null, demae: null } },
    memory: { guest: { demaeAt: 0, demaeX: 0, demaeZ: 0, demaeJumps: 0, demaeBumps: 0, demaeOffAt: 0, demaeLast: null } },
    needs: ({ actor, cart }) =>
      actor.bench != null
        ? { reason: "pose", of: "me", need: "standing" }
        : actor.demae != null
          ? "carrying"
          : actor.hold
            ? { reason: "full", of: "me", held: actor.hold }
            : inGame(cart, actor.id)
              ? { reason: "playing", of: "me" }
              : null,
    apply(room, actor) {
      const turn = Math.floor(room.now) + room.rev * 7919 + [...actor.id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
      const to = pickAddress(turn, actor.demaeLast, room.rules);
      Object.assign(actor, { ...START, hold: "okamochi", demae: to, demaeAt: room.now, demaeX: actor.x, demaeZ: actor.z, demaeLast: to });
      return { to: ADDRESSES[to].id, until: room.now + ruled(room.rules).demaeLimitMs };
    },
  },
  /**
   * 배달 왔습니다: the result of a delivery once the room has judged it
   * (room.js `demae`), never from a page: a page's play carries no `judged`.
   * Everyone at the cart hears the points; the guest alone hears the time,
   * the soup and their class's rank. A result the room would not count ends
   * the delivery as failed.
   */
  demae_done: {
    cooldownMs: 1000,
    apart: true,
    guard: (room, actor, target, input) => (input.judged ? (actor.demae == null ? "noRound" : null) : "judge"),
    apply(room, actor, target, { soup, ms, score, speed, way, rank, why }) {
      const to = ADDRESSES[actor.demae].id;
      over(room, actor);
      if (score === undefined) return [{ kind: "undelivered", to, why }];
      return [{ to, score }, { kind: "delivered", only: actor.id, to, soup, ms, score, speed, way, rank }];
    },
  },
  /** 그만두기: the guest gives the delivery up, from wherever they are. */
  demae_quit: {
    cooldownMs: 500,
    apart: true,
    needs: ({ actor }) => (actor.demae == null ? "noRound" : null),
    apply(room, actor) {
      const to = ADDRESSES[actor.demae].id;
      over(room, actor);
      return [{ kind: "undelivered", to, why: "quit" }];
    },
  },
  /**
   * The room ends a delivery by itself (`ended`), and notes when a guest
   * walks off with the bowl and when they come back. For a guest whose
   * socket is closed, when they are back.
   */
  demae_watch: {
    auto: (room) =>
      [...room.guests.values()]
        .filter((guest) => guest.demae != null && (ended(room, guest) !== null || astray(room, guest) !== Boolean(guest.demaeOffAt)))
        .map((target) => ({ target })),
    apply(room, nobody, target) {
      const why = ended(room, target);
      if (why === null) {
        target.demaeOffAt = astray(room, target) ? room.now : 0;
        return [];
      }
      const to = ADDRESSES[target.demae].id;
      over(room, target);
      return [{ kind: "undelivered", to, why }];
    },
  },
  /**
   * 툭 치기: a nudge at the elbow of a guest who carries a delivery, from
   * beside them. It spills their soup (`demaeBumpSpill`, which the room
   * counts against their result) and nothing else. A prank: 장난 받지 않기
   * stops it, and the room's count of pranks on one guest holds.
   */
  demae_bump: {
    who: "standing",
    target: { guest: true, who: "standing", metres: 1.3 },
    prank: true,
    cooldownMs: 4000,
    perMinute: 6,
    needs: ({ target }) => (target?.demae == null ? "noRound" : null),
    apply(room, actor, target) {
      target.demaeBumps += 1;
      return {};
    },
  },
};

/** 점프 under a delivery: the room counts the jumps it is told of (shared/play.js `jump`), and holds the result to them. */
export function jumped(guest) {
  if (guest.demae != null) guest.demaeJumps += 1;
}

