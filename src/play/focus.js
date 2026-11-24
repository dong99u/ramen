// 초점: what the guest is about to do something with. Every frame the page
// lists the things of the alley a guest can walk up to and use (a free stool,
// the back of the line, the vending machine, a bench seat, the cat, a board of
// the festival, another guest) as interactables, and picks the one the guest
// is turned to: that one shows a key over itself in the world ("[E] 앉기"),
// and E does it. Nothing here keeps state; game.js builds the list from the
// snapshot and the scene and keeps the focus from one frame to the next.
import { offers, places } from "./index.js";

/**
 * Metres from where the guest stands to use a thing within which it offers
 * its prompt, by the sort of thing. A place offers it a little before the
 * guest is close enough to use it: E then walks the last steps
 * (game.js `usePlace`). Another guest is offered farther off only when the
 * guest looks at them (`CONE`).
 */
export const REACH = Object.freeze({ stool: 1.8, wait: 2, place: 1.8, guest: 3.2 });
/** A guest farther than `near` metres is focused only within `angle` radians of where the guest or the camera looks. */
export const CONE = Object.freeze({ near: 1.3, angle: 0.8 });
/** Metres a radian off the facing direction counts as, when two things compete for the focus. */
const TURN_METRES = 0.55;
/** Metres from a thing's anchor within which the guest stands on it: which way they face no longer counts. */
const ON_IT = 0.4;
/**
 * Metres another guest counts as farther than a thing at the same distance:
 * two guests who walk to the back of the line together, or stop at the
 * vending machine side by side, are each offered the thing, not each other,
 * even when the other guest had the focus on the way (more than `HOLD.bonus`).
 */
const PERSON_METRES = 0.4;
/**
 * The focus holds against flicker: the thing focused last frame is scored
 * `bonus` metres nearer than it is, and keeps the focus a little past its
 * reach (`stretch`), so walking between two things does not swap them every frame.
 */
export const HOLD = Object.freeze({ bonus: 0.25, stretch: 1.15 });

/** The key every prompt in the world uses. */
const USE_KEY = "E";
/** Metres over a stool and over the place in the line where their prompt floats. */
const OVER = Object.freeze({ stool: 0.8, wait: 1.9 });

const turnOff = (angle) => Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));

/** Metres from (x, z) to the segment from `a` to `b`. */
function toSpan({ x, z }, [a, b]) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const long = dx * dx + dz * dz;
  const k = long ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / long)) : 0;
  return Math.hypot(x - (a.x + k * dx), z - (a.z + k * dz));
}

/**
 * The interactables around the guest right now, each
 *   { id, type, anchor: [x, y, z], from: { x, z }, reach, cone?, verbs, more, ... }
 *     type    "stool", "wait", "place" or "guest": how game.js uses it
 *     anchor  the point of the world the prompt floats at
 *     from    where the guest stands to use it, which the reach is measured from;
 *             `span` [front, back] instead for the line, used from anywhere along it
 *     verbs   [{ key, label, off, kind?, picks? }]: what its prompt offers. `off` is
 *             true when the guest cannot do it right now; it is still offered, dimmed,
 *             and pressing it says why
 *     more    true when the action wheel lists more than the prompt shows
 * and by type: `stool` the stool's number, `spot` the place's spot as
 * play/index.js `places` has it, `guestId` and `name` the other guest.
 *
 *   view    the play view (game.js `playView`): the places and what the guest may do to whom
 *   stools  [{ index, at: [x, y, z] }] the free stools this guest may sit on, or none
 *   wait    { at: [x, y, z], front: [x, y, z] } the place at the back of the line and
 *           its head, when the guest may join it: standing anywhere along the
 *           line beside those in it is standing at it
 *   guests  [{ guest, at: [x, y, z] }] the other guests with a body, `at` their chest
 *
 * A new place of the festival (festival/places.js) or of the play table is
 * one more row there, and gets its prompt here with nothing else to write.
 */
export function interactables({ view, stools = [], wait = null, guests = [] }) {
  const list = [];
  for (const { index, at } of stools)
    list.push({
      id: `stool:${index}`,
      type: "stool",
      stool: index,
      anchor: [at[0], at[1] + OVER.stool, at[2]],
      from: { x: at[0], z: at[2] },
      reach: REACH.stool,
      verbs: [{ key: USE_KEY, label: "앉기", off: false }],
      more: false,
    });
  if (wait)
    list.push({
      id: "wait",
      type: "wait",
      anchor: [wait.at[0], OVER.wait, wait.at[2]],
      from: { x: wait.at[0], z: wait.at[2] },
      span: [{ x: (wait.front ?? wait.at)[0], z: (wait.front ?? wait.at)[2] }, { x: wait.at[0], z: wait.at[2] }],
      reach: REACH.wait,
      verbs: [{ key: USE_KEY, label: "줄 서기", off: false }],
      more: false,
    });
  for (const spot of places(view)) {
    if (!spot.stand || spot.away > REACH.place) continue;
    // A place the guest may not use as they are (seated, in the line, busy) says so in the help box, not over itself.
    if (spot.off && spot.off.reason !== "far") continue;
    list.push({
      id: `place:${spot.kind}${spot.pick === undefined || spot.pick === null ? "" : `:${spot.pick}`}`,
      type: "place",
      spot,
      anchor: spot.at,
      from: { x: spot.stand.x, z: spot.stand.z },
      reach: REACH.place,
      verbs: [{ key: USE_KEY, label: spot.label, off: false }],
      more: false,
    });
  }
  for (const { guest, at } of guests) {
    const choices = offers("guest", view, guest);
    if (!choices.length) continue;
    const first = choices.find((offer) => offer.lead && !offer.off) ?? choices.find((offer) => !offer.off) ?? choices[0];
    list.push({
      id: `guest:${guest.id}`,
      type: "guest",
      guestId: guest.id,
      name: guest.name,
      anchor: at,
      from: { x: at[0], z: at[2] },
      // A kind of a game is offered from as far as the game lets it be done (찾았다, across the field).
      reach: first.reach ?? REACH.guest,
      cone: true,
      verbs: [{ key: USE_KEY, label: first.label, kind: first.kind, off: Boolean(first.off), picks: first.picks }],
      more: choices.length > 1,
    });
  }
  return list;
}

/**
 * The interactable the guest is turned to, or null. `pose` is where the guest
 * is ({ x, z, yaw, seated }, yaw 0 facing +z), `cameraYaw` where the camera
 * looks, on the same terms. Of the things within reach, the one nearest
 * counting each radian off the nearer of the two facings as `TURN_METRES`
 * wins; a guest beyond `CONE.near` must be looked at, and from a stool every
 * guest must, since the neighbours sit closer than that and the stool faces
 * the counter. `held` is the id focused last frame, which keeps the focus as
 * `HOLD` says.
 */
export function pickFocus(pose, cameraYaw, items, held = null) {
  const near = pose.seated ? 0 : CONE.near;
  let best = null;
  let bestScore = Infinity;
  for (const item of items) {
    const kept = item.id === held;
    const distance = item.span ? toSpan(pose, item.span) : Math.hypot(item.from.x - pose.x, item.from.z - pose.z);
    if (distance > item.reach * (kept ? HOLD.stretch : 1)) continue;
    const dx = item.anchor[0] - pose.x;
    const dz = item.anchor[2] - pose.z;
    const bearing = Math.atan2(dx, dz);
    const on = Math.min(distance, Math.hypot(dx, dz)) < ON_IT;
    const off = on ? 0 : Math.min(turnOff(bearing - pose.yaw), turnOff(bearing - cameraYaw));
    if (item.cone && distance > near && off > CONE.angle) continue;
    const score = distance + off * TURN_METRES + (item.type === "guest" ? PERSON_METRES : 0) - (kept ? HOLD.bonus : 0);
    if (score < bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return best;
}
