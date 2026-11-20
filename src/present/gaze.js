// 시선: which seated guests turn their heads, toward what, and how a neck moves.
// Like tables.js, nothing here keeps state: the same moment and the same seats
// always give the same glances.
//
// Moment { kind, id, stool?, x? }  something the counter can see:
//   said      the room event: guest `id` said one of the phrases
//   entered   guest `id` walked in under the noren at `x`
//   served    the owner set guest `id`'s bowl down on the counter at `stool`
//   finished  guest `id` leaned back from an empty bowl
// Seat   { id, stool, eating, busy, sinceGlance }  a seated guest: in a bite, in a
//        one-shot clip, and the seconds since their last glance began
// Glance { guest, target: { head: id } | { bowl: stool }, delay, duration }
import contract from "../../shared/contract.json" with { type: "json" };

const { stoolX } = contract.world;

export const GAZE = {
  /** Seconds from one glance beginning until the same guest may begin another. */
  rest: 4,
  /** Seconds between the moment and a head starting to turn: earliest and latest. */
  stagger: [0.15, 0.4],
  /** Radians the neck and head turn together: to either side, up and down. */
  neck: { yaw: 1.1, up: 0.45, down: 0.5 },
  /** Stiffness of the turn, 1/s. A full turn takes about half a second each way. */
  rate: 9,
};

/**
 * Per moment: who looks (`reach` stools either side of the guest it is about,
 * or the `nearest` seats to where it happened), at what, and for how many
 * seconds the head stays there before it starts back.
 */
export const GLANCE = {
  said: { reach: 2, at: "head", seconds: 1.6 },
  entered: { nearest: 2, at: "head", seconds: 1.6 },
  served: { reach: 1, at: "bowl", seconds: 1.6 },
  finished: { reach: 1, at: "head", seconds: 1.2 },
};

/** 0..1 from two ids, the same on every client. */
function fraction(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // Ids that differ in their last letter must not land next to each other.
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

const ready = (seat) =>
  !seat.eating && !seat.busy && (seat.sinceGlance ?? Infinity) >= GAZE.rest;

/**
 * The glances one moment starts, in the order the heads turn. Each looker gets
 * a slot of the stagger window of their own, so no two heads start together.
 */
export function glances(moment, seats) {
  const rule = GLANCE[moment.kind];
  if (!rule) return [];
  const others = seats.filter((seat) => seat.id !== moment.id && ready(seat));
  const stool = seats.find((seat) => seat.id === moment.id)?.stool ?? moment.stool ?? null;
  let lookers;
  if (rule.nearest) {
    if (!Number.isFinite(moment.x)) return [];
    const far = (seat) => Math.abs(stoolX[seat.stool] - moment.x);
    lookers = others
      .sort((a, b) => far(a) - far(b) || a.stool - b.stool)
      .slice(0, rule.nearest);
  } else {
    if (stool === null) return [];
    lookers = others.filter((seat) => Math.abs(seat.stool - stool) <= rule.reach);
  }
  const target = rule.at === "bowl" ? { bowl: stool } : { head: moment.id };
  const [first, last] = GAZE.stagger;
  const drawn = lookers
    .map((seat) => ({ seat, draw: fraction(`${moment.kind}:${moment.id}>${seat.id}`) }))
    .sort((a, b) => a.draw - b.draw || a.seat.stool - b.seat.stool);
  const slots = drawn.length - 1 + 0.4;
  return drawn.map(({ seat, draw }, index) => ({
    guest: seat.id,
    target,
    delay: first + ((last - first) * (index + 0.4 * draw)) / slots,
    duration: rule.seconds,
  }));
}

/**
 * A bearing from the head to a point (radians in the body's frame: yaw 0 is
 * straight ahead, positive pitch is down) held to what a neck can do. A point
 * behind the shoulders is looked at over one shoulder. `side` is the shoulder
 * a glance already chose (-1 or 1, 0 for none yet): it is kept while the point
 * stays behind, so someone walking past the back of the stool does not throw
 * the head from one shoulder to the other.
 */
export function neckTurn(bearing, side = 0) {
  const { yaw: limit, up, down } = GAZE.neck;
  const behind = Math.abs(bearing.yaw) > Math.PI / 2;
  const toward = (behind && side) || Math.sign(bearing.yaw) || side || 1;
  return {
    yaw: toward * Math.min(Math.abs(bearing.yaw), limit),
    pitch: Math.min(down, Math.max(-up, bearing.pitch)),
    side: toward,
  };
}

/**
 * Moves `state` { value, speed } toward `goal` over `dt` seconds as a
 * critically damped spring, solved exactly so a long frame cannot overshoot.
 * The speed never jumps, which is what keeps a head from snapping when its
 * goal appears, moves or is taken away.
 */
export function springTo(state, goal, dt, rate = GAZE.rate) {
  const offset = state.value - goal;
  const drive = state.speed + rate * offset;
  const decay = Math.exp(-rate * dt);
  state.value = goal + (offset + drive * dt) * decay;
  state.speed = (drive - rate * (offset + drive * dt)) * decay;
  return state;
}
