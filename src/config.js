import contract from "../shared/contract.json" with { type: "json" };
import { dishes, dishById, dishIds, fullBowl } from "../shared/dishes.js";

export { contract, dishes, dishById, dishIds, fullBowl };

export const world = contract.world;
export const scarfColors = contract.guestLooks.scarf;
export const bodies = contract.guestLooks.body;

export const AVATAR = {
  radius: 0.27,
  walkSpeed: 1.9,
  /** Ground speed of a run: what the run clip's feet cover at its own rate. */
  runSpeed: contract.clips.guest.run.speed,
  /** Ground speed the walk clip covers when it plays at its own rate. */
  strideSpeed: 1.25,
  turnRate: 9,
  sitReach: 1.45,
};

export const DEFAULT_ROOM = "bambi";

export function sanitize(name) {
  return name.replace(/\s/g, "_").replace(/[[\].:/]/g, "");
}
