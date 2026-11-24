import contract from "./contract.json" with { type: "json" };
import { onStreet } from "./street.js";

/**
 * 굴러다니는 것: the things of the alley that a guest knocks about and every
 * guest of the cart sees in the same place. This is the one table of them.
 * The page lays them out and simulates them from it (src/world/litter.js),
 * and the room keeps where each lies and who is moving it (shared/room-core.js
 * `loose`). The room runs no physics: the page that set a thing moving says
 * where it is, and the room checks that it could be.
 */

/** What a thing of each kind is to the physics: a capsule lying along its own Y, in metres and kilograms, and its model in props.glb. */
export const KINDS = Object.freeze({
  /** An empty steel can (can_hot): its origin is at its middle. */
  can: Object.freeze({ model: "can_hot", radius: 0.033, half: 0.052, mass: 0.04 }),
  /**
   * The can of 깡통차기 (shared/kankeri.js): the same can drawn `scale` times
   * as big, so it is seen from across the field. It has a `home`: wherever it
   * comes to lie, the room stands it back where it is laid.
   */
  kick: Object.freeze({ model: "can_hot", scale: 2.6, radius: 0.086, half: 0.135, mass: 0.14, home: true }),
});

/** The can of 깡통차기, standing in the middle of its chalk circle on the park's field. */
export const KICK_CAN = "kick_can";
const { circle } = contract.world.park.kankeri;

/**
 * Where each thing is laid, [kind, x, z, the heading of its length]. The cans
 * lie on the paving to either side of the vending machine, by the left wall of
 * the alley run, clear of the spot a guest uses the machine from and of every
 * col_ box.
 */
const LAID = [
  ["can", -2.42, 11.95, 0.4],
  ["can", -2.18, 12.2, 1.9],
  ["can", -2.45, 12.4, 2.7],
  ["can", -2.36, 10.5, 1.2],
  ["can", -2.1, 10.3, 0.2],
];

/** A thing lying on its side with its length turned `yaw` about the world's Y, as a quaternion [x, y, z, w]. */
const lying = (yaw) => {
  const tip = Math.SQRT1_2;
  return [Math.cos(yaw / 2) * tip, Math.sin(yaw / 2) * tip, -Math.sin(yaw / 2) * tip, Math.cos(yaw / 2) * tip];
};

/** Every loose thing by its id (`can_0`..): { kind, at: [x, y, z], rot: [x, y, z, w] } as it is laid. */
export const things = Object.freeze({
  ...Object.fromEntries(
    LAID.map(([kind, x, z, yaw], n) => [
      `${kind}_${n}`,
      Object.freeze({ kind, at: Object.freeze([x, KINDS[kind].radius, z]), rot: Object.freeze(lying(yaw)) }),
    ]),
  ),
  // It stands on its end.
  [KICK_CAN]: Object.freeze({ kind: "kick", at: Object.freeze([circle.x, KINDS.kick.half, circle.z]), rot: Object.freeze([0, 0, 0, 1]) }),
});

export const LOOSE = Object.freeze({
  /** Metres from a guest to where the room has a thing, within which they may set it moving: a kicked can rolls 4.5 m at most, and may knock another on at the end of that. */
  reach: 6,
  /** Metres a second a thing may be said to have moved. A guest running into a can sends it off at 4. */
  topSpeed: 8,
  /** A thing whose mover has said nothing for this long is anybody's again: a closed laptop does not keep a can. */
  ownerMs: 1500,
  /** The gap between two reports of one thing: the room's tick (shared/protocol.js `tickHz`). */
  sendMs: 1000 / 12,
  /** The gap between two reports of a page, whichever things they are of: with its own pose that stays under what a socket may send. */
  pageMs: 50,
  /** How low and how high the middle of a thing may be, in metres. */
  height: Object.freeze([0, 2]),
  /** A thing this near to where it is laid, in metres, is there. */
  near: 0.01,
  /** After the room has put a thing back where it is laid, it takes nobody's word of it for this long: the page that was moving it has not heard yet. */
  backMs: 600,
});

/** A thing as the room first has it: where it is laid, and nobody's. */
export const laid = (id) => ({ at: [...things[id].at], rot: [...things[id].rot], owner: null, t: 0 });

/**
 * Thing `id` as a snapshot has it: { at, rot, owner, t }. The room leaves out
 * the things that lie where they were laid, nobody's.
 */
export const looseIn = (state, id) => ({ owner: null, ...(state.loose?.[id] ?? laid(id)) });

/**
 * The room puts thing `id` back where it is laid, nobody's. `back` counts
 * the times it has: a page that was moving the thing reads from it that the
 * room took it, and lays it there too (src/world/litter.js).
 */
export function putBack(loose, id, now) {
  loose[id] = { ...laid(id), t: now, back: (loose[id].back ?? 0) + 1, hold: now + LOOSE.backMs };
}

/** Whether a thing is where it is laid. */
export const isHome = (id, thing) => thing.owner === null && gap(thing.at, things[id].at) <= LOOSE.near;

const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Whether the guest moving a thing has been silent too long to keep it. */
export const lapsed = (thing, now) => thing.owner !== null && now - thing.t > LOOSE.ownerMs;

/**
 * Why the room does not take guest `by`, standing at `pose` { x, z }, at
 * their word that thing `id` is at `at` now; null when it does.
 *
 * - "back": the room has just put it back where it is laid (`putBack`).
 * - "owned": another guest is moving it, and was heard from lately.
 * - "far": the guest is not moving it yet and stands out of reach of where it lies.
 * - "off": the place is off the street, under the ground or up in the air.
 * - "fast": it is further from where the room had it than a thing can roll in
 *   the time since the room last heard of it, which is never counted as more
 *   than `ownerMs`: a page that stalls for a moment is still taken at its
 *   word, and a thing that has lain a while may be found a kick's length away.
 *   Where the thing is laid is always near enough: one that left the street
 *   is put back there.
 */
export function whyNotMove(id, thing, { by, pose, at, now }) {
  if (thing.hold > now) return "back";
  if (thing.owner !== null && thing.owner !== by && !lapsed(thing, now)) return "owned";
  const claim = thing.owner !== by;
  if (claim && Math.hypot(pose.x - thing.at[0], pose.z - thing.at[2]) > LOOSE.reach) return "far";
  const [low, high] = LOOSE.height;
  if (!onStreet(at[0], at[2]) || !(at[1] >= low && at[1] <= high)) return "off";
  if (gap(at, things[id].at) <= LOOSE.near) return null;
  const since = Math.min(Math.max(now - thing.t, 0), LOOSE.ownerMs);
  if (gap(at, thing.at) > (LOOSE.topSpeed * (since + LOOSE.sendMs)) / 1000) return "fast";
  return null;
}
