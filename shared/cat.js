import contract from "./contract.json" with { type: "json" };

/**
 * The alley cat. Like the sky, where it sits is a pure function of one clock
 * reading in epoch milliseconds: every guest in every cart who reads the
 * server clock sees it on the same perch, getting up in the same second.
 * Nothing is sent for it and no room keeps anything about it.
 */

/** Where it can sit, from `world.play.catPerches`. One without `pet` is out of a guest's reach. */
export const perches = contract.world.play.catPerches;

const seconds = (...clips) =>
  Math.round(clips.reduce((sum, clip) => sum + clip.duration, 0) * 1000);
const { crouch_down, crouch_idle, crouch_up } = contract.clips.guest;

/**
 * The cat keeps a perch for `slotMs` and is on another one in the next slot.
 * It cannot walk, so the change is hidden. A slot goes:
 *
 *   arriving  `arriveMs`   it hops onto the perch from out of sight
 *   sitting                the rest of the slot
 *   leaving   `stretchMs`  its stretch clip, then `hopMs` for the hop off
 *   away      `awayMs`     it is nowhere to be seen
 *
 * A stroke takes `petMs` (down, one pass of the hand, up) and must be over
 * before it gets up, so the last `petMs` of the sitting take no new one. A
 * slot is never shorter than `minSlotMs`, which leaves room for all of that.
 */
export const CAT = Object.freeze({
  slotMs: 150_000,
  minSlotMs: 15_000,
  arriveMs: 1200,
  stretchMs: seconds(contract.nodes.props.clips.stretch),
  hopMs: 600,
  awayMs: 3000,
  petMs: seconds(crouch_down, crouch_idle, crouch_up),
  /** The share of strokes it answers with a meow. */
  meow: 0.3,
});

/** A whole number to 0..1, the same on every machine. */
function hash(n, salt) {
  let h = Math.imul((n | 0) ^ Math.imul(salt, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Every perch once, in an order hashed from the round's number. */
function shuffled(round) {
  const order = perches.map((perch, index) => index);
  for (let last = order.length - 1; last > 0; last -= 1) {
    const other = Math.floor(hash(round, 30 + last) * (last + 1));
    [order[last], order[other]] = [order[other], order[last]];
  }
  return order;
}

const rounds = new Map();

/**
 * Time is cut into rounds of one slot per perch, so no perch goes unvisited
 * for long. A round never opens on the perch the round before closed on:
 * every slot ends with the cat going somewhere else. (Swapping the first two
 * leaves a round's last perch as hashed, which is why three perches or more
 * are needed.)
 */
function roundOf(round) {
  if (rounds.has(round)) return rounds.get(round);
  const order = shuffled(round);
  if (order[0] === shuffled(round - 1).at(-1))
    [order[0], order[1]] = [order[1], order[0]];
  // A page asks every frame, and for ten minutes the answer is one of two rounds.
  if (rounds.size >= 8) rounds.clear();
  rounds.set(round, order);
  return order;
}

function perchOf(slot) {
  const count = perches.length;
  return roundOf(Math.floor(slot / count))[((slot % count) + count) % count];
}

/** `rules.cat` holds the cat on one perch: its id, or its number counted from 1. */
const pinned = (pin) =>
  perches.findIndex((perch, index) => perch.id === pin || index + 1 === pin);

/**
 * The cat at `ms`. `rules` are the room's (`client.rules` on a page): `catMs`
 * is the length of a slot and `cat` holds it on one perch for screenshots and
 * tests, as `?weather=` holds the sky; without them it is the live cat.
 *
 *   index   which of `perches` it is on, or was on, or is coming to
 *   perch   that perch: { id, at, yaw, height, pet, ... }
 *   phase   "arriving" | "sitting" | "leaving" | "away"
 *   since   when this phase began, and
 *   until   when it ends (a held cat sits from -Infinity to Infinity)
 *   next    the perch of the next slot
 *   pet     where a guest crouches to stroke it right now, { x, z, yaw }; null
 *           while it is not sitting, about to get up, or out of reach up there
 */
export function catAt(ms, rules = {}) {
  const held = pinned(rules?.cat);
  if (held >= 0) return seen(held, held, "sitting", -Infinity, Infinity, true);
  const slotMs = Math.max(
    CAT.minSlotMs,
    Number.isFinite(rules?.catMs) ? rules.catMs : CAT.slotMs,
  );
  const slot = Math.floor(ms / slotMs);
  const from = slot * slotMs;
  const to = from + slotMs;
  const sits = from + CAT.arriveMs;
  const gone = to - CAT.awayMs;
  const leaves = gone - CAT.hopMs - CAT.stretchMs;
  const index = perchOf(slot);
  const next = perchOf(slot + 1);
  if (ms < sits) return seen(index, next, "arriving", from, sits, false);
  if (ms < leaves)
    return seen(index, next, "sitting", sits, leaves, ms <= leaves - CAT.petMs);
  if (ms < gone) return seen(index, next, "leaving", leaves, gone, false);
  return seen(index, next, "away", gone, to, false);
}

function seen(index, next, phase, since, until, strokable) {
  const perch = perches[index];
  const spot = strokable ? perch.pet : null;
  return {
    index,
    perch,
    phase,
    since,
    until,
    next,
    pet: spot ? { x: spot.at[0], z: spot.at[2], yaw: spot.yaw } : null,
  };
}

/**
 * Whether the stroke the room let happen at `ms` (the `t` of its event) gets a
 * meow. Hashed from the second, so everyone at the cart hears the same.
 */
export const meowAt = (ms) => hash(Math.floor(ms / 1000), 41) < CAT.meow;
