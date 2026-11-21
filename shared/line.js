import contract from "./contract.json" with { type: "json" };

const { world } = contract;

/**
 * 줄: where the line stands, the same on the server and on every page. It
 * starts just outside the right-hand post of the cart and runs back down the
 * right side of the alley toward the spawn, one place every `step` metres,
 * everyone facing the cart. The bicycle against the right wall (z 12.85) ends
 * it, so it holds `places` guests. A guest in the line keeps to their place:
 * the room lets them stand no farther than `reach` metres from it once they
 * are there, and on their way there no farther than they already were plus
 * `slack`.
 */
export const LINE = Object.freeze({
  x: 2.05,
  z: 2.75,
  step: 0.7,
  places: 15,
  reach: 0.6,
  slack: 0.5,
  /** What the head of the line looks at: the noren, toward the stools on its side. */
  look: Object.freeze({ x: 1, z: 1.6 }),
  /** How far in front of the noren a called guest stands, in front of the stool kept for them. */
  calledZ: 2.6,
});

const whole = (n) => Math.max(0, Math.min(LINE.places - 1, Math.floor(Number(n)) || 0));

/**
 * The place of the guest with `n` guests ahead of them (0 is the head):
 * { at: [x, 0, z], yaw }, yaw 0 facing +z as the walking pose has it. Past the
 * last place everyone shares the last one.
 */
export function lineSlot(n) {
  const i = whole(n);
  const x = LINE.x;
  const z = LINE.z + i * LINE.step;
  const yaw = i === 0 ? Math.atan2(LINE.look.x - x, LINE.look.z - z) : Math.PI;
  return { at: [x, 0, z], yaw };
}

/** Where a guest who is called steps out of the line to: in front of the stool kept for them, just outside the noren. */
export function calledSpot(stool) {
  const x = world.stoolX[stool] ?? 0;
  return { at: [x, 0, LINE.calledZ], yaw: Math.PI };
}

/**
 * Where the room lets a guest in the line stand when they ask for `spot`:
 * no farther from their place than `leash` metres. Answers the spot it keeps
 * and the leash from then on, which only shrinks, down to `reach`.
 */
export function holdInLine(place, spot, leash) {
  const [x, , z] = lineSlot(place).at;
  const gap = Math.hypot(spot.x - x, spot.z - z);
  const k = gap > leash ? leash / gap : 1;
  const kept = k === 1 ? spot : { x: x + (spot.x - x) * k, z: z + (spot.z - z) * k };
  return { spot: kept, leash: Math.max(LINE.reach, Math.min(leash, gap * k + LINE.slack)) };
}

/** The leash of a guest who stands at `spot` when their place in the line becomes `place`. */
export function leashFor(place, spot) {
  const [x, , z] = lineSlot(place).at;
  return Math.max(LINE.reach, Math.hypot(spot.x - x, spot.z - z) + LINE.slack);
}
