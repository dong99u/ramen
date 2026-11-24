// 금붕어 뜨기: one round at the tub, as numbers. The fish swim as a loose
// school, the paper scoop (포이) weakens in the water, and a fish is caught by
// lifting the scoop out from under it. No drawing and no clock of its own:
// `step` is given the time that passed and where the pointer is.
import contract from "../../shared/contract.json" with { type: "json" };
import { FISH, GOLDFISH } from "../../shared/goldfish.js";

const { tub } = contract.world.festival.goldfish;

/**
 * The water in the tub's own metres: `u` along its long side, `v` across
 * it, `v` 0 at the side the guest crouches at.
 */
export const WATER = Object.freeze({ long: tub.maxZ - tub.minZ, across: tub.maxX - tub.minX });

/**
 * The paper scoop: its radius in metres, how far inside it a fish's middle
 * must be to stay on it, and the share of a fish's weight the paper still
 * feels when that middle sits at the edge of the hold, where the frame
 * carries the rest (the whole weight at the centre, less and less toward the
 * edge): scooping near the rim is the knack.
 */
export const POI = Object.freeze({ radius: 0.045, hold: 0.8, rim: 0.35 });

/**
 * What wears the paper, in strength per second (it starts at 1 and tears at
 * 0): soaking, and more for each metre a second it is dragged through the
 * water faster than `easy`; once for a dip, and on each lift for the water
 * and the fish on it (`liftCost`). The fish weigh most of it: the black and
 * the golden ones so much that lifting them on the middle of the paper leaves
 * little for anything else.
 */
export const PAPER = Object.freeze({
  soak: 0.01,
  drag: 1.2,
  easy: 0.05,
  dip: 0.003,
  lift: 0.004,
  weight: Object.freeze({ red: 0.04, black: 0.32, gold: 0.26 }),
});

/** How each kind swims: metres a second at ease and when startled, and how readily it is startled by a moving scoop. */
const SWIM = {
  red: { ease: 0.07, dart: 0.34, shy: 1 },
  black: { ease: 0.05, dart: 0.24, shy: 0.6 },
  gold: { ease: 0.1, dart: 0.46, shy: 1.6 },
};

/** The looks of the ordinary fish: body, belly and fin colours. */
const COATS = [
  { body: "#f05a24", belly: "#ffb070", fin: "#ff8a4a" },
  { body: "#e8381e", belly: "#ff9a6a", fin: "#ff6a3a" },
  { body: "#ff7a1c", belly: "#ffd09a", fin: "#ffa050" },
  { body: "#f4f0ea", belly: "#ffffff", fin: "#ffe0d0", spots: "#e8401e" },
  { body: "#f26b2a", belly: "#fff2e0", fin: "#ffb080", spots: "#fff6ea" },
];
const SPECIAL = {
  black: { body: "#1c1b22", belly: "#3a3846", fin: "#2a2833", eyes: true },
  gold: { body: "#ffcf2e", belly: "#fff3b0", fin: "#ffe27a", shine: true },
};

/** Numbers in 0..1 that follow from `seed` alone (mulberry32). */
export function numbers(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MARGIN = 0.035;

/**
 * The keeper tops the tub up: once `at` or fewer fish are left, `least` to
 * `most` reds swim in from the walls, one of them a black one time in
 * `black`. The golden one is never added.
 */
export const REFILL = Object.freeze({ at: 5, least: 3, most: 5, black: 0.5 });

/** A new fish of `kind` heading `heading`, at where `place()` says ([u, v]), its looks from the round's numbers. */
function hatch(round, kind, heading, place) {
  const { random } = round;
  const coat = SPECIAL[kind] ?? COATS[Math.floor(random() * COATS.length)];
  const size = (kind === "red" ? 0.052 : 0.062) + random() * 0.016;
  const [u, v] = place();
  return {
    id: round.fish.length,
    kind,
    coat,
    size,
    u,
    v,
    heading,
    speed: SWIM[kind].ease,
    turn: 0,
    fright: 0,
    phase: random() * Math.PI * 2,
    depth: 0.4 + random() * 0.6,
    gone: false,
  };
}

/**
 * A fresh round: `tub.least` to `tub.most` fish with every black and the
 * golden one among them, spread over the water, and a dry scoop.
 */
export function createRound(seed = Date.now()) {
  const random = numbers(seed);
  const { least, most, black, gold } = GOLDFISH.tub;
  const count = least + Math.floor(random() * (most - least + 1));
  const kinds = [...Array(black).fill("black"), ...Array(gold).fill("gold")];
  while (kinds.length < count) kinds.push("red");
  const round = { random, fish: [] };
  for (const kind of kinds)
    round.fish.push(hatch(round, kind, random() * Math.PI * 2, () => [MARGIN + random() * (WATER.long - 2 * MARGIN), MARGIN + random() * (WATER.across - 2 * MARGIN)]));
  return {
    ...round,
    poi: { u: WATER.long / 2, v: -0.06, down: false, wet: 0, under: 0, paper: 1, torn: false, speed: 0 },
    caught: { red: 0, black: 0, gold: 0 },
    ms: 0,
    over: null,
  };
}

const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
const inWater = (u, v) => u > 0 && u < WATER.long && v > 0 && v < WATER.across;

/**
 * What lifting `fish` (or nothing) costs the paper: the lift itself, and the
 * fish's weight by how far its middle is from the scoop's: all of it at the
 * centre, `POI.rim` of it at the edge of the hold.
 */
export function liftCost(poi, fish) {
  if (!fish) return PAPER.lift;
  const edge = Math.min(1, Math.hypot(fish.u - poi.u, fish.v - poi.v) / (POI.radius * POI.hold));
  return PAPER.lift + PAPER.weight[fish.kind] * (1 - (1 - POI.rim) * edge);
}

/** Tops the tub up once it runs low (`REFILL`): the new fish swim in from a wall. Answers their ids. */
function refill(round) {
  const live = round.fish.filter((one) => !one.gone).length;
  if (live > REFILL.at) return [];
  const { random } = round;
  const count = REFILL.least + Math.floor(random() * (REFILL.most - REFILL.least + 1));
  const black = random() < REFILL.black ? Math.floor(random() * count) : -1;
  const ids = [];
  for (let n = 0; n < count; n += 1) {
    // From the far wall or one of the ends, never the side the guest crouches at.
    const wall = Math.floor(random() * 3);
    const along = random();
    const [u, v, heading] =
      wall === 0
        ? [MARGIN + along * (WATER.long - 2 * MARGIN), WATER.across - 0.015, -Math.PI / 2]
        : wall === 1
          ? [0.015, MARGIN + along * (WATER.across - 2 * MARGIN), 0]
          : [WATER.long - 0.015, MARGIN + along * (WATER.across - 2 * MARGIN), Math.PI];
    const one = hatch(round, n === black ? "black" : "red", heading + (random() - 0.5) * 0.8, () => [u, v]);
    round.fish.push(one);
    ids.push(one.id);
  }
  return ids;
}

/** The fish on the scoop right now: the free one whose middle is nearest its middle, well inside its rim. */
export function fishOver(round) {
  const { poi } = round;
  let best = null;
  let nearest = POI.radius * POI.hold;
  for (const one of round.fish) {
    if (one.gone) continue;
    const gap = Math.hypot(one.u - poi.u, one.v - poi.v);
    if (gap < nearest) [best, nearest] = [one, gap];
  }
  return best;
}

function swim(round, dt) {
  const { fish, poi, random } = round;
  const live = fish.filter((one) => !one.gone);
  const stir = poi.down && poi.wet > 0.5 ? poi.speed : 0;
  for (const one of live) {
    const style = SWIM[one.kind];
    let su = Math.cos(one.heading);
    let sv = Math.sin(one.heading);
    let au = 0;
    let av = 0;
    let near = 0;
    for (const other of live) {
      if (other === one) continue;
      const du = other.u - one.u;
      const dv = other.v - one.v;
      const gap = Math.hypot(du, dv);
      if (gap > 0.16 || gap === 0) continue;
      near += 1;
      // Keep a body length apart, swim the way the others swim, drift toward them.
      const push = gap < one.size * 1.3 ? (one.size * 1.3 - gap) / gap / one.size : 0;
      au += -du * push * 1.4 + Math.cos(other.heading) * 0.25 + du * 0.6;
      av += -dv * push * 1.4 + Math.sin(other.heading) * 0.25 + dv * 0.6;
    }
    if (near) {
      su += au / near;
      sv += av / near;
    }
    // Away from the walls of the tub.
    const reach = 0.07;
    if (one.u < reach) su += (reach - one.u) / reach * 2;
    if (one.u > WATER.long - reach) su -= (one.u - WATER.long + reach) / reach * 2;
    if (one.v < reach) sv += (reach - one.v) / reach * 2;
    if (one.v > WATER.across - reach) sv -= (one.v - WATER.across + reach) / reach * 2;
    // A scoop dragged through the water nearby scares them off; one held still they swim over.
    const du = one.u - poi.u;
    const dv = one.v - poi.v;
    const gap = Math.hypot(du, dv);
    const scare = stir * style.shy;
    if (poi.down && poi.wet > 0.5 && gap < 0.2 && scare > 0.12) {
      one.fright = Math.min(1, one.fright + (scare - 0.12) * 6 * dt / Math.max(0.05, gap));
      su += (du / (gap || 1)) * one.fright * 3;
      sv += (dv / (gap || 1)) * one.fright * 3;
    }
    one.fright = Math.max(0, one.fright - dt * 0.8);
    // A little wandering of its own.
    one.turn += (random() - 0.5) * dt * 6;
    one.turn *= Math.exp(-dt * 1.5);
    const want = Math.atan2(sv, su) + one.turn;
    const rate = 2.2 + one.fright * 6;
    one.heading = wrap(one.heading + Math.max(-rate * dt, Math.min(rate * dt, wrap(want - one.heading))));
    const target = style.ease * (0.75 + 0.5 * Math.sin(one.phase * 0.37)) + (style.dart - style.ease) * one.fright;
    one.speed += (target - one.speed) * Math.min(1, dt * 3);
    one.u = Math.min(WATER.long - 0.01, Math.max(0.01, one.u + Math.cos(one.heading) * one.speed * dt));
    one.v = Math.min(WATER.across - 0.01, Math.max(0.01, one.v + Math.sin(one.heading) * one.speed * dt));
    one.phase += dt * (5 + one.speed * 40);
  }
}

/**
 * Moves the round on by `dt` seconds with the pointer at `input` ({ u, v }
 * in the water's metres, `down` while it is pressed). Answers what happened,
 * for the sound and the splashes: [{ type, ... }] with type
 *   dip     the scoop went into the water
 *   lift    it came out with nothing on it
 *   catch   it came out with `fish` on it, now in the bowl
 *   tear    the paper tore (`fish` fell back off it, if there was one)
 *   refill  new fish swam in (`fish`, their ids), the tub having run low
 *   end     the round is over: `why` is "torn", "time" or "empty"
 */
export function step(round, dt, input) {
  const happened = [];
  if (round.over) return happened;
  const { poi } = round;
  round.ms = Math.min(GOLDFISH.roundMs, round.ms + dt * 1000);
  const water = inWater(input.u, input.v);
  const down = Boolean(input.down) && water;
  if (!down && poi.down) {
    // Out of the water where it was: whatever is on the paper comes too, if the paper holds.
    const fish = poi.under * 1000 >= GOLDFISH.catchMs ? fishOver(round) : null;
    poi.paper -= liftCost(poi, fish);
    if (poi.paper <= 0) {
      poi.torn = true;
      happened.push({ type: "tear", u: poi.u, v: poi.v, fish: fish?.id ?? null });
    } else if (fish) {
      fish.gone = true;
      round.caught[fish.kind] += 1;
      happened.push({ type: "catch", u: poi.u, v: poi.v, fish: fish.id, kind: fish.kind, points: FISH[fish.kind].points });
    } else happened.push({ type: "lift", u: poi.u, v: poi.v });
  }
  // Only a scoop dragged through the water moves it: one dipped where a finger lands has not swept there.
  const moved = Math.hypot(input.u - poi.u, input.v - poi.v);
  poi.speed = poi.down && down && dt > 0 ? Math.min(3, moved / dt) : 0;
  poi.u = input.u;
  poi.v = input.v;
  if (down && !poi.down) {
    poi.paper -= PAPER.dip;
    poi.under = 0;
    happened.push({ type: "dip", u: poi.u, v: poi.v });
  }
  poi.down = down && !poi.torn;
  poi.wet = poi.down ? Math.min(1, poi.wet + dt / 0.18) : Math.max(0, poi.wet - dt / 0.25);
  if (poi.down) {
    poi.under += dt;
    poi.paper -= (PAPER.soak + PAPER.drag * Math.max(0, poi.speed - PAPER.easy)) * dt;
    if (poi.paper <= 0) {
      poi.torn = true;
      poi.down = false;
      happened.push({ type: "tear", u: poi.u, v: poi.v, fish: null });
    }
  }
  poi.paper = Math.max(0, poi.paper);
  swim(round, dt);
  if (!poi.torn) {
    const fresh = refill(round);
    if (fresh.length) happened.push({ type: "refill", fish: fresh });
  }
  const why = poi.torn ? "torn" : round.fish.every((one) => one.gone) ? "empty" : round.ms >= GOLDFISH.roundMs ? "time" : null;
  if (why) {
    round.over = why;
    happened.push({ type: "end", why });
  }
  return happened;
}

/** The fish swim on by `dt` seconds and nothing else happens: before a round and after it. */
export function drift(round, dt) {
  swim(round, dt);
}

/** Ends the round where it stands (the sheet was closed). */
export function stop(round) {
  if (!round.over) round.over = "closed";
}
