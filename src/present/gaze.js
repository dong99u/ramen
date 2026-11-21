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
// Turn   { yaw, pitch }  radians in the body's frame: yaw 0 is straight ahead and
//        positive toward the guest's left, positive pitch is down
import contract from "../../shared/contract.json" with { type: "json" };
import { clampGaze, gazeSteps } from "../../shared/room-core.js";

const { stoolX } = contract.world;
const STEP = (gazeSteps.degrees * Math.PI) / 180;
const AHEAD = Object.freeze({ yaw: 0, pitch: 0 });

export const GAZE = {
  /** Seconds from one glance beginning until the same guest may begin another. */
  rest: 4,
  /** Seconds between the moment and a head starting to turn: earliest and latest. */
  stagger: [0.15, 0.4],
  /** Radians the neck and head turn together: to either side, up and down. */
  neck: { yaw: 1.1, up: 0.45, down: 0.5 },
  /** Stiffness of the turn, 1/s. A full turn takes about half a second each way. */
  rate: 9,
  /**
   * Radians a second the head goes after the guest's own look. A look arrives
   * a few times a second in steps, and can ask for the far shoulder at once:
   * at this speed that swing takes a second and never looks thrown.
   */
  sweep: 3,
  /**
   * Radians from straight ahead within which a head that followed a look is
   * back. A glance that began from further out would add its own swing to the
   * one in progress and throw the head across both shoulders in one go.
   */
  home: 0.1,
  /**
   * A view that pans slower than the head sweeps arrives one step at a time
   * with a wait between. A change of at most `reach` radians that comes within
   * `wait` seconds of the one before is that pan going on.
   */
  pan: { reach: 2 * STEP, wait: 1.5 },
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

/** The player's own look, a Turn, as the whole steps the room keeps: { yaw, pitch }. */
export const gazeToSteps = (look) => clampGaze(look.yaw / STEP, look.pitch / STEP);

/** A snapshot guest's `gaze` ([yaw, pitch] in steps, absent when straight ahead) as a Turn. */
export function gazeTurn(steps) {
  if (!steps) return AHEAD;
  return { yaw: steps[0] * STEP, pitch: steps[1] * STEP };
}

/** `value` moved toward `goal` for `dt` seconds at the speed a head follows a look. */
export function sweepTo(value, goal, dt, speed = GAZE.sweep) {
  const reach = speed * dt;
  const gap = goal - value;
  return Math.abs(gap) <= reach ? goal : value + Math.sign(gap) * reach;
}

/**
 * What followLook keeps of one head between frames: the Turn it has steered
 * to, whether the look has the head (`on`), the look it is after (`aim`), the
 * seconds since that look last changed and the speed it goes there at.
 */
export const steering = () => ({
  yaw: 0,
  pitch: 0,
  on: false,
  aim: AHEAD,
  quiet: Infinity,
  speed: GAZE.sweep,
});

/**
 * Takes `steer` (from steering) after the guest's own look for `dt` seconds
 * and returns it for as long as that look has the head: from the moment
 * `wanted` leaves centre until the head is back there. Null while the guest
 * looks straight ahead. It sets off from `head`, the Turn the head has now, so
 * a look that takes over from a glance is one movement and not two.
 */
export function followLook(steer, wanted, head, dt) {
  const away = wanted.yaw !== 0 || wanted.pitch !== 0;
  if (away && !steer.on) {
    steer.yaw = head.yaw;
    steer.pitch = head.pitch;
  }
  if (wanted.yaw !== steer.aim.yaw || wanted.pitch !== steer.aim.pitch) {
    const gap = Math.max(Math.abs(wanted.yaw - steer.yaw), Math.abs(wanted.pitch - steer.pitch));
    const panning = gap <= GAZE.pan.reach && steer.quiet > 0 && steer.quiet <= GAZE.pan.wait;
    // A step of a pan takes as long as it took to come, so the head is still
    // on its way when the next one lands and does not nod once a step.
    steer.speed = panning ? Math.min(GAZE.sweep, gap / steer.quiet) : GAZE.sweep;
    steer.aim = { yaw: wanted.yaw, pitch: wanted.pitch };
    steer.quiet = 0;
  }
  steer.quiet += dt;
  steer.yaw = sweepTo(steer.yaw, wanted.yaw, dt, steer.speed);
  steer.pitch = sweepTo(steer.pitch, wanted.pitch, dt, steer.speed);
  const turned = steer.yaw !== 0 || steer.pitch !== 0;
  const settling = steer.on && Math.hypot(head.yaw, head.pitch) > GAZE.home;
  steer.on = away || turned || settling;
  return steer.on ? steer : null;
}

/** The parts of a layer (the contract's `layer`, "spine+arm_L+arm_R") whose clip poses the neck and head. */
const HEAD_PARTS = ["spine", "head"];

/** True when a layered clip of this `layer` holds the head, so nothing may turn it on top. */
export const holdsHead = (layer) =>
  Boolean(layer) && layer.split("+").some((part) => HEAD_PARTS.includes(part));

/**
 * True when a layered clip needs the right hand empty, so the chopsticks of a
 * guest with a bowl are put down while it plays: any clip that moves that arm
 * (a clap, a high five, a can), but the greeting's wave, which they go along
 * with. `clip` is the clip's name and `layer` its contract layer.
 */
export const emptiesHand = (clip, layer) =>
  clip !== "wave" && Boolean(layer) && layer.split("+").includes("arm_R");

/**
 * Who has a guest's body, out of everything that wants it at once. This is the
 * one place that ranks them:
 *
 *   1. a bite or a whole-body one-shot clip (`full`): it has all of the body.
 *      No layered clip plays under it and the head keeps the clip's own pose.
 *      Of the two the bite comes first (`bite`): a whole-body clip that
 *      something does to the guest (a flinch under the ladle, a wobble on a
 *      shaken stool) never starts in a mouthful, and a mouthful that begins
 *      takes the body from it.
 *   2. a layered clip, `layer` being its contract layer or null: it plays over
 *      the looping clip, and when it holds the head (a bow, a laugh) nothing
 *      turns the head on top of it. A layer of an arm alone leaves the head
 *      to the three below.
 *   3. the guest's own `look` (from followLook), shared through the room.
 *   4. the automatic `glance`, and with no glance whoever the guest listens to.
 *
 * `look`, `glance` and `listen` are each a Turn or null. Answers
 * { layer: whether the layered clip may play, whole: whether a whole-body clip
 *   may take the body now, head: the Turn the head goes to }.
 */
export function bodyGoal({ full, bite = false, layer = null, look = null, glance = null, listen = null }) {
  if (full) return { layer: false, whole: !bite, head: AHEAD };
  return {
    layer: layer !== null,
    whole: true,
    head: holdsHead(layer) ? AHEAD : (look ?? glance ?? listen ?? AHEAD),
  };
}
