// 데마에: the bowl in this guest's own okamochi. The page spills its soup
// from its own guest's movement, by the rates its room judges by
// (shared/demae.js); the room hears only what is left when the bowl is
// handed over. Nothing here reads a clock or the scene.
import { carry, freshBowl, jolt, soupLeft } from "../../shared/demae.js";

/** A can another guest kicked bumps the box when it rolls this near the carrier's feet. */
export const KICKED = Object.freeze({ metres: 0.42, height: 0.5 });

/**
 * Whether a loose thing another guest is moving is at this guest's feet:
 * `cans` as world/litter.js describes them ({ at: [x, y, z], state }, a
 * thing of another guest's being "theirs"), `pose` the guest's own.
 */
export const kickedInto = (cans, pose) =>
  cans.some((can) => can.state === "theirs" && can.at[1] < KICKED.height && Math.hypot(can.at[0] - pose.x, can.at[2] - pose.z) < KICKED.metres);

/**
 * A delivery being carried. `step(seconds, pose)` is told the guest's own
 * pose every frame (src/player/locomotion.js): { running, airborne, leaps }.
 * A new leap is a jump's take-off, and feet that come down from the air are a
 * landing, whether they jumped or walked off an edge. `bump()` is a nudge
 * from another guest or a kicked can. Each answers what it spilt: { cause,
 * lost }, or null for nothing.
 *
 *   soup    what a meter reads and the room is told: a whole number, 0 to 100
 *   slosh   how unsettled the soup is, 0 to 1: a run spills by it
 *   spilt   how much went to each cause: { run, jump, land, bump }
 */
export function createCarrier(rules = {}) {
  const bowl = freshBowl();
  /** The pose of the frame before, or null before the first: a guest who takes the bowl in the air has not jumped with it. */
  let last = null;
  return {
    step(seconds, pose) {
      let spilt = null;
      const note = (cause, lost) => {
        if (lost > 0) spilt = { cause, lost: (spilt?.lost ?? 0) + lost };
      };
      if (last) {
        if (pose.leaps > last.leaps) note("jump", jolt(bowl, "jump", rules));
        if (last.airborne && !pose.airborne) note("land", jolt(bowl, "land", rules));
      }
      const ran = carry(bowl, seconds, Boolean(pose.running), rules);
      if (!spilt) note("run", ran);
      last = { leaps: pose.leaps ?? 0, airborne: Boolean(pose.airborne) };
      return spilt;
    },
    bump() {
      const lost = jolt(bowl, "bump", rules);
      return lost > 0 ? { cause: "bump", lost } : null;
    },
    get soup() {
      return soupLeft(bowl);
    },
    get slosh() {
      return bowl.slosh;
    },
    get spilt() {
      return { ...bowl.spilt };
    },
  };
}
