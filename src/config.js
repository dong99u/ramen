import contract from "../shared/contract.json";
import { dishes, dishById, dishIds, fullBowl } from "../shared/dishes.js";

export { contract, dishes, dishById, dishIds, fullBowl };

export const world = contract.world;
export const guestClips = Object.keys(contract.clips.guest);
export const ownerClips = Object.keys(contract.clips.owner);
export const scarfColors = contract.guestLooks.scarf;
export const bodies = contract.guestLooks.body;

export const AVATAR = {
  radius: 0.27,
  walkSpeed: 1.9,
  turnRate: 9,
  sitReach: 1.45,
  eyeHeight: 1.5,
};

export const DEFAULT_ROOM = "bambi";
export const PHRASES_FALLBACK = [
  "안녕하세요!",
  "맛있게 드세요!",
  "따뜻하네요.",
  "여기 맛있어요!",
];

export function sanitize(name) {
  return name.replace(/\s/g, "_").replace(/[[\].:/]/g, "");
}
